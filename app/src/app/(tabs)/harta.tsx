import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Redirect } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';

import { MapNotice } from '@/components/MapNotice';
import { MapView } from '@/components/MapView';
import { RouteBanner } from '@/components/RouteBanner';
import { FriendsSheet } from '@/components/v4/FriendsSheet';
import { MapQuickPanel } from '@/components/v4/MapQuickPanel';
import { MapTopBar } from '@/components/v4/MapTopBar';
import { SosButton } from '@/components/v4/Sos';
import { useDesktop } from '@/lib/desktop';
import { useTabBarSpace } from '@/lib/layout';
import { onMapMessage } from '@/lib/map';
import { setMapLayout } from '@/lib/mapLayout';
import { useRoute } from '@/lib/route';
import { v4 } from '@/theme';

const INSET_TOP = 110;
// Dacă panoul nu poate fi măsurat repede (tab ascuns), folosim înălțimea lui obișnuită.
const PANEL_FALLBACK = 114; // măsurat pe web la 390 px după compactare (12 dec)
const MEASURE_WAIT_MS = 1200;

/** Tabul Hartă. Pe desktop harta stă mereu în dreapta (MapPane din _layout), deci tabul trimite înapoi la Acum. */
export default function MapTab() {
  const desktop = useDesktop();
  if (desktop) return <Redirect href="/" />;
  return <MapPane />;
}

/** Harta cu tot ce plutește peste ea. Pe desktop nu are capsula de taburi sub ea, deci lasă doar o margine mică jos. */
export function MapPane({ desktop = false }: { desktop?: boolean }) {
  const phoneTabSpace = useTabBarSpace();
  const tabSpace = desktop ? 16 : phoneTabSpace;
  const { active } = useRoute();
  const [sheetOpen, setSheetOpen] = useState(false);
  const [friendsOpen, setFriendsOpen] = useState(false);
  const [panelH, setPanelH] = useState<number | null>(null); // prima măsurare: pentru inset_bottom (fix)
  const [panelNow, setPanelNow] = useState(0); // înălțimea curentă: pentru butonul de chat
  const [insetBottom, setInsetBottom] = useState<number | null>(null);

  // Fișa locului (harta) și panoul nostru nu stau deodată pe ecran.
  useEffect(
    () =>
      onMapMessage((msg) => {
        // fișa prietenului folosește aceeași foaie ca fișa locului (CONTRACT §11)
        if (msg.type === 'placeOpened' || msg.type === 'friendClicked') setSheetOpen(true);
        else if (msg.type === 'placeClosed') setSheetOpen(false);
      }),
    [],
  );

  // inset_bottom = panoul + spațiul taburilor, fixat o singură dată (contract §6: se citește doar din URL,
  // deci nu-l schimbăm când se deschide sau se închide fișa, ca harta să nu se reîncarce).
  useEffect(() => {
    if (insetBottom !== null) return;
    if (panelH && panelH > 0) setInsetBottom(panelH + tabSpace);
    else {
      const t = setTimeout(() => setInsetBottom((v) => v ?? PANEL_FALLBACK + tabSpace), MEASURE_WAIT_MS);
      return () => clearTimeout(t);
    }
  }, [panelH, tabSpace, insetBottom]);

  const panelVisible = !sheetOpen && !active;
  useEffect(() => {
    setMapLayout({ panelVisible, sheetOpen, panelBottomSpace: panelNow ? panelNow + tabSpace : 0 });
  }, [panelVisible, sheetOpen, panelNow, tabSpace]);
  useEffect(() => () => setMapLayout({ sheetOpen: false }), []);

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <View style={styles.map}>
        {insetBottom !== null ? <MapView insetTop={INSET_TOP} insetBottom={insetBottom} /> : null}
        {active ? <RouteBanner /> : <MapTopBar hideClock={desktop} onFriends={() => setFriendsOpen(true)} />}
        <SosButton />
        <MapNotice />
        <MapQuickPanel visible={panelVisible} bottom={tabSpace} onHeight={(h) => {
            if (h <= 0) return;
            setPanelNow(h);
            setPanelH((p) => p ?? h);
          }} />
      </View>
      <FriendsSheet visible={friendsOpen} onClose={() => setFriendsOpen(false)} />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: v4.ink },
  map: { flex: 1 },
});
