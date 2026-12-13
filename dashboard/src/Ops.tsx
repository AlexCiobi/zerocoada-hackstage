// Operarea de sub hartă: alerte + SOS, locuri și case, transport, mesaj, raportări simulate.
import { memo, useEffect, useRef, useState } from 'react'
import { Bar, BarChart, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import type { Queue, SimState } from '../../shared/types'
import { API_URL, REPORT_KINDS, ZONES, clock, db, type Alert, type Message, type Place, type ReportKind, type Sos, type Transport, type Zone } from './lib'
import { MOCK_PLACES, MOCK_SOS, MOCK_TRANSPORT } from './mock'
import { cameraIsFresh, lastSimWrite, simIsFresh } from '../../api/lib/cozi'

// rândurile unui tabel, live (actualizări pornite în contract), sau mock fără chei
export function useLive<T extends Record<string, any>>(table: string, mock: T[], key = 'id'): [T[], (f: (l: T[]) => T[]) => void] {
  const [rows, setRows] = useState<T[]>(db ? [] : mock)
  useEffect(() => {
    if (!db) return
    const c = db
    c.from(table).select('*').then(r => r.data && setRows(r.data as T[]))
    const ch = c.channel(`live-${table}-${crypto.randomUUID()}`) // nume unic: același tabel poate fi ascultat din mai multe locuri
      .on('postgres_changes', { event: '*', schema: 'public', table }, p => {
        if (p.eventType === 'DELETE') setRows(l => l.filter(x => x[key] !== (p.old as T)[key]))
        else setRows(l => [...l.filter(x => x[key] !== (p.new as T)[key]), p.new as T])
      })
      .subscribe()
    return () => { c.removeChannel(ch) }
  }, [table, key])
  return [rows, setRows]
}

const MOCK_ALERTS: Alert[] = [{ id: 'm1', kind: 'long_queue', place_id: 'bar-1', title: 'Coadă lungă la Bar 1', detail: '18 min de așteptare', count: 1, status: 'open', created_at: '2027-07-10T22:31:00+03:00' }]
const byId = (a: { id: string }, b: { id: string }) => a.id.localeCompare(b.id, 'ro', { numeric: true })
const SERVICE: Place['type'][] = ['bar', 'food', 'wc', 'water', 'topup']
const qColor = (m: number) => (m < 5 ? 'var(--ok)' : m <= 12 ? 'var(--mid)' : 'var(--bad)')

type Tab = 'alerts' | 'places' | 'transport' | 'message' | 'reports'

function OpsPanelImpl({ places, setPlaces }: { places: Place[]; setPlaces: (f: (l: Place[]) => Place[]) => void }) {
  const [tab, setTab] = useState<Tab>('alerts')
  const [alerts, setAlerts] = useLive<Alert>('alerts', MOCK_ALERTS)
  const [sos, setSos] = useLive<Sos>('sos', MOCK_SOS)
  const open = alerts.filter(a => a.status === 'open').length + sos.filter(s => s.status === 'open').length
  const tabs: [Tab, string][] = [['alerts', 'Alerte'], ['places', 'Locuri și case'], ['transport', 'Transport'], ['message', 'Mesaj'], ['reports', 'Raportări simulate']]
  return (
    <section className="card ops">
      <div className="tabs" role="tablist">
        {tabs.map(([id, name]) => (
          <button key={id} role="tab" className="tab" aria-selected={tab === id} onClick={() => setTab(id)}>
            {name}{id === 'alerts' && open > 0 && <span className="count">{open}</span>}
          </button>
        ))}
      </div>
      <div className="pane">
        {tab === 'alerts' && <AlertsPane alerts={alerts} setAlerts={setAlerts} sos={sos} setSos={setSos} places={places} />}
        {tab === 'places' && <PlacesPane places={places} setPlaces={setPlaces} />}
        {tab === 'transport' && <TransportPane />}
        {tab === 'message' && <MessagePane />}
        {tab === 'reports' && <ReportsPane places={places} />}
      </div>
    </section>
  )
}

export const OpsPanel = memo(OpsPanelImpl) // panoul nu se redesenează la ceasul de 1 s din App

// ---------- alerte, cu SOS deasupra, în roșu ----------
function AlertsPane({ alerts, setAlerts, sos, setSos, places }: {
  alerts: Alert[]; setAlerts: (f: (l: Alert[]) => Alert[]) => void; sos: Sos[]; setSos: (f: (l: Sos[]) => Sos[]) => void; places: Place[]
}) {
  const seen = useRef<Set<string> | null>(null)
  const [flash, setFlash] = useState<string | null>(null)
  useEffect(() => {
    if (seen.current) { const fresh = alerts.find(a => !seen.current!.has(a.id)); if (fresh) { setFlash(fresh.id); setTimeout(() => setFlash(null), 1000) } }
    if (alerts.length || !db) seen.current = new Set(alerts.map(a => a.id))
  }, [alerts])
  const name = (id: string) => places.find(p => p.id === id)?.name ?? id
  const openSos = sos.filter(s => s.status === 'open').sort((a, b) => b.created_at.localeCompare(a.created_at))
  const list = alerts.filter(a => a.status !== 'closed').sort((a, b) => b.created_at.localeCompare(a.created_at))
  const sosLabel = { medical: 'Urgență medicală', lost: 'Om pierdut', other: 'Cerere de ajutor' } as const

  const closeSos = async (s: Sos) => { setSos(l => l.map(x => (x.id === s.id ? { ...x, status: 'closed' } : x))); if (db) await db.from('sos').update({ status: 'closed' }).eq('id', s.id) }
  const sendTeam = async (a: Alert) => { setAlerts(l => l.map(x => (x.id === a.id ? { ...x, status: 'team_sent' } : x))); if (db) await db.from('alerts').update({ status: 'team_sent' }).eq('id', a.id) }

  const pending = usePending()
  if (!openSos.length && !list.length && !pending.length) return <p className="empty">Nicio problemă deschisă. Alertele apar aici singure când o coadă trece de 15 minute sau când oamenii raportează ceva.</p>
  return (
    <>
      {openSos.map(s => (
        <div key={s.id} className="sos">
          <div style={{ flex: 1 }}><b>{sosLabel[s.kind]}</b> la {clock(s.created_at)}{s.lat != null && <> · {s.lat.toFixed(5)}, {s.lng?.toFixed(5)}</>}</div>
          <button className="btn" onClick={() => closeSos(s)}>Rezolvat</button>
        </div>
      ))}
      <div style={{ marginTop: openSos.length ? 8 : 0 }}>
        {list.map(a => (
          <div key={a.id} className={`row alert-row ${flash === a.id ? 'flash' : ''}`}>
            <div className="grow">
              <div className="name">{a.title}{a.count > 1 && <span className="sub"> · de {a.count} ori</span>}</div>
              <div className="sub">{name(a.place_id)} · {a.detail ?? ''} · {clock(a.created_at)}</div>
            </div>
            {a.status === 'open'
              ? <button className="btn" onClick={() => sendTeam(a)}>Trimite echipă</button>
              : <span className="sub">Echipă trimisă</span>}
          </div>
        ))}
      </div>
      {pending.length > 0 && (
        <div className="pending">
          <div className="sub pending-h">În verificare · devin alertă când le confirmă 5 oameni diferiți în 10 minute</div>
          {pending.map(g => (
            <div key={g.key} className="row">
              <div className="grow">
                <div className="name">{REPORT_KINDS.find(k => k.id === g.kind)?.label ?? g.kind} la {name(g.place_id)}</div>
                {g.texts.map((t, i) => <div key={i} className="quote">„{t}”</div>)}
                <div className="sub">{g.people} {g.people === 1 ? 'om' : 'oameni'} din 5{g.spam > 0 ? ` · ${g.spam} raportări repetate ignorate` : ''}</div>
              </div>
              <div className="meter" aria-hidden="true"><i style={{ width: `${Math.min(100, (g.people / 5) * 100)}%` }} /></div>
            </div>
          ))}
        </div>
      )}
    </>
  )
}

/** Raportările care nu sunt încă alertă, grupate pe loc + problemă: câți oameni DIFERIȚI, în ultimele 10 min de festival. */
type Pending = { key: string; place_id: string; kind: ReportKind; people: number; spam: number; texts: string[] }
function usePending(): Pending[] {
  const [list, setList] = useState<Pending[]>([])
  useEffect(() => {
    if (!db) return
    let stop = false
    const load = async () => {
      const st = await db!.from('sim_state').select('sim_time').eq('id', 1).maybeSingle()
      const now = st.data?.sim_time ? new Date(st.data.sim_time).getTime() : Date.now()
      const { data } = await db!.from('reports').select('user_id,place_id,kind,text,created_at').is('alert_id', null).gte('created_at', new Date(now - 10 * 60_000).toISOString()).limit(500)
      const g = new Map<string, { place_id: string; kind: ReportKind; users: Set<string>; n: number; texts: string[] }>()
      for (const r of (data ?? []) as { user_id: string | null; place_id: string; kind: ReportKind; text: string | null }[]) {
        const k = `${r.place_id}|${r.kind}`
        const e = g.get(k) ?? { place_id: r.place_id, kind: r.kind, users: new Set<string>(), n: 0, texts: [] as string[] }
        if (r.kind === 'other' && r.text && !e.texts.includes(r.text)) e.texts.push(r.text)
        e.users.add(r.user_id ?? `anon-${e.n}`); e.n++; g.set(k, e)
      }
      if (!stop) setList([...g.entries()].map(([key, e]) => ({ key, place_id: e.place_id, kind: e.kind, people: e.users.size, spam: e.n - e.users.size, texts: e.texts })).sort((a, b) => b.people - a.people).slice(0, 6))
    }
    load(); const t = setInterval(load, 5000)
    return () => { stop = true; clearInterval(t) }
  }, [])
  return list
}

// ---------- locuri: coada acum, deschis/închis, case (panoul scrie doar open și servers) ----------
function PlacesPane({ places, setPlaces }: { places: Place[]; setPlaces: (f: (l: Place[]) => Place[]) => void }) {
  const [queues] = useLive<Queue>('queues', [], 'place_id')
  const [[sim]] = useLive<SimState>('sim_state', [], 'id')
  // CONTRACT §14, după ceasul real: cameră < 30 s, altfel simulator < max(120 s, 2,5 × 60 / speed s), altfel coadă necunoscută. Recitim la 5 s ca rândurile să îmbătrânească singure.
  const [now, setNow] = useState(Date.now())
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 5000); return () => clearInterval(t) }, [])
  const simFresh = simIsFresh(lastSimWrite(queues, null), now, sim?.speed || 60)
  const est = new Map(queues.map(q => {
    // camera expirată nu e cifra simulatorului: rămâne necunoscută până o rescrie simulatorul cu source = 'sim'
    const src = q.source === 'camera' ? (cameraIsFresh(q, now) ? 'camera' : null) : simFresh ? 'sim' : null
    return [q.place_id, src && { w: q.wait_min, src }]
  }))
  const list = places.filter(p => SERVICE.includes(p.type)).sort(byId)
  const patch = async (p: Place, ch: Partial<Pick<Place, 'open' | 'servers'>>) => {
    setPlaces(l => l.map(x => (x.id === p.id ? { ...x, ...ch } : x)))
    if (db) await db.from('places').update(ch).eq('id', p.id)
  }
  if (!list.length) return <p className="empty">Nu sunt locuri în bază. Rulează seed-ul din sim/.</p>
  return (
    <>
      {list.map(p => {
        const e = est.get(p.id)
        return (
          <div key={p.id} className={`row ${p.open ? '' : 'closed'}`}>
            <div className="grow name">{p.name}</div>
            <span className="queue">{!p.open ? <span className="sub">închis</span> : e ? <><i style={{ background: qColor(e.w) }} />{Math.round(e.w)} min{e.src === 'camera' && <span className="sub"> · cameră</span>}</> : <span className="sub" title="Nicio cifră de încredere: simulatorul nu a scris în ultimele minute și nu e o citire de cameră proaspătă">? coadă necunoscută</span>}</span>
            <div className="stepper" aria-label={`Case la ${p.name}`}>
              <button onClick={() => patch(p, { servers: Math.max(1, p.servers - 1) })} aria-label="O casă mai puțin">−</button>
              <span>{p.servers} {p.servers === 1 ? 'casă' : 'case'}</span>
              <button onClick={() => patch(p, { servers: p.servers + 1 })} aria-label="O casă în plus">+</button>
            </div>
            <div className="seg danger" style={{ height: 40 }}>
              <button aria-pressed={p.open} onClick={() => !p.open && patch(p, { open: true })} className={p.open ? 'lit' : undefined}>Deschis</button>
              <button aria-pressed={!p.open} onClick={() => p.open && patch(p, { open: false })}>Închis</button>
            </div>
          </div>
        )
      })}
    </>
  )
}

// ---------- transport: câți vor să plece față de locuri, pe sfert de oră ----------
function TransportPane() {
  const [rows] = useLive<Transport>('transport', MOCK_TRANSPORT)
  const slots = new Map<string, { t: string; plecari: number; locuri: number }>()
  // noaptea simulată se termină la 07:00; plecările de după (transport v2 merge până la 12:00) nu au pe nimeni
  // Date.parse, nu text: baza dă orele în UTC (+00:00), fișierul în +03:00
  for (const r of rows.filter(r => Date.parse(r.departs_at) < Date.parse('2027-07-11T07:00:00+03:00')).sort((a, b) => Date.parse(a.departs_at) - Date.parse(b.departs_at))) {
    const d = new Date(r.departs_at)
    d.setMinutes(Math.floor(d.getMinutes() / 15) * 15, 0, 0)
    const k = d.toISOString()
    const s = slots.get(k) ?? { t: clock(k), plecari: 0, locuri: 0 }
    s.plecari += r.expected_load; s.locuri += r.capacity
    slots.set(k, s)
  }
  const data = [...slots.values()]
  const short = data.filter(d => d.plecari > d.locuri)
  if (!data.length) return <p className="empty">Nu sunt plecări în bază. Rulează seed-ul din sim/.</p>
  return (
    <>
      <p className="hint" style={{ marginTop: 0 }}>
        {short.length ? <>Nu ajung locurile la {short.map(s => s.t).join(', ')}.</> : 'Locurile ajung la toate plecările.'}
        {' '}Gri = locuri, verde = câți vor să plece, roșu = mai mulți decât locurile.
      </p>
      <div style={{ height: 200 }}>
        <ResponsiveContainer>
          <BarChart data={data} barGap={-14}>
            <XAxis dataKey="t" stroke="rgba(246,247,244,0.64)" tick={{ fontSize: 11 }} interval={1} tickLine={false} />
            <YAxis stroke="rgba(246,247,244,0.64)" tick={{ fontSize: 11 }} width={40} tickLine={false} axisLine={false} />
            <Tooltip cursor={{ fill: '#161816' }} contentStyle={{ background: '#0B0C0B', border: '1px solid rgba(255,255,255,0.12)', borderRadius: 14 }} />
            <Bar dataKey="locuri" name="locuri" fill="rgba(255,255,255,0.12)" barSize={14} radius={[4, 4, 0, 0]} />
            <Bar dataKey="plecari" name="vor să plece" barSize={14} radius={[4, 4, 0, 0]}>
              {data.map((d, i) => <Cell key={i} fill={d.plecari > d.locuri ? '#FF7A6E' : '#00E05A'} />)}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>
    </>
  )
}

// ---------- mesaj pe zonă (scrie în messages) ----------
function MessagePane() {
  const [zone, setZone] = useState<Zone | null>(null)
  const [kind, setKind] = useState<Message['kind']>('info')
  const [title, setTitle] = useState('')
  const [body, setBody] = useState('')
  const [state, setState] = useState<{ ok?: string; err?: string; busy?: boolean }>({})
  const send = async () => {
    const row = { zone, title: title.trim(), body: body.trim() || null, kind }
    setState({ busy: true })
    if (db) { const r = await db.from('messages').insert(row); if (r.error) { setState({ err: `Mesajul nu a plecat: ${r.error.message}` }); return } }
    setState({ ok: `Trimis către ${ZONES.find(z => z.id === zone)?.label.toLowerCase()}: „${row.title}”` }); setTitle(''); setBody('')
  }
  return (
    <div className="form">
      <div className="chips">
        {ZONES.map(z => <button key={z.label} className={`btn ${zone === z.id ? 'primary' : ''}`} onClick={() => setZone(z.id)}>{z.label}</button>)}
      </div>
      <div className="seg" style={{ width: 'fit-content' }}>
        {(['info', 'offer', 'warning'] as const).map(k => <button key={k} aria-pressed={kind === k} onClick={() => setKind(k)}>{{ info: 'Info', offer: 'Ofertă', warning: 'Avertizare' }[k]}</button>)}
      </div>
      <input className="field" placeholder="Titlu, de exemplu: Apă gratuită la Bar 3" value={title} onChange={e => setTitle(e.target.value)} />
      <textarea className="field" placeholder="Detalii (opțional)" value={body} onChange={e => setBody(e.target.value)} rows={2} />
      <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
        <button className="btn primary" onClick={send} disabled={!title.trim() || state.busy}>{state.busy ? 'Se trimite…' : 'Trimite mesajul'}</button>
        {state.ok && <span className="hint" style={{ margin: 0 }}>{state.ok}</span>}
        {state.err && <span className="error" style={{ margin: 0 }}>{state.err}</span>}
      </div>
    </div>
  )
}

// ---------- raportări simulate: 40 de apeluri /api/report ----------
function ReportsPane({ places }: { places: Place[] }) {
  const choices = places.filter(p => SERVICE.includes(p.type)).sort(byId)
  const [placeId, setPlaceId] = useState('')
  const [kind, setKind] = useState<ReportKind>('long_queue')
  const [state, setState] = useState<{ msg?: string; err?: boolean; busy?: boolean }>({})
  const pid = placeId || choices[0]?.id || ''
  const go = async () => {
    if (!db) { setState({ msg: 'Mod demo: fără bază nu se trimite nimic.' }); return }
    setState({ busy: true })
    let ok = 0
    const one = async () => {
      const r = await fetch(`${API_URL}/api/report`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ user_id: crypto.randomUUID(), place_id: pid, kind }) }).catch(() => null)
      if (r?.ok) ok++
    }
    // prima raportare singură, ca alerta să existe deja când vin celelalte 39 (altfel apar alerte dublate)
    await one()
    await Promise.all(Array.from({ length: 39 }, one))
    setState(ok ? { msg: `${ok} din 40 de raportări au ajuns. Alerta grupată apare în Alerte.` } : { msg: `Nicio raportare nu a ajuns: API-ul nu răspunde la ${API_URL}/api/report.`, err: true })
  }
  return (
    <div className="form">
      <p className="hint" style={{ marginTop: 0 }}>Trimite 40 de raportări de la oameni diferiți pentru același loc, ca să vezi cum se grupează într-o singură alertă.</p>
      <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
        <select className="field" value={pid} onChange={e => setPlaceId(e.target.value)} aria-label="Locul">
          {choices.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
        </select>
        <select className="field" value={kind} onChange={e => setKind(e.target.value as ReportKind)} aria-label="Problema">
          {REPORT_KINDS.map(k => <option key={k.id} value={k.id}>{k.label}</option>)}
        </select>
        <button className="btn primary" onClick={go} disabled={!pid || state.busy}>{state.busy ? 'Se trimit…' : 'Trimite 40 de raportări'}</button>
      </div>
      {state.msg && <p className={state.err ? 'error' : 'hint'}>{state.msg}</p>}
    </div>
  )
}

export const usePlaces = () => useLive<Place>('places', MOCK_PLACES)
