import { useEffect, useRef, useState } from 'react'
import {
  API_URL, MAP_URL, SCENARIOS, clock, db, requestRun,
  type ForwardResult, type Plan, type Scenario, type SimState,
} from './lib'
import { OpsPanel, useLive, usePlaces } from './Ops'
import { NightBand } from './Night'
import { ImpactCard } from './Impact'
import { simTtlSec } from '../../api/lib/cozi'
import { MOCK_TRANSPORT } from './mock'
import type { Transport } from './lib'

// ce schimbă fiecare scenariu în simulator (sim/src/world.ts)
const WHAT: Record<Scenario, string> = {
  none: '', rain: 'Oamenii caută locuri acoperite', delay: 'Publicul așteaptă și se plimbă',
  bar_closed: 'Coada lui se mută la celelalte', finale: 'Toată lumea pleacă deodată', heat: 'Le e sete mai des',
}

const MOCK_STATE: SimState = {
  id: 1, running: true, mode: 'app', adoption: 0.7, speed: 60, scenario: 'none', reset_requested: false,
  sim_time: '2027-07-10T22:40:00+03:00', avg_wait_min: 8.8, redirected: 1240, leaving_30: 0,
}
const NO_SIM = 'Simulatorul nu a răspuns. Pornește-l pe laptop: în folderul sim, npm run dev.'
type Control = Partial<Pick<SimState, 'running' | 'mode' | 'adoption' | 'speed' | 'scenario' | 'reset_requested'>>

export default function App() {
  const [st, setSt] = useState<SimState | null>(db ? null : MOCK_STATE)
  const [orders, setOrders] = useState(db ? 0 : 57)
  const [places, setPlaces] = usePlaces()
  const [transport] = useLive<Transport>('transport', MOCK_TRANSPORT)
  const [adopt, setAdopt] = useState<number | null>(null)
  const [ctlErr, setCtlErr] = useState('')

  // simulatorul e „viu” dacă ceasul a avansat în ultimele 4 secunde
  // lastTick = când s-a mișcat ultima dată ceasul (0 = încă nu l-am văzut mișcându-se)
  const [lastTick, setLastTick] = useState(0)
  const [fresh, setFresh] = useState(false) // un singur timeout în loc de un tic de 1 s care re-randează tot panoul
  // ceasul urcă un minut de festival la fiecare 60/speed s (la speed 1: o dată pe minut), deci fereastra ține cont de viteză
  // Interval documentat (CONTRACT §14, același prag ca API-ul): starea devine „nu răspunde” după simTtlSec(viteză) fără pas, adică max(120 s, 150/viteză s): 150 s la viteza 1, 120 s la viteza 60
  const freshMs = simTtlSec(st?.speed || 60) * 1000
  useEffect(() => { if (!lastTick) return; const left = freshMs - (Date.now() - lastTick); setFresh(left > 0); if (left <= 0) return; const t = setTimeout(() => setFresh(false), left); return () => clearTimeout(t) }, [lastTick, freshMs])
  // la deschidere: ultimul pas scris de simulator (cozile lui au updated_at), ca să nu așteptăm un minut întreg să vedem că e viu
  useEffect(() => { db?.from('queues').select('updated_at').eq('source', 'sim').order('updated_at', { ascending: false }).limit(1).then(r => { const t = Date.parse(r.data?.[0]?.updated_at ?? ''); if (t) setLastTick(x => x || t) }) }, [])
  const seenTime = useRef<string | null>(null)
  useEffect(() => {
    if (!st) return
    if (seenTime.current !== null && st.sim_time !== seenTime.current) setLastTick(Date.now())
    seenTime.current = st.sim_time
  }, [st?.sim_time])
  // simulatorul se oprește singur la 07:00 (sfârșitul nopții); atunci ceasul stă pe loc fără să fie o problemă
  const nightOver = !!st && Date.parse(st.sim_time) >= Date.parse('2027-07-11T07:00:00+03:00')
  const alive = !db || (!!st?.running && (nightOver || fresh))

  // harta trimite `ready` când s-a încărcat (contract, secțiunea 6); până atunci arătăm de ce lipsește
  const [mapReady, setMapReady] = useState(false)
  useEffect(() => {
    const on = (e: MessageEvent) => { if (e.data?.source === 'zerocoada' && e.data?.type === 'ready') setMapReady(true) }
    window.addEventListener('message', on)
    return () => window.removeEventListener('message', on)
  }, [])

  const prevAvg = useRef<number | null>(null)
  const [better, setBetter] = useState(false)
  useEffect(() => {
    if (!st) return
    if (prevAvg.current != null && st.avg_wait_min !== prevAvg.current) setBetter(st.avg_wait_min < prevAvg.current)
    prevAvg.current = st.avg_wait_min
  }, [st?.avg_wait_min])

  useEffect(() => {
    if (!db) return
    const c = db
    c.from('sim_state').select('*').eq('id', 1).single().then(r => { if (r.data) setSt(r.data) })
    const ch = c.channel('panou-sim').on('postgres_changes', { event: '*', schema: 'public', table: 'sim_state' }, p => setSt(p.new as SimState)).subscribe()
    // doar cât e panoul deschis în față (tab ascuns = fără cereri)
    const countOrders = () => { if (!document.hidden) c.from('orders').select('id', { count: 'exact', head: true }).then(r => setOrders(r.count ?? 0)) }
    countOrders()
    const iv = setInterval(countOrders, 5000)
    return () => { c.removeChannel(ch); clearInterval(iv) }
  }, [])

  // panoul scrie în sim_state doar coloanele lui
  const control = async (patch: Control) => {
    setCtlErr('')
    if (patch.running || patch.reset_requested) setLastTick(Date.now()) // îi dăm timp simulatorului să răspundă
    setSt(s => (s ? { ...s, ...patch } : s))
    if (db) { const r = await db.from('sim_state').update(patch).eq('id', 1); if (r.error) setCtlErr(`Comanda nu a ajuns: ${r.error.message}`) }
  }
  const commitAdopt = () => { if (adopt != null) { control({ adoption: adopt }); setAdopt(null) } }

  // ---------- ce se întâmplă dacă ----------
  const bars = places.filter(p => p.type === 'bar').sort((a, b) => a.id.localeCompare(b.id, 'ro', { numeric: true }))
  const [barId, setBarId] = useState('bar-2')
  const [busy, setBusy] = useState<Scenario | null>(null)
  const [what, setWhat] = useState<{ scenario: Scenario; bar?: string; fwd?: ForwardResult; plan?: Plan; err?: string; planErr?: string } | null>(null)
  const placeName = (id: string) => places.find(p => p.id === id)?.name ?? id
  // fiecare apăsare are numărul ei; răspunsurile care vin târziu de la o apăsare veche sunt ignorate
  const runNo = useRef(0)
  const runWhatIf = async (scenario: Scenario) => {
    const my = ++runNo.current
    const show = (w: NonNullable<typeof what>) => { if (runNo.current === my) setWhat(w) }
    const bar = scenario === 'bar_closed' ? barId : undefined
    setBusy(scenario); setWhat({ scenario, bar })
    let fwd: ForwardResult
    try {
      fwd = db
        ? await requestRun<ForwardResult>({ kind: 'forward', scenario, minutes: 30, params: bar ? { place_id: bar } : {} })
        : { before: { avg_wait_min: 8.8, max_wait_min: 15, worst_place_id: 'food-4', people_leaving_30: 0 }, after: { avg_wait_min: 21, max_wait_min: 43, worst_place_id: 'food-1', people_leaving_30: 0 }, per_place: [], transport: [] }
    } catch (e: any) { show({ scenario, bar, err: e.message === 'simulatorul nu a răspuns' ? NO_SIM : e.message }); if (runNo.current === my) setBusy(null); return }
    show({ scenario, bar, fwd })
    if (runNo.current === my) setBusy(null)
    try {
      let plan: Plan
      if (db) {
        const r = await fetch(`${API_URL}/api/plan`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ scenario, result: fwd }) })
        if (!r.ok) throw new Error(String(r.status))
        plan = await r.json()
      } else plan = { summary: 'Mod demo: planul vine de la API când e conectat.', actions: [{ title: 'Deschide 2 case la Mâncare 3', detail: 'E acoperit și are coadă mică.', place_id: 'food-3' }] }
      show({ scenario, bar, fwd, plan })
    } catch (e: any) {
      const why = e.message === '504' ? 'API-ul a răspuns prea încet (504)' : /^\d+$/.test(e.message) ? `API-ul a dat eroarea ${e.message}` : 'API-ul nu răspunde'
      show({ scenario, bar, fwd, planErr: `Planul nu a venit: ${why}. Cifrele de mai sus sunt corecte.` })
    }
  }
  const label = (s: Scenario) => SCENARIOS.find(x => x.id === s)?.label ?? s

  const lastSeen = lastTick ? ` · ultima actualizare ${new Date(lastTick).toLocaleTimeString('ro-RO')} (ora festivalului ${clock(st?.sim_time)})` : ' · nicio actualizare văzută'
  const statusText = !db ? 'Mod demo, fără bază' : !st ? 'Mă conectez…' : !st.running ? 'Simulator oprit' + lastSeen : nightOver ? 'Noaptea s-a terminat: apasă De la capăt' : alive ? 'Simulator activ' : 'Simulatorul nu răspunde' + lastSeen

  return (
    <div className="app">
      <div className="bg" aria-hidden /><div className="grain" aria-hidden />
      <header className="top">
        <div className="brand">
          {/* simbolul aplicației (#mark din docs/design/app.html) în cercul verde */}
          <div className="logo" role="img" aria-label="ZeroCoadă"><svg viewBox="0 0 24 24" width="24" height="24"><circle cx="3.5" cy="12" r="1.6" fill="currentColor" opacity=".45" /><circle cx="8.5" cy="12" r="2.2" fill="currentColor" opacity=".7" /><path d="M13 6.5l6 5.5-6 5.5" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" /></svg></div>
          <span>Panou</span>
        </div>
        <div className={`status ${db && st?.running && !alive ? 'stale' : ''}`}>
          <span className={`dot ${!db ? '' : alive ? 'on' : st?.running ? 'off' : ''}`} />
          <span>{statusText}{db && st?.running && !alive && <small>Pornește-l: în folderul sim, npm run dev</small>}</span>
        </div>
        {ctlErr && <span className="error" style={{ margin: 0 }}>{ctlErr}</span>}
        <div className="controls">
          <div className="seg" role="group" aria-label="Simulator">
            <button className="go" aria-pressed={!!st?.running} onClick={() => control({ running: true })}>Pornit</button>
            <button aria-pressed={!st?.running} onClick={() => control({ running: false })}>Oprit</button>
          </div>
          <div className="seg" role="group" aria-label="Mod">
            <button aria-pressed={st?.mode === 'no_app'} onClick={() => control({ mode: 'no_app' })}>Fără aplicație</button>
            <button aria-pressed={st?.mode === 'app'} onClick={() => control({ mode: 'app' })}>Cu aplicația</button>
          </div>
          <label className="adopt">
            <span className="adopt-l">Folosesc aplicația</span> <b>{Math.round((adopt ?? st?.adoption ?? 0) * 100)}%</b>
            <input type="range" aria-label="Câți folosesc aplicația" min={0} max={1} step={0.1} value={adopt ?? st?.adoption ?? 0} disabled={st?.mode !== 'app'}
              onChange={e => setAdopt(+e.target.value)} onPointerUp={commitAdopt} onKeyUp={commitAdopt} onBlur={commitAdopt} />
          </label>
          <div className="seg" role="group" aria-label="Viteză">
            <button aria-pressed={st?.speed !== 300} onClick={() => control({ speed: 60 })}>x60</button>
            <button aria-pressed={st?.speed === 300} onClick={() => control({ speed: 300 })}>x300</button>
          </div>
          <button className="btn" onClick={() => control({ reset_requested: true })}>De la capăt</button>
        </div>
      </header>

      <section className="board">
        <div className="board-clock">
          <div className="clock" aria-label="Ora festivalului">{clock(st?.sim_time)}</div>
          <span className="label">{st?.mode === 'app' ? `Cu aplicația · ${Math.round((st.adoption ?? 0) * 100)}%` : 'Fără aplicație'}</span>
        </div>
        <NightBand now={st?.sim_time} transport={transport} />
        <div className="score">
          <div><div className="label">Coada medie</div><div className={`big ${better ? 'good' : ''}`}>{st && (fresh || !db) ? Math.round(st.avg_wait_min) : '–'}<small>min</small></div></div>
          <div><div className="label">Redirecționați</div><div className="big">{st?.redirected ?? '–'}</div></div>
          <div><div className="label">Pleacă în 30 min</div><div className="big">{st?.leaving_30 ?? '–'}</div></div>
          <div><div className="label">Comenzi</div><div className="big">{orders}</div></div>
        </div>
      </section>

      <main className="main">
        <div className="left">
          <div className="map">
            <iframe src={`${MAP_URL}?mode=admin`} title="Harta festivalului" />
            {!mapReady && (
              <div className="map-wait">
                <div className="title">Harta</div>
                <p className="hint">Apare aici când se încarcă de la {MAP_URL}. Dacă nu apare, harta nu e publicată încă.</p>
              </div>
            )}
          </div>
          <OpsPanel places={places} setPlaces={setPlaces} />
        </div>

        <aside className="right">
          {!db && <span className="mock">Mod demo: cifrele sunt false până pui cheile Supabase în dashboard/.env.</span>}
          <section className="card">
            <div className="head"><h2 className="title">Ce se întâmplă dacă</h2></div>
            <div className="tiles">
              {SCENARIOS.map(s => (
                <button key={s.id} className={`tile ${what?.scenario === s.id ? 'on' : ''} ${busy === s.id ? 'loading' : ''}`} onClick={() => runWhatIf(s.id)} disabled={busy !== null && busy !== s.id}>
                  <b>{s.label}</b>
                  <span>{busy === s.id ? 'Se simulează 30 de minute…' : WHAT[s.id]}</span>
                </button>
              ))}
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginTop: 12 }}>
              <span className="label">Barul pentru „Bar închis”</span>
              <select className="field" value={barId} onChange={e => setBarId(e.target.value)} aria-label="Barul care se închide">
                {bars.map(b => <option key={b.id} value={b.id}>{b.name}</option>)}
              </select>
            </div>
            {what && (
              <div className="result">
                <div className="head" style={{ marginBottom: 8 }}>
                  <span className="label">{label(what.scenario)}{what.bar ? `: ${placeName(what.bar)}` : ''}, peste 30 de minute</span>
                  <button className="btn icon" onClick={() => { runNo.current++; setWhat(null) }} aria-label="Închide rezultatul">×</button>
                </div>
                {what.err && <p className="error">{what.err}</p>}
                {!what.fwd && !what.err && <p className="hint">Simulatorul rulează 30 de minute înainte…</p>}
                {what.fwd && (
                  <>
                    <div className="compare">
                      <div><div className="label">Coada medie acum</div><div className="big">{Math.round(what.fwd.before.avg_wait_min)}<small>min</small></div></div>
                      <div><div className="label">Peste 30 min</div><div className="big" style={{ color: what.fwd.after.avg_wait_min > what.fwd.before.avg_wait_min ? 'var(--bad)' : 'var(--ok)' }}>{Math.round(what.fwd.after.avg_wait_min)}<small>min</small></div></div>
                    </div>
                    <p className="hint">{what.fwd.after.worst_place_id ? `Cel mai rău: ${placeName(what.fwd.after.worst_place_id)}, ${Math.round(what.fwd.after.max_wait_min)} min.` : 'Nicio coadă peste tot festivalul.'}</p>
                    {what.plan && (
                      <div style={{ marginTop: 12 }}>
                        <p style={{ margin: '0 0 4px' }}>{what.plan.summary}</p>
                        {what.plan.actions.map((a, i) => <div key={i} className="action"><b>{a.title}</b><span>{a.detail}</span></div>)}
                      </div>
                    )}
                    {!what.plan && !what.planErr && <p className="hint">Se scrie planul de acțiuni…</p>}
                    {what.planErr && <p className="error">{what.planErr}</p>}
                  </>
                )}
              </div>
            )}
          </section>
          <ImpactCard noSim={NO_SIM} />

        </aside>
      </main>
    </div>
  )
}
