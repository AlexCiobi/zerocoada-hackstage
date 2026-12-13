import type { ReactNode } from 'react';
import { StyleSheet, Text, View, type ImageSourcePropType } from 'react-native';

import { Backdrop } from '@/components/v4/Backdrop';
import { TopBar } from '@/components/v4/TopBar';
import { useHeaderBottom, useTabBarSpace } from '@/lib/layout';
import { fonts, v4 } from '@/theme';

// Erou v4 (INTERFATA.md): titlu pe două rânduri, al doilea lila, peste poza de fundal.
type Props = { title: string; accent?: string; subtitle?: string; photo?: ImageSourcePropType; children?: ReactNode };

export function Screen({ title, accent, subtitle, photo, children }: Props) {
  const tabSpace = useTabBarSpace();
  const headerBottom = useHeaderBottom();
  return (
    <View style={styles.safe}>
      {photo ? <Backdrop source={photo} /> : null}
      <TopBar right="clock" />
      <View style={[styles.body, { paddingTop: headerBottom + 28, paddingBottom: tabSpace }]}>
        <Text style={styles.title}>
          {title}
          {accent ? <Text style={{ color: v4.text2 }}>{'\n' + accent}</Text> : null}
        </Text>
        {subtitle ? <Text style={styles.subtitle}>{subtitle}</Text> : null}
        {children}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: v4.ink },
  body: { flex: 1, paddingHorizontal: 16, gap: 12, width: '100%', maxWidth: 560, alignSelf: 'center' },
  title: { fontFamily: fonts.title, fontSize: 38, lineHeight: 42, letterSpacing: -1, color: v4.text },
  subtitle: { fontFamily: fonts.body, fontSize: 16, color: v4.text2 },
});
