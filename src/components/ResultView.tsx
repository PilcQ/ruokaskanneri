import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { evaluateForProfiles } from '@/engine/allergenEngine';
import type { OriginResult } from '@/engine/originClassifier';
import type { EngineInput, Finding } from '@/engine/types';
import { useAppState } from '@/state/AppState';
import { C, LIGHT_COLORS } from '@/theme/colors';

import { AlternativeProductsSlot } from './AlternativeProductsSlot';
import { Icon, type IconName } from './Icon';
import { IngredientText } from './IngredientText';
import { OriginCard } from './OriginCard';
import type { DataScope } from './ScopeBadge';
import { TrafficLightCard } from './TrafficLightCard';

const FINDING_ICON: Record<Finding['kind'], { name: IconName; color: string }> = {
  CONTAINS: { name: 'close-octagon', color: C.red },
  UNCLEAR_ORIGIN: { name: 'alert-octagon', color: C.red },
  TRACE: { name: 'alert', color: C.orange },
  EXTRA: { name: 'alert-circle', color: C.orange },
  UNCERTAIN_TEXT: { name: 'magnify-scan', color: C.orange },
  SAFE_EXCEPTION: { name: 'check-circle', color: C.green },
  INFO: { name: 'information-outline', color: C.primary },
};

export function ResultView({
  input,
  origin,
  gtin,
  notes = [],
  onEditIngredients,
  onEditOrigin,
  originScope,
  ingredientsScope,
}: {
  input: EngineInput;
  origin: OriginResult;
  gtin?: string | null;
  notes?: string[];
  onEditIngredients?: () => void;
  onEditOrigin?: () => void;
  /** Set while the field shows the user's (or group's) own, not yet approved data. */
  originScope?: DataScope;
  ingredientsScope?: DataScope;
}) {
  const { activeProfiles } = useAppState();
  const results = useMemo(() => evaluateForProfiles(input, activeProfiles), [input, activeProfiles]);
  const [showWhy, setShowWhy] = useState(false);
  const primary = results[0];
  const multi = results.length > 1;

  return (
    <View style={styles.wrap}>
      <TrafficLightCard result={primary.result} profileName={multi ? primary.profile.name : undefined} />

      {multi
        ? results.slice(1).map(({ profile, result }) => (
            <View key={profile.id} style={[styles.miniRow, { borderLeftColor: LIGHT_COLORS[result.light] }]}>
              <Text style={styles.miniName}>{profile.name}</Text>
              <Text style={styles.miniHeadline}>{result.headline}</Text>
            </View>
          ))
        : null}

      {notes.map((n) => (
        <View key={n} style={styles.note}>
          <Icon name="information-outline" size={20} color={C.primary} />
          <Text style={styles.noteText}>{n}</Text>
        </View>
      ))}

      {primary.result.findings.length > 0 ? (
        <View style={styles.why}>
          <Pressable accessibilityRole="button" onPress={() => setShowWhy((v) => !v)} style={styles.whyToggle}>
            <View style={styles.findingRow}>
              <Icon name={showWhy ? 'chevron-down' : 'chevron-right'} size={22} color={C.primary} />
              <Text style={styles.whyTitle}>Miksi tämä tulos?</Text>
            </View>
          </Pressable>
          {showWhy
            ? primary.result.findings.map((f, i) => (
                <View key={`${f.kind}-${f.start}-${i}`} style={styles.findingRow}>
                  <Icon name={FINDING_ICON[f.kind]?.name ?? 'circle-small'} size={20} color={FINDING_ICON[f.kind]?.color ?? C.text} />
                  <Text style={styles.finding}>
                    <Text style={styles.findingLabel}>{f.label}</Text> – {f.explanation}
                  </Text>
                </View>
              ))
            : null}
        </View>
      ) : null}

      <OriginCard origin={origin} onEdit={onEditOrigin ?? onEditIngredients} scope={originScope} />

      {input.text ? (
        <IngredientText
          text={input.text}
          highlights={primary.result.highlights}
          onEdit={onEditIngredients}
          scope={ingredientsScope}
        />
      ) : null}

      {primary.result.light === 'RED' ? <AlternativeProductsSlot result={primary.result} gtin={gtin} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 14 },
  miniRow: { borderLeftWidth: 8, backgroundColor: C.surface, borderRadius: 10, padding: 12, gap: 2 },
  miniName: { fontSize: 14, fontWeight: '800', color: C.textMuted },
  miniHeadline: { fontSize: 17, fontWeight: '800', color: C.text },
  note: { flexDirection: 'row', gap: 8, backgroundColor: C.surface, padding: 12, borderRadius: 10 },
  noteText: { flex: 1, fontSize: 15, color: C.text },
  why: { backgroundColor: C.surface, borderRadius: 12, padding: 12, gap: 8 },
  whyToggle: { minHeight: 36, justifyContent: 'center' },
  whyTitle: { fontSize: 17, fontWeight: '800', color: C.primary },
  findingRow: { flexDirection: 'row', gap: 8, alignItems: 'flex-start' },
  finding: { flex: 1, fontSize: 16, color: C.text, lineHeight: 22 },
  findingLabel: { fontWeight: '800' },
});
