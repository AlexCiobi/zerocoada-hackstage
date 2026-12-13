import Ionicons from '@expo/vector-icons/Ionicons';
import type { ComponentProps } from 'react';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Linking, Pressable, StyleSheet, Text, View } from 'react-native';

import { PrimaryButton } from '@/components/PrimaryButton';
import { Glass } from '@/components/v4/Glass';
import { fastest } from '@/lib/api';
import { Appear, Morph, rememberPress, ZoomModal } from '@/lib/motion';
import { usePosition } from '@/lib/position';
import { useRoute } from '@/lib/route';
import { sendSos, type SosKind } from '@/lib/sos';
import { useUser } from '@/lib/user';
import { v4, v4fonts } from '@/theme';

type IconName = ComponentProps<typeof Ionicons>['name'];
const KINDS: { kind: SosKind; title: string; hint: string; icon: IconName }[] = [
  { kind: 'medical', title: 'Am nevoie de medic', hint: 'Anunțăm echipa medicală unde ești. Te ghidăm și spre punctul medical.', icon: 'medkit' },
  { kind: 'lost', title: 'M-am pierdut', hint: 'De prieteni sau nu știi unde ești. Anunțăm echipa unde ești.', icon: 'help-buoy' },
  { kind: 'other', title: 'Altă urgență', hint: 'Agresiune, accident, ceva periculos.', icon: 'alert-circle' },
];

type Step = { s: 'choose' } | { s: 'confirm'; kind: SosKind } | { s: 'sending'; kind: SosKind } | { s: 'sent'; kind: SosKind; routed: boolean } | { s: 'error'; kind: SosKind; message: string };

/** Butonul SOS de pe Hartă. Stă în stânga sus, sub simbol sau sub banda de traseu (mereu vizibil). */
export function SosButton() {
  const [open, setOpen] = useState(false);
  const { active } = useRoute();
  return (
    <>
      <Pressable
        onPress={() => setOpen(true)}
        onPressIn={rememberPress}
        accessibilityRole="button"
        accessibilityLabel="SOS, cere ajutor de urgență"
        style={[styles.fab, { top: active ? 88 : 64 }]}>
        <Text style={styles.fabText}>SOS</Text>
      </Pressable>
      <SosSheet visible={open} onClose={() => setOpen(false)} />
    </>
  );
}

function SosSheet({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const { user } = useUser();
  const position = usePosition();
  const { startRoute } = useRoute();
  const [step, setStep] = useState<Step>({ s: 'choose' });
  const sending = useRef(false);

  useEffect(() => {
    if (!visible) return;
    if (step.s !== 'sending') setStep({ s: 'choose' });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible]);

  const send = async (kind: SosKind) => {
    if (sending.current) return; // a doua apăsare nu trimite încă un SOS
    sending.current = true;
    setStep({ s: 'sending', kind });
    try {
      await sendSos(user?.id ?? null, position, kind);
      let routed = false;
      if (kind === 'medical' && user && position) {
        try {
          const [medic] = await fastest({ user_id: user.id, position, place_type: 'medical' });
          if (medic) {
            await startRoute(medic);
            routed = true;
          }
        } catch (e) {
          console.warn('traseu medical:', e instanceof Error ? e.message : e);
        }
      }
      setStep({ s: 'sent', kind, routed });
    } catch (e) {
      setStep({ s: 'error', kind, message: e instanceof Error ? e.message : String(e) });
    } finally {
      sending.current = false;
    }
  };

  const close = () => {
    if (step.s === 'sending') return; // nu închidem cât trimitem
    onClose();
  };

  const chosen = 'kind' in step ? KINDS.find((k) => k.kind === step.kind)! : null;

  return (
    // se deschide din butonul SOS și se strânge înapoi în el
    <ZoomModal visible={visible} onClose={close} kind="popover">
        <Glass style={styles.sheet}>
        <Morph>
          <View style={styles.head}>
            <Text style={styles.kicker}>SOS</Text>
            {step.s !== 'sending' ? (
              <Pressable onPress={close} accessibilityRole="button" accessibilityLabel="Închide" hitSlop={10} style={styles.close}>
                <Ionicons name="close" size={20} color={v4.text} />
              </Pressable>
            ) : null}
          </View>

          {/* fiecare pas nou apare, iar cutia își schimbă înălțimea cu arc */}
          <Appear key={step.s}>
          {step.s === 'choose' ? (
            <>
              <Text style={styles.h}>
                De ce ai{'\n'}
                <Text style={{ color: v4.text2 }}>nevoie?</Text>
              </Text>
              <View style={{ gap: 8, marginTop: 14 }}>
                {KINDS.map((k) => (
                  <Pressable key={k.kind} onPress={() => setStep({ s: 'confirm', kind: k.kind })} accessibilityRole="button" accessibilityLabel={`${k.title}. ${k.hint}`}>
                    {({ pressed }) => (
                      <View style={[styles.option, pressed && { backgroundColor: 'rgba(255,255,255,0.12)' }]}>
                        <View style={styles.optIcon}>
                          <Ionicons name={k.icon} size={22} color={v4.bad} />
                        </View>
                        <View style={{ flex: 1 }}>
                          <Text style={styles.optTitle}>{k.title}</Text>
                          <Text style={styles.optHint}>{k.hint}</Text>
                        </View>
                        <Ionicons name="chevron-forward" size={18} color={v4.text3} />
                      </View>
                    )}
                  </Pressable>
                ))}
              </View>
            </>
          ) : null}

          {step.s === 'confirm' && chosen ? (
            <>
              <Text style={styles.h}>{chosen.title}</Text>
              <Text style={styles.p}>
                Trimitem echipei festivalului {position ? 'locul unde ești acum' : 'cererea (poziția nu e încă disponibilă)'}. Rămâi pe loc dacă poți.
              </Text>
              <View style={{ gap: 8, marginTop: 18 }}>
                <Pressable onPress={() => send(chosen.kind)} accessibilityRole="button" accessibilityLabel={`Trimite SOS: ${chosen.title}`} style={styles.danger}>
                  <Ionicons name="alert" size={20} color="#FFFFFF" />
                  <Text style={styles.dangerText}>Trimite SOS</Text>
                </Pressable>
                <PrimaryButton label="Înapoi" variant="secondary" onPress={() => setStep({ s: 'choose' })} />
              </View>
            </>
          ) : null}

          {step.s === 'sending' ? (
            <View style={styles.center}>
              <ActivityIndicator color={v4.bad} size="large" />
              <Text style={styles.p}>Trimitem cererea…</Text>
            </View>
          ) : null}

          {step.s === 'sent' && chosen ? (
            <View style={styles.center}>
              <Ionicons name="checkmark-circle-outline" size={44} color={v4.ok} />
              <Text style={[styles.h, { textAlign: 'center' }]}>Cerere înregistrată</Text>
              <Text style={[styles.p, { textAlign: 'center' }]}>
                {step.kind === 'medical'
                  ? step.routed
                    ? 'Echipa festivalului o vede împreună cu locul tău. Pe hartă ai drumul spre punctul medical.'
                    : 'Echipa festivalului o vede împreună cu locul tău. Nu am putut desena drumul spre punctul medical, rămâi pe loc.'
                  : 'Echipa festivalului o vede împreună cu locul tău. Rămâi pe loc dacă poți.'}
              </Text>
              <PrimaryButton label={step.kind === 'medical' && step.routed ? 'Vezi drumul' : 'Gata'} onPress={onClose} style={{ alignSelf: 'stretch', marginTop: 8 }} />
            </View>
          ) : null}

          {step.s === 'error' && chosen ? (
            <View style={styles.center}>
              <Ionicons name="cloud-offline" size={40} color={v4.bad} />
              <Text style={[styles.h, { textAlign: 'center' }]}>Nu am putut trimite</Text>
              <Text style={[styles.p, { textAlign: 'center' }]}>Încearcă din nou sau sună la 112.</Text>
              <Text style={styles.err} numberOfLines={2}>{step.message}</Text>
              <Pressable onPress={() => send(chosen.kind)} accessibilityRole="button" style={[styles.danger, { alignSelf: 'stretch' }]}>
                <Ionicons name="refresh" size={20} color="#FFFFFF" />
                <Text style={styles.dangerText}>Încearcă din nou</Text>
              </Pressable>
            </View>
          ) : null}

          </Appear>

          {step.s !== 'sending' && step.s !== 'sent' ? (
            <Pressable onPress={() => Linking.openURL('tel:112')} accessibilityRole="link" accessibilityLabel="Sună la 112" style={styles.call}>
              <Ionicons name="call" size={16} color={v4.text2} />
              <Text style={styles.callText}>Pericol imediat? Sună la 112</Text>
            </Pressable>
          ) : null}
        </Morph>
        </Glass>
    </ZoomModal>
  );
}

const styles = StyleSheet.create({
  fab: {
    position: 'absolute',
    left: 12,
    width: 48,
    height: 48,
    borderRadius: 24,
    // sticlă cu text roșu, ca restul butoanelor de pe hartă; roșul rămâne semnalul de urgență
    backgroundColor: 'rgba(18,20,18,0.72)',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: 'rgba(255,122,110,0.6)',
    shadowColor: '#000',
    shadowOpacity: 0.3,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 5 },
    elevation: 6,
  },
  fabText: { fontFamily: v4fonts.display, fontSize: 15, letterSpacing: -0.2, color: v4.bad},
  sheet: { borderRadius: 32, padding: 20 },
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6 },
  kicker: { fontFamily: v4fonts.bold, fontSize: 15, color: v4.bad },
  close: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(255,255,255,0.07)' },
  h: { fontFamily: v4fonts.display, fontSize: 32, lineHeight: 36, letterSpacing: -0.8, color: v4.text },
  p: { fontFamily: v4fonts.body, fontSize: 16, lineHeight: 23, color: v4.text2, marginTop: 8 },
  option: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 72, padding: 12, borderRadius: 18, backgroundColor: 'rgba(255,255,255,0.07)' },
  optIcon: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(255,59,48,0.14)' },
  optTitle: { fontFamily: v4fonts.bold, fontSize: 16, color: v4.text },
  optHint: { fontFamily: v4fonts.body, fontSize: 13, lineHeight: 18, color: v4.text2, marginTop: 2 },
  danger: { height: 56, borderRadius: 999, backgroundColor: v4.bad, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  dangerText: { fontFamily: v4fonts.bold, fontSize: 17, color: '#FFFFFF' },
  center: { alignItems: 'center', gap: 6, paddingVertical: 8 },
  err: { fontFamily: v4fonts.body, fontSize: 11, color: v4.text3, textAlign: 'center', marginBottom: 6 },
  call: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, marginTop: 14, minHeight: 44 },
  callText: { fontFamily: v4fonts.medium, fontSize: 14, color: v4.text2, textDecorationLine: 'underline' },
});
