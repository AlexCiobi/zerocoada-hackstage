// Chatul ZeroCoadă (Alexandru). Doar componente React Native de bază. Stil: docs/DESIGN.md.
// Radu îl pune în tabul Chat: <ChatScreen userId position apiUrl onShowOnMap />
import { useEffect, useRef, useState } from 'react'
import { ActivityIndicator, FlatList, KeyboardAvoidingView, Platform, Pressable, StyleSheet, Text, TextInput, View } from 'react-native'
import type { Card, ChatBasis, ChatMessage, ChatResponse, ChatScreenProps, Optiune } from '../../../shared/types'
import { LIT, LitFill } from '@/components/v4/Lit'
import { formatTime } from '@/lib/clock'
import { Appear } from '@/lib/motion'
import { colors as C, fonts } from '@/theme'

// Culorile și literele vin din theme.ts: când tema aplicației se schimbă, chatul o urmează.
const F = { display: fonts.title, body: fonts.body, bold: fonts.bodyBold }
/** Ce scriem cât așteptăm modelul (Qwen pe PC răspunde în ~10 s). */
const THINKING = ['Mă uit la cozi…', 'Calculez drumul…', 'Compar locurile…', 'Aproape gata…']
// Chatul e pentru ce cere gândire (plan, prieteni, buget); nevoile simple le rezolvă bara de pe Acum.
const SUGGESTIONS = ['Fă-mi un plan pentru diseară', 'Unde ne vedem cu prietenii?', 'Vreau ceva rece sub 15 lei', 'Cum ajung acasă după ultimul concert?']
const CHIPS = ['Plan pentru diseară', 'Mai ieftin', 'Cu prietenii', 'Acasă după concert']
const CHIP_Q: Record<string, string> = { 'Plan pentru diseară': 'fa-mi un plan pentru diseara', 'Mai ieftin': 'ceva mai ieftin', 'Cu prietenii': 'unde ne vedem cu prietenii', 'Acasă după concert': 'cum ajung acasa dupa ultimul concert' }
/** Cât așteptăm serverul. Serverul renunță la model după 20 s și răspunde din rezervă, deci 30 s acoperă și drumul. */
const TIMEOUT_MS = 30_000
/** Pe ce se sprijină cifrele, afișat distinct: din date (măsurat / fix), din simulare (estimare), de rezervă (fără calcul). */
const BASIS: Record<ChatBasis, { label: string; color: string }> = {
  date: { label: 'Din date', color: C.ok },
  simulare: { label: 'Din simulare · estimare', color: C.mid },
  rezerva: { label: 'Răspuns de rezervă · fără AI', color: C.bad },
}

type Item = ChatMessage & { id: string; cards?: Card[]; source?: string; basis?: ChatBasis; retry?: string }

const waitColor = (m: number) => (m < 5 ? C.ok : m <= 12 ? C.mid : C.bad)
const r = (n: number) => Math.round(n)

export default function ChatScreen({ userId, position, apiUrl, onShowOnMap, initialMessages }: ChatScreenProps & { initialMessages?: (ChatMessage & { cards?: Card[] })[] }) {
  // conversația adusă de pe Acum; o întrebare rămasă fără răspuns (ultima, a omului) o trimitem imediat
  const seed = initialMessages ?? []
  const pending = seed[seed.length - 1]?.role === 'user' ? seed[seed.length - 1].content : null
  const [items, setItems] = useState<Item[]>(() => (pending ? seed.slice(0, -1) : seed).map((m, i) => ({ ...m, id: `s${i}` })))
  useEffect(() => { if (pending) send(pending) }, []) // eslint-disable-line react-hooks/exhaustive-deps
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const list = useRef<FlatList<Item>>(null)
  const [tick, setTick] = useState(0)
  useEffect(() => {
    if (!busy) return setTick(0)
    const t = setInterval(() => setTick((n) => n + 1), 2500)
    return () => clearInterval(t)
  }, [busy])

  async function send(q: string) {
    const content = q.trim()
    if (!content || busy) return
    const mine: Item = { id: `u${Date.now()}`, role: 'user', content }
    const next = [...items, mine]
    setItems(next)
    setText('')
    setBusy(true)
    const ctrl = new AbortController()
    const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS)
    try {
      const res = await fetch(`${apiUrl}/api/chat`, {
        method: 'POST',
        signal: ctrl.signal,
        headers: { 'content-type': 'application/json' },
        // Trimitem și fișele arătate înainte: așa „acolo” sau „al doilea” au sens pentru model.
        body: JSON.stringify({
          messages: next.filter((m) => !m.retry).map(({ role, content, cards }) => (role === 'assistant' && cards?.length ? { role, content, cards } : { role, content })),
          user_id: userId, position,
        }),
      })
      if (!res.ok) throw new Error(String(res.status))
      const data = (await res.json()) as ChatResponse
      setItems((s) => [...s, { id: `a${Date.now()}`, role: 'assistant', content: data.reply ?? '', cards: data.cards ?? [], source: data.source, basis: data.basis }])
    } catch (e) {
      const late = e instanceof Error && e.name === 'AbortError'
      setItems((s) => [...s, { id: `e${Date.now()}`, role: 'assistant', content: late ? `Serverul nu a răspuns în ${TIMEOUT_MS / 1000} s. Apasă ca să reîncerc.` : 'Nu am conexiune acum. Apasă ca să reîncerc.', retry: content, basis: 'rezerva' }])
    } finally {
      clearTimeout(timer)
      setBusy(false)
      setTimeout(() => list.current?.scrollToEnd({ animated: true }), 50)
    }
  }

  return (
    <KeyboardAvoidingView style={s.root} behavior={Platform.OS === 'ios' ? 'padding' : undefined} keyboardVerticalOffset={80}>
      <FlatList
        ref={list}
        data={items}
        keyExtractor={(i) => i.id}
        contentContainerStyle={s.list}
        ListEmptyComponent={
          <View style={{ gap: 8 }}>
            {SUGGESTIONS.map((q) => (
              <Pressable key={q} style={s.suggestion} onPress={() => send(q)}>
                <Text style={s.body}>{q}</Text>
              </Pressable>
            ))}
          </View>
        }
        renderItem={({ item }) => (
          <Appear style={{ gap: 8 }}>
            {!!item.content && (
              <View style={[s.bubble, item.role === 'user' ? s.me : s.bot]}>
                <Text style={[s.body, item.role === 'user' && { color: C.text }]} onPress={item.retry ? () => send(item.retry!) : undefined}>{item.content}</Text>
                {item.role === 'assistant' && item.basis && (
                  <View style={s.basis}>
                    <View style={[s.basisDot, { backgroundColor: BASIS[item.basis].color }]} />
                    <Text style={[s.label, { color: BASIS[item.basis].color }]}>
                      {BASIS[item.basis].label}{item.source === 'qwen' || item.source === 'claude' ? ' · AI' : ''}
                    </Text>
                  </View>
                )}
              </View>
            )}
            {item.cards?.map((c, i) => <CardView key={i} card={c} first={i === 0} ranked={(item.cards?.length ?? 0) > 1} onShowOnMap={onShowOnMap} />)}
          </Appear>
        )}
        ListFooterComponent={busy ? (
          <Appear>
          <View style={[s.bubble, s.bot, { flexDirection: 'row', gap: 8, alignItems: 'center' }]}>
            <ActivityIndicator color={C.muted} />
            {tick > 0 && <Text style={s.muted}>{THINKING[Math.min(tick - 1, THINKING.length - 1)]}</Text>}
          </View>
          </Appear>
        ) : undefined}
      />
      {items.length > 0 && (
        <FlatList horizontal data={CHIPS} keyExtractor={(c) => c} showsHorizontalScrollIndicator={false} style={{ flexGrow: 0 }}
          contentContainerStyle={{ gap: 8, paddingHorizontal: 16, paddingBottom: 8 }}
          renderItem={({ item: c }) => <Pressable style={s.chip} onPress={() => send(CHIP_Q[c])} disabled={busy}><Text style={s.body}>{c}</Text></Pressable>} />
      )}
      <View style={s.inputRow}>
        <TextInput
          style={s.input}
          value={text}
          onChangeText={setText}
          placeholder="Un plan, prietenii, bugetul…"
          placeholderTextColor={C.muted}
          onSubmitEditing={() => send(text)}
          returnKeyType="send"
        />
        <Pressable accessibilityRole="button" accessibilityLabel="Trimite" style={[s.send, (busy || !text.trim()) ? { opacity: 0.4 } : LIT]} onPress={() => send(text)} disabled={busy || !text.trim()}>
          {busy || !text.trim() ? null : <LitFill />}
          <Text style={s.sendText}>Trimite</Text>
        </Pressable>
      </View>
    </KeyboardAvoidingView>
  )
}

// ranked = fișa face parte dintr-o listă; o fișă singură (ex. răspunsul la „al doilea”) nu e „cel mai rapid”
function CardView({ card, first, ranked, onShowOnMap }: { card: Card; first: boolean; ranked: boolean; onShowOnMap: (o: Optiune) => void }) {
  if (card.type === 'place') {
    const o = card.option
    // Alternativele: un singur rând (minute, nume, drum · coadă · preț). Doar primul card e mare.
    if (!first) return (
      <Pressable style={[s.card, s.cardRow]} onPress={() => onShowOnMap(o)} accessibilityRole="button" accessibilityLabel={`Du-mă la ${o.name}, ${r(o.total_min)} minute`}>
        <Text style={s.rowMin}>{r(o.total_min)}<Text style={s.rowMinU}> min</Text></Text>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={s.rowName} numberOfLines={1}>{o.name}</Text>
          <Text style={s.rowSub} numberOfLines={1}>
            {r(o.walk_min)} drum · {o.queue_src === 'none' ? <Text>coadă necunoscută</Text> : <Text style={{ color: waitColor(o.queue_min) }}>{r(o.queue_min)} coadă</Text>}{o.price_lei != null ? ` · ${o.price_lei} lei` : ''}
          </Text>
        </View>
        <Text style={s.rowGo}>›</Text>
      </Pressable>
    )
    return (
      <View style={[s.card, first && s.cardFirst]}>
        {first && ranked && <Text style={s.badge}>Cel mai rapid</Text>}
        <View style={s.row}>
          <Text style={s.name}>{o.name}</Text>
          {o.price_lei != null && <Text style={s.name}>{o.price_lei} lei</Text>}
        </View>
        <Text style={s.muted}>{o.label}</Text>
        {o.camera && <Text style={s.label}>CAMERĂ LIVE · {o.camera.lo}–{o.camera.hi} OAMENI LA COADĂ</Text>}
        <View style={[s.row, { alignItems: 'flex-end', marginTop: 8 }]}>
          <Text style={s.total}>{r(o.total_min)} min</Text>
          <View style={s.parts}>
            <Part label="DRUM" v={o.walk_min} />
            {o.queue_src === 'none' ? <Part label="COADĂ" v={null} /> : <Part label="COADĂ" v={o.queue_min} color={waitColor(o.queue_min)} />}
            <Part label="PREP" v={o.prep_min} />
          </View>
        </View>
        <Pressable style={s.btn} onPress={() => onShowOnMap(o)}>
          <LitFill />
          <Text style={s.btnText}>Du-mă acolo</Text>
        </Pressable>
      </View>
    )
  }
  if (card.type === 'transport') return <View style={s.card}><Text style={s.label}>Transport</Text><Text style={s.body}>{card.text}</Text></View>
  if (card.type === 'lineup') return (
    <View style={s.card}>
      <Text style={s.label}>{card.stage_id === 'stage-main' ? 'Scena mare' : 'Scena 2'} · {formatTime(card.starts_at)}</Text>
      <Text style={s.name}>{card.artist}</Text>
    </View>
  )
  return (
    <View style={s.card}>
      <Text style={s.label}>Planul tău</Text>
      {card.steps.map((st, i) => (
        <View key={i} style={[s.row, { justifyContent: 'flex-start', gap: 12, marginTop: 6 }]}>
          <Text style={[s.name, { width: 52 }]}>{st.time}</Text>
          <Text style={[s.body, { flex: 1 }]}>{st.text}</Text>
        </View>
      ))}
    </View>
  )
}

// v = null: cifra lipsește (coadă fără estimare de încredere, CONTRACT §14)
const Part = ({ label, v, color }: { label: string; v: number | null; color?: string }) => (
  <View style={{ alignItems: 'center' }}>
    <Text style={s.label}>{label}</Text>
    <Text style={[s.name, color ? { color } : null, v == null && { color: C.muted }]}>{v == null ? '?' : r(v)}</Text>
  </View>
)

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: 'transparent' },
  list: { padding: 16, gap: 12, paddingBottom: 24 },
  body: { fontFamily: F.body, fontSize: 15, color: C.text },
  muted: { fontFamily: F.body, fontSize: 15, color: C.muted },
  label: { fontFamily: F.body, fontSize: 12, color: C.muted },
  name: { fontFamily: F.bold, fontSize: 16, color: C.text },
  basis: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 4 },
  basisDot: { width: 6, height: 6, borderRadius: 3 },
  bubble: { maxWidth: '85%', paddingVertical: 10, paddingHorizontal: 14, borderRadius: 20 },
  me: { alignSelf: 'flex-end', backgroundColor: 'rgba(255,255,255,0.12)' },
  bot: { alignSelf: 'flex-start', backgroundColor: C.surface },
  suggestion: { backgroundColor: C.surface, borderRadius: 14, padding: 16 },
  card: { backgroundColor: C.surface, borderRadius: 18, padding: 12, gap: 2 },
  cardRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10 },
  rowMin: { fontFamily: F.display, fontSize: 24, letterSpacing: -0.4, color: C.text, minWidth: 44 },
  rowMinU: { fontFamily: F.bold, fontSize: 11, color: C.muted },
  rowName: { fontFamily: F.bold, fontSize: 15, color: C.text },
  rowSub: { fontFamily: F.body, fontSize: 12, color: C.muted },
  rowGo: { fontFamily: F.bold, fontSize: 22, color: C.text, paddingHorizontal: 4 },
  cardFirst: { borderWidth: 1, borderColor: 'rgba(255,255,255,0.34)' },
  badge: { fontFamily: F.bold, fontSize: 13, color: C.muted },
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  total: { fontFamily: F.display, fontSize: 32, color: C.accent, letterSpacing: -0.8 },
  parts: { flexDirection: 'row', gap: 12 },
  chip: { height: 44, paddingHorizontal: 14, borderRadius: 999, backgroundColor: C.surface, justifyContent: 'center' },
  btn: { marginTop: 8, height: 44, borderRadius: 999, ...LIT, alignItems: 'center', justifyContent: 'center' },
  btnText: { fontFamily: F.bold, fontSize: 14, color: C.accentText },
  inputRow: { flexDirection: 'row', gap: 8, padding: 16, borderTopWidth: 1, borderColor: C.line, backgroundColor: 'transparent' },
  input: { flex: 1, height: 52, borderRadius: 14, outlineStyle: 'none' as never, backgroundColor: C.surface2, paddingHorizontal: 16, color: C.text, fontFamily: F.body, fontSize: 15 },
  send: { height: 52, paddingHorizontal: 20, borderRadius: 999, ...LIT, alignItems: 'center', justifyContent: 'center' },
  sendText: { fontFamily: F.bold, fontSize: 15, color: C.accentText },
})
