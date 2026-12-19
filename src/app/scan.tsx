import { CameraView, useCameraPermissions, type BarcodeScanningResult } from 'expo-camera';
import * as Haptics from 'expo-haptics';
import { router } from 'expo-router';
import { useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Icon } from '@/components/Icon';
import { BigButton } from '@/components/ui';
import { parseScannedCode, SUPPORTED_BARCODE_TYPES } from '@/scanner/parseBarcode';
import { C } from '@/theme/colors';

export default function ScanScreen() {
  const [permission, requestPermission] = useCameraPermissions();
  const [torch, setTorch] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  // The camera fires many events per second for the same code; handle only the first.
  const handled = useRef(false);
  const lastRejected = useRef<string | null>(null);

  const onScanned = ({ type, data }: BarcodeScanningResult) => {
    if (handled.current) return;
    const parsed = parseScannedCode(type, data);
    if (parsed.kind === 'gtin') {
      handled.current = true;
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
      router.replace({ pathname: '/product/[code]', params: { code: parsed.gtin } });
      return;
    }
    if (lastRejected.current === data) return;
    lastRejected.current = data;
    setMessage(
      parsed.reason === 'invalid-check-digit'
        ? 'Koodi luettiin virheellisesti – kokeile uudelleen.'
        : 'Tämä koodi ei ole tuotteen viivakoodi. Etsi pakkauksesta EAN-viivakoodi.',
    );
  };

  if (!permission) return <View style={styles.center} />;

  if (!permission.granted) {
    return (
      <SafeAreaView style={styles.center}>
        <Text style={styles.permTitle}>Kameran käyttöoikeus tarvitaan</Text>
        <Text style={styles.permText}>Kameralla luetaan tuotteen viivakoodi. Kuvia ei tallenneta.</Text>
        <BigButton label="Salli kamera" icon="camera" onPress={requestPermission} />
        <BigButton label="Syötä ainesosat käsin" variant="secondary" onPress={() => router.replace('/manual')} />
        <BigButton label="Takaisin" variant="secondary" onPress={() => router.back()} />
      </SafeAreaView>
    );
  }

  return (
    <View style={styles.container}>
      <CameraView
        style={StyleSheet.absoluteFill}
        facing="back"
        enableTorch={torch}
        barcodeScannerSettings={{ barcodeTypes: [...SUPPORTED_BARCODE_TYPES] }}
        onBarcodeScanned={onScanned}
      />
      <SafeAreaView style={styles.overlay} pointerEvents="box-none">
        <View style={styles.topBar}>
          <Pressable accessibilityRole="button" onPress={() => router.back()} style={styles.topBtn}>
            <Icon name="close" size={22} color="#fff" />
            <Text style={styles.topBtnLabel}>Sulje</Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={torch ? 'Sammuta valo' : 'Sytytä valo'}
            onPress={() => setTorch((t) => !t)}
            style={styles.topBtn}>
            <Icon name={torch ? 'flashlight' : 'flashlight-off'} size={22} color="#fff" />
            <Text style={styles.topBtnLabel}>{torch ? 'Valo päällä' : 'Valo'}</Text>
          </Pressable>
        </View>
        <View style={styles.frame} />
        <View style={styles.bottom}>
          <Text style={styles.hint}>Osoita viivakoodia tai QR-koodia</Text>
          {message ? (
            <Text style={styles.message} accessibilityLiveRegion="polite" accessibilityRole="alert">
              {message}
            </Text>
          ) : null}
          <BigButton
            icon="camera-outline"
            label="Ei viivakoodia? Kuvaa tuoteseloste"
            variant="secondary"
            onPress={() => router.replace({ pathname: '/manual', params: { photo: '1' } })}
          />
        </View>
      </SafeAreaView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#000' },
  center: { flex: 1, padding: 24, gap: 14, justifyContent: 'center', backgroundColor: C.bg },
  permTitle: { fontSize: 24, fontWeight: '800', color: C.text },
  permText: { fontSize: 17, color: C.textMuted },
  overlay: { flex: 1, justifyContent: 'space-between', padding: 16 },
  topBar: { flexDirection: 'row', justifyContent: 'space-between' },
  topBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: 'rgba(0,0,0,0.6)', borderRadius: 12, paddingHorizontal: 16, paddingVertical: 12 },
  topBtnLabel: { color: '#fff', fontSize: 17, fontWeight: '700' },
  frame: {
    alignSelf: 'center',
    width: '85%',
    aspectRatio: 1.6,
    borderWidth: 4,
    borderColor: '#fff',
    borderRadius: 18,
  },
  bottom: { gap: 10 },
  hint: { color: '#fff', fontSize: 18, fontWeight: '700', textAlign: 'center' },
  message: {
    color: '#fff',
    backgroundColor: C.orange,
    fontSize: 16,
    fontWeight: '700',
    padding: 12,
    borderRadius: 10,
    textAlign: 'center',
  },
});
