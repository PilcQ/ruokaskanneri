import * as Haptics from 'expo-haptics';
import { Image } from 'expo-image';
import { router, Stack, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ResultView } from '@/components/ResultView';
import { BigButton } from '@/components/ui';
import { isIngredientsStale } from '@/domain/product';
import { evaluateForProfiles } from '@/engine/allergenEngine';
import { classifyOrigin, isFinnishGs1Prefix } from '@/engine/originClassifier';
import type { EngineInput } from '@/engine/types';
import { lookupProductForUser } from '@/services/ownCorrections';
import type { CachedLookupResult } from '@/services/productCache';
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
    lookupProductForUser(code).then((result) => {
      if (alive) setLoaded({ code, attempt, result });
    });
    return () => {
      alive = false;
    };
  }, [code, attempt]);

  // Back from "Korjaa": reload quietly so the user's correction shows at once.
  const firstFocus = useRef(true);
  useFocusEffect(
    useCallback(() => {
      if (firstFocus.current) {
        firstFocus.current = false;
        return;
      }
      let alive = true;
      lookupProductForUser(code).then((r) => {
        if (alive) setLoaded((l) => (l && l.code === code ? { ...l, result: r } : l));
      });
      return () => {
        alive = false;
      };
    }, [code]),
  );

  const result = loaded && loaded.code === code && loaded.attempt === attempt ? loaded.result : null;
  const load = () => setAttempt((a) => a + 1);

  const product = result?.status === 'found' ? result.product : null;
  const hasText = !!product?.ingredientsText;

  const input = useMemo<EngineInput | null>(
    () =>
      product && hasText
        ? {
            text: product.ingredientsText,
            source: product.ownCorrection?.fields.includes('ingredients')
              ? 'manual'
              : product.verificationStatus === 'community_ocr_unverified'
                ? 'ocr'
                : 'database',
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
        manualCountry: product?.originCountry,
        manufacturingPlacesTags: product?.manufacturingPlacesTags,
        originsTags: product?.originsTags,
        countriesTags: product?.countriesTags,
      }),
    [product],
  );

  // Save to history once per lookup, and again if a correction changed the verdict or the flag.
  // Haptics only for the first result of a product.
  const saved = useRef<string | null>(null);
  const buzzed = useRef<string | null>(null);
  useEffect(() => {
    if (!product || !input) return;
    const top = evaluateForProfiles(input, activeProfiles)[0].result;
    const key = `${product.gtin}|${top.light}|${origin.flag}|${product.name ?? ''}`;
    if (saved.current === key) return;
    saved.current = key;
    addHistory({
      gtin: product.gtin,
      name: product.name ?? product.gtin,
      light: top.light,
      headline: top.headline,
      flag: origin.flag || undefined,
      imageUrl: product.imageUrl ?? undefined,
    });
    if (buzzed.current === product.gtin) return;
    buzzed.current = product.gtin;
    // Feel the verdict before reading it: success, warning or error buzz.
    const feedback =
      top.light === 'GREEN'
        ? Haptics.NotificationFeedbackType.Success
        : top.light === 'RED'
          ? Haptics.NotificationFeedbackType.Error
          : Haptics.NotificationFeedbackType.Warning;
    Haptics.notificationAsync(feedback).catch(() => {});
  }, [product, input, activeProfiles, addHistory, origin.flag]);

  const scopeOf = (field: 'ingredients' | 'origin') =>
    product?.ownCorrection?.fields.includes(field)
      ? ('own' as const)
      : product?.groupCorrection?.fields.includes(field)
        ? ('group' as const)
        : undefined;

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
    const own = product.ownCorrection;
    if (own) {
      notes.push(
        '"Vain sinulle" -merkityt tiedot ovat omia korjauksiasi. Muut näkevät ne, kun ylläpito on tarkistanut ne.',
      );
    }
    const group = product.groupCorrection;
    if (group) {
      notes.push(
        `"Vain ryhmässä" -merkityt tiedot ovat ryhmäsi lisäyksiä${group.by ? ` (lisääjä: ${group.by})` : ''}. Muut näkevät ne, kun ylläpito on tarkistanut ne.`,
      );
    }
    const ownText = !!own?.fields.includes('ingredients') || !!group?.fields.includes('ingredients');
    if (!ownText && product.verificationStatus === 'community_verified') {
      notes.push('Ainesosateksti on käyttäjän tarkistama.');
    }
    if (!ownText && product.verificationStatus === 'community_ocr_unverified') {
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
  const editParams = {
    gtin: code,
    text: product?.ingredientsText ?? '',
    name: product?.name ?? '',
    // Prefill the picker only with a choice a user made; database origins stay untouched.
    zone: product?.originZone ?? '',
    country: product?.originCountry ?? '',
  };
  const goEdit = () => router.push({ pathname: '/manual', params: editParams });
  const goEditOrigin = () => router.push({ pathname: '/manual', params: { ...editParams, focus: 'origin' } });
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
          <View style={styles.header}>
            {product.imageUrl ? (
              // Helps to check at a glance that the scan matched the package in hand.
              <Image
                source={{ uri: product.imageUrl }}
                style={styles.photo}
                contentFit="contain"
                transition={150}
                accessibilityLabel={`Tuotekuva: ${product.name ?? 'tuote'}`}
              />
            ) : null}
            <View style={{ flex: 1 }}>
              <Text style={styles.name}>{product.name ?? 'Nimetön tuote'}</Text>
              <Text style={styles.meta}>
                {product.brand ? `${product.brand} · ` : ''}EAN {product.gtin}
              </Text>
            </View>
          </View>
        ) : null}

        {input ? (
          <ResultView
            input={input}
            origin={origin}
            gtin={product?.gtin}
            notes={notes}
            onEditIngredients={goEdit}
            onEditOrigin={goEditOrigin}
            originScope={scopeOf('origin')}
            ingredientsScope={scopeOf('ingredients')}
          />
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
  header: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  photo: { width: 88, height: 88, borderRadius: 12, backgroundColor: '#fff', borderWidth: 1, borderColor: C.border },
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
