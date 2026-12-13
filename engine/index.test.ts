// Rulează: npx tsx --test engine/
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fastest, walkMin, route, meetSpot } from './index'
import type { Place, MenuItem, Queue, Stare, Cerere } from '../shared/types'

const geo = JSON.parse(readFileSync(new URL('../shared/data/places.geojson', import.meta.url), 'utf8'))
const places: Place[] = geo.features.map((f: any) => ({ ...f.properties, lng: f.geometry.coordinates[0], lat: f.geometry.coordinates[1], open: true }))
const at = (id: string) => places.find(p => p.id === id)!
const gate = at('gate-a')
const NOW = '2027-07-10T22:00:00+03:00'
const bars = places.filter(p => p.type === 'bar').sort((a, b) => walkMin(gate, a) - walkMin(gate, b))
const near = bars[0], far = bars[1]
const cola = (p: Place, price = 10, extra: Partial<MenuItem> = {}): MenuItem => ({ id: p.id + '-cola', place_id: p.id, product: 'cola', name: 'Cola', category: 'drink', price_lei: price, prep_sec: 30, vegan: true, in_stock: true, ...extra })
const q = (p: Place, people: number): Queue => ({ place_id: p.id, people, wait_min: 0, wait_min_15: 0, trend: 'flat', updated_at: NOW })
const ask = (c: Partial<Cerere>, s: Partial<Stare>) => fastest({ position: gate, now: NOW, ...c }, { places, menu_items: [], queues: [], reservations: [], ...s })

test('toate locurile sunt legate de alei (drum pe alei, nu linie dreaptă)', () => {
  for (const p of places) {
    const r = route(gate, p)
    assert.ok(r.length > 2 || p.id === 'gate-a', p.id + ' nu e legat')
    assert.ok(isFinite(walkMin(gate, p)))
  }
})

test('barul apropiat cu coadă mare pierde în fața barului depărtat cu coadă mică', () => {
  const o = ask({ products: ['cola'] }, { menu_items: [cola(near), cola(far)], queues: [q(near, 200), q(far, 0)] })
  assert.equal(o[0].place_id, far.id)
  assert.ok(o[0].total_min < o[1].total_min)
  assert.deepEqual(o[0].route[0], [gate.lng, gate.lat])
})

test('rezervările care ajung înaintea mea măresc coada', () => {
  const eta = new Date(Date.parse(NOW) + 1000).toISOString()
  const res = Array.from({ length: 10 }, (_, i) => ({ id: 'r' + i, user_id: 'u', place_id: near.id, eta, created_at: NOW }))
  const a = ask({ place_id: near.id }, {})[0], b = ask({ place_id: near.id }, { reservations: res })[0]
  assert.ok(b.queue_min > a.queue_min)
})

test('sare locurile închise și produsele terminate; place_id închis dă listă goală', () => {
  const closed = places.map(p => (p.id === near.id ? { ...p, open: false } : p))
  const o = fastest({ products: ['cola'], position: gate, now: NOW }, { places: closed, menu_items: [cola(near), cola(far, 10, { in_stock: false }), cola(bars[2])], queues: [], reservations: [] })
  assert.deepEqual(o.map(x => x.place_id), [bars[2].id])
  assert.deepEqual(fastest({ place_id: near.id, position: gate, now: NOW }, { places: closed, menu_items: [], queues: [], reservations: [] }), [])
})

test('category ia cel mai ieftin produs sub max_price; place_type fără preț și preparare', () => {
  const o = ask({ category: 'drink', max_price: 12 }, { menu_items: [cola(near, 15), { ...cola(near, 8), id: 'apa', product: 'apa', name: 'Apă' }, cola(far, 13)] })
  assert.equal(o.length, 1)
  assert.equal(o[0].label, 'Apă')
  const wc = ask({ place_type: 'wc' }, {})
  assert.equal(wc.length, 3)
  assert.ok(wc.every(x => x.price_lei === null && x.prep_min === 0 && x.label === 'Toaletă'))
  assert.ok(wc[0].total_min <= wc[1].total_min && wc[1].total_min <= wc[2].total_min)
})

test('locul de întâlnire: corect pentru amândoi, nu la unul din ei', () => {
  const a = gate, b = at('stage-2')
  const best = meetSpot([a, b], places)[0]
  assert.ok(best, 'niciun loc')
  assert.ok(best.max_min < walkMin(a, b), 'unul ar merge tot drumul')
  // singur: cel mai apropiat loc bun de întâlnire
  const solo = meetSpot([a], places)[0]
  const cand = places.filter(p => ['bar', 'food', 'water', 'topup', 'stage'].includes(p.type))
  assert.equal(solo.max_min, Math.min(...cand.map(p => walkMin(a, p))))
  assert.deepEqual(meetSpot([], places), [])
})
