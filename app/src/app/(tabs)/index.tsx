import Ionicons from '@expo/vector-icons/Ionicons';
import type { ComponentProps } from 'react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';

import type { AcasaKind, AcasaResponse, Card, ChatResponse, Optiune } from '../../../../shared/types';
import { PrimaryButton } from '@/components/PrimaryButton';
import { ResultCard } from '@/components/ResultCard';
import { Backdrop } from '@/components/v4/Backdrop';
import { Glass } from '@/components/v4/Glass';
import { TopBar } from '@/components/v4/TopBar';
import { fetchAcasa } from '@/lib/acasa';
import { useChatSheet } from '@/lib/chatSheet';
import { API_URL } from '@/lib/api';
import { formatTime, useClock } from '@/lib/clock';
import { hidden } from '@/lib/hidden';
import { useHeaderBottom, useTabBarSpace } from '@/lib/layout';
import { usePosition } from '@/lib/position';
import { useRoute } from '@/lib/route';
import { useUser } from '@/lib/user';
import { queueLevel } from '@/lib/minutes';
import { LIT, LitFill, tint } from '@/components/v4/Lit';
import { Appear, Morph } from '@/lib/motion';
import { v4, v4fonts, v4queue } from '@/theme';

const PHOTO = require('../../../assets/images/crowd-stage.jpg');
const REFRESH_MS = 20_000;
const STALE_MS = 3 * 60_000; // după atât fără date noi, minutele nu mai spun adevărul

type IconName = ComponentProps<typeof Ionicons>['name'];
const NEED_ICON: Record<AcasaKind, IconName> = { drink: 'beer', food: 'pizza', wc: 'male-female', water: 'water' };
const NEED_Q: Record<AcasaKind, string> = { drink: 'ceva de băut', food: 'ceva de mâncare', wc: 'unde e toaleta', water: 'apă gratuită' };
const HINTS: { icon: IconName; text: string }[] = [
  { icon: 'beer', text: 'O bere' },
  { icon: 'male-female', text: 'Toaletă liberă' },
  { icon: 'train', text: 'Cum ajung acasă' },
  { icon: 'water', text: 'Apă gratuită' },
];
const SOURCE: Record<string, string> = { rapid: 'INSTANT', cache: 'INSTANT', filtru: 'INSTANT', qwen: 'AI', claude: 'AI', salvat: 'OFFLINE' };

const stageName = (id: string) => (id === 'stage-main' ? 'Scena mare' : id === 'stage-2' ? 'Scena 2' : id === 'stage-3' ? 'Scena Plajă' : 'Scena');

type Answer =
  | { s: 'loading'; q: string }
  | { s: 'done'; q: string; reply: string; cards: Card[]; source?: string; secs: number; at: number }
  | { s: 'error'; q: string; message: string };

export default function AcumTab() {
  const { user } = useUser();
  const position = usePosition();
  const { startRoute, starting } = useRoute();
  const chat = useChatSheet();
  const tabSpace = useTabBarSpace();
  const headerBottom = useHeaderBottom();

  const [data, setData] = useState<AcasaResponse | null>(null);
  const [dataAt, setDataAt] = useState(0);
  const [, tick] = useState(0); // re-randare o dată pe minut, ca „vechi” să se vadă fără altă acțiune
  useEffect(() => {
    const t = setInterval(() => tick((n) => n + 1), 60_000);
    return () => clearInterval(t);
  }, []);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [q, setQ] = useState('');
  const [answer, setAnswer] = useState<Answer | null>(null);
  const askId = useRef(0);

  // /api/acasa la fiecare 20 s și imediat ce se schimbă poziția.
  const positionRef = useRef(position);
  positionRef.current = position;
  const load = useCallback(async () => {
    const pos = positionRef.current;
    if (!pos) return;
    try {
      setData(await fetchAcasa(pos));
      setDataAt(Date.now());
      setLoadError(null);
    } catch (e) {
      setLoadError(e instanceof Error ? e.message : String(e)); // păstrăm ultimele date bune, dacă există
    }
  }, []);
  useEffect(() => {
    if (!position) return;
    load();
    const t = setInterval(() => hidden() || load(), REFRESH_MS);
    return () => clearInterval(t);
  }, [position?.lng, position?.lat, load]); // eslint-disable-line react-hooks/exhaustive-deps


  const ask = useCallback(
    async (text: string) => {
      const question = text.trim();
      if (!question || !user || !position) return;
      setQ(question);
      const id = ++askId.current;
      const t0 = Date.now();
      setAnswer({ s: 'loading', q: question });
      try {
        const res = await fetch(`${API_URL}/api/chat`, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ messages: [{ role: 'user', content: question }], user_id: user.id, position, fast: true }),
        });
        if (!res.ok) throw new Error(`/api/chat: HTTP ${res.status}`);
        const d = (await res.json()) as ChatResponse;
        if (id !== askId.current) return;
        // nu e o nevoie simplă (plan, prieteni, buget): o preia chatul, cu întrebarea deja trimisă
        if (!d.reply && !d.cards?.length) {
          setAnswer(null);
          chat.open([{ role: 'user', content: question }]);
          return;
        }
        if (id === askId.current)
          setAnswer({ s: 'done', q: question, reply: d.reply ?? '', cards: d.cards ?? [], source: d.source, secs: (Date.now() - t0) / 1000, at: Date.now() });
      } catch (e) {
        if (id === askId.current) setAnswer({ s: 'error', q: question, message: e instanceof Error ? e.message : String(e) });
      }
    },
    [user, position, chat],
  );

  const continueInChat = () => {
    if (answer?.s !== 'done') return;
    chat.open([
      { role: 'user', content: answer.q },
      { role: 'assistant', content: answer.reply, cards: answer.cards },
    ]);
  };

  const set = data ? (data.live ?? data.next) : null;
  const quickStale = Date.now() - dataAt > STALE_MS;
  const placeCards = answer?.s === 'done' ? answer.cards.filter((c): c is Extract<Card, { type: 'place' }> => c.type === 'place').slice(0, 2) : [];

  return (
    <View style={styles.screen}>
      <Backdrop source={PHOTO} />
      <TopBar right="clock" />
      <ScrollView
        contentContainerStyle={[styles.scroll, { paddingTop: headerBottom + 28, paddingBottom: tabSpace + 84 }]}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled">
        {/* ---- artistul de acum: modulul „Now Playing” din Control Center ---- */}
        {!position ? (
          <StateLine text="Se încarcă poziția…" />
        ) : !data && !loadError ? (
          <StateLine text="Aflăm ce se întâmplă acum…" />
        ) : !data ? (
          <Glass style={styles.stateBox}>
            <Text style={styles.stateTitle}>Nu am putut încărca festivalul</Text>
            <Text style={styles.muted}>Verifică internetul. Reîncercăm singuri la 20 de secunde.</Text>
            <PrimaryButton label="Încearcă acum" onPress={load} variant="secondary" />
          </Glass>
        ) : (
          <Glass style={styles.np}>
            <View style={styles.npTop}>
              <View style={styles.npArt}>
                <Ionicons name="musical-notes" size={24} color={v4.text} />
              </View>
              <View style={styles.npText}>
                <Text style={styles.npMeta} numberOfLines={1}>
                  {set ? stageName(set.stage_id) : 'Scenele'} · {data.live ? 'Cântă acum' : data.next ? `Urcă la ${formatTime(data.next.starts_at)}` : 'Program'}
                </Text>
                <Text style={styles.npTitle} numberOfLines={2} accessibilityRole="header">
                  {set ? set.artist : 'Niciun concert acum'}
                </Text>
              </View>
            </View>
            <SetBar data={data} />
          </Glass>
        )}

        {/* ---- întrebarea rapidă ---- */}
        <Glass style={styles.ask}>
          <Ionicons name="search" size={19} color={v4.text} />
          <TextInput
            value={q}
            onChangeText={setQ}
            onSubmitEditing={() => ask(q)}
            placeholder="Ce vrei? bere, toaletă, gara…"
            placeholderTextColor={v4.text3}
            returnKeyType="search"
            style={styles.askInput}
            accessibilityLabel="Întreabă ce vrei"
          />
          <Pressable onPress={() => ask(q)} accessibilityRole="button" accessibilityLabel="Trimite întrebarea" style={styles.askGo} disabled={!position}>
            <LitFill />
            <Ionicons name="arrow-forward" size={21} color={v4.onAccent} />
          </Pressable>
        </Glass>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.hintsBleed} contentContainerStyle={styles.hints}>
          {HINTS.map((h) => (
            <Pressable key={h.text} onPress={() => ask(h.text)} accessibilityRole="button">
              <Glass style={styles.chip}>
                <Ionicons name={h.icon} size={16} color={v4.text} />
                <Text style={styles.chipText}>{h.text}</Text>
              </Glass>
            </Pressable>
          ))}
        </ScrollView>

        {answer ? (
          <View style={styles.answer} accessibilityLiveRegion="polite">
            {/* se încarcă → răspuns: cutia crește cu arc, răspunsul apare */}
            <Morph>
            <Appear key={answer.s}>
            {answer.s === 'loading' ? (
              <Glass style={[styles.stateBox, { minHeight: 140, justifyContent: 'center' }]}>
                <ActivityIndicator color={v4.text2} />
                <Text style={styles.muted}>Mă uit la cozi…</Text>
              </Glass>
            ) : answer.s === 'error' ? (
              <Glass style={styles.stateBox}>
                <Text style={styles.stateTitle}>Nu am primit răspuns</Text>
                <Text style={styles.muted}>Verifică internetul și încearcă din nou.</Text>
                <PrimaryButton label="Încearcă din nou" onPress={() => ask(answer.q)} />
              </Glass>
            ) : (
              <>
                <Text style={styles.reply}>{answer.reply}</Text>
                <Text style={styles.replyMeta}>
                  {SOURCE[answer.source ?? ''] ?? 'RĂSPUNS'} · {answer.secs.toFixed(1)} S
                </Text>
                <View style={{ gap: 10 }}>
                  {placeCards.map((c, i) => (
                    <ResultCard key={c.option.place_id + i} option={c.option} index={i} first={i === 0} compact stale={Date.now() - answer.at > STALE_MS} onGo={startRoute} busy={starting === c.option.place_id} disabled={starting !== null} />
                  ))}
                </View>
                <Pressable onPress={continueInChat} accessibilityRole="button" style={styles.more}>
                  <Ionicons name="chatbubble-ellipses" size={18} color={v4.text} />
                  <Text style={styles.moreText}>Continuă în chat</Text>
                </Pressable>
              </>
            )}
            </Appear>
            </Morph>
          </View>
        ) : null}

        {/* ---- sfatul ---- */}
        {data?.tip ? (
          <Glass style={styles.tip}>
            <View style={styles.tag}>
              <Text style={styles.tagText}>Sfat pentru acum</Text>
            </View>
            <Text style={styles.tipTitle}>{data.tip.title}</Text>
            <Text style={styles.tipBody}>{data.tip.body}</Text>
            {data.tip.kind ? <PrimaryButton label="Arată-mi unde" onPress={() => ask(NEED_Q[data.tip!.kind!])} style={{ alignSelf: 'flex-start' }} /> : null}
          </Glass>
        ) : null}

        {/* ---- pulsul festivalului ---- */}
        {data ? (
          <Glass style={styles.pulse}>
            <View style={styles.pulseTop}>
              <Text style={styles.small}>Festivalul acum</Text>
              <Text style={styles.pulseLabel}>{data.pulse.label}</Text>
            </View>
            <Slider level={data.pulse.level} label={data.pulse.label} />
            <View style={styles.setmeta}>
              <Text style={styles.setmetaText}>
                {data.pulse.trend === 'up' ? '↑ crește în 15 min' : data.pulse.trend === 'down' ? '↓ scade în 15 min' : 'stabil în următoarele 15 min'}
              </Text>
              <Text style={styles.setmetaText}>media cozilor</Text>
            </View>
          </Glass>
        ) : null}

        {/* ---- cel mai rapid acum ---- */}
        {data ? (
          <>
            <Text style={styles.sect}>Cel mai rapid acum</Text>
            <View style={styles.need}>
              {data.quick.map((x) => {
                const o: Optiune | null = x.option;
                const rising = !quickStale && x.wait_in_15 != null && o && x.wait_in_15 - o.queue_min >= 3;
                const known = !!o && !quickStale && Number.isFinite(o.total_min);
                return (
                  <Pressable
                    key={x.kind}
                    onPress={() => o && startRoute(o)}
                    disabled={!o || starting !== null}
                    accessibilityRole="button"
                    accessibilityLabel={o ? `${x.label}: ${o.name}, ${known ? `${Math.round(o.total_min)} minute` : 'estimare indisponibilă'}. Du-mă acolo.` : `${x.label}: indisponibil acum`}
                    style={({ pressed }) => [styles.qWrap, pressed && { transform: [{ scale: 0.96 }] }]}>
                    <Glass style={styles.q}>
                      {/* cercul ia culoarea cozii ca sticlă nuanțată (nu umplut): verde = coadă mică, galben / roșu = mai mare */}
                      <View style={[styles.qIcon, known ? tint(v4queue[queueLevel(o.queue_min)]) : null]}>
                        <Ionicons name={NEED_ICON[x.kind]} size={19} color={known ? v4queue[queueLevel(o!.queue_min)] : v4.text} />
                      </View>
                      <View>
                        {known ? (
                          <View style={styles.qMinRow}>
                            <Text style={styles.qMin}>{Math.round(o!.total_min)}</Text>
                            <Text style={styles.qUnit}>min</Text>
                          </View>
                        ) : o ? (
                          <Text style={styles.qUnknown}>Estimare indisponibilă</Text>
                        ) : (
                          <Text style={styles.qMin}>–</Text>
                        )}
                        <Text style={styles.qLabel} numberOfLines={1}>
                          {/* doar locul: tipul îl spune deja iconița (altfel „Apă gratuită · Apă gratuită 3” nu încăpea) */}
                          {o ? o.name : `${x.label} · indisponibil`}
                        </Text>
                        {rising ? <Text style={styles.qRise}>Coada urcă la {x.wait_in_15} min</Text> : null}
                      </View>
                    </Glass>
                  </Pressable>
                );
              })}
            </View>
          </>
        ) : null}

        {/* ---- ultima navetă ---- */}
        {data?.last_ride ? <LastRide data={data} departs={data.last_ride.departs_at} /> : null}

        {loadError && data ? <Text style={styles.stale}>Nu am putut actualiza acum. Datele sunt de la {formatTime(data.now)}.</Text> : null}
      </ScrollView>
    </View>
  );
}

/** Ora pentru bara setului și numărători: ceasul din sim_state dacă e live, altfel ora trimisă de API. Tic-ul de 1 s re-randează doar cei care o folosesc. */
function useNowMs(data: AcasaResponse): number {
  const clock = useClock();
  const [, tick] = useState(0);
  useEffect(() => {
    const t = setInterval(() => tick((n) => n + 1), 1000);
    return () => clearInterval(t);
  }, []);
  return new Date(clock.live ? clock.simTime : (data.now ?? clock.simTime)).getTime();
}

function LastRide({ data, departs }: { data: AcasaResponse; departs: string }) {
  const nowMs = useNowMs(data);
  const ms = new Date(departs).getTime() - nowMs;
  if (ms <= 0) return null;
  return (
    <View style={styles.count} accessible accessibilityLabel={`Ultima navetă spre gară pleacă la ${formatTime(departs)}`}>
      <Ionicons name="bus" size={17} color={v4.soft} />
      <Text style={styles.countLabel} numberOfLines={1}>
        Ultima navetă spre gară
      </Text>
      <Countdown ms={ms} />
    </View>
  );
}

function SetBar({ data }: { data: AcasaResponse }) {
  const nowMs = useNowMs(data);
  let pct = 0;
  let left = '';
  if (data.live) {
    const t0 = new Date(data.live.starts_at).getTime();
    const t1 = new Date(data.live.ends_at).getTime();
    pct = Math.max(0, Math.min(100, ((nowMs - t0) / (t1 - t0)) * 100));
    left = `încă ${Math.max(0, Math.ceil((t1 - nowMs) / 60000))} min`;
  } else if (data.next) {
    left = `în ${Math.max(0, Math.ceil((new Date(data.next.starts_at).getTime() - nowMs) / 60000))} min`;
  }
  return (
    <>
      <View style={styles.setbar} accessible accessibilityLabel={data.live ? `Setul e la ${Math.round(pct)} la sută, ${left}` : left}>
        <View style={[styles.setbarFill, { width: `${pct}%` }]} />
      </View>
      <View style={styles.setmeta}>
        <Text style={styles.setmetaText}>{left}</Text>
        {data.live && data.next ? (
          <Text style={styles.setmetaText} numberOfLines={1}>
            Urmează <Text style={{ color: v4.text }}>{data.next.artist}</Text> · {formatTime(data.next.starts_at)}
          </Text>
        ) : null}
      </View>
    </>
  );
}

/** „Festivalul acum” ca sliderul de volum din Control Center: partea albă = cât de plin e (nivelul din API). */
function Slider({ level, label }: { level: number; label: string }) {
  const pct = Math.round(Math.min(1, Math.max(0, level)) * 100);
  return (
    <View style={styles.slider} accessible accessibilityRole="progressbar" accessibilityLabel={`Festivalul e ${label}, ${pct} la sută din plin`}>
      <View style={[styles.sliderFill, { width: `${Math.max(14, pct)}%` }]} />
      <Ionicons name="people" size={20} color={v4.ink} style={styles.sliderIcon} />
    </View>
  );
}

function Countdown({ ms }: { ms: number }) {
  const t = Math.max(0, ms);
  const h = Math.floor(t / 3_600_000);
  const m = Math.floor((t % 3_600_000) / 60_000);
  const s = Math.floor((t % 60_000) / 1000);
  const p = (n: number) => String(n).padStart(2, '0');
  return <Text style={styles.dgNum}>{h > 0 ? `${h}:${p(m)}:${p(s)}` : `${m}:${p(s)}`}</Text>;
}

function StateLine({ text }: { text: string }) {
  return (
    <View style={styles.stateLine}>
      <ActivityIndicator color={v4.text2} />
      <Text style={styles.muted}>{text}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: v4.ink },
  scroll: { paddingHorizontal: 16, width: '100%', maxWidth: 560, alignSelf: 'center' },
  setbar: { height: 4, borderRadius: 2, backgroundColor: 'rgba(255,255,255,0.18)', marginTop: 16, overflow: 'hidden' },
  setbarFill: { height: '100%', borderRadius: 2, backgroundColor: v4.text },
  setmeta: { flexDirection: 'row', justifyContent: 'space-between', gap: 12, marginTop: 8 },
  setmetaText: { fontFamily: v4fonts.medium, fontSize: 12, color: v4.text2, flexShrink: 1, fontVariant: ['tabular-nums'] },
  ask: { marginTop: 22, height: 58, borderRadius: 999, paddingLeft: 20, paddingRight: 6, flexDirection: 'row', alignItems: 'center', gap: 10 },
  askInput: { flex: 1, minWidth: 0, height: '100%', fontFamily: v4fonts.body, fontSize: 16, color: v4.text, outlineStyle: 'none' } as never,
  askGo: { width: 46, height: 46, borderRadius: 23, ...LIT, alignItems: 'center', justifyContent: 'center' },
  // rândul curge până la marginea ecranului, nu se taie în marginea conținutului
  hintsBleed: { marginHorizontal: -16 },
  hints: { gap: 6, paddingTop: 10, paddingHorizontal: 16 },
  chip: { height: 44, borderRadius: 999, paddingHorizontal: 15, flexDirection: 'row', alignItems: 'center', gap: 7 },
  chipText: { fontFamily: v4fonts.bold, fontSize: 14, color: v4.text },
  answer: { marginTop: 14 },
  reply: { fontFamily: v4fonts.body, fontSize: 17, lineHeight: 24, color: v4.text, paddingHorizontal: 4 },
  replyMeta: { fontFamily: v4fonts.bold, fontSize: 11, letterSpacing: 0.5, color: v4.text3, paddingHorizontal: 4, marginTop: 6, marginBottom: 12 },
  more: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, height: 48, marginTop: 6 },
  moreText: { fontFamily: v4fonts.bold, fontSize: 15, color: v4.text },
  tip: { borderRadius: 26, padding: 18, marginTop: 10 },
  tag: { flexDirection: 'row', alignItems: 'center', gap: 7, marginBottom: 10 },
  tagText: { fontFamily: v4fonts.bold, fontSize: 15, color: v4.text },
  tipTitle: { fontFamily: v4fonts.display, fontSize: 22, lineHeight: 26, letterSpacing: -0.4, color: v4.text },
  tipBody: { fontFamily: v4fonts.body, fontSize: 15, lineHeight: 21, color: v4.text2, marginTop: 6, marginBottom: 14 },
  pulse: { borderRadius: 26, padding: 16, marginTop: 10 },
  pulseTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 },
  small: { fontFamily: v4fonts.bold, fontSize: 15, color: v4.text },
  pulseLabel: { fontFamily: v4fonts.medium, fontSize: 15, color: v4.text2 },
  sect: { fontFamily: v4fonts.display, fontSize: 22, lineHeight: 26, letterSpacing: -0.4, color: v4.text, marginTop: 26, marginBottom: 10, marginHorizontal: 4 },
  need: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  qWrap: { width: '48.5%', flexGrow: 1 },
  q: { minHeight: 112, borderRadius: 24, padding: 14, justifyContent: 'space-between' },
  qMinRow: { flexDirection: 'row', alignItems: 'flex-end' },
  qMin: { fontFamily: v4fonts.display, fontSize: 30, lineHeight: 32, letterSpacing: -0.8, color: v4.text, paddingRight: 3 },
  qUnit: { fontFamily: v4fonts.bold, fontSize: 13, color: v4.text2, marginBottom: 3 },
  qLabel: { fontFamily: v4fonts.medium, fontSize: 13, color: v4.text2, marginTop: 2 },
  qUnknown: { fontFamily: v4fonts.bold, fontSize: 14, lineHeight: 18, color: v4.text2, marginTop: 6 },
  qRise: { fontFamily: v4fonts.medium, fontSize: 12, color: v4.mid, marginTop: 2 },
  count: { flexDirection: 'row', alignItems: 'center', gap: 10, height: 52, paddingHorizontal: 16, borderRadius: 18, marginTop: 10, backgroundColor: 'rgba(255,255,255,0.08)' },
  countLabel: { flex: 1, fontFamily: v4fonts.bold, fontSize: 15, color: v4.text },
  dgNum: { fontFamily: v4fonts.bold, fontSize: 17, color: v4.text, fontVariant: ['tabular-nums'] },
  np: { borderRadius: 26, padding: 16 },
  npTop: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  npArt: { width: 64, height: 64, borderRadius: 14, backgroundColor: v4.fill, alignItems: 'center', justifyContent: 'center' },
  npText: { flex: 1, minWidth: 0 },
  npMeta: { fontFamily: v4fonts.medium, fontSize: 13, color: v4.text2 },
  npTitle: { fontFamily: v4fonts.display, fontSize: 24, lineHeight: 28, letterSpacing: -0.4, color: v4.text, marginTop: 2 },
  slider: { height: 52, borderRadius: 16, backgroundColor: v4.fill, overflow: 'hidden', justifyContent: 'center' },
  sliderFill: { position: 'absolute', left: 0, top: 0, bottom: 0, backgroundColor: v4.text, borderRadius: 0 },
  sliderIcon: { marginLeft: 16 },
  qIcon: { width: 38, height: 38, borderRadius: 19, backgroundColor: v4.fill, alignItems: 'center', justifyContent: 'center' },
  stateLine: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 18 },
  stateBox: { borderRadius: 28, padding: 20, gap: 10, alignItems: 'center' },
  stateTitle: { fontFamily: v4fonts.display, fontSize: 22, letterSpacing: -0.3, color: v4.text, textAlign: 'center' },
  muted: { fontFamily: v4fonts.body, fontSize: 15, color: v4.text2, textAlign: 'center' },
  stale: { fontFamily: v4fonts.body, fontSize: 12, color: v4.text3, textAlign: 'center', marginTop: 12 },
});
