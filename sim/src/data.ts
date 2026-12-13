// Citește datele din shared/data/. places.geojson e al lui Andrei; până îl urcă, folosim sim/mock/.
import { readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import type { Lineup, MenuItem, Place, Transport } from '../../shared/types'
import type { WorldData } from './world'

const here = dirname(fileURLToPath(import.meta.url))
const DATA = resolve(here, '../../shared/data')
const read = (p: string) => JSON.parse(readFileSync(p, 'utf8'))
const items = <T>(f: string): T[] => { const j = read(resolve(DATA, f)); return Array.isArray(j) ? j : j.items }

export function loadPlaces(): Place[] {
  const gj = read(resolve(DATA, 'places.geojson'))
  const places = gj.features.map((f: any) => ({
    id: f.properties.id, type: f.properties.type, name: f.properties.name, zone: f.properties.zone,
    lng: f.geometry.coordinates[0], lat: f.geometry.coordinates[1],
    servers: f.properties.servers ?? 0, service_sec: f.properties.service_sec ?? 0,
    covered: !!f.properties.covered, open: true,
  }))
  return places
}

export function loadData(): WorldData {
  return {
    places: loadPlaces(),
    menu_items: items<MenuItem>('menu.json'),
    lineup: items<Lineup>('lineup.json'),
    transport: items<Transport>('transport.json'),
  }
}
