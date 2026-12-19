import type { ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View, type ViewStyle } from 'react-native';

import { C } from '@/theme/colors';

import { Icon, type IconName } from './Icon';

export function BigButton({
  label,
  icon,
  onPress,
  variant = 'primary',
  disabled,
  accessibilityHint,
}: {
  label: string;
  icon?: IconName;
  onPress: () => void;
  variant?: 'primary' | 'secondary';
  disabled?: boolean;
  accessibilityHint?: string;
}) {
  const primary = variant === 'primary';
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.bigButton,
        primary ? styles.primary : styles.secondary,
        disabled && styles.disabled,
        pressed && styles.pressed,
      ]}>
      {icon ? <Icon name={icon} size={26} color={primary ? '#fff' : C.primary} /> : null}
      <Text style={[styles.bigLabel, { color: primary ? '#fff' : C.primary }]}>{label}</Text>
    </Pressable>
  );
}

export function Chip({
  label,
  selected,
  onPress,
  tone = 'primary',
}: {
  label: string;
  selected: boolean;
  onPress: () => void;
  tone?: 'primary' | 'red' | 'orange';
}) {
  const bg = tone === 'red' ? C.red : tone === 'orange' ? C.orange : C.primary;
  return (
    <Pressable
      accessibilityRole="checkbox"
      accessibilityState={{ checked: selected }}
      onPress={onPress}
      style={({ pressed }) => [
        styles.chip,
        selected ? { backgroundColor: bg, borderColor: bg } : null,
        pressed && styles.pressed,
      ]}>
      <Text style={[styles.chipLabel, selected && { color: '#fff' }]}>
        {selected ? '✓ ' : ''}
        {label}
      </Text>
    </Pressable>
  );
}

export function Segmented<T extends string>({
  options,
  value,
  onChange,
}: {
  options: { value: T; label: string }[];
  value: T;
  onChange: (v: T) => void;
}) {
  return (
    <View style={styles.segmented} accessibilityRole="radiogroup">
      {options.map((o) => {
        const sel = o.value === value;
        return (
          <Pressable
            key={o.value}
            accessibilityRole="radio"
            accessibilityState={{ selected: sel }}
            onPress={() => onChange(o.value)}
            style={[styles.segment, sel && styles.segmentSelected]}>
            <Text style={[styles.segmentLabel, sel && { color: '#fff' }]}>{o.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export function Section({ title, children, style }: { title?: string; children: ReactNode; style?: ViewStyle }) {
  return (
    <View style={[styles.section, style]}>
      {title ? <Text style={styles.sectionTitle}>{title}</Text> : null}
      {children}
    </View>
  );
}

export const styles = StyleSheet.create({
  bigButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 64,
    borderRadius: 16,
    paddingHorizontal: 20,
    paddingVertical: 14,
    gap: 12,
  },
  primary: { backgroundColor: C.primary },
  secondary: { backgroundColor: '#fff', borderWidth: 2, borderColor: C.primary },
  disabled: { opacity: 0.45 },
  pressed: { opacity: 0.75 },
  bigLabel: { fontSize: 20, fontWeight: '700' },
  chip: {
    borderWidth: 2,
    borderColor: C.border,
    borderRadius: 999,
    paddingHorizontal: 14,
    paddingVertical: 9,
    backgroundColor: '#fff',
  },
  chipLabel: { fontSize: 16, fontWeight: '600', color: C.text },
  segmented: { flexDirection: 'row', borderRadius: 12, borderWidth: 2, borderColor: C.primary, overflow: 'hidden' },
  segment: { flex: 1, paddingVertical: 12, paddingHorizontal: 6, alignItems: 'center', backgroundColor: '#fff' },
  segmentSelected: { backgroundColor: C.primary },
  segmentLabel: { fontSize: 15, fontWeight: '700', color: C.primary, textAlign: 'center' },
  section: { gap: 10 },
  sectionTitle: { fontSize: 18, fontWeight: '800', color: C.text },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  muted: { fontSize: 15, color: C.textMuted },
});
