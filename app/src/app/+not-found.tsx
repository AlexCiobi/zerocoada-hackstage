import { Link } from 'expo-router';
import { StyleSheet, Text } from 'react-native';

import { Screen } from '@/components/Screen';
import { colors, fonts } from '@/theme';

export default function NotFound() {
  return (
    <Screen title="Nu există" subtitle="Pagina asta nu e în aplicație.">
      <Link href="/" style={styles.link}>
        <Text style={styles.link}>Înapoi la Acum</Text>
      </Link>
    </Screen>
  );
}

const styles = StyleSheet.create({
  link: { fontFamily: fonts.bodyBold, fontSize: 15, color: colors.accent },
});
