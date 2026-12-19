import { useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';

import { ResultView } from '@/components/ResultView';
import { BigButton, Chip, Section, styles as ui } from '@/components/ui';
import { EXAMPLES, type ExampleText } from '@/engine/examples';
import { classifyOrigin, type OriginZone } from '@/engine/originClassifier';
import type { EngineInput } from '@/engine/types';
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
  const { gtin } = useLocalSearchParams<{ gtin?: string }>();
  const [text, setText] = useState('');
  const [zone, setZone] = useState<Zone | null>(null);
  const [example, setExample] = useState<ExampleText | null>(null);
  const [name, setName] = useState('');
  const [saveState, setSaveState] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  const supabase = useMemo(() => readSupabaseConfig(), []);
  // Example texts are made up: never let them be saved under a real barcode.
  const isExampleText = EXAMPLES.some((ex) => ex.text.trim() === text.trim());
  const canSave = !!gtin && !!supabase && text.trim().length >= 3 && !isExampleText && saveState !== 'saving';
  const onEdit = <T,>(setter: (v: T) => void) => (v: T) => {
    setter(v);
    if (saveState !== 'saving') setSaveState('idle');
  };

  const save = async () => {
    if (!gtin || !supabase) return;
    setSaveState('saving');
    const r = await submitProduct(
      { gtin, name: name.trim() || null, ingredientsText: text.trim(), originZone: zone, userConfirmed: true, ocrUncertain: false },
      supabase,
    );
    setSaveState(r.ok ? 'saved' : 'error');
  };

  const input = useMemo<EngineInput>(
    () => ({
      text,
      // Examples may simulate a photo read so the uncertainty rules can be tried.
      source: example && example.text === text ? example.source : 'manual',
      ocrConfidence: example && example.text === text ? example.ocrConfidence : undefined,
      isUncertain: example && example.text === text ? example.isUncertain : undefined,
    }),
    [text, example],
  );
  const origin = useMemo(() => classifyOrigin({ manualZone: zone ?? undefined }), [zone]);

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView contentContainerStyle={styles.container} keyboardShouldPersistTaps="handled">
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
              icon="💾"
              label={saveState === 'saving' ? 'Tallennetaan…' : 'Tarkistin tekstin – tallenna'}
              onPress={save}
              disabled={!canSave}
            />
            {isExampleText ? <Text style={ui.muted}>Esimerkkitekstiä ei voi tallentaa tuotteelle.</Text> : null}
            {saveState === 'saved' ? <Text style={styles.ok}>✅ Tallennettu.</Text> : null}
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
