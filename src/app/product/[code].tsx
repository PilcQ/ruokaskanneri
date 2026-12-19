import * as Haptics from 'expo-haptics';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ResultView } from '@/components/ResultView';
import { BigButton } from '@/components/ui';
import { isIngredientsStale } from '@/domain/product';
import { evaluateForProfiles } from '@/engine/allergenEngine';
import { classifyOrigin, isFinnishGs1Prefix } from '@/engine/originClassifier';
import type { EngineInput } from '@/engine/types';
import { lookupProductWithCache, type CachedLookupResult } from '@/services/productCache';
import { useAppState } from '@/state/AppState';
import { C } from '@/theme/colors';

export default function ProductScreen() {
  const { code } = useLocalSearchParams<{ code: string }>();
  const { activeProfiles, addHistory } = useAppState();
  const insets = useSafeAreaInsets();
  const [loaded, setLoaded] = useState<{
    code: string;
    attempt: number;
    result: CachedLookupResult;
  } | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let alive = true;
    lookupProductWithCache(code).then((result) => {
      if (alive) setLoaded({ code, attempt, result });
    });
    return () => {
      alive = false;
    };
  }, [code, attempt]);

  const result = loaded && loaded.code === code && loaded.attempt === attempt ? loaded.result : null;
  const load = () => setAttempt((a) => a + 1);

  const product = result?.status === 'found' ? result.product : null;
  const hasText = !!product?.ingredientsText;

  const input = useMemo<EngineInput | null>(
    () =>
      product && hasText
        ? {
            text: product.ingredientsText,
            source: product.verificationStatus === 'community_ocr_unverified' ? 'ocr' : 'database',
            isUncertain: product.ocrUncertain,
            tracesTags: product.tracesTags,
            declaredAllergenTags: product.allergensTags,
          }
        : null,
    [product, hasText],
  );

  const origin = useMemo(
    () =>
      classifyOrigin({
        manualZone: product?.originZone ?? undefined,
        manufacturingPlacesTags: product?.manufacturingPlacesTags,
        originsTags: product?.originsTags,
        countriesTags: product?.countriesTags,
      }),
    [product],
  );

  // Save to history once per lookup.
  const saved = useRef<string | null>(null);
  useEffect(() => {
    if (!product || !input || saved.current === product.gtin) return;
    saved.current = product.gtin;
    const top = evaluateForProfiles(input, activeProfiles)[0].result;
    addHistory({
      gtin: product.gtin,
      name: product.name ?? product.gtin,
      light: top.light,
      headline: top.headline,
      flag: origin.flag || undefined,
    });
    // Feel the verdict before reading it: success, warning or error buzz.
    const feedback =
      top.light === 'GREEN'
        ? Haptics.NotificationFeedbackType.Success
        : top.light === 'RED'
          ? Haptics.NotificationFeedbackType.Error
          : Haptics.NotificationFeedbackType.Warning;
    Haptics.notificationAsync(feedback).catch(() => {});
  }, [product, input, activeProfiles, addHistory, origin.flag]);

  const notes: string[] = [];
  if (product) {
    if (result?.cachedAt) {
      notes.push(
        `Ei verkkoyhteyttä – näytetään ${new Date(result.cachedAt).toLocaleDateString('fi-FI')} tallennettu tieto.`,
      );
    }
    if (product.ingredientsLang && product.ingredientsLang !== 'fi') {
      notes.push('Suomenkielistä ainesosaluetteloa ei löytynyt – tarkistettu muunkielinen teksti.');
    }
    if (product.verificationStatus === 'community_verified') {
      notes.push('Ainesosateksti on käyttäjän tarkistama.');
    }
    if (product.verificationStatus === 'community_ocr_unverified') {
      notes.push('Ainesosateksti on luettu kuvasta, eikä sitä ole vielä vahvistettu.');
    }
    if (isIngredientsStale(product)) {
      notes.push('Tuotetieto on päivitetty yli vuosi sitten – resepti on voinut muuttua.');
    }
    if (origin.zone === 'UNKNOWN' && isFinnishGs1Prefix(product.gtin)) {
      notes.push('Viivakoodi on rekisteröity Suomessa (ei kerro valmistusmaata).');
    }
  }

  const goManual = () => router.push({ pathname: '/manual', params: { gtin: code } });
  const goEdit = () =>
    router.push({
      pathname: '/manual',
      params: { gtin: code, text: product?.ingredientsText ?? '', name: product?.name ?? '' },
    });
  const goPhoto = () => router.push({ pathname: '/manual', params: { gtin: code, photo: '1' } });

  return (
    <View style={{ flex: 1 }}>
      <ScrollView contentContainerStyle={styles.container}>
        <Stack.Screen options={{ title: 'Tulos' }} />

        {!result ? (
          <View style={styles.loading}>
            <ActivityIndicator size="large" color={C.primary} />
            <Text style={styles.loadingText}>Haetaan tuotetietoja…</Text>
          </View>
        ) : null}

        {product ? (
          <View>
            <Text style={styles.name}>{product.name ?? 'Nimetön tuote'}</Text>
            <Text style={styles.meta}>
              {product.brand ? `${product.brand} · ` : ''}EAN {product.gtin}
            </Text>
          </View>
        ) : null}

        {input ? (
          <ResultView input={input} origin={origin} gtin={product?.gtin} notes={notes} onEditIngredients={goEdit} />
        ) : null}

        {result && !input && result.status !== 'error' ? (
          <View style={styles.missing}>
            <Text style={styles.missingTitle}>{product ? 'Ainesosaluettelo puuttuu' : 'Tuotetta ei löytynyt'}</Text>
            <Text style={styles.missingText}>
              {product
                ? 'Tuotteelle ei löytynyt ainesosatietoja. Kuvaa pakkauksen ainesosaluettelo, niin tarkistamme sen.'
                : `Viivakoodia ${code} ei löytynyt tuotetietokannasta. Kuvaa pakkauksen ainesosaluettelo, niin tarkistamme sen.`}
            </Text>
            <BigButton icon="camera-outline" label="Ota kuva tuoteselosteesta" onPress={goPhoto} />
            <BigButton
              icon="keyboard-outline"
              label="Kirjoita ainesosat käsin"
              variant="secondary"
              onPress={goManual}
            />
          </View>
        ) : null}

        {result?.status === 'error' ? (
          <View style={styles.missing}>
            <Text style={styles.missingTitle}>Tuotetietoja ei saatu haettua</Text>
            <Text style={styles.missingText}>{result.message}. Tarkista verkkoyhteys.</Text>
            <BigButton icon="refresh" label="Yritä uudelleen" onPress={load} />
            <BigButton icon="camera-outline" label="Ota kuva tuoteselosteesta" variant="secondary" onPress={goPhoto} />
            <BigButton
              icon="keyboard-outline"
              label="Kirjoita ainesosat käsin"
              variant="secondary"
              onPress={goManual}
            />
          </View>
        ) : null}

      </ScrollView>
      {result ? (
        // Kept in reach of the thumb: in a store the next scan is the most common action.
        <View style={[styles.bottomBar, { paddingBottom: Math.max(insets.bottom, 12) }]}>
          {/* Secondary while the screen asks for a photo, so the two main actions don't compete. */}
          <BigButton
            icon="barcode-scan"
            label="Skannaa seuraava"
            variant={input ? 'primary' : 'secondary'}
            onPress={() => router.replace('/scan')}
          />
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { padding: 16, gap: 14, paddingBottom: 32 },
  bottomBar: {
    paddingHorizontal: 16,
    paddingTop: 12,
    backgroundColor: C.bg,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: C.border,
  },
  loading: { alignItems: 'center', gap: 12, paddingVertical: 48 },
  loadingText: { fontSize: 18, color: C.textMuted },
  name: { fontSize: 24, fontWeight: '900', color: C.text },
  meta: { fontSize: 15, color: C.textMuted },
  missing: {
    gap: 12,
    backgroundColor: C.surface,
    borderRadius: 16,
    padding: 16,
  },
  missingTitle: { fontSize: 22, fontWeight: '900', color: C.text },
  missingText: { fontSize: 17, color: C.text },
});
