import { Stack, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';

import { Icon } from '@/components/Icon';
import { ResultView } from '@/components/ResultView';
import { CountryPicker } from '@/components/CountryPicker';
import { BigButton, Chip, Section, styles as ui } from '@/components/ui';
import { sameChoice, type OriginChoice, type Zone } from '@/constants/originChoices';
import { EXAMPLES, type ExampleText } from '@/engine/examples';
import { classifyOrigin } from '@/engine/originClassifier';
import type { EngineInput } from '@/engine/types';
import { defaultReaderDeps } from '@/ocr';
import { captureLabel } from '@/ocr/captureLabel';
import { FAILURE_TEXT, readIngredientLabel, STAGE_TEXT, type LabelReadSuccess, type ReadStage } from '@/ocr/readLabel';
import { saveOwnCorrection, sendPendingCorrections } from '@/services/ownCorrections';
import { readSupabaseConfig } from '@/services/supabaseProducts';
import { C } from '@/theme/colors';

const ZONES: Zone[] = ['FINLAND', 'NORDIC', 'EUROPE', 'WORLD'];

function initialOrigin(zone?: string, country?: string): OriginChoice | null {
  if (!zone || !ZONES.includes(zone as Zone)) return null;
  return { zone: zone as Zone, country: country && /^[A-Z]{2}$/.test(country) ? country : null };
}

export default function ManualScreen() {
  const {
    gtin,
    photo,
    text: initialText,
    name: initialName,
    zone: initialZone,
    country: initialCountry,
    focus,
  } = useLocalSearchParams<{
    gtin?: string;
    photo?: string;
    text?: string;
    name?: string;
    zone?: string;
    country?: string;
    /** 'origin' when opened from the origin card's Korjaa. */
    focus?: string;
  }>();
  const startOrigin = useMemo(() => initialOrigin(initialZone, initialCountry), [initialZone, initialCountry]);
  // When correcting a product, start from its current ingredient text.
  const [text, setText] = useState(initialText ?? '');
  const [origin, setOrigin] = useState<OriginChoice | null>(startOrigin);
  const [example, setExample] = useState<ExampleText | null>(null);
  const [name, setName] = useState(initialName ?? '');
  const [saveState, setSaveState] = useState<'idle' | 'saving' | 'sent' | 'queued' | 'error'>('idle');
  const supabase = useMemo(() => readSupabaseConfig(), []);
  // Photo read: kept until the user confirms the text (then the text counts as typed by them).
  const [read, setRead] = useState<LabelReadSuccess | null>(null);
  const [confirmed, setConfirmed] = useState(false);
  const [stage, setStage] = useState<ReadStage | null>(null);
  const [readError, setReadError] = useState<string | null>(null);
  const fromPhoto = !!read && !confirmed;
  // Example texts are made up: never let them be saved under a real barcode.
  const isExampleText = EXAMPLES.some((ex) => ex.text.trim() === text.trim());
  // Only what the user actually changed is saved and sent for review.
  const ingredientsChanged = text.trim().length >= 3 && text.trim() !== (initialText ?? '').trim();
  const originChanged = !!origin && !sameChoice(origin, startOrigin);
  const canSave =
    !!gtin && (ingredientsChanged || originChanged) && !(ingredientsChanged && isExampleText) && saveState !== 'saving';
  const onEdit =
    <T,>(setter: (v: T) => void) =>
    (v: T) => {
      setter(v);
      if (saveState !== 'saving') setSaveState('idle');
    };

  const takePhoto = async (source: 'camera' | 'library') => {
    setReadError(null);
    const shot = await captureLabel(source);
    if (!shot.ok) {
      if (shot.reason === 'NO_PERMISSION')
        setReadError('Kameran käyttöoikeus puuttuu. Salli kamera puhelimen asetuksista.');
      if (shot.reason === 'FAILED') setReadError('Kuvan ottaminen epäonnistui. Yritä uudelleen.');
      return;
    }
    setStage('reading');
    const r = await readIngredientLabel(shot.image, defaultReaderDeps(supabase, setStage));
    setStage(null);
    if (!r.ok) {
      setReadError(FAILURE_TEXT[r.reason]);
      return;
    }
    setExample(null);
    setRead(r);
    setConfirmed(false);
    setText(r.text);
    setSaveState('idle');
  };

  const save = async (userConfirmed: boolean) => {
    if (!gtin) return;
    setSaveState('saving');
    try {
      await saveOwnCorrection({
        gtin,
        name: name.trim() || null,
        ingredientsText: ingredientsChanged ? text.trim() : null,
        originZone: originChanged ? origin!.zone : null,
        originCountry: originChanged ? origin!.country : null,
        userConfirmed,
        ocrUncertain: userConfirmed ? false : !!read?.isUncertain,
      });
    } catch {
      setSaveState('error');
      return;
    }
    if (userConfirmed) setConfirmed(true);
    // Sending is best effort: offline, it goes later (next save or app start).
    const sent = await sendPendingCorrections().catch(() => null);
    setSaveState(sent && sent.pending === 0 && supabase ? 'sent' : 'queued');
  };

  const input = useMemo<EngineInput>(
    () =>
      fromPhoto && read
        ? { text, source: read.source, ocrConfidence: read.ocrConfidence, isUncertain: read.isUncertain }
        : {
            text,
            // Examples may simulate a photo read so the uncertainty rules can be tried.
            source: example && example.text === text ? example.source : 'manual',
            ocrConfidence: example && example.text === text ? example.ocrConfidence : undefined,
            isUncertain: example && example.text === text ? example.isUncertain : undefined,
          },
    [text, example, fromPhoto, read],
  );
  const originResult = useMemo(
    () => classifyOrigin({ manualZone: origin?.zone, manualCountry: origin?.country }),
    [origin],
  );
  const originFirst = focus === 'origin';
  const saveSection = gtin ? (
    <Section title="Tallenna korjaus">
      <Text style={ui.muted}>
        Korjaus näkyy heti sinulle. Se lähetetään myös ylläpidolle, ja muut käyttäjät näkevät sen vasta, kun ylläpito on
        tarkistanut sen. Tallennamme vain tuotetiedot, emme allergioitasi.
      </Text>
      <BigButton
        icon="content-save-outline"
        label={
          saveState === 'saving'
            ? 'Tallennetaan…'
            : ingredientsChanged
              ? 'Tarkistin tekstin – tallenna'
              : 'Tallenna korjaus'
        }
        onPress={() => save(true)}
        disabled={!canSave}
      />
      {fromPhoto && ingredientsChanged ? (
        <BigButton
          icon="pencil-outline"
          label="Tallenna tarkistamatta"
          variant="secondary"
          onPress={() => save(false)}
          disabled={!canSave}
          accessibilityHint="Tallentuu kuvasta luettuna, vahvistamattomana tietona"
        />
      ) : null}
      {isExampleText ? <Text style={ui.muted}>Esimerkkitekstiä ei voi tallentaa tuotteelle.</Text> : null}
      {saveState === 'sent' || saveState === 'queued' ? (
        <View style={styles.iconRow} accessibilityLiveRegion="polite">
          <Icon name="check-circle" size={20} color={C.green} />
          <Text style={[styles.ok, { flex: 1 }]}>
            {saveState === 'sent'
              ? 'Tallennettu ja lähetetty ylläpidolle tarkistettavaksi.'
              : 'Tallennettu puhelimeesi. Lähetämme sen tarkistettavaksi, kun verkko on käytettävissä.'}
          </Text>
        </View>
      ) : null}
      {saveState === 'error' ? <Text style={styles.err}>Tallennus epäonnistui. Yritä uudelleen.</Text> : null}
    </Section>
  ) : null;
  const originSection = (
    <Section title="Alkuperämaa">
      <CountryPicker value={origin} onChange={onEdit(setOrigin)} />
    </Section>
  );

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView contentContainerStyle={styles.container} keyboardShouldPersistTaps="handled">
        {originFirst ? (
          <Stack.Screen options={{ title: 'Korjaa alkuperä' }} />
        ) : initialText ? (
          <Stack.Screen options={{ title: 'Korjaa ainesosat' }} />
        ) : null}
        {originFirst ? originSection : null}
        {originFirst ? saveSection : null}
        {!originFirst ? (
          <Section title="Kuva tuoteselosteesta">
            {stage ? (
              <View style={styles.reading} accessibilityLiveRegion="polite">
                <ActivityIndicator size="large" color={C.primary} />
                <Text style={styles.readingText}>{STAGE_TEXT[stage]}</Text>
              </View>
            ) : (
              <>
                <BigButton
                  icon="camera-outline"
                  label="Ota kuva tuoteselosteesta"
                  variant={photo || !text ? 'primary' : 'secondary'}
                  onPress={() => takePhoto('camera')}
                  accessibilityHint="Kuvaa ainesosaluettelo läheltä ja hyvässä valossa"
                />
                <BigButton
                  icon="image-outline"
                  label="Valitse kuva"
                  variant="secondary"
                  onPress={() => takePhoto('library')}
                />
              </>
            )}
            {readError ? <Text style={styles.err}>{readError}</Text> : null}
            {fromPhoto && read?.isUncertain ? (
              <View style={styles.warnBox}>
                <View style={styles.iconRow}>
                  <Icon name="alert" size={22} color={C.orange} />
                  <Text style={[styles.warnText, { flex: 1 }]}>
                    Tekstin luku ei ole täysin varma – tarkista korostetut kohdat.
                  </Text>
                </View>
                {read.uncertainWords.length > 0 ? (
                  <Text style={styles.warnWords}>Tarkista erityisesti: {read.uncertainWords.join(', ')}</Text>
                ) : null}
              </View>
            ) : null}
            {fromPhoto ? (
              <Text style={ui.muted}>Vertaa tekstiä pakkaukseen ja korjaa virheet ennen kuin luotat tulokseen.</Text>
            ) : null}
          </Section>
        ) : null}

        {gtin ? (
          <Section title={`Tuote (viivakoodi ${gtin})`}>
            <TextInput
              value={name}
              onChangeText={onEdit(setName)}
              placeholder="Tuotteen nimi (valinnainen)"
              placeholderTextColor={C.textMuted}
              style={[styles.input, { minHeight: 0 }]}
              accessibilityLabel="Tuotteen nimi"
            />
          </Section>
        ) : null}

        <Section title="Ainesosaluettelo">
          <TextInput
            value={text}
            onChangeText={onEdit(setText)}
            multiline
            placeholder="Kirjoita tai liitä ainesosat, esim. vehnäjauho, vesi, suola…"
            placeholderTextColor={C.textMuted}
            style={styles.input}
            autoCorrect={false}
            autoCapitalize="none"
            accessibilityLabel="Ainesosaluettelo"
          />
        </Section>

        {!originFirst ? originSection : null}

        {fromPhoto && !gtin ? (
          <BigButton
            icon="check-circle-outline"
            label="Tarkistin tekstin"
            onPress={() => setConfirmed(true)}
            disabled={text.trim().length < 3}
          />
        ) : null}

        {/* Test examples only when not tied to a real product. */}
        {!gtin ? (
          <Section title="Esimerkit (testaa tarkistusta)">
            <View style={ui.chipRow}>
              {EXAMPLES.map((ex) => (
                <Chip
                  key={ex.title}
                  label={ex.title}
                  selected={example?.title === ex.title && text === ex.text}
                  onPress={() => {
                    setExample(ex);
                    onEdit(setText)(ex.text);
                  }}
                />
              ))}
            </View>
          </Section>
        ) : null}

        {text.trim().length > 0 ? (
          <Section title="Tulos">
            <ResultView input={input} origin={originResult} gtin={gtin} />
          </Section>
        ) : null}

        {!originFirst ? saveSection : null}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: { padding: 16, gap: 20, paddingBottom: 60 },
  ok: { fontSize: 16, fontWeight: '700', color: C.green },
  iconRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  reading: { alignItems: 'center', gap: 12, paddingVertical: 24 },
  readingText: { fontSize: 18, color: C.text, fontWeight: '700' },
  warnBox: {
    backgroundColor: C.orangeSoft,
    borderColor: C.orange,
    borderWidth: 2,
    borderRadius: 14,
    padding: 12,
    gap: 6,
  },
  warnText: { fontSize: 17, fontWeight: '800', color: C.text },
  warnWords: { fontSize: 16, color: C.text },
  err: { fontSize: 16, fontWeight: '700', color: C.red },
  input: {
    minHeight: 140,
    borderWidth: 2,
    borderColor: C.border,
    borderRadius: 14,
    padding: 14,
    fontSize: 18,
    color: C.text,
    textAlignVertical: 'top',
    backgroundColor: '#fff',
  },
});
