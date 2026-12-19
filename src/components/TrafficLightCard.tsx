import { StyleSheet, Text, View } from 'react-native';

import type { EngineResult, ResultStatus } from '@/engine/types';
import { LIGHT_COLORS } from '@/theme/colors';

import { Icon, type IconName } from './Icon';

const STATUS_META: Record<ResultStatus, { icon: IconName; kicker: string }> = {
  CONTAINS: { icon: 'close-octagon', kicker: 'EI SOVI' },
  UNCLEAR_ORIGIN: { icon: 'alert-octagon', kicker: 'EI SOVI – EPÄSELVÄ AINESOSA' },
  TRACE_RED: { icon: 'alert', kicker: 'KONTAMINAATIORISKI' },
  EXTRA: { icon: 'alert-circle', kicker: 'HUOMIO' },
  TRACE_ORANGE: { icon: 'alert', kicker: 'KONTAMINAATIORISKI' },
  UNCERTAIN_READ: { icon: 'magnify-scan', kicker: 'TARKISTA PAKKAUS' },
  SAFE: { icon: 'check-circle', kicker: 'SOPII' },
  NO_DATA: { icon: 'help-circle', kicker: 'EI TIETOA' },
};

export function TrafficLightCard({ result, profileName }: { result: EngineResult; profileName?: string }) {
  const meta = STATUS_META[result.status];
  return (
    <View
      style={[styles.card, { backgroundColor: LIGHT_COLORS[result.light] }]}
      accessibilityRole="summary"
      accessibilityLabel={`${meta.kicker}. ${result.headline}. ${result.subline ?? ''}`}>
      <View style={styles.row}>
        <Icon name={meta.icon} size={36} color="#fff" />
        <Text style={styles.kicker}>
          {meta.kicker}
          {profileName ? ` · ${profileName}` : ''}
        </Text>
      </View>
      <Text style={styles.headline}>{result.headline}</Text>
      {result.subline ? <Text style={styles.subline}>{result.subline}</Text> : null}
      {result.warnings.map((w) => (
        <Text key={w} style={styles.warning}>
          • {w}
        </Text>
      ))}
      {result.footerNote ? <Text style={styles.footer}>{result.footerNote}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: 20, padding: 20, gap: 8 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  kicker: { color: '#fff', fontSize: 16, fontWeight: '800', letterSpacing: 0.5, flexShrink: 1 },
  headline: { color: '#fff', fontSize: 26, fontWeight: '900', lineHeight: 32 },
  subline: { color: '#fff', fontSize: 18, fontWeight: '600' },
  warning: { color: '#fff', fontSize: 16, fontWeight: '600' },
  footer: { color: '#fff', fontSize: 15, marginTop: 6, opacity: 0.95 },
});
