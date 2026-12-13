import { Platform, StyleSheet, View } from 'react-native';
import { Inter_400Regular, Inter_500Medium, Inter_600SemiBold, Inter_700Bold } from '@expo-google-fonts/inter';
import { useFonts } from 'expo-font';
import { DarkTheme, Stack, ThemeProvider, usePathname } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';

import { startClock } from '@/lib/clock';
import { CSS_SPRING, CSS_SPRING_MS } from '@/lib/motion';
import { ChatSheetProvider } from '@/lib/chatSheet';
import { FriendsProvider } from '@/lib/friends';
import { MessagesProvider } from '@/lib/messages';
import { PositionProvider } from '@/lib/position';
import { RouteProvider } from '@/lib/route';
import { UserProvider, useUser } from '@/lib/user';
import { DESKTOP_COLUMN, useDesktop } from '@/lib/desktop';
import { MapPane } from '@/app/(tabs)/harta';
import { colors } from '@/theme';

export { ErrorBoundary } from 'expo-router';

SplashScreen.preventAutoHideAsync();
// Ora festivalului pornește o dată pentru toată sesiunea, indiferent de tabul deschis.
startClock();

// Pe web: apăsarea coboară repede (120 ms, fără arc), eliberarea revine cu arcul real din motion.tsx (linear(), ca în iOS).
if (Platform.OS === 'web' && typeof document !== 'undefined' && !document.getElementById('zc-motion')) {
  const st = document.createElement('style');
  st.id = 'zc-motion';
  st.textContent = `[role="button"],[role="tab"],[role="link"]{transition:transform ${CSS_SPRING_MS}ms ${CSS_SPRING},opacity .2s ease,background-color .25s ease,box-shadow .3s ease}`
    + '[role="button"]:active,[role="tab"]:active,[role="link"]:active{transition-duration:120ms,.2s,.25s,.3s;transition-timing-function:cubic-bezier(.3,0,.4,1),ease,ease,ease}'
    + 'html{-webkit-font-smoothing:antialiased;font-feature-settings:"cv11","ss01"}'
    + '@media (prefers-reduced-motion:reduce){[role="button"],[role="tab"],[role="link"]{transition:none}}';
  document.head.appendChild(st);
}

const theme = {
  ...DarkTheme,
  colors: {
    ...DarkTheme.colors,
    background: colors.bg,
    card: colors.surface,
    border: colors.line,
    text: colors.text,
    primary: colors.accent,
  },
};

export default function RootLayout() {
  const [loaded, error] = useFonts({
    Inter_400Regular,
    Inter_500Medium,
    Inter_600SemiBold,
    Inter_700Bold,
  });

  useEffect(() => {
    if (error) throw error;
  }, [error]);

  useEffect(() => {
    if (loaded) SplashScreen.hideAsync();
  }, [loaded]);

  if (!loaded) return null;

  return (
    <UserProvider>
      <PositionProvider>
        <RouteProvider>
          <FriendsProvider>
          <MessagesProvider>
            <ChatSheetProvider>
              <Shell />
            </ChatSheetProvider>
          </MessagesProvider>
          </FriendsProvider>
        </RouteProvider>
      </PositionProvider>
    </UserProvider>
  );
}

/** Telefon: o coloană de 430 px centrată. Desktop (web, ecran lat): coloana în stânga, harta mare în dreapta. */
function Shell() {
  const desktop = useDesktop();
  const { user } = useUser();
  const path = usePathname();
  // ecranul barmanilor rămâne pe toată lățimea, fără hartă
  const isBar = path.startsWith('/bar');
  const showMap = desktop && !!user && !isBar;
  return (
    <View style={[frame.outer, showMap && frame.outerDesktop]}>
      <View style={[frame.phone, showMap && frame.column, isBar && frame.full]}>
        <RootNav />
      </View>
      {showMap ? (
        <View style={frame.mapPane}>
          <MapPane desktop />
        </View>
      ) : null}
    </View>
  );
}

const frame = StyleSheet.create({
  outer: { flex: 1, backgroundColor: '#000', alignItems: 'center' },
  outerDesktop: { flexDirection: 'row', alignItems: 'stretch' },
  column: { flexGrow: 0, flexShrink: 0, flexBasis: DESKTOP_COLUMN, width: DESKTOP_COLUMN, maxWidth: DESKTOP_COLUMN, borderLeftWidth: 0, position: 'relative' },
  full: { maxWidth: '100%', borderLeftWidth: 0, borderRightWidth: 0 },
  mapPane: { flexGrow: 1, flexShrink: 1, flexBasis: 0, minWidth: 0, position: 'relative', overflow: 'hidden' },
  phone: { flex: 1, width: '100%', maxWidth: 430, overflow: 'hidden', backgroundColor: colors.bg, ...(Platform.OS === 'web' ? { borderLeftWidth: 1, borderRightWidth: 1, borderColor: 'rgba(255,255,255,0.08)' } : null) },
});

function RootNav() {
  const { user, ready } = useUser();
  if (!ready) return null;

  return (
    <ThemeProvider value={theme}>
      <StatusBar style="light" />
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.bg } }}>
        <Stack.Protected guard={!!user}>
          <Stack.Screen name="(tabs)" />
        </Stack.Protected>
        <Stack.Protected guard={!user}>
          <Stack.Screen name="intrare" />
        </Stack.Protected>
        {/* Ecranul barmanilor (laptop): nu cere intrare în aplicație. */}
        <Stack.Screen name="bar/index" />
        <Stack.Screen name="bar/[id]" />
      </Stack>
    </ThemeProvider>
  );
}
