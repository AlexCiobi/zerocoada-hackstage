// Singurul loc din api/ care știe de unde vine calculul: engine/ al lui Andrei (Dijkstra pe alei).
// fastest de aici adaugă regula cozilor (CONTRACT §14): sursa cozii pe fiecare variantă, coada necunoscută scoasă din total.
import { fastest as engineFastest, route, walkMin } from '../../engine'
import { annotate } from './cozi'
import type { Cerere, Optiune, Stare } from '../../shared/types'

export { route, walkMin }

export function fastest(c: Cerere, s: Stare): Optiune[] {
  const opts = engineFastest(c, s)
  return s.queue_src ? annotate(opts, s.queue_src) : opts
}
