// Banda nopții: 20:00 → 07:00, concertele pe scene, plecările și „acum”.
import { memo, useEffect, useState } from 'react'
import type { Lineup } from '../../shared/types'
import { clock, db, type Transport } from './lib'

const START = Date.parse('2027-07-10T20:00:00+03:00')
const END = Date.parse('2027-07-11T07:00:00+03:00')
const pct = (iso: string) => Math.min(100, Math.max(0, ((Date.parse(iso) - START) / (END - START)) * 100))
const HOURS = [20, 22, 0, 2, 4, 6].map((h, i) => ({ h, at: ((i * 2) / 11) * 100 }))
const STAGES: [string, string][] = [['stage-main', 'Scena mare'], ['stage-2', 'Scena 2'], ['stage-3', 'Scena Plajă']]

const MOCK_LINEUP: Lineup[] = [
  { id: 'm1', stage_id: 'stage-main', artist: 'Deschidere', starts_at: '2027-07-10T20:30:00+03:00', ends_at: '2027-07-10T21:30:00+03:00' },
  { id: 'm2', stage_id: 'stage-main', artist: 'Cap de afiș', starts_at: '2027-07-11T01:00:00+03:00', ends_at: '2027-07-11T02:30:00+03:00' },
  { id: 'm3', stage_id: 'stage-2', artist: 'Set DJ', starts_at: '2027-07-10T22:00:00+03:00', ends_at: '2027-07-11T00:00:00+03:00' },
]

function NightBandImpl({ now, transport }: { now?: string; transport: Transport[] }) {
  const [lineup, setLineup] = useState<Lineup[]>(db ? [] : MOCK_LINEUP)
  useEffect(() => { db?.from('lineup').select('*').then(r => r.data && setLineup(r.data as Lineup[])) }, [])
  const stages = STAGES.map(([id, name]) => [id, name, lineup.filter(l => l.stage_id === id)] as const)
  const other = lineup.filter(l => !STAGES.some(([id]) => id === l.stage_id))
  if (other.length) stages[stages.length - 1] = [stages[1][0], stages[1][1], [...stages[1][2], ...other]]
  const playing = now ? lineup.find(l => l.starts_at <= now && now < l.ends_at) : undefined

  return (
    <div className="night" aria-label="Noaptea, de la 20:00 la 07:00">
      <div className="night-rows">
        {stages.map(([id, name, sets]) => (
          <div className="lane" key={id}>
            <span className="lane-name">{name}</span>
            <div className="track">
              {sets.map(s => (
                <div key={s.id} className={`set ${s === playing ? 'live' : ''}`} style={{ left: `${pct(s.starts_at)}%`, width: `${pct(s.ends_at) - pct(s.starts_at)}%` }} title={`${s.artist}, ${clock(s.starts_at)}–${clock(s.ends_at)}`}>
                  {/* un set tăiat de marginea benzii (început înainte de 20:00) nu are loc de nume: altfel rămâne o literă orfană */}
                  {pct(s.ends_at) - pct(s.starts_at) >= 4 ? <span>{s.artist}</span> : null}
                </div>
              ))}
            </div>
          </div>
        ))}
        <div className="lane">
          <span className="lane-name">Plecări</span>
          <div className="track deps">
            {/* transport v2 are ~150 plecări (până la 12:00): doar cele din noapte pe care le ia cineva */}
            {transport.filter(t => t.expected_load > 0 && Date.parse(t.departs_at) < END).map(t => (
              <i key={t.id} className={t.expected_load > t.capacity ? 'full' : ''} style={{ left: `${pct(t.departs_at)}%` }} title={`${clock(t.departs_at)} ${t.destination}: ${t.expected_load}/${t.capacity}`} />
            ))}
          </div>
        </div>
        <div className="axis">
          {HOURS.map(x => <span key={x.h} style={{ left: `${x.at}%` }}>{String(x.h).padStart(2, '0')}</span>)}
          {now && <div className="now" style={{ left: `${pct(now)}%` }} />}
        </div>
      </div>
      <p className="night-cap">{playing ? <>Acum cântă <b>{playing.artist}</b></> : 'Între concerte'}</p>
    </div>
  )
}

export const NightBand = memo(NightBandImpl)
