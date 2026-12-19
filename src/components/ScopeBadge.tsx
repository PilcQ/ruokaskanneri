import { StyleSheet, Text, View } from 'react-native';

import { C } from '@/theme/colors';

import { Icon } from './Icon';

export type DataScope = 'own' | 'group';

const TEXT: Record<DataScope, { label: string; a11y: string }> = {
  own: { label: 'Vain sinulle', a11y: 'Oma korjauksesi, näkyy vain sinulle kunnes ylläpito hyväksyy sen' },
  group: { label: 'Vain ryhmässä', a11y: 'Ryhmäsi lisäys, näkyy vain ryhmälle kunnes ylläpito hyväksyy sen' },
};

/**
 * Marks data a user added that an admin has not approved yet. Approved data has no badge.
 * See docs/kayttajien-lisaykset.md.
 */
export function ScopeBadge({ scope }: { scope: DataScope }) {
  return (
    <View style={styles.badge} accessible accessibilityLabel={TEXT[scope].a11y}>
      <Icon name={scope === 'own' ? 'account-outline' : 'account-group-outline'} size={16} color={C.scope} />
      <Text style={styles.label}>{TEXT[scope].label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 12,
    backgroundColor: C.scopeSoft,
    borderWidth: 1,
    borderColor: C.scope,
  },
  label: { fontSize: 14, fontWeight: '800', color: C.scope },
});
