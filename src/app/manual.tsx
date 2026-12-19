import { Stack, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';

import { Icon } from '@/components/Icon';
import { ResultView } from '@/components/ResultView';
import { BigButton, Chip, Section, styles as ui } from '@/components/ui';
import { EXAMPLES, type ExampleText } from '@/engine/examples';
import { classifyOrigin, type OriginZone } from '@/engine/originClassifier';
import type { EngineInput } from '@/engine/types';
import { defaultReaderDeps } from '@/ocr';
import { captureLabel } from '@/ocr/captureLabel';
import { FAILURE_TEXT, readIngredientLabel, STAGE_TEXT, type LabelReadSuccess, type ReadStage } from '@/ocr/readLabel';
import { readSupabaseConfig, submitProduct } from '@/services/supabaseProducts';
import { C } from '@/theme/colors';

type Zone = Exclude<OriginZone, 'UNKNOWN'>;

const ORIGIN_OPTIONS: { value: Zone; label: string }[] = [
  { value: 'FINLAND', label: '🇫🇮 Suomi' },
  { value: 'NORDIC', label: 'Pohjoismaat' },
  { value: 'EUROPE', label: '🇪🇺 EU' },
  { value: 'WORLD', label: '🌍 Muu' },
];

export default function ManualScreen() {
  const { gtin, photo, text: initialText, name: initialName } = useLocalSearchParams<{
    gtin?: string;
    photo?: string;
    text?: string;
    name?: string;
  }>();
  // When correcting a product, start from its current ingredient text.
  const [text, setText] = useState(initialText ?? '');
  const [zone, setZone] = useState<Zone | null>(null);
  const [example, setExample] = useState<ExampleText | null>(null);
  const [name, setName] = useState(initialName ?? '');
  const [saveState, setSaveState] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  const supabase = useMemo(() => readSupabaseConfig(), []);
  // Photo read: kept until the user confirms the text (then the text counts as typed by them).
  const [read, setRead] = useState<LabelReadSuccess | null>(null);
  const [confirmed, setConfirmed] = useState(false);
  const [stage, setStage] = useState<ReadStage | null>(null);
  const [readError, setReadError] = useState<string | null>(null);
  const fromPhoto = !!read && !confirmed;
  // Example texts are made up: never let them be saved under a real barcode.
  const isExampleText = EXAMPLES.some((ex) => ex.text.trim() === text.trim());
  const canSave = !!gtin && !!supabase && text.trim().length >= 3 && !isExampleText && saveState !== 'saving';
  const onEdit = <T,>(setter: (v: T) => void) => (v: T) => {
    setter(v);
    if (saveState !== 'saving') setSaveState('idle');
  };

  const takePhoto = async (source: 'camera' | 'library') => {
    setReadError(null);
    const shot = await captureLabel(source);
    if (!shot.ok) {
      if (shot.reason === 'NO_PERMISSION') setReadError('Kameran käyttöoikeus puuttuu. Salli kamera puhelimen asetuksista.');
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
    if (!gtin || !supabase) return;
    setSaveState('saving');
    const r = await submitProduct(
      {
        gtin,
        name: name.trim() || null,
        ingredientsText: text.trim(),
        originZone: zone,
        userConfirmed,
        ocrUncertain: userConfirmed ? false : !!read?.isUncertain,
      },
      supabase,
    );
    if (r.ok && userConfirmed) setConfirmed(true);
    setSaveState(r.ok ? 'saved' : 'error');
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
  const origin = useMemo(() => classifyOrigin({ manualZone: zone ?? undefined }), [zone]);

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView contentContainerStyle={styles.container} keyboardShouldPersistTaps="handled">
        {initialText ? <Stack.Screen options={{ title: 'Korjaa ainesosat' }} /> : null}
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
              <BigButton icon="image-outline" label="Valitse kuva" variant="secondary" onPress={() => takePhoto('library')} />
            </>
          )}
          {readError ? <Text style={styles.err}>{readError}</Text> : null}
          {fromPhoto && read?.isUncertain ? (
            <View style={styles.warnBox}>
              <View style={styles.iconRow}>
                <Icon name="alert" size={22} color={C.orange} />
                <Text style={[styles.warnText, { flex: 1 }]}>Tekstin luku ei ole täysin varma – tarkista korostetut kohdat.</Text>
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

        <Section title="Valmistusmaa">
          <View style={ui.chipRow}>
            {ORIGIN_OPTIONS.map((o) => (
              <Chip
                key={o.value}
                label={o.label}
                selected={zone === o.value}
                onPress={() => onEdit(setZone)(zone === o.value ? null : o.value)}
              />
            ))}
          </View>
        </Section>

        {fromPhoto && !(gtin && supabase) ? (
          <BigButton icon="check-circle-outline" label="Tarkistin tekstin" onPress={() => setConfirmed(true)} disabled={text.trim().length < 3} />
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
            <ResultView input={input} origin={origin} gtin={gtin} />
          </Section>
        ) : null}

        {gtin && supabase ? (
          <Section title="Tallenna muille">
            <Text style={ui.muted}>
              Tarkista, että teksti vastaa pakkausta. Tallennettu tieto näytetään seuraavalla skannauksella kaikille
              käyttäjän tarkistamana.
            </Text>
            <BigButton
              icon="content-save-outline"
              label={saveState === 'saving' ? 'Tallennetaan…' : 'Tarkistin tekstin – tallenna'}
              onPress={() => save(true)}
              disabled={!canSave}
            />
            {fromPhoto ? (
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
            {saveState === 'saved' ? (
              <View style={styles.iconRow}>
                <Icon name="check-circle" size={20} color={C.green} />
                <Text style={styles.ok}>Tallennettu.</Text>
              </View>
            ) : null}
            {saveState === 'error' ? <Text style={styles.err}>Tallennus epäonnistui. Yritä uudelleen.</Text> : null}
          </Section>
        ) : null}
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
  warnBox: { backgroundColor: C.orangeSoft, borderColor: C.orange, borderWidth: 2, borderRadius: 14, padding: 12, gap: 6 },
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
