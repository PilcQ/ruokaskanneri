import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Switch, Text, TextInput, View } from 'react-native';

import { Icon } from '@/components/Icon';
import { BigButton, Chip, Section, Segmented, styles as ui } from '@/components/ui';
import { defaultWheatProfile } from '@/engine/profiles';
import { EU_ALLERGENS } from '@/constants/allergens';
import { ALLERGEN_LABELS_FI, EXTRA_LABELS_FI } from '@/engine/terms';
import type { AllergenId, ExtraId, TraceSetting, UserProfile, WheatStrictness } from '@/engine/types';
import { checkAdmin, wasAdmin } from '@/services/admin';
import { useAppState } from '@/state/AppState';
import { C } from '@/theme/colors';

const ALLERGENS: AllergenId[] = ['wheat', ...EU_ALLERGENS.map((a) => a.id)];
const EXTRAS: ExtraId[] = ['lactose', 'palm_oil', 'sweeteners', 'gelatin'];

const STRICTNESS: { value: WheatStrictness; label: string; help: string }[] = [
  {
    value: 'STRICT_WHEAT_ALLERGY',
    label: 'Vehnäallergia (tiukka)',
    help: 'Myös epäselvät piilovehnät (esim. dekstroosi, maltodekstriini, väkiviinaetikka ilman alkuperää) näytetään punaisena.',
  },
  {
    value: 'CELIAC_GLUTEN_FREE',
    label: 'Keliakia',
    help: 'Gluteeniviljat punaisena. EU:ssa gluteenittomiksi luokitellut tärkkelyshydrolysaatit (dekstroosi, maltodekstriini, glukoosisiirappi) sallitaan.',
  },
];

const TRACE_OPTIONS: { value: TraceSetting; label: string }[] = [
  { value: 'RED', label: 'Punainen' },
  { value: 'ORANGE', label: 'Oranssi' },
  { value: 'ALLOW', label: 'Salli' },
];

const toggle = <T,>(list: T[], v: T) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);

export default function SettingsScreen() {
  const { state, updateProfile, addProfile, removeProfile, setActiveProfileIds } = useAppState();
  const [editingId, setEditingId] = useState(state.profiles[0].id);
  const profile = state.profiles.find((p) => p.id === editingId) ?? state.profiles[0];

  const set = (patch: Partial<UserProfile>) => updateProfile({ ...profile, ...patch });
  const strictHelp = STRICTNESS.find((s) => s.value === profile.wheatStrictness)?.help;

  // The review row shows only for admins (the server checks every call anyway).
  const [isAdmin, setIsAdmin] = useState(false);
  useEffect(() => {
    let alive = true;
    wasAdmin().then((v) => alive && setIsAdmin(v));
    checkAdmin().then((c) => alive && c.status !== 'offline' && setIsAdmin(c.status === 'admin'));
    return () => {
      alive = false;
    };
  }, []);

  return (
    <ScrollView contentContainerStyle={styles.container}>
      <Pressable
        accessibilityRole="button"
        onPress={() => router.push('/ryhma')}
        style={({ pressed }) => [setStyles.groupRow, pressed && { opacity: 0.7 }]}>
        <Icon name="account-group-outline" size={28} color={C.primary} />
        <View style={{ flex: 1 }}>
          <Text style={setStyles.groupTitle}>Oma ryhmä</Text>
          <Text style={setStyles.groupText}>Perhe tai muu ryhmä näkee korjauksesi heti</Text>
        </View>
        <Icon name="chevron-right" size={26} color={C.textMuted} />
      </Pressable>
      {isAdmin ? (
        <Pressable
          accessibilityRole="button"
          onPress={() => router.push('/yllapito')}
          style={({ pressed }) => [setStyles.groupRow, pressed && { opacity: 0.7 }]}>
          <Icon name="clipboard-check-outline" size={28} color={C.primary} />
          <View style={{ flex: 1 }}>
            <Text style={setStyles.groupTitle}>Ylläpito</Text>
            <Text style={setStyles.groupText}>Tarkista käyttäjien lisäykset</Text>
          </View>
          <Icon name="chevron-right" size={26} color={C.textMuted} />
        </Pressable>
      ) : null}

      <Section title="Profiilit">
        {state.profiles.map((p) => {
          const active = state.activeProfileIds.includes(p.id);
          return (
            <View key={p.id} style={[styles.profileRow, p.id === profile.id && styles.profileRowSel]}>
              <Pressable style={{ flex: 1 }} onPress={() => setEditingId(p.id)} accessibilityRole="button">
                <Text style={styles.profileName}>{p.name}</Text>
                <Text style={ui.muted}>{p.id === profile.id ? 'Muokataan' : 'Napauta muokataksesi'}</Text>
              </Pressable>
              <Text style={ui.muted}>Tarkista</Text>
              <Switch
                value={active}
                onValueChange={() => setActiveProfileIds(toggle(state.activeProfileIds, p.id))}
                accessibilityLabel={`Tarkista profiilille ${p.name}`}
              />
            </View>
          );
        })}
        <BigButton
          label="Lisää profiili (esim. perheenjäsen)"
          variant="secondary"
          onPress={() => {
            const p = { ...defaultWheatProfile(`p${Date.now()}`), name: `Profiili ${state.profiles.length + 1}` };
            addProfile(p);
            setEditingId(p.id);
          }}
        />
      </Section>

      <Section title="Profiilin nimi">
        <TextInput
          value={profile.name}
          onChangeText={(name) => set({ name })}
          style={styles.input}
          accessibilityLabel="Profiilin nimi"
        />
      </Section>

      <Section title="Pääallergiat (punainen)">
        <View style={ui.chipRow}>
          {ALLERGENS.map((a) => (
            <Chip
              key={a}
              tone="red"
              label={ALLERGEN_LABELS_FI[a]}
              selected={profile.allergens.includes(a)}
              onPress={() => set({ allergens: toggle(profile.allergens, a) })}
            />
          ))}
        </View>
      </Section>

      <Section title="Vehnän / gluteenin tiukkuustaso">
        <Segmented
          options={STRICTNESS.map(({ value, label }) => ({ value, label }))}
          value={profile.wheatStrictness}
          onChange={(wheatStrictness) => set({ wheatStrictness })}
        />
        <Text style={ui.muted}>{strictHelp}</Text>
      </Section>

      <Section title='"Saattaa sisältää pieniä määriä…"'>
        <Segmented
          options={TRACE_OPTIONS}
          value={profile.traceSetting}
          onChange={(traceSetting) => set({ traceSetting })}
        />
      </Section>

      <Section title="Lisäsuodattimet (oranssi)">
        <View style={ui.chipRow}>
          {EXTRAS.map((e) => (
            <Chip
              key={e}
              tone="orange"
              label={EXTRA_LABELS_FI[e]}
              selected={profile.extras.includes(e)}
              onPress={() => set({ extras: toggle(profile.extras, e) })}
            />
          ))}
        </View>
        <Text style={ui.muted}>Omat vältettävät sanat tai E-koodit pilkulla erotettuna (esim. E621, hiiva):</Text>
        <CustomAvoidInput
          key={profile.id}
          initial={profile.customAvoid}
          onCommit={(customAvoid) => set({ customAvoid })}
        />
      </Section>

      {state.profiles.length > 1 ? (
        <BigButton
          label={`Poista profiili "${profile.name}"`}
          variant="secondary"
          onPress={() => removeProfile(profile.id)}
        />
      ) : null}

      <Text style={styles.disclaimer}>
        Tarkistus perustuu tuotteen ainesosatekstiin ja kiinteisiin sääntöihin. Tarkista aina myös pakkaus – reseptit
        voivat muuttua.
      </Text>
    </ScrollView>
  );
}

/** Remounted per profile (key), so its draft text always starts from that profile's list. */
function CustomAvoidInput({ initial, onCommit }: { initial: string[]; onCommit: (words: string[]) => void }) {
  const [text, setText] = useState(initial.join(', '));
  return (
    <TextInput
      value={text}
      onChangeText={setText}
      onEndEditing={() =>
        onCommit(
          text
            .split(',')
            .map((s) => s.trim())
            .filter((s) => s.length >= 2),
        )
      }
      placeholder="E621, hiiva"
      placeholderTextColor={C.textMuted}
      autoCapitalize="none"
      style={styles.input}
      accessibilityLabel="Omat vältettävät sanat"
    />
  );
}

const styles = StyleSheet.create({
  container: { padding: 16, gap: 24, paddingBottom: 60 },
  profileRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 12,
    borderRadius: 12,
    backgroundColor: C.surface,
    borderWidth: 2,
    borderColor: 'transparent',
  },
  profileRowSel: { borderColor: C.primary },
  profileName: { fontSize: 18, fontWeight: '800', color: C.text },
  input: {
    borderWidth: 2,
    borderColor: C.border,
    borderRadius: 12,
    padding: 12,
    fontSize: 17,
    color: C.text,
    backgroundColor: '#fff',
  },
  disclaimer: { fontSize: 14, color: C.textMuted },
});

const setStyles = StyleSheet.create({
  groupRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 16,
    borderRadius: 16,
    backgroundColor: C.surface,
    minHeight: 64,
  },
  groupTitle: { fontSize: 18, fontWeight: '800', color: C.text },
  groupText: { fontSize: 15, color: C.textMuted },
});
