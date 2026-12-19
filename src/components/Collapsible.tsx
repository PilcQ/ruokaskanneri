import { useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { C } from '@/theme/colors';

import { Icon, type IconName } from './Icon';

/** A section that shows only its title and count until opened, so long lists don't fill the page. */
export function Collapsible({
  title,
  icon,
  count,
  initiallyOpen = false,
  children,
}: {
  title: string;
  icon: IconName;
  count?: number;
  initiallyOpen?: boolean;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(initiallyOpen);
  return (
    <View style={styles.wrap}>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        accessibilityLabel={count === undefined ? title : `${title}, ${count}`}
        onPress={() => setOpen((o) => !o)}
        style={({ pressed }) => [styles.header, pressed && { opacity: 0.7 }]}>
        <Icon name={icon} size={24} color={C.primary} />
        <Text style={styles.title}>{title}</Text>
        {count !== undefined ? (
          <View style={styles.count}>
            <Text style={styles.countText}>{count}</Text>
          </View>
        ) : null}
        <Icon name={open ? 'chevron-up' : 'chevron-down'} size={26} color={C.textMuted} />
      </Pressable>
      {open ? <View style={styles.body}>{children}</View> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { backgroundColor: C.surface, borderRadius: 16, overflow: 'hidden' },
  header: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 60, paddingHorizontal: 16 },
  title: { flex: 1, fontSize: 18, fontWeight: '800', color: C.text },
  count: {
    minWidth: 32,
    paddingHorizontal: 8,
    height: 28,
    borderRadius: 14,
    backgroundColor: '#fff',
    alignItems: 'center',
    justifyContent: 'center',
  },
  countText: { fontSize: 15, fontWeight: '800', color: C.text },
  body: { paddingHorizontal: 16, paddingBottom: 16, gap: 4, backgroundColor: C.surface },
});
