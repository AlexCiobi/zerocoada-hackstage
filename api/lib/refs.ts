// „Și al doilea?”, „primul”, „du-mă acolo”: referințe la fișele arătate deja, rezolvate fără model.
// Funcții pure (doar tipuri importate): le probează eval/refs.test.mts.
import type { ChatMessage, Optiune } from '../../shared/types'

const norm = (t: string) => t.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9 -]/g, ' ').replace(/\s+/g, ' ').trim()

/** Ce poziție cere omul: 0, 1, 2, 'last', 'there' (= locul despre care tocmai am vorbit) sau null. */
export type Ref = number | 'last' | 'there'
export function refOf(text: string): Ref | null {
  const n = norm(text)
  if (!n || n.split(' ').length > 8) return null
  // cifre doar în forme clare („2”, „nr 2”, „varianta 2”, „al 2-lea”), ca „vreau 2 beri” să nu devină „a doua variantă”
  const digit = n.match(/^(?:si )?(?:nr |numarul |varianta |optiunea |locul )?([1-9])$|\b(?:nr|numarul|varianta|optiunea|locul) ([1-9])\b|\bal ([2-9])-?lea\b|\ba ([2-9])-?a\b/)
  if (digit) return Number(digit[1] ?? digit[2] ?? digit[3] ?? digit[4]) - 1
  if (/\b(primul|prima|primu|first)\b/.test(n)) return 0
  if (/\b(al doilea|a doua|doilea|celalalt|cealalta|second)\b/.test(n)) return 1
  if (/\b(al treilea|a treia|treilea|third)\b/.test(n)) return 2
  if (/\b(al patrulea|a patra|patrulea)\b/.test(n)) return 3
  if (/\b(ultimul|ultima|ultimu)\b/.test(n)) return 'last'
  if (/\b(acolo|acelasi loc|la el|la ea|locul ala|locul asta|varianta asta|aia|ala)\b/.test(n)) return 'there'
  return null
}

export type RefHit = { ok: true; ref: Ref; index: number; option: Optiune; total: number } | { ok: false; total: number }

const placesOf = (m: ChatMessage): Optiune[] =>
  m.role === 'assistant' && Array.isArray(m.cards) ? m.cards.flatMap((c) => (c?.type === 'place' && c.option?.place_id ? [c.option] : [])) : []

/**
 * Ultima fișă potrivită: pentru „primul / al doilea / ultimul” = ultimul răspuns cu o listă (cel puțin 2 locuri),
 * ca un răspuns de un singur loc (chiar cel dat la „al doilea”) să nu acopere lista inițială.
 * Pentru „acolo” = ultimul loc arătat. null = nu e o referință sau nu am ce fișe să folosesc.
 */
export function resolveRef(text: string, messages: ChatMessage[]): RefHit | null {
  const ref = refOf(text)
  if (ref == null) return null
  const before = messages[messages.length - 1]?.role === 'user' ? messages.slice(0, -1) : messages
  const lists = before.map(placesOf).filter((l) => l.length)
  if (!lists.length) return null
  const list = ref === 'there' ? lists[lists.length - 1] : ([...lists].reverse().find((l) => l.length >= 2) ?? lists[lists.length - 1])
  const index = ref === 'there' ? 0 : ref === 'last' ? list.length - 1 : ref
  if (index >= list.length) return { ok: false, total: list.length }
  return { ok: true, ref, index, option: list[index], total: list.length }
}

const ORD = ['Prima', 'A doua', 'A treia', 'A patra']
const r = (x: number) => Math.round(x)

/** Fraza de sub fișă, scrisă din cifrele ei. */
export function refReply(hit: Extract<RefHit, { ok: true }>, o: Optiune): string {
  const head = hit.ref === 'there' ? o.name : `${ORD[hit.index] ?? 'Varianta'} variantă: ${o.name}`
  const what = o.label && o.label !== o.name ? `, ${o.label}` : ''
  const queue = o.queue_src === 'none' ? 'coada nu e cunoscută acum' : `${r(o.queue_min)} coadă`
  const price = o.price_lei != null ? `, ${o.price_lei} lei` : ''
  return `${head}${what}. Ajungi în ~${r(o.total_min)} min (${r(o.walk_min)} drum, ${queue})${price}. Apasă „Du-mă acolo” și pornește traseul.`
}

export const refMiss = (total: number) =>
  `Ți-am arătat ${total === 1 ? 'o singură variantă' : `doar ${total} variante`}. Spune „primul”${total > 1 ? ` sau „al ${total === 2 ? 'doilea' : 'treilea'}”` : ''}, sau cere altceva.`
