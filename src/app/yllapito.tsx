import { Image } from 'expo-image';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';

import { Icon } from '@/components/Icon';
import { BigButton, Chip, styles as ui } from '@/components/ui';
import { countryByCode, flagEmoji } from '@/engine/originClassifier';
import {
  approveParts,
  checkAdmin,
  partsOf,
  fetchPendingQueue,
  REJECT_REASONS,
  reviewSubmission,
  type AdminCheck,
  type PendingItem,
  type SubmissionPart,
} from '@/services/admin';
import { fetchOpenFoodFacts } from '@/services/openFoodFacts';
import { signedPhotoUrl } from '@/services/productPhotos';
import { C } from '@/theme/colors';
import { formatRelativeFi } from '@/utils/time';

const ZONE_FI: Record<string, string> = {
  FINLAND: 'Suomi',
  NORDIC: 'Pohjoismaat',
  EUROPE: 'Eurooppa',
  WORLD: 'Muu maailma',
};

function originText(zone: string | null, country: string | null): string | null {
  if (!zone) return null;
  const c = countryByCode(country);
  return c ? `${flagEmoji(c.code)} ${c.nameFi}` : (ZONE_FI[zone] ?? zone);
}

const PART_FI: Record<SubmissionPart, string> = { ingredients: 'ainesosat', origin: 'alkuperä', photo: 'kuva' };

const norm = (t: string) => t.replace(/\s+/g, ' ').trim().toLowerCase();
const same = (a: string, b: string) => norm(a) === norm(b);

function PhotoPreview({ path }: { path: string }) {
  const [url, setUrl] = useState<string | null | undefined>(undefined);
  useEffect(() => {
    let alive = true;
    signedPhotoUrl(path).then((u) => alive && setUrl(u));
    return () => {
      alive = false;
    };
  }, [path]);
  if (url === undefined) return <ActivityIndicator color={C.primary} />;
  if (!url) return <Text style={ui.muted}>Kuvaa ei saatu ladattua.</Text>;
  return (
    <Image
      source={{ uri: url }}
      style={styles.photo}
      contentFit="contain"
      accessibilityLabel="Käyttäjän lisäämä tuotekuva"
    />
  );
}

/** The product's picture from Open Food Facts, to check the addition against the package. */
function ProductThumb({ gtin }: { gtin: string }) {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    fetchOpenFoodFacts(gtin)
      .then((r) => alive && r.status === 'found' && setUrl(r.product.imageUrl))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [gtin]);
  if (!url) return null;
  return <Image source={{ uri: url }} style={styles.thumb} contentFit="contain" accessibilityLabel="Tuotekuva" />;
}

function ReviewCard({ item, onDone }: { item: PendingItem; onDone: (approved: boolean) => void }) {
  const [rejecting, setRejecting] = useState(false);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  const parts = partsOf(item);
  const multi = parts.length > 1;

  const decide = async (approve: boolean) => {
    setBusy(true);
    setFailed(false);
    const ok = await reviewSubmission(item.id, approve, approve ? null : reason.trim() || null);
    setBusy(false);
    if (ok) onDone(approve);
    else setFailed(true);
  };

  const approveOnly = async (part: SubmissionPart) => {
    setBusy(true);
    setFailed(false);
    const ok = await approveParts(item.id, [part]);
    setBusy(false);
    if (ok) onDone(true);
    else setFailed(true);
  };

  // With several parts, each part can be approved alone (the others are dropped).
  const onlyThis = (part: SubmissionPart) =>
    multi && !rejecting ? (
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Hyväksy vain ${PART_FI[part]}, muut osat hylätään`}
        disabled={busy}
        onPress={() => approveOnly(part)}
        style={({ pressed }) => [styles.onlyBtn, pressed && { opacity: 0.7 }]}>
        <Icon name="check" size={18} color={C.primary} />
        <Text style={styles.onlyText}>Hyväksy vain tämä</Text>
      </Pressable>
    ) : null;

  const origin = originText(item.originZone, item.originCountry);
  const currentOrigin = item.currentOriginZone ? (ZONE_FI[item.currentOriginZone] ?? item.currentOriginZone) : null;
  const title = item.name ?? `Viivakoodi ${item.gtin}`;

  return (
    <View style={styles.card}>
      <Pressable
        accessibilityRole="link"
        accessibilityLabel={`Avaa tuote ${title}`}
        onPress={() => router.push({ pathname: '/product/[code]', params: { code: item.gtin } })}
        style={styles.cardTop}>
        <ProductThumb gtin={item.gtin} />
        <View style={{ flex: 1 }}>
          <Text style={styles.cardTitle}>{title}</Text>
          <Text style={styles.meta}>
            EAN {item.gtin} · {formatRelativeFi(item.createdAt)}
          </Text>
        </View>
        <Icon name="open-in-new" size={20} color={C.primary} />
      </Pressable>

      {item.photoPath ? (
        <View style={styles.block}>
          <Text style={styles.label}>Tuotekuva</Text>
          <PhotoPreview path={item.photoPath} />
          {onlyThis('photo')}
        </View>
      ) : null}

      {item.ingredientsText ? (
        <View style={styles.block}>
          <Text style={styles.label}>Ehdotetut ainesosat</Text>
          <Text style={styles.body}>{item.ingredientsText}</Text>
          <Text style={styles.flag}>
            {item.userConfirmed ? 'Käyttäjä tarkisti tekstin' : 'Luettu kuvasta, käyttäjä ei vahvistanut'}
            {item.ocrUncertain ? ' · sisältää epävarmoja kohtia' : ''}
          </Text>
          {item.currentIngredientsText && same(item.currentIngredientsText, item.ingredientsText) ? (
            <Text style={styles.same}>Sama kuin nykyinen teksti</Text>
          ) : item.currentIngredientsText ? (
            <>
              <Text style={[styles.label, { marginTop: 6 }]}>Nykyinen teksti</Text>
              <Text style={[styles.body, { color: C.textMuted }]}>{item.currentIngredientsText}</Text>
            </>
          ) : null}
          {onlyThis('ingredients')}
        </View>
      ) : null}

      {origin ? (
        <View style={styles.block}>
          <Text style={styles.label}>Ehdotettu alkuperä</Text>
          <Text style={styles.body}>
            {origin}
            {currentOrigin
              ? item.currentOriginZone === item.originZone
                ? '  (sama kuin nykyinen)'
                : `  (nyt: ${currentOrigin})`
              : ''}
          </Text>
          {onlyThis('origin')}
        </View>
      ) : null}

      {rejecting ? (
        <View style={styles.block}>
          <Text style={styles.label}>Syy (näkyy lisääjälle)</Text>
          <View style={styles.chips}>
            {REJECT_REASONS.map((r) => (
              <Chip key={r} label={r} selected={reason === r} onPress={() => setReason(r)} tone="red" />
            ))}
          </View>
          <TextInput
            value={reason}
            onChangeText={setReason}
            placeholder="Tai kirjoita oma syy"
            placeholderTextColor={C.textMuted}
            style={styles.input}
            maxLength={500}
            accessibilityLabel="Hylkäyksen syy"
          />
          <BigButton
            icon="close-circle-outline"
            label="Vahvista hylkäys"
            onPress={() => decide(false)}
            disabled={busy}
          />
          <BigButton label="Peruuta" variant="secondary" onPress={() => setRejecting(false)} disabled={busy} />
        </View>
      ) : (
        <View style={{ gap: 10 }}>
          <BigButton
            icon="check-decagram"
            label={multi ? 'Hyväksy kaikki osat' : 'Hyväksy tämä'}
            onPress={() => decide(true)}
            disabled={busy}
            accessibilityHint="Vain tämä lisäys hyväksytään, ja se tulee näkyviin kaikille käyttäjille"
          />
          <BigButton
            icon="close-circle-outline"
            label="Hylkää"
            variant="secondary"
            onPress={() => setRejecting(true)}
            disabled={busy}
          />
        </View>
      )}
      {busy ? <ActivityIndicator color={C.primary} /> : null}
      {failed ? (
        <Text style={styles.error}>Tallennus epäonnistui. Tarkista verkkoyhteys ja yritä uudelleen.</Text>
      ) : null}
    </View>
  );
}

export default function AdminScreen() {
  const [check, setCheck] = useState<AdminCheck | null>(null);
  const [queue, setQueue] = useState<PendingItem[] | null>(null);
  const [done, setDone] = useState({ approved: 0, rejected: 0 });

  const load = useCallback(async () => {
    const c = await checkAdmin();
    setCheck(c);
    if (c.status === 'admin') setQueue(await fetchPendingQueue());
  }, []);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  if (!check) {
    return (
      <View style={styles.center}>
        <ActivityIndicator size="large" color={C.primary} />
      </View>
    );
  }

  if (check.status === 'offline') {
    return (
      <View style={styles.container}>
        <Text style={styles.title}>Ei yhteyttä palvelimeen</Text>
        <Text style={styles.body}>Tarkista verkkoyhteys ja yritä uudelleen.</Text>
        <BigButton icon="refresh" label="Yritä uudelleen" onPress={load} />
      </View>
    );
  }

  if (check.status === 'not-admin') {
    return (
      <ScrollView contentContainerStyle={styles.container}>
        <Text style={styles.title}>Vain ylläpitäjille</Text>
        <Text style={styles.body}>
          Tällä sivulla ylläpitäjä tarkistaa käyttäjien lisäykset. Jos sinusta tehdään ylläpitäjä, tarvitaan alla oleva
          tunnus. Se koskee vain tätä laitetta tai selainta.
        </Text>
        <Text selectable style={styles.code} accessibilityLabel={`Tunnuksesi ${check.userId}`}>
          {check.userId}
        </Text>
      </ScrollView>
    );
  }

  return (
    <ScrollView contentContainerStyle={styles.container}>
      <View style={styles.summary}>
        <Icon name="clipboard-check-outline" size={36} color={C.primary} />
        <View style={{ flex: 1 }}>
          <Text style={styles.title}>{queue ? `${queue.length} odottaa tarkistusta` : 'Jonoa ei saatu haettua'}</Text>
          {done.approved + done.rejected > 0 ? (
            <Text style={styles.meta}>
              Tällä kertaa: {done.approved} hyväksytty, {done.rejected} hylätty
            </Text>
          ) : null}
        </View>
      </View>
      <Text style={ui.muted}>
        Jokainen lisäys käsitellään erikseen. Hyväksytty lisäys näkyy heti kaikille käyttäjille, eikä sitä voi enää
        yhdistää lisääjään. Tarkista teksti pakkauksen kuvaa vasten, jos mahdollista.
      </Text>
      {queue === null ? <BigButton icon="refresh" label="Yritä uudelleen" onPress={load} /> : null}
      {queue?.length === 0 ? <Text style={styles.body}>Kaikki tarkistettu. Hienoa!</Text> : null}
      {queue?.map((item) => (
        <ReviewCard
          key={item.id}
          item={item}
          onDone={(approved) => {
            setQueue((q) => q?.filter((x) => x.id !== item.id) ?? null);
            setDone((d) => (approved ? { ...d, approved: d.approved + 1 } : { ...d, rejected: d.rejected + 1 }));
          }}
        />
      ))}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { padding: 16, gap: 12, paddingBottom: 40 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  title: { fontSize: 22, fontWeight: '900', color: C.text },
  body: { fontSize: 17, color: C.text },
  meta: { fontSize: 14, color: C.textMuted },
  code: {
    fontSize: 16,
    fontFamily: 'monospace',
    color: C.text,
    backgroundColor: C.surface,
    padding: 12,
    borderRadius: 10,
  },
  summary: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  card: { backgroundColor: C.surface, borderRadius: 16, padding: 14, gap: 12 },
  cardTop: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 44 },
  thumb: { width: 72, height: 72, borderRadius: 10, backgroundColor: '#fff', borderWidth: 1, borderColor: C.border },
  cardTitle: { fontSize: 19, fontWeight: '900', color: C.text },
  block: { gap: 6, backgroundColor: '#fff', borderRadius: 12, padding: 12 },
  label: { fontSize: 13, fontWeight: '800', color: C.textMuted, textTransform: 'uppercase', letterSpacing: 0.5 },
  flag: { fontSize: 14, color: C.textMuted },
  onlyBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start', minHeight: 44 },
  onlyText: { fontSize: 16, fontWeight: '800', color: C.primary },
  same: { fontSize: 15, fontWeight: '800', color: C.green },
  photo: { width: '100%', height: 220, borderRadius: 10, backgroundColor: '#fff' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  input: {
    borderWidth: 2,
    borderColor: C.border,
    borderRadius: 12,
    paddingHorizontal: 14,
    minHeight: 48,
    fontSize: 17,
    color: C.text,
    backgroundColor: '#fff',
  },
  error: { fontSize: 15, color: C.red, fontWeight: '700' },
});
