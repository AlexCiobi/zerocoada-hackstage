// npm run seed: golește tabelele și încarcă datele demo.
import { db, must } from './db'
import { loadData, loadPlaces } from './data'

const EMPTY: [string, string][] = [
  ['queues', 'place_id'], ['crowd', 'cell_id'], ['reservations', 'id'], ['orders', 'id'], ['transport_bookings', 'id'],
  ['reports', 'id'], ['alerts', 'id'], ['messages', 'id'], ['sos', 'id'], ['sim_runs', 'id'], ['users', 'id'],
  ['menu_items', 'id'], ['lineup', 'id'], ['transport', 'id'], ['places', 'id'], ['sim_state', 'id'],
]

async function main() {
  // filtru care prinde toate rândurile (supabase-js nu șterge fără filtru)
  for (const [t, col] of EMPTY) await must(db.from(t).delete().not(col, 'is', null), `golesc ${t}`)

  const places = loadPlaces()
  const d = loadData()
  await must(db.from('places').insert(places), 'places')
  await must(db.from('menu_items').insert(d.menu_items), 'menu_items')
  await must(db.from('lineup').insert(d.lineup), 'lineup')
  await must(db.from('transport').insert(d.transport), 'transport')
  await must(db.from('sim_state').insert({
    id: 1, running: false, mode: 'no_app', adoption: 0.7, speed: 60, scenario: 'none', reset_requested: false,
    sim_time: '2027-07-10T16:00:00+03:00', avg_wait_min: 0, redirected: 0, leaving_30: 0,
  }), 'sim_state')
  console.log(`gata: ${places.length} locuri, ${d.menu_items.length} produse, ${d.lineup.length} concerte, ${d.transport.length} plecări`)
}
main().catch(e => { console.error(e.message); process.exit(1) })
