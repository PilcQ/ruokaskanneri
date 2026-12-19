import { ScrollView, StyleSheet, Text, View } from 'react-native';

import { APP_NAME } from '@/constants/app';
import { C } from '@/theme/colors';

import { Icon, type IconName } from './Icon';
import { BigButton } from './ui';

const POINTS: { icon: IconName; title: string; text: string }[] = [
  {
    icon: 'traffic-light',
    title: 'Liikennevalo kertoo heti',
    text: 'Skannaa viivakoodi, niin näet punaisen, oranssin tai vihreän tuloksen omalle ruokavaliollesi.',
  },
  {
    icon: 'barley',
    title: 'Piilovehnät tunnistetaan',
    text: 'Tärkkelys, glukoosisiirappi, maltodekstriini ja muut epäselvät ainesosat merkitään, ellei turvallista alkuperää mainita.',
  },
  {
    icon: 'package-variant-closed',
    title: 'Pakkaus on aina viimeinen sana',
    text: 'Tiedot tulevat tuotetietokannoista ja kuvista, ja reseptit voivat muuttua. Tarkista aina pakkauksen ainesosaluettelo.',
  },
];

export function Welcome({ onAccept }: { onAccept: () => void }) {
  return (
    <ScrollView contentContainerStyle={styles.container}>
      <Text style={styles.title} accessibilityRole="header">
        Tervetuloa
      </Text>
      <Text style={styles.lead}>
        {APP_NAME} on nopea apu ruokakauppaan, kun jokainen ainesosa ratkaisee.
      </Text>

      {POINTS.map((p) => (
        <View key={p.title} style={styles.point}>
          <View style={styles.pointIcon}>
            <Icon name={p.icon} size={28} color={C.primary} />
          </View>
          <View style={{ flex: 1, gap: 2 }}>
            <Text style={styles.pointTitle}>{p.title}</Text>
            <Text style={styles.pointText}>{p.text}</Text>
          </View>
        </View>
      ))}

      <View style={styles.notice}>
        <Text style={styles.noticeTitle}>Tärkeää</Text>
        <Text style={styles.noticeText}>
          {APP_NAME} on apuväline, ei lääkinnällinen laite. Se ei korvaa pakkausmerkintöjen lukemista eikä
          lääkärin tai ravitsemusterapeutin ohjeita. Vakavassa allergiassa toimi aina oman hoitosuunnitelmasi mukaan.
        </Text>
      </View>

      <BigButton label="Ymmärrän, aloitetaan" onPress={onAccept} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { padding: 24, gap: 18, paddingBottom: 48 },
  title: { fontSize: 30, fontWeight: '900', color: C.text, marginTop: 8 },
  lead: { fontSize: 18, color: C.textMuted },
  point: { flexDirection: 'row', gap: 14, alignItems: 'flex-start' },
  pointIcon: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: C.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pointTitle: { fontSize: 18, fontWeight: '800', color: C.text },
  pointText: { fontSize: 16, color: C.text, lineHeight: 22 },
  notice: { backgroundColor: C.orangeSoft, borderRadius: 14, padding: 16, gap: 6 },
  noticeTitle: { fontSize: 16, fontWeight: '900', color: C.orange, letterSpacing: 0.4 },
  noticeText: { fontSize: 16, color: C.text, lineHeight: 22 },
});
