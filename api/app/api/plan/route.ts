import { localChat, hasLocal } from '../../../lib/llm'
import { planFallback } from '../../../lib/fallback'
import { db, hhmm, json, bad } from '../../../lib/db'
import type { ForwardResult, PlanRequest, PlanResponse, Scenario, Place, Transport } from '../../../../shared/types'

export const maxDuration = 30

type Action = PlanResponse['actions'][number]
const r1 = (n: number) => Math.round(n * 10) / 10

/**
 * Planul se calculează din cifrele simulării, fără model: instant și fără cifre inventate.
 * Cu `ai: true` în cerere, Qwen îl reformulează mai natural (cifrele rămân aceleași); dacă întârzie peste 8 s, rămâne varianta calculată.
 */
async function buildPlan(scenario: Scenario, res: ForwardResult): Promise<PlanResponse> {
  const ids = res.transport.map((t) => t.transport_id)
  const [{ data: pl }, { data: tr }] = await Promise.all([
    db.from('places').select('id,name,type,covered'),
    ids.length ? db.from('transport').select('id,mode,destination,departs_at').in('id', ids) : Promise.resolve({ data: [] }),
  ])
  const places = new Map(((pl ?? []) as Place[]).map((p) => [p.id, p]))
  const trs = new Map(((tr ?? []) as Transport[]).map((t) => [t.id, t]))
  const name = (id: string) => places.get(id)?.name ?? id
  const actions: Action[] = []

  // 1) Locurile unde coada crește cel mai mult: case în plus, cu oameni luați de la locul de același tip cel mai liber.
  const worse = [...res.per_place].filter((p) => p.wait_after >= 8).sort((a, b) => b.wait_after - a.wait_after)
  for (const p of worse.slice(0, 3)) {
    const type = places.get(p.place_id)?.type
    const donor = res.per_place.filter((q) => q.place_id !== p.place_id && places.get(q.place_id)?.type === type).sort((a, b) => a.wait_after - b.wait_after)[0]
    actions.push({
      title: `Case în plus la ${name(p.place_id)}`,
      detail: `Coada ajunge de la ${r1(p.wait_before)} la ${r1(p.wait_after)} min.` + (donor ? ` Mută 2 oameni de la ${name(donor.place_id)} (${r1(donor.wait_after)} min).` : ''),
      place_id: p.place_id,
    })
  }
  // 2) Plecările care se umplu: transport suplimentar.
  for (const t of [...res.transport].filter((t) => t.expected_load > t.capacity * 0.9).sort((a, b) => b.expected_load / b.capacity - a.expected_load / a.capacity).slice(0, 2)) {
    const x = trs.get(t.transport_id)
    actions.push({
      title: `Suplimentează ${x ? `${x.mode === 'train' ? 'trenul' : x.mode === 'bus' ? 'autobuzul' : 'naveta'} de la ${hhmm(x.departs_at)} spre ${x.destination}` : 'plecarea ' + t.transport_id}`,
      detail: `${t.expected_load} oameni pentru ${t.capacity} locuri (${Math.round((t.expected_load / t.capacity) * 100)}%). Trimite în aplicație ora următoarei plecări cu loc.`,
    })
  }
  // 3) O acțiune specifică scenariului, legată de un loc real.
  const best = [...res.per_place].sort((a, b) => a.wait_after - b.wait_after)[0]
  if (scenario === 'rain') {
    const cov = res.per_place.filter((p) => places.get(p.place_id)?.covered).sort((a, b) => b.wait_after - a.wait_after)[0]
    if (cov) actions.push({ title: `Personal în plus la locurile acoperite`, detail: `${name(cov.place_id)} e cel mai aglomerat loc acoperit (${r1(cov.wait_after)} min).`, place_id: cov.place_id })
  } else if (scenario === 'finale') {
    actions.push({ title: 'Deschide toate porțile', detail: `${res.after.people_leaving_30} oameni pleacă în următoarele 30 de minute.` })
  } else if (scenario === 'bar_closed' && best) {
    actions.push({ title: `Redirecționează spre ${name(best.place_id)}`, detail: `Are cea mai mică coadă după închidere (${r1(best.wait_after)} min). Mesaj în aplicație.`, place_id: best.place_id })
  } else if (scenario === 'heat') {
    actions.push({ title: 'Apă gratuită în plus lângă scena mare', detail: 'Setea crește de două ori mai repede: ia presiunea de pe baruri.' })
  } else if (best) {
    actions.push({ title: `Ofertă în aplicație la ${name(best.place_id)}`, detail: `E cel mai liber loc (${r1(best.wait_after)} min) și trage oameni de la cozile mari.`, place_id: best.place_id })
  }

  const b = res.before, a = res.after
  return {
    summary: `Coada medie ${a.avg_wait_min > b.avg_wait_min ? 'crește' : 'scade'} de la ${r1(b.avg_wait_min)} la ${r1(a.avg_wait_min)} min. Cel mai greu: ${name(a.worst_place_id)} (${r1(a.max_wait_min)} min). ${a.people_leaving_30} oameni pleacă în 30 de minute.`,
    actions: actions.slice(0, 5),
  }
}

export async function POST(req: Request) {
  let b: PlanRequest & { ai?: boolean }
  try { b = await req.json() } catch { return bad('JSON invalid') }
  if (!b.scenario || !b.result?.before || !b.result?.after) return bad('lipsesc scenario sau result')

  let plan: PlanResponse
  try { plan = await buildPlan(b.scenario, { ...b.result, per_place: b.result.per_place ?? [], transport: b.result.transport ?? [] }) } catch (e) { console.error('plan', e); return json(planFallback(b.scenario)) }

  if (b.ai && hasLocal()) {
    try {
      const r = await localChat([
        { role: 'system', content: 'Rescrii planul pentru organizatorul unui festival, în română naturală și scurtă. Păstrezi EXACT cifrele, locurile și numărul de acțiuni. Răspunzi DOAR cu JSON în aceeași formă: {"summary": string, "actions": [{"title": string, "detail": string, "place_id"?: string}]}' },
        { role: 'user', content: JSON.stringify(plan) },
      ], { json: true, timeoutMs: 8_000 })
      const p = JSON.parse(r.content) as PlanResponse
      if (p.summary && Array.isArray(p.actions) && p.actions.length === plan.actions.length) return json({ ...p, ai: true })
    } catch (e) { console.error('plan ai', e) }
  }
  return json(plan)
}
