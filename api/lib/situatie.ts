// Situația festivalului ACUM, calculată din cod: scenariul de criză activ, cine cântă și cât mai durează.
// Intră în promptul chatului la fiecare întrebare, ca modelul să nu facă el socoteli cu ore.
import { db, hhmm, STAGE } from './db'
import type { Lineup, Scenario } from '../../shared/types'

const mins = (a: string, b: string) => Math.round((new Date(a).getTime() - new Date(b).getTime()) / 60_000)

/** acum: răspunsul gata scris pentru „cine cântă / cât mai durează”, fără model. */
export type Situatie = { scenario: Scenario; text: string; sets: Lineup[]; acum: string }

/** Ce trebuie să facă asistentul în fiecare criză. Cifrele tot din funcții vin. */
const CRIZA: Partial<Record<Scenario, string>> = {
  rain: 'PLOUĂ ACUM. Oricine întreabă unde să stea, unde se adăpostește, că e ud sau ce face acum: chemi adapost (împarte oamenii între locurile acoperite ca să nu meargă toți în același loc). Îi spui exact locul primit și câte minute are până acolo. Nu recomanzi locuri descoperite pentru stat.',
  delay: 'UN CONCERT ÎNTÂRZIE. Orele din programul de mai jos sunt deja cele noi. Când cineva întreabă de artist sau de program, spui ora nouă și că a fost amânat; dacă are timp liber, îi propui mâncare sau toaletă acum, cât cozile sunt mici.',
  bar_closed: 'UN BAR E ÎNCHIS. Funcțiile nu îl mai arată. Dacă cineva îl cere, spui că e închis și dai cel mai rapid bar deschis.',
  heat: 'E CANICULĂ. La orice întrebare de băut sau dacă cuiva îi e rău, recomanzi întâi apa gratuită (place_type water). Dacă cineva are amețeli: punctul medical și butonul SOS.',
  finale: 'S-A TERMINAT ULTIMUL CONCERT, toată lumea pleacă. La orice întrebare de plecare chemi transport și recomanzi plecarea mai liberă, chiar dacă e mai târziu; spui că porțile sunt toate deschise.',
}

let cache: { at: number; now: string; v: Situatie } | null = null
export async function situatie(now: string): Promise<Situatie> {
  if (cache && cache.now === now && Date.now() - cache.at < 5_000) return cache.v
  const [st, lu] = await Promise.all([
    db.from('sim_state').select('scenario').eq('id', 1).maybeSingle(),
    db.from('lineup').select('*').order('starts_at'),
  ])
  const scenario = ((st.data?.scenario as Scenario) ?? 'none')
  const sets = (lu.data ?? []) as Lineup[]
  const lines: string[] = []
  for (const stage of Object.keys(STAGE)) {
    const s = sets.filter((l) => l.stage_id === stage)
    const live = s.find((l) => l.starts_at <= now && l.ends_at > now)
    const next = s.find((l) => l.starts_at > now)
    lines.push(`${STAGE[stage]}: ${live ? `cântă ${live.artist} până la ${hhmm(live.ends_at)} (mai are ${mins(live.ends_at, now)} min)` : 'pauză'}` +
      (next ? `; urmează ${next.artist} la ${hhmm(next.starts_at)} (peste ${mins(next.starts_at, now)} min)` : '; nu mai urmează nimic'))
  }
  const program = sets.map((l) => `${l.artist} (${STAGE[l.stage_id] ?? l.stage_id}, ${hhmm(l.starts_at)}-${hhmm(l.ends_at)}${l.ends_at <= now ? ', s-a terminat' : ''})`).join('; ')
  const text = [
    CRIZA[scenario] ? `SITUAȚIE: ${CRIZA[scenario]}` : '',
    `Pe scene acum (calculat, folosește exact aceste minute): ${lines.join('. ')}.`,
    `Programul serii (pentru plan_noapte folosești direct numele): ${program}.`,
  ].filter(Boolean).join('\n')
  // Răspunsul pentru „cine cântă”: doar scenele cu ceva acum sau după, scurt.
  const live = Object.keys(STAGE).map((st) => ({ st, l: sets.find((l) => l.stage_id === st && l.starts_at <= now && l.ends_at > now), n: sets.find((l) => l.stage_id === st && l.starts_at > now) }))
  const on = live.filter((x) => x.l).map((x) => `${x.l!.artist} pe ${STAGE[x.st]}, până la ${hhmm(x.l!.ends_at)} (mai are ${mins(x.l!.ends_at, now)} min)`)
  const nxt = live.filter((x) => x.n).map((x) => `${x.n!.artist} pe ${STAGE[x.st]} la ${hhmm(x.n!.starts_at)}`)
  const acum = (on.length ? `Acum cântă ${on.join(' și ')}.` : 'Acum nu cântă nimeni.') + (nxt.length ? ` Urmează ${nxt.join(', ')}.` : ' După asta s-a terminat programul serii.')
  const v = { scenario, text, sets, acum }
  cache = { at: Date.now(), now, v }
  return v
}
