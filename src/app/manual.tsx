import { useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';

import { ResultView } from '@/components/ResultView';
import { Chip, Section, styles as ui } from '@/components/ui';
import { EXAMPLES, type ExampleText } from '@/engine/examples';
import { classifyOrigin, type OriginZone } from '@/engine/originClassifier';
import type { EngineInput } from '@/engine/types';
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
        {gtin ? <Text style={ui.muted}>Viivakoodi {gtin}</Text> : null}

        <Section title="Ainesosaluettelo">
          <TextInput
            value={text}
            onChangeText={setText}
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
                onPress={() => setZone(zone === o.value ? null : o.value)}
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
                  setText(ex.text);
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
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: { padding: 16, gap: 20, paddingBottom: 60 },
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
