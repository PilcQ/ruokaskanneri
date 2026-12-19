import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import {
  choiceForCountry,
  orderedCountries,
  QUICK_PICKS,
  sameChoice,
  searchCountries,
  type OriginChoice,
} from '@/constants/originChoices';
import { flagEmoji } from '@/engine/originClassifier';
import { C } from '@/theme/colors';

import { Icon } from './Icon';

/** Countries shown before "Näytä kaikki maat". */
const SHORT_LIST = 10;

function Option({
  flag,
  label,
  selected,
  onPress,
}: {
  flag: string;
  label: string;
  selected: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityState={{ selected }}
      accessibilityLabel={label}
      onPress={onPress}
      style={({ pressed }) => [styles.option, selected && styles.optionSelected, pressed && styles.pressed]}>
      <Text style={styles.flag} accessible={false}>
        {flag}
      </Text>
      <Text style={[styles.optionLabel, selected && styles.optionLabelSelected]}>{label}</Text>
      {selected ? <Icon name="check" size={20} color="#fff" /> : null}
    </Pressable>
  );
}

/**
 * Origin picker: the user's quick picks first (Suomi, Viro, Ruotsi, Pohjoismaat, Eurooppa,
 * Muu maailma), then single countries, most common first, with search.
 */
export function CountryPicker({
  value,
  onChange,
}: {
  value: OriginChoice | null;
  onChange: (v: OriginChoice | null) => void;
}) {
  const quickSelected = QUICK_PICKS.some((q) => sameChoice(q, value));
  const [open, setOpen] = useState(!!value && !quickSelected);
  const [query, setQuery] = useState('');
  const [showAll, setShowAll] = useState(false);

  const list = useMemo(() => {
    if (query.trim()) return searchCountries(query);
    const all = orderedCountries();
    return showAll ? all : all.slice(0, SHORT_LIST);
  }, [query, showAll]);

  const toggle = (v: OriginChoice) => onChange(sameChoice(v, value) ? null : v);

  return (
    <View style={styles.wrap} accessibilityRole="radiogroup">
      <View style={styles.grid}>
        {QUICK_PICKS.map((q) => (
          <Option key={q.key} flag={q.flag} label={q.label} selected={sameChoice(q, value)} onPress={() => toggle(q)} />
        ))}
        <Option
          flag="🔎"
          label={open ? 'Piilota muut maat' : 'Muu maa…'}
          selected={false}
          onPress={() => setOpen((o) => !o)}
        />
      </View>

      {open ? (
        <View style={styles.more}>
          <TextInput
            value={query}
            onChangeText={setQuery}
            placeholder="Hae maata, esim. Saksa"
            placeholderTextColor={C.textMuted}
            style={styles.search}
            autoCorrect={false}
            accessibilityLabel="Hae maata"
          />
          <View style={styles.grid}>
            {list.map((c) => (
              <Option
                key={c.code}
                flag={flagEmoji(c.code)}
                label={c.nameFi}
                selected={sameChoice(choiceForCountry(c), value)}
                onPress={() => toggle(choiceForCountry(c))}
              />
            ))}
          </View>
          {!query.trim() && !showAll ? (
            <Pressable accessibilityRole="button" onPress={() => setShowAll(true)} style={styles.showAll}>
              <Text style={styles.showAllText}>Näytä kaikki maat</Text>
            </Pressable>
          ) : null}
          {query.trim() && list.length === 0 ? (
            <Text style={styles.empty}>
              Maata ei löytynyt. Valitse lähin alue yllä (esim. Eurooppa tai Muu maailma).
            </Text>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 12 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  option: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    minHeight: 48,
    paddingHorizontal: 14,
    borderRadius: 24,
    borderWidth: 2,
    borderColor: C.border,
    backgroundColor: '#fff',
  },
  optionSelected: { backgroundColor: C.primary, borderColor: C.primary },
  optionLabel: { fontSize: 16, fontWeight: '600', color: C.text },
  optionLabelSelected: { color: '#fff' },
  flag: { fontSize: 22 },
  pressed: { opacity: 0.75 },
  more: { gap: 10 },
  search: {
    borderWidth: 2,
    borderColor: C.border,
    borderRadius: 14,
    paddingHorizontal: 14,
    minHeight: 48,
    fontSize: 18,
    color: C.text,
    backgroundColor: '#fff',
  },
  showAll: { minHeight: 44, justifyContent: 'center' },
  showAllText: { fontSize: 16, fontWeight: '700', color: C.primary, textDecorationLine: 'underline' },
  empty: { fontSize: 16, color: C.textMuted },
});
