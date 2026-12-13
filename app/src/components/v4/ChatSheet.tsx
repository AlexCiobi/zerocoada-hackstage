import Ionicons from '@expo/vector-icons/Ionicons';
import { useEffect } from 'react';
import { ActivityIndicator, Animated, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import type { Optiune } from '../../../../shared/types';
import ChatScreen from '@/chat/ChatScreen';
import { LIT, LitFill } from '@/components/v4/Lit';
import { useChatSheet } from '@/lib/chatSheet';
import { API_URL } from '@/lib/api';
import { rememberPress, useZoom } from '@/lib/motion';
import { usePosition } from '@/lib/position';
import { useRoute } from '@/lib/route';
import { useUser } from '@/lib/user';
import { v4, v4fonts } from '@/theme';


/** Butonul rotund de chat, mereu în capătul din dreapta al capsulei de taburi. */
export function ChatTabButton() {
  const { open } = useChatSheet();
  return (
    <Pressable onPress={() => open()} onPressIn={rememberPress} accessibilityRole="button" accessibilityLabel="Întreabă asistentul" style={({ pressed }) => [styles.fab, pressed && { transform: [{ scale: 0.96 }] }]}>
      <LitFill />
      <Ionicons name="chatbubble-ellipses" size={24} color={v4.onAccent} />
    </Pressable>
  );
}

/** Foaia de jos cu chatul (sus la 58 px, colțuri 34). ChatScreen rămâne montat, ca să-și păstreze conversația. */
export function ChatSheet() {
  const { visible, close, seed, seedKey } = useChatSheet();
  const { user } = useUser();
  const position = usePosition();
  const { startRoute } = useRoute();
  const { top } = useSafeAreaInsets();
  // se deschide din butonul apăsat (zoom ca în iOS) și se strânge înapoi în el
  const z = useZoom(visible);

  useEffect(() => {
    if (!visible || Platform.OS !== 'web') return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && close();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [visible, close]);

  // Din fișa chatului: aceeași pornire ca în Caută, apoi închidem foaia ca omul să vadă traseul.
  const showOnMap = (o: Optiune) => {
    close();
    startRoute(o);
  };

  return (
    // zIndex 50: peste banda cu mesajul organizatorului (30), altfel banda plutea peste chat
    <View style={[StyleSheet.absoluteFill, { zIndex: 50 }]} pointerEvents={visible ? 'auto' : 'none'} accessibilityElementsHidden={!visible} importantForAccessibility={visible ? 'auto' : 'no-hide-descendants'} aria-hidden={!visible}>
      <Animated.View ref={z.shadeRef} style={[styles.shade, { opacity: z.fade }]}>
        <Pressable style={StyleSheet.absoluteFill} onPress={close} accessibilityRole="button" accessibilityLabel="Închide chatul" />
      </Animated.View>
      {/* închis: nimic din foaie nu prinde atingeri (box-none ar lăsa copiii să le prindă și ar bloca bara de taburi) */}
      <View style={[styles.sheetBox, { top: top + 58 }]} pointerEvents={visible ? 'box-none' : 'none'}>
      <Animated.View ref={z.zoomRef} style={[styles.sheet, z.zoom]} accessibilityViewIsModal={visible}>
        <View style={styles.head}>
          <View style={styles.grab} />
          <Text style={styles.title} accessibilityRole="header">
            Întreabă
          </Text>
          <Pressable onPress={close} accessibilityRole="button" accessibilityLabel="Închide chatul" hitSlop={8} style={styles.round}>
            <Ionicons name="chevron-down" size={20} color={v4.text} />
          </Pressable>
        </View>
        <View style={{ flex: 1 }}>
          {user && position ? (
            <ChatScreen key={seedKey} userId={user.id} position={position} apiUrl={API_URL} onShowOnMap={showOnMap} initialMessages={seed ?? undefined} />
          ) : (
            <View style={styles.center}>
              <ActivityIndicator color={v4.accent} />
              <Text style={styles.muted}>Se încarcă poziția…</Text>
            </View>
          )}
        </View>
      </Animated.View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  fab: {
    width: 52,
    height: 52,
    borderRadius: 26,
    ...LIT,
    alignItems: 'center',
    justifyContent: 'center',
  },
  shade: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, zIndex: 40, backgroundColor: 'rgba(2,3,2,0.55)' },
  sheetBox: { position: 'absolute', left: 0, right: 0, maxWidth: 640, marginHorizontal: 'auto', bottom: 0, zIndex: 41 },
  sheet: {
    flex: 1,
    borderTopLeftRadius: 34,
    borderTopRightRadius: 34,
    overflow: 'hidden',
    backgroundColor: '#1A1C1A',
    borderWidth: 1,
    borderBottomWidth: 0,
    borderColor: v4.glassEdge,
  },
  head: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingTop: 18, paddingBottom: 8, paddingLeft: 20, paddingRight: 14 },
  grab: { position: 'absolute', top: 7, left: '50%', width: 40, height: 5, marginLeft: -20, borderRadius: 3, backgroundColor: 'rgba(255,255,255,0.22)' },
  title: { flex: 1, fontFamily: v4fonts.display, fontSize: 22, letterSpacing: -0.3, color: v4.text },
  round: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: v4.glass, borderWidth: 1, borderColor: v4.glassEdge },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 8 },
  muted: { fontFamily: v4fonts.body, fontSize: 15, color: v4.text2 },
});
