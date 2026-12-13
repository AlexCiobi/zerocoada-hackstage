import type Anthropic from '@anthropic-ai/sdk'
import { ask, textOf, type MsgParam } from '../../../lib/claude'
import { localChat, toOaiTools, hasLocal, type OaiMsg } from '../../../lib/llm'
import { TOOLS, runTool, type Ctx } from '../../../lib/tools'
import { hhmm, simNow, simSpeed, json, bad } from '../../../lib/db'
import { liveIsFresh } from '../../../lib/cozi'
import { resolveRef, refReply, refMiss } from '../../../lib/refs'
import { chatFallback } from '../../../lib/fallback'
import { guard } from '../../../lib/guard'
import { situatie } from '../../../lib/situatie'
import { crowdReply, getLive, liveText } from '../../../lib/live'
import { friendsReply } from '../../../lib/prieteni'
import { taxiReply, taxiText } from '../../../lib/taxi'
import { INFO_TEXT, infoReply } from '../../../lib/info'
import { forecastReply, forecastText, getForecast } from '../../../lib/forecast'
import { rapid, byPrice, artistReply } from '../../../lib/rapid'
import { STAGE } from '../../../lib/db'
import type { Card, ChatBasis, ChatMessage, ChatRequest, ChatResponse, Optiune } from '../../../../shared/types'

export const maxDuration = 60

const SYSTEM = `Ești asistentul ZeroCoadă dintr-un festival mare de pe litoral, noaptea.
Răspunzi în română, text simplu fără markdown (fără ** sau liste), scurt: maximum 2 propoziții. Detaliile (timpi, prețuri, trasee) apar oricum în fișele de sub mesaj, nu le înșira pe toate.
Când un rezultat are coada_masurata_de_camera, spui că e măsurată live de cameră (ex: „camera vede 95-130 de oameni”).
Când un rezultat are queue_src „none”, coada nu e cunoscută acum: nu spui „fără coadă” sau „0 minute de coadă”, spui că nu ai cifra cozii.
Pentru orice timp, coadă, preț, meniu, artist sau plecare chemi o funcție. Nu inventa cifre și nu ghici.
Cât mai durează un concert, cine urmează și peste cât: iei EXACT minutele din „Pe scene acum”, nu le calculezi tu.\nId-uri de locuri: bar-1..bar-10, food-1..food-8, wc-1..wc-7, water-1..water-5, topup-1..topup-3, gate-a..gate-c, med-1..med-2, stage-main, stage-2, stage-3 (Scena Plajă), station.
„Ceva rece / de băut” = category drink. „Ceva de mâncare” = category food. Mai multe produse în același loc = products cu toate.
Când omul vrea un plan (artiști + mâncare și/sau drumul spre casă), ultimul pas e MEREU plan_noapte, care face fișa cu orele. Recomandarea de transport e cea din câmpul recomandat.
Dacă omul spune o problemă (nu curge apa, s-a terminat ceva, e murdar), folosești raporteaza și pui în text ce lipsea; raporteaza arată singură alternativele, nu le mai cauți tu.
Pentru întrebări despre mai târziu (vârf, apogeu, cât o să stai la coadă la o oră, când se aglomerează) răspunzi din PROGNOZĂ, cu ora și cifra de acolo, și spui că e o estimare. Nu răspunzi niciodată că nu poți prezice.
Când cineva vrea să plece (acasă, București, Constanța, Mangalia, gară, aeroport) chemi MEREU transport, chiar dacă întreabă de variante; spre București pleacă autobuze spre Otopeni și Băneasa. Taxiul îl pomenești doar ca variantă în plus.
Dacă cineva e rănit, îi e rău sau e pierdut: chemi cauta_cel_mai_rapid cu place_type medical și îi spui să apese și butonul SOS din aplicație.
Textul dintre [fișe arătate: ...] e ce a văzut omul sub răspunsul tău de atunci: „acolo”, „primul”, „al doilea” se referă la ele. Nu scrii tu niciodată [fișe ...].
Oamenii scriu repede, cu greșeli, fără diacritice și uneori vulgar sau în glumă. Înțelegi ce vor de fapt și răspunzi la asta, calm și scurt, fără să repeți cuvintele vulgare și fără morală.
Dacă întrebarea nu ține de festival (teme, politică, cod, alte orașe), spui într-o propoziție că ajuți doar cu festivalul și dai un exemplu de ce poți face. Nu inventezi locuri, produse sau artiști care nu apar în funcții.`

const MAX_STEPS = 4
/** Cât așteptăm modelul (Qwen + Claude la un loc), ca să răspundem din rezervă înainte să renunțe aplicația (30 s). */
const MODEL_BUDGET_MS = Number(process.env.MODEL_BUDGET_MS ?? 20_000)
const withDeadline = <T,>(p: Promise<T>, ms: number) => Promise.race([p, new Promise<never>((_, rej) => setTimeout(() => rej(new Error(`model: fără răspuns în ${Math.round(ms / 1000)} s`)), Math.max(0, ms)))])

/** Pe ce se sprijină cifrele (afișat distinct în chat). Simulare = cozi din simulator sau plecări cu încărcarea estimată. */
function basisOf(res: ChatResponse): ChatBasis {
  if (res.basis) return res.basis
  if (res.source === 'salvat') return 'rezerva'
  const sim = res.cards.some((c) => (c.type === 'place' && c.option.queue_src === 'sim') || c.type === 'transport')
  return sim ? 'simulare' : 'date'
}
const send = (res: ChatResponse) => json({ ...res, basis: basisOf(res) } satisfies ChatResponse)
const LLM_MAX = Number(process.env.LLM_MAX ?? 4) // cereri simultane la model, pe instanță
let inflight = 0
const CACHE = new Map<string, { res: ChatResponse; exp: number }>()
const norm = (t: string) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9 ]/g, '').trim()
/** Scurtă, fără cifre (prețuri, ore) și fără planuri: o poate rezolva calea rapidă. */
const isSimple = (t: string) => { const n = norm(t); return n.split(/\s+/).length <= 8 && !/\d/.test(n) && !/plan|dupa|inainte|vreau sa-?l|sa vad/.test(n) }
/** Aplicația afișează text simplu: scoatem markdown-ul scăpat de model. */
const clean = (t: string) => t.replace(/\[fișe arătate:[^\]]*\]/g, '').replace(/\*\*|__|^#+\s*/gm, '').replace(/ — /g, ', ').trim()
const OAI_TOOLS = toOaiTools(TOOLS)

/** Fișele din răspunsurile trecute, scurt, ca „acolo” / „al doilea” / „și cât costă” să aibă sens. */
function cardsNote(cards?: Card[]): string {
  if (!Array.isArray(cards) || !cards.length) return ''
  const t = cards.slice(0, 4).map((c, i) =>
    c.type === 'place' ? `${i + 1}. ${c.option.name} (${c.option.place_id}), ${Math.round(c.option.total_min)} min${c.option.price_lei != null ? `, ${c.option.price_lei} lei` : ''}`
    : c.type === 'transport' ? `${i + 1}. ${c.text}`
    : c.type === 'lineup' ? `${i + 1}. ${c.artist} la ${c.stage_id}, ${hhmm(c.starts_at)}`
    : `${i + 1}. plan: ${c.steps.map((x) => `${x.time} ${x.text}`).join('; ')}`)
  return `\n[fișe arătate: ${t.join(' | ')}]`
}

/** Când există un plan, el e răspunsul: ascundem fișele intermediare (artiști, locuri). Fără locuri duble. */
function tidy(cards: Card[]): Card[] {
  const plan = cards.filter((c) => c.type === 'plan')
  if (plan.length) return [plan[plan.length - 1], ...cards.filter((c) => c.type === 'transport').slice(-1)]
  const seen = new Set<string>()
  return cards.filter((c) => c.type !== 'place' || (!seen.has(c.option.place_id) && !!seen.add(c.option.place_id)))
}

/** După plan_noapte fișa e răspunsul: fraza o scriem din cod, fără încă o rundă de model (~5 s mai repede). */
function planReply(ctx: Ctx): string | null {
  const plan = ctx.cards.filter((c) => c.type === 'plan').pop()
  if (!plan || plan.type !== 'plan' || !plan.steps.length) return null
  const [a, ...rest] = plan.steps
  return `Planul e gata, cu orele mai jos. Începi la ${a.time}: ${a.text.charAt(0).toLowerCase() + a.text.slice(1)}${rest.length ? `, apoi încă ${rest.length} ${rest.length === 1 ? 'pas' : 'pași'}` : ''}.`
}

async function exec(name: string, input: unknown, ctx: Ctx) {
  try { return await runTool(name, (input ?? {}) as Record<string, unknown>, ctx) } catch (e) { return `Eroare: ${(e as Error).message}` }
}

/** Qwen pe PC-ul de acasă. */
async function viaLocal(history: ChatMessage[], system: string, ctx: Ctx): Promise<string> {
  const messages: OaiMsg[] = [{ role: 'system', content: system }, ...history.map((m) => ({ role: m.role, content: m.content }) as OaiMsg)]
  for (let step = 0; step < MAX_STEPS; step++) {
    const r = await localChat(messages, { tools: OAI_TOOLS })
    if (!r.tool_calls.length) return r.content
    messages.push({ role: 'assistant', content: r.content || null, tool_calls: r.tool_calls })
    for (const c of r.tool_calls) {
      let args: unknown = {}
      try { args = JSON.parse(c.function.arguments || '{}') } catch { /* argumente stricate: funcția întoarce eroare */ }
      messages.push({ role: 'tool', tool_call_id: c.id, content: await exec(c.function.name, args, ctx) })
    }
    const pr = planReply(ctx)
    if (pr) return pr
  }
  return ''
}

/** Claude, rezerva când PC-ul nu răspunde. */
async function viaClaude(history: ChatMessage[], system: string, ctx: Ctx): Promise<string> {
  const messages: MsgParam[] = history.map((m) => ({ role: m.role, content: m.content }))
  for (let step = 0; step < MAX_STEPS; step++) {
    const res = await ask({ max_tokens: 4000, system, tools: TOOLS, messages })
    if (res.stop_reason === 'refusal') return 'Nu te pot ajuta cu asta. Întreabă-mă de mâncare, băutură, toalete, artiști sau transport.'
    const calls = res.content.filter((b): b is Anthropic.Beta.Messages.BetaToolUseBlock => b.type === 'tool_use')
    if (res.stop_reason !== 'tool_use' || !calls.length) return textOf(res.content)
    messages.push({ role: 'assistant', content: res.content })
    const results = await Promise.all(calls.map(async (c) => ({ type: 'tool_result' as const, tool_use_id: c.id, content: await exec(c.name, c.input, ctx) })))
    messages.push({ role: 'user', content: results })
    const pr = planReply(ctx)
    if (pr) return pr
  }
  return ''
}

export async function POST(req: Request) {
  let body: ChatRequest
  try { body = await req.json() } catch { return bad('JSON invalid') }
  if (!Array.isArray(body.messages) || !body.messages.length || !body.position) return bad('lipsesc messages sau position')

  const now = await simNow()
  const [sit, live0, fc] = await Promise.all([situatie(now).catch(() => null), getLive(), getForecast()])
  // cifrele de lume contează doar dacă sunt de la aceeași oră a festivalului (simulatorul nou rulează)
  // cifrele de lume: doar dacă simulatorul a scris de curând după ora REALĂ (CONTRACT §14). Un simulator înghețat
  // îngheață și ceasul festivalului, deci compararea cu sim_time nu-l prinde.
  const live = liveIsFresh(live0, Date.now(), simSpeed(), now) ? live0 : null
  const system = `${SYSTEM}\nOra festivalului acum: ${hhmm(now)}.${sit ? '\n' + sit.text : ''}${live ? '\n' + liveText(live) : ''}\n${taxiText(live)}${fc ? '\n' + forecastText(fc, now) : ''}\n${INFO_TEXT}`
  const history = body.messages.slice(-12).map((m) => ({ role: m.role, content: String(m.content) + (m.role === 'assistant' ? cardsNote(m.cards) : '') }))
  let lastUser = history[history.length - 1]?.content ?? ''

  // 0) Filtrul: vulgarități, glume, droguri, hărțuire, jigniri. Fără model, același răspuns oriunde.
  const g = guard(lastUser)
  let prefix = ''
  if (g.kind === 'reply') {
    const ctx: Ctx = { userId: body.user_id ?? 'anon', position: body.position, now, cards: [] }
    if (g.tool) await exec(g.tool.name, g.tool.input, ctx)
    return send({ reply: g.reply, cards: ctx.cards, source: 'filtru' } satisfies ChatResponse)
  }
  if (g.kind === 'rewrite') {
    lastUser = g.text
    history[history.length - 1] = { role: 'user', content: g.text }
    prefix = g.prefix ? g.prefix + ' ' : ''
  }
  const newCtx = (): Ctx => ({ userId: body.user_id ?? 'anon', position: body.position, now, cards: [] })

  // 1) Cache: aceeași întrebare, din aceeași zonă, în același minut de festival = același răspuns.
  // Adăpostul e personal (fiecare om primește alt loc): nu-l punem în cache când plouă.
  const single = history.length === 1 && sit?.scenario !== 'rain'
  const key = `${norm(lastUser)}|${now.slice(0, 16)}|${body.position.lng.toFixed(3)},${body.position.lat.toFixed(3)}`
  const hit = single ? CACHE.get(key) : undefined
  const pre = (res: ChatResponse): ChatResponse => (prefix ? { ...res, reply: prefix + res.reply } : res)
  if (hit && hit.exp > Date.now()) return send(pre({ ...hit.res, source: 'cache' }))
  const done = (r0: ChatResponse) => {
    const res = { ...r0, cards: tidy(r0.cards) }
    if (single && res.cards.length) { CACHE.set(key, { res, exp: Date.now() + 60_000 }); if (CACHE.size > 2000) CACHE.clear() }
    return send(pre(res))
  }

  // 1a) „Și al doilea?”, „primul”, „du-mă acolo”: locul din ultima fișă potrivită, fără model, cu cifrele recalculate acum.
  const ref = resolveRef(lastUser, body.messages)
  if (ref && !ref.ok) return send(pre({ reply: refMiss(ref.total), cards: [], source: 'rapid' }))
  if (ref?.ok) {
    const o0 = ref.option
    const ctx = newCtx()
    await exec('cauta_cel_mai_rapid', { place_id: o0.place_id }, ctx)
    const f = ctx.cards.find((c) => c.type === 'place')?.option
    if (!f && ctx.stare && !ctx.stare.places.some((p) => p.id === o0.place_id && p.open))
      return send(pre({ reply: `${o0.name} s-a închis între timp. Spune ce cauți și îți dau altă variantă.`, cards: [], source: 'rapid' }))
    // păstrăm ce a ales omul (produse, preț, preparare) și punem drumul și coada de acum
    const { camera: _c, ...base } = o0
    const option: Optiune = f
      ? { ...base, walk_min: f.walk_min, queue_min: f.queue_min, total_min: Math.round((f.walk_min + f.queue_min + o0.prep_min) * 10) / 10, route: f.route,
          ...(f.camera ? { camera: f.camera } : {}), ...(f.queue_src ? { queue_src: f.queue_src } : {}) }
      : o0
    return send(pre({ reply: refReply(ref, option), cards: [{ type: 'place', option }], source: 'rapid' }))
  }

  // 2d) Întrebări despre viitor („când e vârful la scena mare”, „cât stau la bere la 22”): din prognoza simulării.
  // Merge și în mijlocul unei conversații, fiindcă nu depinde de fișele de dinainte.
  const fq = fc ? forecastReply(lastUser, fc, now) : null
  if (fq) return send(pre({ reply: fq, cards: [], source: 'rapid', basis: 'simulare' }))

  // Ora: fără model.
  if (single && /\b(cat e ceasul|ce ora e|cat e ora|ora cat e|ce ora avem)\b/.test(norm(lastUser))) return send(pre({ reply: `E ${hhmm(now)}.${sit ? ' ' + sit.acum : ''}`, cards: [], source: 'rapid' }))

  // 2e) „Când cântă X?”: ora și scena exacte din program.
  const ar = single && sit ? artistReply(lastUser, sit.sets, now, STAGE) : null
  if (ar && /cand|ce ora|la cat|canta|urca|vine|e pe|program/.test(norm(lastUser))) return send(pre({ reply: ar, cards: [], source: 'rapid' }))

  // 2f) Intenții clare (urgență, adăpost, țigări, toaletă, produse, preț, ieftin...): fișele + un răspuns scris din ele.
  const rp = single ? rapid(lastUser, sit?.scenario) : null
  if (rp) {
    const ctx = newCtx()
    for (const t of rp.tools) await exec(t.name, t.input, ctx)
    if (rp.sort === 'price') ctx.cards = byPrice(ctx.cards)
    let text = rp.compose(ctx.cards, ctx.stare)
    // Mai multe produse fără un loc care le are pe toate: le căutăm separat, câte un loc pe produs.
    const multi = rp.tools[0]?.input.products as string[] | undefined
    if (!text && multi && multi.length > 1 && !ctx.cards.length) {
      const parts: string[] = []
      for (const p of multi) {
        const before = ctx.cards.length
        await exec('cauta_cel_mai_rapid', { products: [p] }, ctx)
        const c = ctx.cards[before]
        ctx.cards.splice(before + 1)
        if (c?.type === 'place') parts.push(`${p} la ${c.option.name} (~${Math.round(c.option.total_min)} min)`)
      }
      if (parts.length) text = `Nu le găsești în același loc. Cel mai repede: ${parts.join(', ')}.`
    }
    if (text) return done({ reply: text, cards: ctx.cards, source: 'rapid' })
  }

  // 2c) Taxi (Bolt, Uber): timp și preț din cererea simulată. Informații fixe (ce ai voie, plată, vestiar...): textul exact.
  const tx = single ? taxiReply(lastUser, live, body.position) : null
  if (tx) return send(pre({ reply: tx, cards: [], source: 'rapid', basis: 'simulare' }))
  const inf = single && lastUser.trim().split(/\s+/).length <= 12 ? infoReply(lastUser) : null
  if (inf) return send(pre({ reply: inf, cards: [], source: 'rapid' }))

  // 2b) „Unde sunt prietenii mei / unde e Ana?”: poziția exactă din friend_positions, fără model.
  const fr = single ? await friendsReply(lastUser, body.user_id ?? 'anon', body.position).catch(() => null) : null
  if (fr) return send(pre({ reply: fr, cards: [], source: 'rapid' }))

  // 2a) „Câtă lume e la scena mare?”: cifra exactă din simulare, fără model.
  const cr = live && single && lastUser.trim().split(/\s+/).length <= 7 ? crowdReply(lastUser, live) : null
  if (cr) return send(pre({ reply: cr, cards: [], source: 'rapid', basis: 'simulare' }))

  // 2) Calea rapidă: întrebări scurte și clare se rezolvă fără model, în milisecunde.
  const fb = chatFallback(lastUser, sit?.scenario)
  // „Cine cântă / cât mai durează”: răspunsul exact, calculat din program, în loc de fraza generică.
  if (sit && fb.tools.length === 1 && fb.tools[0].name === 'program_artisti') fb.reply = sit.acum
  if (single && fb.tools.length && isSimple(lastUser)) {
    const ctx = newCtx()
    for (const t of fb.tools) await exec(t.name, t.input, ctx)
    if (ctx.cards.length) return done({ reply: fb.reply, cards: ctx.cards, source: 'rapid' })
  }

  // Bara de pe Acum: fără model. Gol = „întreabă în chat”.
  if (body.fast) return send(pre({ reply: '', cards: [], source: 'rapid' }))

  // 3) Modelul, cu limită de cereri simultane: peste limită, nu așteptăm la coadă, trecem pe răspunsul salvat.
  const until = Date.now() + MODEL_BUDGET_MS
  if (inflight < LLM_MAX) {
    inflight++
    try {
      if (hasLocal()) {
        const ctx = newCtx()
        try { return done({ reply: clean(await withDeadline(viaLocal(history, system, ctx), until - Date.now())) || 'Uite ce am găsit.', cards: ctx.cards, source: 'qwen' }) }
        catch (e) { console.error('chat local', e) }
      }
      if (process.env.ANTHROPIC_API_KEY && until - Date.now() > 3000) {
        const ctx = newCtx()
        try { return done({ reply: clean(await withDeadline(viaClaude(history, system, ctx), until - Date.now())) || 'Uite ce am găsit.', cards: ctx.cards, source: 'claude' }) }
        catch (e) { console.error('chat claude', e) }
      }
    } finally { inflight-- }
  }

  // 4) Fără model: răspunsul salvat + fișe calculate direct.
  const ctx = newCtx()
  for (const t of fb.tools) await exec(t.name, t.input, ctx)
  return send(pre({ reply: fb.reply, cards: tidy(ctx.cards), source: 'salvat' }))
}
