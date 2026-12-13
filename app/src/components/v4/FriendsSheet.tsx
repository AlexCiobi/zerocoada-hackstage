import Ionicons from '@expo/vector-icons/Ionicons';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';

import type { Friend, FriendActivity } from '../../../../shared/types';
import { formatTime } from '@/lib/clock';
import { useFriends } from '@/lib/friends';
import { supabase } from '@/lib/supabase';
import { Glass } from '@/components/v4/Glass';
import { LIT, LitFill } from '@/components/v4/Lit';
import { ZoomModal } from '@/lib/motion';
import { v4, v4fonts } from '@/theme';

const DOING: Record<FriendActivity, string> = {
  out: 'n-a ajuns încă',
  gate: 'la coadă la poartă',
  stage: 'la scenă',
  queue: 'la coadă',
  walk: 'pe drum',
  food: 'la mâncare',
  bars: 'la bar',
  chill: 'se relaxează',
  left: 'a plecat',
};
const STALE_MIN = 3;
// react-native-web colorează bila comutatorului pornit separat (activeThumbColor nu e în tipurile RN).
const WEB_THUMB = { activeThumbColor: v4.text } as object;

/** Lista „Prieteni demo” (din bara de sus a hărții): unde e fiecare, „Arată prietenii” și întâlnirea. Harta desenează restul.
 *  Varianta demo: omul nu își publică poziția (vezi lib/friends.tsx). */
export function FriendsSheet({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const { friends, meetup, shown, error, setShown, focus, pickMeetup, cancelMeetup } = useFriends();
  const [names, setNames] = useState<Record<string, string>>({});

  // Numele locurilor (scena, barul) pentru „unde e”; o singură citire.
  useEffect(() => {
    if (!visible || !supabase || Object.keys(names).length) return;
    supabase
      .from('places')
      .select('id,name')
      .then(({ data }) => setNames(Object.fromEntries(((data ?? []) as { id: string; name: string }[]).map((p) => [p.id, p.name]))));
  }, [visible, names]);

  const here = friends.filter((f) => f.sharing && f.lng != null && f.activity !== 'out' && f.activity !== 'left');
  const where = (f: Friend) => {
    if (!f.sharing) return 'nu își arată locul';
    const place = f.place_id ? names[f.place_id] : null;
    const ago = Math.round((Date.now() - Date.parse(f.updated_at)) / 60_000);
    return [DOING[f.activity] ?? f.activity, place, ago >= STALE_MIN ? `acum ${ago} min` : null].filter(Boolean).join(' · ');
  };
  const pick = () => {
    pickMeetup();
    onClose();
  };

  return (
    <ZoomModal visible={visible} onClose={onClose} kind="popover" closeLabel="Închide lista de prieteni">
      <Glass style={styles.sheet}>
        <View style={styles.head}>
          <Text style={styles.title} accessibilityRole="header">
            Prieteni demo
          </Text>
          <Pressable onPress={onClose} accessibilityRole="button" accessibilityLabel="Închide" hitSlop={10} style={styles.x}>
            <Ionicons name="close" size={18} color={v4.text} />
          </Pressable>
        </View>

        <ScrollView style={{ flexGrow: 0 }} contentContainerStyle={{ gap: 12 }} showsVerticalScrollIndicator={false}>
          {meetup ? (
            <View style={styles.meet} accessibilityLiveRegion="polite">
              <Ionicons name="location" size={20} color={v4.onAccent} />
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={styles.meetKicker}>VĂ VEDEȚI</Text>
                <Text style={styles.meetText} numberOfLines={2}>
                  {(meetup.place_id && names[meetup.place_id]) || 'Locul ales pe hartă'} · {formatTime(meetup.at)}
                </Text>
              </View>
              <Pressable onPress={cancelMeetup} accessibilityRole="button" accessibilityLabel="Anulează întâlnirea" style={styles.meetBtn}>
                <Text style={styles.meetBtnText}>Anulează</Text>
              </Pressable>
            </View>
          ) : null}

          <View style={styles.list}>
            {friends.length === 0 ? (
              <View style={styles.empty}>
                <ActivityIndicator color={v4.accent} />
                <Text style={styles.muted}>Îți căutăm prietenii…</Text>
              </View>
            ) : (
              friends.map((f, i) => {
                const on = here.includes(f);
                return (
                  <Pressable
                    key={f.user_id}
                    onPress={() => {
                      focus(f.user_id);
                      onClose();
                    }}
                    disabled={!on}
                    accessibilityRole="button"
                    accessibilityLabel={`${f.name}, ${where(f)}${on ? '. Arată pe hartă' : ''}`}
                    style={({ pressed }) => [styles.row, i > 0 && styles.sep, pressed && { opacity: 0.7 }]}>
                    <View style={[styles.avatar, !on && { opacity: 0.45 }]}>
                      <Text style={styles.avatarText}>{f.name.slice(0, 1).toUpperCase()}</Text>
                    </View>
                    <View style={{ flex: 1, minWidth: 0 }}>
                      <Text style={[styles.name, !on && { color: v4.text2 }]} numberOfLines={1}>
                        {f.name}
                      </Text>
                      <Text style={styles.where} numberOfLines={1}>
                        {where(f)}
                      </Text>
                    </View>
                    {on ? <Ionicons name="navigate" size={18} color={v4.accent} /> : null}
                  </Pressable>
                );
              })
            )}
          </View>

          {!meetup && here.length ? (
            <Pressable onPress={pick} accessibilityRole="button" style={styles.btn}>
              <LitFill />
              <Ionicons name="map" size={17} color={v4.onAccent} />
              <Text style={styles.btnText}>Alege locul întâlnirii</Text>
            </Pressable>
          ) : null}
          {error ? <Text style={styles.err}>{error}</Text> : null}

          <View style={styles.list}>
            <View style={styles.toggle}>
              <Text style={styles.toggleText}>Arată prietenii pe hartă</Text>
              <Switch value={shown} onValueChange={setShown} trackColor={{ true: 'rgba(0,224,90,0.3)', false: 'rgba(255,255,255,0.18)' }} thumbColor={v4.text} {...WEB_THUMB} accessibilityLabel="Arată prietenii pe hartă" />
            </View>
          </View>
        </ScrollView>
      </Glass>
    </ZoomModal>
  );
}

const styles = StyleSheet.create({
  // meniu lângă butonul Prieteni (popover), nu foaie de jos: colțuri peste tot, fără mâner
  sheet: { borderRadius: 30, paddingHorizontal: 16, paddingTop: 16, paddingBottom: 16, maxHeight: 640 },
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 },
  title: { fontFamily: v4fonts.display, fontSize: 32, lineHeight: 35, letterSpacing: -0.8, color: v4.text },
  x: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(255,255,255,0.08)' },
  meet: { flexDirection: 'row', alignItems: 'center', gap: 12, borderRadius: 24, padding: 14, ...LIT },
  meetKicker: { fontFamily: v4fonts.bold, fontSize: 11, letterSpacing: 0.6, color: v4.onAccent, opacity: 0.7 },
  meetText: { fontFamily: v4fonts.display, fontSize: 19, letterSpacing: -0.2, lineHeight: 23, color: v4.onAccent },
  meetBtn: { height: 44, paddingHorizontal: 14, borderRadius: 999, justifyContent: 'center', backgroundColor: 'rgba(0,224,90,0.16)' },
  meetBtnText: { fontFamily: v4fonts.bold, fontSize: 14, color: v4.onAccent },
  list: { borderRadius: 24, backgroundColor: v4.glass, borderWidth: 1, borderColor: v4.glassEdge },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 14, paddingVertical: 12, minHeight: 60 },
  sep: { borderTopWidth: 1, borderTopColor: v4.glassEdge },
  avatar: { width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center', backgroundColor: v4.softBg, borderWidth: 1, borderColor: v4.softEdge },
  avatarText: { fontFamily: v4fonts.display, fontSize: 17, letterSpacing: -0.2, color: v4.soft },
  name: { fontFamily: v4fonts.bold, fontSize: 16, color: v4.text },
  where: { fontFamily: v4fonts.body, fontSize: 13, color: v4.text2, marginTop: 2 },
  empty: { alignItems: 'center', gap: 8, padding: 20 },
  muted: { fontFamily: v4fonts.body, fontSize: 14, color: v4.text2 },
  btn: { height: 50, borderRadius: 999, flexDirection: 'row', gap: 8, alignItems: 'center', justifyContent: 'center', ...LIT },
  btnText: { fontFamily: v4fonts.bold, fontSize: 16, color: v4.onAccent },
  err: { fontFamily: v4fonts.medium, fontSize: 14, color: v4.bad },
  toggle: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, paddingHorizontal: 14, minHeight: 56, paddingVertical: 8 },
  toggleText: { fontFamily: v4fonts.bold, fontSize: 15, color: v4.text },
});
