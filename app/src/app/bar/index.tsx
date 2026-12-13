import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { Glass } from '@/components/v4/Glass';
import { queueColor, useQueues } from '@/lib/queues';
import { supabase } from '@/lib/supabase';
import { v4, v4fonts, v4queue } from '@/theme';

type Place = { id: string; name: string; type: 'bar' | 'food'; open: boolean; servers: number | null };
const KEY = 'zerocoada.bar';

/** Panoul barurilor și al standurilor: alegi locul tău, apoi vezi cererea, coada și stocul (bar/[id]). */
export default function BarPicker() {
  const [places, setPlaces] = useState<Place[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const queues = useQueues();

  useEffect(() => {
    if (!supabase) return setError('Ecranul nu e conectat la bază (lipsesc cheile Supabase).');
    supabase
      .from('places')
      .select('id,name,type,open,servers')
      .in('type', ['bar', 'food'])
      .order('id')
      .then(({ data, error: e }) => (e ? setError(e.message) : setPlaces((data ?? []) as Place[])));
  }, []);

  // Barmanul care a ales deja un loc pe laptopul ăsta: îl ținem minte, dar tot vede lista.
  const last = typeof localStorage !== 'undefined' ? localStorage.getItem(KEY) : null;
  const open = (id: string) => {
    try {
      localStorage.setItem(KEY, id);
    } catch {}
    router.push(`/bar/${id}`);
  };

  const group = (t: Place['type']) => (places ?? []).filter((p) => p.type === t);
  const busiest = Object.values(queues).length ? Math.max(...(places ?? []).map((p) => queues[p.id]?.wait_min ?? 0)) : 0;

  return (
    <View style={styles.screen}>
      <ScrollView contentContainerStyle={styles.page}>
        <View style={styles.head}>
          <View style={{ flex: 1, minWidth: 280 }}>
            <Text style={styles.kicker}>
              ZeroCoadă · pentru baruri și standuri
            </Text>
            <Text style={styles.title} accessibilityRole="header">
              Alege-ți <Text style={{ color: v4.text2 }}>locul.</Text>
            </Text>
            <Text style={styles.sub}>Vezi ce cer oamenii înainte să ajungă la tine, coada de acum și de peste 15 minute, și anunți organizatorul dintr-o atingere.</Text>
          </View>
          {places ? (
            <View style={styles.counts}>
              <Count n={places.length} label="LOCURI" />
              <Count n={Math.round(busiest)} unit="min" label="CEA MAI MARE COADĂ" color={queueColor(busiest, v4queue)} />
            </View>
          ) : null}
        </View>

        {error ? <Text style={[styles.sub, { color: v4.bad }]}>{error}</Text> : null}
        {!places && !error ? <ActivityIndicator color={v4.text2} style={{ marginTop: 40 }} /> : null}

        {(['bar', 'food'] as const).map((t) =>
          group(t).length ? (
            <View key={t} style={{ gap: 12 }}>
              <Text style={styles.sect}>{t === 'bar' ? 'Baruri' : 'Mâncare'}</Text>
              <View style={styles.grid}>
                {group(t).map((p) => {
                  const q = queues[p.id];
                  const w = q?.wait_min ?? 0;
                  const c = queueColor(w, v4queue);
                  return (
                    <Pressable key={p.id} onPress={() => open(p.id)} accessibilityRole="button" accessibilityLabel={`${p.name}, coadă ${Math.round(w)} minute`} style={({ pressed }) => [styles.cell, pressed && { opacity: 0.75 }]}>
                      <Glass style={[styles.card, p.id === last && { borderColor: v4.edgeStrong }]}>
                        <View style={styles.cardTop}>
                          <Text style={styles.name} numberOfLines={1}>
                            {p.name}
                          </Text>
                          {p.open === false ? <Text style={[styles.tag, { color: v4.bad }]}>ÎNCHIS</Text> : p.id === last ? <Text style={[styles.tag, { color: v4.text2 }]}>ULTIMUL ALES</Text> : null}
                        </View>
                        <View style={styles.row}>
                          <Text style={[styles.big, { color: c }]}>
                            {Math.round(w)}
                            <Text style={styles.unit}> min</Text>
                          </Text>
                          <View style={{ alignItems: 'flex-end' }}>
                            <Text style={styles.meta}>{q ? `${q.people} la coadă` : 'fără date'}</Text>
                            <Text style={styles.meta}>{q ? `peste 15 min: ${Math.round(q.wait_min_15)} min` : ' '}</Text>
                          </View>
                        </View>
                        <View style={styles.go}>
                          <Text style={styles.goText}>Deschide ecranul</Text>
                          <Ionicons name="arrow-forward" size={16} color={v4.text} />
                        </View>
                      </Glass>
                    </Pressable>
                  );
                })}
              </View>
            </View>
          ) : null,
        )}
      </ScrollView>
    </View>
  );
}

function Count({ n, label, unit, color }: { n: number; label: string; unit?: string; color?: string }) {
  return (
    <View>
      <Text style={[styles.countN, color ? { color } : null]}>
        {n}
        {unit ? <Text style={styles.unit}> {unit}</Text> : null}
      </Text>
      <Text style={styles.countL}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: v4.ink },
  page: { padding: 24, gap: 28, width: '100%', maxWidth: 1400, alignSelf: 'center' },
  head: { flexDirection: 'row', alignItems: 'flex-end', gap: 24, flexWrap: 'wrap', marginTop: 12 },
  kicker: { fontFamily: v4fonts.medium, fontSize: 15, color: v4.text2 },
  title: { fontFamily: v4fonts.display, fontSize: 42, lineHeight: 46, letterSpacing: -1.1, color: v4.text, marginTop: 8 },
  sub: { fontFamily: v4fonts.body, fontSize: 17, lineHeight: 25, color: v4.text2, marginTop: 10, maxWidth: 640 },
  counts: { flexDirection: 'row', alignItems: 'flex-start', gap: 28 },
  countN: { fontFamily: v4fonts.display, fontSize: 48, letterSpacing: -1.2, lineHeight: 52, height: 52, color: v4.text },
  countL: { fontFamily: v4fonts.bold, fontSize: 11, letterSpacing: 0.6, color: v4.text2 },
  sect: { fontFamily: v4fonts.display, fontSize: 28, letterSpacing: -0.7, color: v4.text },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 14 },
  cell: { flexGrow: 1, flexBasis: 300, maxWidth: 420 },
  card: { borderRadius: 26, padding: 18, gap: 14 },
  cardTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  name: { flex: 1, fontFamily: v4fonts.display, fontSize: 24, letterSpacing: -0.4, color: v4.text },
  tag: { fontFamily: v4fonts.bold, fontSize: 11, letterSpacing: 0.6 },
  row: { flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between' },
  big: { fontFamily: v4fonts.display, fontSize: 44, letterSpacing: -1.1, lineHeight: 46 },
  unit: { fontFamily: v4fonts.bold, fontSize: 16, color: v4.text2 },
  meta: { fontFamily: v4fonts.medium, fontSize: 14, color: v4.text2 },
  go: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  goText: { fontFamily: v4fonts.bold, fontSize: 14, color: v4.text },
});
