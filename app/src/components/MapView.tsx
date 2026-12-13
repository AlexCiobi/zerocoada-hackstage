import { useEffect, useRef, type ComponentType, type Ref } from 'react';
import { StyleSheet, type StyleProp, type ViewStyle } from 'react-native';
import { WebView } from 'react-native-webview';

import { MAP_ORIGIN, attachMap, mapSrc, receiveFromMap } from '@/lib/map';
import { colors } from '@/theme';

// shortcut: tipurile react-native-webview 14 dau props `never` cu TS 6 (intersecția iOS/Android/Windows).
// Tip local cu exact ce folosim; de scos când pachetul își repară tipurile.
type WebViewHandle = { injectJavaScript(js: string): void };
type WebViewLiteProps = {
  ref?: Ref<WebViewHandle>;
  source: { uri: string };
  originWhitelist: string[];
  onMessage: (e: { nativeEvent: { data: string } }) => void;
  geolocationEnabled?: boolean;
  javaScriptEnabled?: boolean;
  domStorageEnabled?: boolean;
  style?: StyleProp<ViewStyle>;
  containerStyle?: StyleProp<ViewStyle>;
};
const WebViewLite = WebView as unknown as ComponentType<WebViewLiteProps>;

/** iPhone/Android: WebView cu MAP_URL?mode=user. */
/** Inset-urile se folosesc doar la prima randare: o schimbare ulterioară nu reîncarcă harta. */
export function MapView({ insetTop, insetBottom }: { insetTop: number; insetBottom: number }) {
  const src = useRef(mapSrc(insetTop, insetBottom)).current;
  const web = useRef<WebViewHandle>(null);

  useEffect(() => {
    // Harta ascultă pe window și pe document (Android), deci un MessageEvent pe ambele.
    attachMap((msg) => {
      const data = JSON.stringify(msg);
      web.current?.injectJavaScript(
        `(function(){var d=${JSON.stringify(data)};window.dispatchEvent(new MessageEvent('message',{data:d}));document.dispatchEvent(new MessageEvent('message',{data:d}));})();true;`,
      );
    });
    return () => attachMap(null);
  }, []);

  return (
    <WebViewLite
      ref={web}
      source={{ uri: src }}
      originWhitelist={[MAP_ORIGIN || '*']}
      onMessage={(e) => receiveFromMap(e.nativeEvent.data)}
      geolocationEnabled
      javaScriptEnabled
      domStorageEnabled
      style={styles.web}
      containerStyle={styles.web}
    />
  );
}

const styles = StyleSheet.create({ web: { flex: 1, backgroundColor: colors.bg } });
