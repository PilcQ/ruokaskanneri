import { Image } from 'expo-image';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { APP_NAME } from '@/constants/app';
import type { WheatStrictness } from '@/engine/types';
import { C, LIGHT_COLORS } from '@/theme/colors';

import { Icon, type IconName } from './Icon';
import { BigButton } from './ui';

const DIETS: { value: WheatStrictness; icon: IconName; title: string; text: string }[] = [
  {
    value: 'STRICT_WHEAT_ALLERGY',
    icon: 'barley-off',
    title: 'Vehnäallergia',
    text: 'Tiukin tarkistus. Epäselvät ainesosat, kuten tärkkelys tai glukoosisiirappi, merkitään punaisella, ellei turvallista alkuperää mainita.',
  },
  {
    value: 'CELIAC_GLUTEN_FREE',
    icon: 'grain',
    title: 'Keliakia (gluteeniton)',
    text: 'Vehnä, ohra, ruis ja kaura tunnistetaan. EU:n mukaan gluteenittomat tärkkelystuotteet, kuten glukoosisiirappi, hyväksytään.',
  },
];

const LIGHTS: { color: string; icon: IconName; title: string; text: string }[] = [
  { color: LIGHT_COLORS.RED, icon: 'close-octagon', title: 'Punainen', text: 'Ei sovi tai alkuperä on epäselvä.' },
  { color: LIGHT_COLORS.ORANGE, icon: 'alert', title: 'Oranssi', text: 'Huomioitavaa, esim. "saattaa sisältää" tai epävarma kuvanluku.' },
  { color: LIGHT_COLORS.GREEN, icon: 'check-circle', title: 'Vihreä', text: 'Sopii valitsemaasi ruokavalioon.' },
];

const STEPS = 3;

export function Welcome({
  diet,
  onChooseDiet,
  onAccept,
}: {
  diet: WheatStrictness;
  onChooseDiet: (d: WheatStrictness) => void;
  onAccept: () => void;
}) {
  const [step, setStep] = useState(0);

  if (step === 0) {
    return (
      <View style={styles.hero}>
        <SafeAreaView style={styles.heroInner}>
          <View style={styles.heroTop}>
            <Image source={require('../../assets/images/splash-icon.png')} style={styles.heroIcon} contentFit="contain" />
            <Text style={styles.heroTitle} accessibilityRole="header">
              {APP_NAME}
            </Text>
            <Text style={styles.heroLead}>Skannaa tuote ja näe heti, sopiiko se ruokavalioosi.</Text>
          </View>
          <View style={styles.heroPoints}>
            {[
              { icon: 'barley' as IconName, text: 'Tunnistaa erityisesti suomalaiset piilovehnät' },
              { icon: 'food-apple-outline' as IconName, text: 'Huomioi myös muut allergiat ja ruokarajoitteet' },
              { icon: 'earth' as IconName, text: 'Auttaa ymmärtämään, mistä tuote on peräisin' },
              { icon: 'wifi-off' as IconName, text: 'Toimii kaupassa myös ilman verkkoa' },
            ].map((p) => (
              <View key={p.text} style={styles.heroPoint}>
                <Icon name={p.icon} size={24} color="#fff" />
                <Text style={styles.heroPointText}>{p.text}</Text>
              </View>
            ))}
          </View>
          <Pressable
            accessibilityRole="button"
            onPress={() => setStep(1)}
            style={({ pressed }) => [styles.heroBtn, pressed && { opacity: 0.85 }]}>
            <Text style={styles.heroBtnLabel}>Aloitetaan</Text>
            <Icon name="arrow-right" size={24} color={C.primary} />
          </Pressable>
        </SafeAreaView>
      </View>
    );
  }

  return (
    <ScrollView contentContainerStyle={styles.container}>
      <Dots step={step} />
      {step === 1 ? (
        <>
          <Text style={styles.title} accessibilityRole="header">
            Mitä tarkistetaan?
          </Text>
          <Text style={styles.lead}>Valitse lähtökohta. Muut allergiat ja tarkemmat asetukset voit lisätä myöhemmin.</Text>
          {DIETS.map((d) => {
            const selected = d.value === diet;
            return (
              <Pressable
                key={d.value}
                accessibilityRole="radio"
                accessibilityState={{ selected }}
                onPress={() => onChooseDiet(d.value)}
                style={({ pressed }) => [styles.option, selected && styles.optionSelected, pressed && { opacity: 0.8 }]}>
                <View style={[styles.optionIcon, selected && { backgroundColor: C.primary }]}>
                  <Icon name={d.icon} size={28} color={selected ? '#fff' : C.primary} />
                </View>
                <View style={{ flex: 1, gap: 4 }}>
                  <Text style={styles.optionTitle}>{d.title}</Text>
                  <Text style={styles.optionText}>{d.text}</Text>
                </View>
                <Icon name={selected ? 'radiobox-marked' : 'radiobox-blank'} size={26} color={C.primary} />
              </Pressable>
            );
          })}
          <BigButton label="Jatka" onPress={() => setStep(2)} />
        </>
      ) : (
        <>
          <Text style={styles.title} accessibilityRole="header">
            Näin luet tuloksen
          </Text>
          {LIGHTS.map((l) => (
            <View key={l.title} style={styles.lightRow}>
              <View style={[styles.lightDot, { backgroundColor: l.color }]}>
                <Icon name={l.icon} size={26} color="#fff" />
              </View>
              <View style={{ flex: 1, gap: 2 }}>
                <Text style={styles.optionTitle}>{l.title}</Text>
                <Text style={styles.optionText}>{l.text}</Text>
              </View>
            </View>
          ))}
          <View style={styles.notice}>
            <View style={styles.noticeHeader}>
              <Icon name="shield-alert-outline" size={22} color={C.orange} />
              <Text style={styles.noticeTitle}>Tärkeää</Text>
            </View>
            <Text style={styles.noticeText}>
              {APP_NAME} on apuväline, ei lääkinnällinen laite. Tiedot tulevat tuotetietokannoista ja kuvista, ja reseptit
              voivat muuttua. Tarkista aina pakkauksen ainesosaluettelo ja toimi oman hoitosuunnitelmasi mukaan.
            </Text>
          </View>
          <BigButton label="Ymmärrän, aloitetaan" onPress={onAccept} />
        </>
      )}
      <Pressable accessibilityRole="button" onPress={() => setStep(step - 1)} style={styles.back}>
        <Text style={styles.backLabel}>Takaisin</Text>
      </Pressable>
    </ScrollView>
  );
}

function Dots({ step }: { step: number }) {
  return (
    <View style={styles.dots} accessibilityLabel={`Vaihe ${step + 1} / ${STEPS}`}>
      {Array.from({ length: STEPS }, (_, i) => (
        <View key={i} style={[styles.dot, i === step && styles.dotActive]} />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  hero: { flex: 1, backgroundColor: C.primary },
  heroInner: { flex: 1, padding: 28, justifyContent: 'space-between' },
  heroTop: { alignItems: 'center', gap: 14, marginTop: 40 },
  heroIcon: { width: 132, height: 132 },
  heroTitle: { color: '#fff', fontSize: 38, fontWeight: '900', letterSpacing: 0.5 },
  heroLead: { color: '#fff', fontSize: 19, textAlign: 'center', opacity: 0.92, lineHeight: 26 },
  heroPoints: { gap: 16, backgroundColor: 'rgba(255,255,255,0.12)', borderRadius: 18, padding: 20 },
  heroPoint: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  heroPointText: { color: '#fff', fontSize: 17, fontWeight: '600', flex: 1 },
  heroBtn: {
    flexDirection: 'row',
    gap: 8,
    backgroundColor: '#fff',
    borderRadius: 16,
    minHeight: 60,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 8,
  },
  heroBtnLabel: { color: C.primary, fontSize: 20, fontWeight: '800' },
  container: { padding: 24, gap: 16, paddingBottom: 48 },
  dots: { flexDirection: 'row', gap: 8, justifyContent: 'center', marginBottom: 4 },
  dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: C.border },
  dotActive: { width: 24, backgroundColor: C.primary },
  title: { fontSize: 28, fontWeight: '900', color: C.text },
  lead: { fontSize: 17, color: C.textMuted, lineHeight: 24 },
  option: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    borderWidth: 2,
    borderColor: C.border,
    borderRadius: 16,
    padding: 16,
    backgroundColor: '#fff',
  },
  optionSelected: { borderColor: C.primary, backgroundColor: '#EEF4FB' },
  optionIcon: {
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: C.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  optionTitle: { fontSize: 18, fontWeight: '800', color: C.text },
  optionText: { fontSize: 15, color: C.textMuted, lineHeight: 21 },
  lightRow: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  lightDot: { width: 52, height: 52, borderRadius: 26, alignItems: 'center', justifyContent: 'center' },
  notice: { backgroundColor: C.orangeSoft, borderRadius: 14, padding: 16, gap: 8, marginTop: 4 },
  noticeHeader: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  noticeTitle: { fontSize: 16, fontWeight: '900', color: C.orange, letterSpacing: 0.4 },
  noticeText: { fontSize: 16, color: C.text, lineHeight: 22 },
  back: { alignSelf: 'center', padding: 12 },
  backLabel: { fontSize: 16, fontWeight: '700', color: C.primary },
});
