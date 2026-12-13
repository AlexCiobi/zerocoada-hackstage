// Valori din contract pe care le folosește simulatorul. Din shared/ se importă doar tipuri,
// așa că valorile sunt copiate aici (aceleași ca în shared/types.ts).
import type { PlaceType } from '../../shared/types'

export const QUEUE_TYPES: readonly PlaceType[] = ['bar', 'food', 'wc', 'water', 'topup', 'gate']
// porțile se deschid la 16:00; primul minut al simulării. Concertele mari încep la 20:00 (minutul 240).
export const FESTIVAL_START = new Date('2027-07-10T16:00:00+03:00')
export const EVENING = 240
export const minuteToIso = (t: number) => new Date(FESTIVAL_START.getTime() + t * 60_000).toISOString()
export const isoToMinute = (iso: string) => Math.round((new Date(iso).getTime() - FESTIVAL_START.getTime()) / 60_000)
