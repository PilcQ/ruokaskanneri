import { router, useFocusEffect } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';

import { Collapsible } from '@/components/Collapsible';
import { HistoryRow } from '@/components/HistoryRow';
import { Icon, type IconName } from '@/components/Icon';
import { styles as ui } from '@/components/ui';
import { countryByCode, flagEmoji } from '@/engine/originClassifier';
import {
  deleteOwnCorrection,
  listOwnCorrections,
  syncCorrectionStatuses,
  type CorrectionStatus,
  type OwnCorrection,
} from '@/services/ownCorrections';
import { deleteOwnPhoto, listOwnPhotos, type OwnPhoto } from '@/services/productPhotos';
import { readGroupCorrections, refreshGroupCorrections, type GroupCorrection } from '@/services/groups';
import { useAppState } from '@/state/AppState';
import { C } from '@/theme/colors';
import { contributionPoints, POINTS_PER_APPROVED } from '@/utils/points';
import { formatRelativeFi } from '@/utils/time';

const ZONE_FI = { FINLAND: 'Suomi', NORDIC: 'Pohjoismaat', EUROPE: 'Eurooppa', WORLD: 'Muu maailma' } as const;

const STATUS: Record<CorrectionStatus, { label: string; icon: IconName; color: string; bg: string }> = {
  local: { label: 'Lähetetään, kun verkko toimii', icon: 'cloud-upload-outline', color: C.grey, bg: C.greySoft },
  pending: { label: 'Odottaa tarkistusta', icon: 'clock-outline', color: C.scope, bg: C.scopeSoft },
  approved: { label: 'Hyväksytty kaikille', icon: 'check-decagram', color: C.green, bg: C.greenSoft },
  rejected: { label: 'Ei hyväksytty', icon: 'close-circle-outline', color: C.red, bg: C.redSoft },
};

function whatChanged(c: OwnCorrection, photo = false): string {
  const parts: string[] = [];
  if (photo) parts.push('Tuotekuva');
  if (c.ingredientsText) parts.push('Ainesosat');
  if (c.originZone) {
    const country = countryByCode(c.originCountry);
    parts.push(
      country ? `Alkuperä ${flagEmoji(country.code)} ${country.nameFi}` : `Alkuperä: ${ZONE_FI[c.originZone]}`,
    );
  }
  return parts.join(' · ');
}

function CorrectionRow({
  c,
  name,
  onDelete,
  by,
  photo = false,
}: {
  c: OwnCorrection;
  name: string;
  /** The row is (or includes) a product photo. */
  photo?: boolean;
  onDelete?: () => void;
  /** Group member who made it. */
  by?: string;
}) {
  const st = STATUS[c.status ?? 'local'];
  return (
    <View style={styles.corr}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${name}. ${whatChanged(c, photo)}. ${st.label}`}
        onPress={() => router.push({ pathname: '/product/[code]', params: { code: c.gtin } })}
        style={({ pressed }) => [{ gap: 4 }, pressed && { opacity: 0.7 }]}>
        <View style={styles.corrTop}>
          <Text style={styles.corrName} numberOfLines={1}>
            {name}
          </Text>
          <Text style={styles.time}>{formatRelativeFi(c.savedAt)}</Text>
        </View>
        <Text style={styles.corrWhat}>{whatChanged(c, photo)}</Text>
        {by ? <Text style={styles.reason}>Lisääjä: {by}</Text> : null}
        <View style={[styles.pill, { backgroundColor: st.bg, borderColor: st.color }]}>
          <Icon name={st.icon} size={16} color={st.color} />
          <Text style={[styles.pillText, { color: st.color }]}>{st.label}</Text>
        </View>
        {c.status === 'rejected' && c.rejectReason ? <Text style={styles.reason}>Syy: {c.rejectReason}</Text> : null}
      </Pressable>
      {onDelete ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`${photo ? 'Poista oma kuva' : 'Poista oma korjaus'}: ${name}`}
          onPress={onDelete}
          hitSlop={6}
          style={({ pressed }) => [styles.deleteBtn, pressed && { opacity: 0.6 }]}>
          <Icon name="trash-can-outline" size={18} color={C.red} />
          <Text style={styles.deleteText}>
            {photo
              ? c.status === 'pending'
                ? 'Peru kuva'
                : 'Poista kuva'
              : c.status === 'pending'
                ? 'Peru korjaus'
                : 'Poista korjaus'}
          </Text>
        </Pressable>
      ) : null}
    </View>
  );
}

export default function OwnDataScreen() {
  const { state } = useAppState();
  const [corrections, setCorrections] = useState<OwnCorrection[]>([]);
  const [query, setQuery] = useState('');
  const [synced, setSynced] = useState<boolean | null>(null);
  const [groupList, setGroupList] = useState<GroupCorrection[]>([]);
  const [photos, setPhotos] = useState<OwnPhoto[]>([]);

  const reload = useCallback(async () => {
    setCorrections(await listOwnCorrections());
    setGroupList(await readGroupCorrections());
    setPhotos(await listOwnPhotos());
  }, []);

  useFocusEffect(
    useCallback(() => {
      let alive = true;
      reload().then(async () => {
        const [ok] = await Promise.all([
          syncCorrectionStatuses().catch(() => false),
          refreshGroupCorrections().catch(() => null),
        ]);
        if (!alive) return;
        setSynced(ok);
        await reload();
      });
      return () => {
        alive = false;
      };
    }, [reload]),
  );

  const nameOf = useCallback(
    (c: OwnCorrection) => c.name ?? state.history.find((h) => h.gtin === c.gtin)?.name ?? `Viivakoodi ${c.gtin}`,
    [state.history],
  );

  const scans = useMemo(() => {
    const q = query.trim().toLowerCase();
    return q ? state.history.filter((h) => h.name.toLowerCase().includes(q) || h.gtin?.includes(q)) : state.history;
  }, [state.history, query]);

  const open = corrections.filter((c) => c.status !== 'approved');
  const approved = corrections.filter((c) => c.status === 'approved');
  const openPhotos = photos.filter((p) => p.status !== 'approved');
  const approvedPhotos = photos.filter((p) => p.status === 'approved');
  const points = contributionPoints([...corrections, ...photos]);
  const approvedCount = approved.length + approvedPhotos.length;
  const photoRow = (p: OwnPhoto): OwnCorrection => ({
    gtin: p.gtin,
    name: null,
    ingredientsText: null,
    originZone: null,
    originCountry: null,
    userConfirmed: true,
    ocrUncertain: false,
    savedAt: p.savedAt,
    status: p.status,
  });
  const removePhoto = async (gtin: string) => {
    await deleteOwnPhoto(gtin);
    await reload();
  };

  const remove = async (gtin: string) => {
    await deleteOwnCorrection(gtin);
    await reload();
  };

  return (
    <ScrollView contentContainerStyle={styles.container}>
      <View
        style={styles.points}
        accessible
        accessibilityLabel={`Pisteesi ${points}. ${approvedCount} hyväksyttyä lisäystä.`}>
        <Icon name="star-circle" size={44} color={C.primary} />
        <View style={{ flex: 1 }}>
          <Text style={styles.pointsValue}>{points} pistettä</Text>
          <Text style={styles.pointsText}>
            {approvedCount === 0
              ? `Saat ${POINTS_PER_APPROVED} pistettä jokaisesta lisäyksestä, jonka ylläpito hyväksyy kaikille.`
              : `${approvedCount} hyväksyttyä lisäystä auttaa muita käyttäjiä. Kiitos!`}
          </Text>
        </View>
      </View>
      {synced === false && corrections.length > 0 ? (
        <Text style={ui.muted}>Tarkistustilaa ei saatu päivitettyä. Näytetään viimeksi tiedetty tila.</Text>
      ) : null}

      <Collapsible title="Kaikki skannatut" icon="history" count={state.history.length}>
        {state.history.length > 5 ? (
          <TextInput
            value={query}
            onChangeText={setQuery}
            placeholder="Hae nimellä tai viivakoodilla"
            placeholderTextColor={C.textMuted}
            style={styles.search}
            accessibilityLabel="Hae skannatuista"
          />
        ) : null}
        {scans.length === 0 ? <Text style={ui.muted}>{query ? 'Ei osumia.' : 'Ei vielä skannauksia.'}</Text> : null}
        {scans.map((h) => (
          <HistoryRow key={h.id} item={h} />
        ))}
      </Collapsible>

      <Collapsible title="Omat muutokset" icon="pencil-outline" count={open.length + openPhotos.length}>
        <Text style={ui.muted}>
          Korjaukset, joita ylläpito ei ole vielä hyväksynyt. Ne näkyvät sinulle ja ryhmällesi.
        </Text>
        {open.length + openPhotos.length === 0 ? <Text style={ui.muted}>Ei avoimia korjauksia.</Text> : null}
        {open.map((c) => (
          <CorrectionRow key={c.gtin} c={c} name={nameOf(c)} onDelete={() => remove(c.gtin)} />
        ))}
        {openPhotos.map((p) => (
          <CorrectionRow
            key={`photo-${p.gtin}`}
            c={photoRow(p)}
            name={nameOf(photoRow(p))}
            photo
            onDelete={() => removePhoto(p.gtin)}
          />
        ))}
      </Collapsible>

      <Collapsible title="Ryhmän muutokset" icon="account-group-outline" count={groupList.length}>
        <Text style={ui.muted}>Ryhmäsi jäsenten korjaukset, joita ylläpito ei ole vielä tarkistanut.</Text>
        {groupList.length === 0 ? <Text style={ui.muted}>Ei ryhmän korjauksia.</Text> : null}
        {groupList.map((g) => (
          <CorrectionRow
            key={g.id}
            c={{
              gtin: g.gtin,
              name: g.name,
              ingredientsText: g.ingredientsText,
              originZone: g.originZone,
              originCountry: g.originCountry,
              userConfirmed: g.userConfirmed,
              ocrUncertain: g.ocrUncertain,
              savedAt: g.createdAt,
              status: 'pending',
            }}
            name={nameOf({ gtin: g.gtin, name: g.name } as OwnCorrection)}
            by={g.by ?? 'Ryhmän jäsen'}
            photo={!!g.photoPath}
          />
        ))}
        <Pressable accessibilityRole="button" onPress={() => router.push('/ryhma')} style={styles.groupLink}>
          <Icon name="account-cog-outline" size={20} color={C.primary} />
          <Text style={styles.groupLinkText}>Oma ryhmä: jäsenet ja kutsut</Text>
        </Pressable>
      </Collapsible>

      <Collapsible title="Hyväksytyt lisäykseni" icon="check-decagram" count={approvedCount}>
        {approvedCount === 0 ? (
          <Text style={ui.muted}>Kun ylläpito hyväksyy korjauksesi, se näkyy kaikille ja tulee tähän.</Text>
        ) : null}
        {approved.map((c) => (
          <CorrectionRow key={c.gtin} c={c} name={nameOf(c)} />
        ))}
        {approvedPhotos.map((p) => (
          <CorrectionRow key={`photo-${p.gtin}`} c={photoRow(p)} name={nameOf(photoRow(p))} photo />
        ))}
      </Collapsible>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { padding: 16, gap: 12, paddingBottom: 40 },
  points: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    padding: 16,
    borderRadius: 16,
    backgroundColor: '#E3EEFB',
  },
  pointsValue: { fontSize: 24, fontWeight: '900', color: C.text },
  pointsText: { fontSize: 15, color: C.text },
  search: {
    borderWidth: 2,
    borderColor: C.border,
    borderRadius: 12,
    paddingHorizontal: 14,
    minHeight: 48,
    fontSize: 17,
    color: C.text,
    backgroundColor: '#fff',
    marginBottom: 4,
  },
  corr: { backgroundColor: '#fff', borderRadius: 12, padding: 12, gap: 8, marginTop: 6 },
  corrTop: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  corrName: { flex: 1, fontSize: 17, fontWeight: '800', color: C.text },
  corrWhat: { fontSize: 15, color: C.text },
  time: { fontSize: 13, color: C.textMuted },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 3,
    borderRadius: 12,
    borderWidth: 1,
  },
  pillText: { fontSize: 14, fontWeight: '800' },
  reason: { fontSize: 14, color: C.text },
  deleteBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start', minHeight: 36 },
  groupLink: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 44, marginTop: 6 },
  groupLinkText: { fontSize: 16, fontWeight: '700', color: C.primary },
  deleteText: { fontSize: 15, fontWeight: '700', color: C.red },
});
