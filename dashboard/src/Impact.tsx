// Dovada de impact. Graficul predefinit vine din public/impact.json (sim: npm run impact, aceeași configurație ca testul).
// Butonul cere simulatorului o rulare acum, cu aceleași minute și sămânța SEEDS[0]; o arătăm separat și o comparăm cu cea predefinită.
import { useEffect, useState } from 'react'
import { Area, ComposedChart, Line, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { clock, db, requestRun, type CompareResult } from './lib'

type Impact = {
  simulated: true; generated_by: string; metric: string; minutes: number; every: number
  seeds: number[]; adoptions: number[]; t: string[]
  no_app: Record<string, number[]>; app: Record<string, number[]>
}
type Run = { result: CompareResult; at: number; adoption: number }

const mean = (a: number[]) => a.reduce((s, x) => s + x, 0) / a.length
const pct = (x: number) => `${Math.round(x * 100)}%`
const span = (xs: number[]) => [Math.min(...xs), Math.max(...xs)] as const
const AXIS = 'rgba(246,247,244,0.64)'

export function ImpactCard({ noSim }: { noSim: string }) {
  const [imp, setImp] = useState<Impact | null>(null)
  const [loadErr, setLoadErr] = useState('')
  const [adoption, setAdoption] = useState(0.5)
  const [run, setRun] = useState<Run | null>(null)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const [view, setView] = useState<'chart' | 'table'>('chart')

  useEffect(() => {
    fetch(`${import.meta.env.BASE_URL}impact.json`).then(r => r.ok ? r.json() : Promise.reject(new Error(`impact.json ${r.status}`)))
      .then((j: Impact) => { setImp(j); setAdoption(j.adoptions[Math.floor(j.adoptions.length / 2)]) })
      .catch(e => setLoadErr(`Lipsește graficul predefinit (${e.message}). În folderul sim: npm run impact.`))
  }, [])

  if (!imp) return (
    <section className="card"><div className="head"><h2 className="title">Fără vs cu aplicația</h2></div>
      {loadErr ? <p className="error">{loadErr}</p> : <p className="hint">Se încarcă…</p>}</section>
  )

  const seed0 = imp.seeds[0]
  const appOf = (a: number, s: number) => imp.app[`${a}|${s}`]
  // câștigul pe toată noaptea: cu cât scade coada medie față de aceeași noapte fără aplicație
  const gain = (a: number, s: number) => 1 - mean(appOf(a, s)) / mean(imp.no_app[s])
  const gains = imp.adoptions.map(a => ({ a, per: imp.seeds.map(s => gain(a, s)) }))
  const low = gains.reduce((m, g) => (mean(g.per) < mean(m.per) ? g : m))

  const runMatches = run && run.adoption === adoption && run.result.app.length === imp.t.length &&
    run.result.app.every((p, i) => p.avg_wait === appOf(adoption, seed0)[i]) && run.result.no_app.every((p, i) => p.avg_wait === imp.no_app[seed0][i])
  const showRun = run && run.adoption === adoption

  const data = imp.t.map((t, i) => {
    const n = imp.seeds.map(s => imp.no_app[s][i]), c = imp.seeds.map(s => appOf(adoption, s)[i])
    return {
      t: clock(t), noBand: span(n), appBand: span(c), noMean: +mean(n).toFixed(1), appMean: +mean(c).toFixed(1),
      ...(showRun ? { runNo: run.result.no_app[i]?.avg_wait, runApp: run.result.app[i]?.avg_wait } : {}),
    }
  })

  const doRun = async () => {
    setBusy(true); setErr('')
    try {
      const result = await requestRun<CompareResult>({ kind: 'compare', scenario: 'none', minutes: imp.minutes, params: { adoption } }, 90000)
      setRun({ result, at: Date.now(), adoption })
    } catch (e: any) { setErr(e.message === 'simulatorul nu a răspuns' ? noSim : e.message) }
    setBusy(false)
  }

  const hours = `${clock(imp.t[0])}–${clock(imp.t[imp.t.length - 1])}`
  return (
    <section className="card impact">
      <div className="head">
        <h2 className="title">Fără vs cu aplicația</h2>
        {db && <button className={`btn ${busy ? 'loading' : ''}`} onClick={doRun} disabled={busy}>{busy ? 'Se calculează…' : 'Rulează acum'}</button>}
      </div>
      <div className="impact-meta">
        <span className="tag sim">SIMULAT</span>
        <span>{imp.minutes / 60} ore ({hours}) · {imp.seeds.length} semințe · adopție {pct(adoption)}</span>
      </div>
      <div style={{ display: 'flex', gap: 8 }}><div className="seg" role="group" aria-label="Rata de adopție">
        {imp.adoptions.map(a => (
          <button key={a} aria-pressed={a === adoption} onClick={() => setAdoption(a)}>
            {pct(a)} {a === low.a && <small>beneficiu mic</small>}
          </button>
        ))}
        </div><button className="btn" style={{ marginLeft: 'auto' }} onClick={() => setView(v => (v === 'chart' ? 'table' : 'chart'))}>{view === 'chart' ? 'Tabel' : 'Grafic'}</button>
      </div>

      {view === 'chart' ? (
        <div style={{ height: 190, marginTop: 8 }} aria-label={`Coada medie în minute, ${hours}, fără și cu aplicația la adopție ${pct(adoption)}`}>
          <ResponsiveContainer>
            <ComposedChart data={data} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
              <XAxis dataKey="t" stroke={AXIS} tick={{ fontSize: 11 }} interval={17} tickLine={false} />
              <YAxis stroke={AXIS} tick={{ fontSize: 11 }} width={28} tickLine={false} axisLine={false} />
              <Tooltip contentStyle={{ background: '#0B0C0B', border: '1px solid rgba(255,255,255,0.12)', borderRadius: 14 }}
                formatter={(v: any, name: any) => [Array.isArray(v) ? `${v[0]}–${v[1]} min` : `${v} min`, name]} />
              <Area dataKey="noBand" name="fără, interval semințe" stroke="none" fill="rgba(246,247,244,0.14)" isAnimationActive={false} />
              <Area dataKey="appBand" name="cu, interval semințe" stroke="none" fill="rgba(0,224,90,0.22)" isAnimationActive={false} />
              <Line dataKey="noMean" name="fără aplicație (medie)" stroke={AXIS} strokeWidth={2} strokeDasharray="4 4" dot={false} isAnimationActive={false} />
              <Line dataKey="appMean" name={`cu aplicația ${pct(adoption)} (medie)`} stroke="#00E05A" strokeWidth={2} dot={false} isAnimationActive={false} />
              {showRun && <Line dataKey="runApp" name="rularea de acum, cu" stroke="#3DA9FF" strokeWidth={2} dot={false} isAnimationActive={false} />}
              {showRun && <Line dataKey="runNo" name="rularea de acum, fără" stroke="#3DA9FF" strokeWidth={2} strokeDasharray="2 3" dot={false} isAnimationActive={false} />}
            </ComposedChart>
          </ResponsiveContainer>
        </div>
      ) : (
        <table className="impact-table">
          <thead><tr><th>Adopție</th>{imp.seeds.map(s => <th key={s}>sămânța {s}</th>)}<th>interval</th></tr></thead>
          <tbody>{gains.map(g => (
            <tr key={g.a} className={g.a === adoption ? 'on' : ''}>
              <td>{pct(g.a)}</td>{g.per.map((x, i) => <td key={i}>−{pct(x)}</td>)}<td>−{pct(Math.min(...g.per))} … −{pct(Math.max(...g.per))}</td>
            </tr>
          ))}</tbody>
        </table>
      )}

      <div className="legend">
        <span><i className="sw dash" />fără aplicație</span>
        <span><i className="sw green" />cu aplicația {pct(adoption)}</span>
        <span><i className="sw band" />interval pe {imp.seeds.length} semințe</span>
        {showRun && <span><i className="sw blue" />rularea de acum</span>}
      </div>
      <p className="hint">
        Coada medie scade cu {gains.map(g => `${pct(Math.min(...g.per))}–${pct(Math.max(...g.per))} la ${pct(g.a)}`).join(', ')}.
        {' '}La {pct(low.a)} adopție beneficiul e mic.
      </p>
      <p className="hint small">{imp.metric}</p>
      <p className="hint small">
        {showRun
          ? <>Rezultatul unei rulări, cerută la {new Date(run.at).toLocaleTimeString('ro-RO')} (sămânța {seed0}): {runMatches ? 'identic cu graficul predefinit.' : 'diferă de graficul predefinit (simulatorul pornit nu are ultima versiune sau datele s-au schimbat).'}</>
          : <>Grafic predefinit, calculat dinainte cu „{imp.generated_by}”. „Rulează acum” cere aceeași configurație simulatorului.</>}
      </p>
      {err && <p className="error">{err}</p>}
    </section>
  )
}
