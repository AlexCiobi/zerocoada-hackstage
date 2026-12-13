import { Tabs } from 'expo-router';

import { CapsuleTabBar } from '@/components/v4/CapsuleTabBar';
import { ChatSheet } from '@/components/v4/ChatSheet';
import { MessageBanner } from '@/components/v4/MessageBanner';
import { v4 } from '@/theme';

// Taburi vizibile: Acum · Hartă · Plecare. Comenzi (butonul „Comandă” din fișa locului de pe hartă) sunt pagini fără tab.
const TABS: { name: string; title: string; hidden?: boolean }[] = [
  { name: 'index', title: 'Acum' },
  { name: 'harta', title: 'Hartă' },
  { name: 'comenzi', title: 'Comenzi', hidden: true },
  { name: 'transport', title: 'Plecare' },
];

export default function TabLayout() {
  return (
    <Tabs
      // capsula (cu butonul de chat în capătul din dreapta), banda cu mesajul organizatorului și foaia chatului, deasupra tuturor ecranelor
      tabBar={(props) => (
        <>
          <MessageBanner />
          <CapsuleTabBar {...props} />
          <ChatSheet />
        </>
      )}
      // ca în iOS: tabul se schimbă instant (cross-fade-ul de ~220 ms se simțea ca o întârziere)
      screenOptions={{ headerShown: false, sceneStyle: { backgroundColor: v4.ink }, animation: 'none' }}>
      {TABS.map((t) => (
        <Tabs.Screen
          key={t.name}
          name={t.name}
          options={{
            title: t.title,
            href: t.hidden ? null : undefined,
            // toate ecranele se montează de la pornire: tabul se deschide imediat (harta dă și poziția)
            lazy: false,
          }}
        />
      ))}
    </Tabs>
  );
}
