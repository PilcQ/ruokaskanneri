import { Image } from 'expo-image';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';

import type { Product } from '@/domain/product';
import { deleteOwnPhoto, saveOwnPhoto, sendPendingPhotos, signedPhotoUrl } from '@/services/productPhotos';
import { C } from '@/theme/colors';
import { pickProductPhoto } from '@/utils/pickProductPhoto';

import { Icon } from './Icon';
import { ScopeBadge } from './ScopeBadge';
import { BigButton } from './ui';

/** Resolves the address of a user photo: the phone's copy first, else a short-lived server address. */
function usePhotoUri(photo: Product['userPhoto']): string | null {
  const [signed, setSigned] = useState<{ path: string; url: string | null } | null>(null);
  const path = photo?.dataUri ? null : (photo?.path ?? null);
  useEffect(() => {
    if (!path) return;
    let alive = true;
    signedPhotoUrl(path).then((url) => alive && setSigned({ path, url }));
    return () => {
      alive = false;
    };
  }, [path]);
  if (photo?.dataUri) return photo.dataUri;
  return path && signed?.path === path ? signed.url : null;
}

/**
 * Product name, barcode and picture. The picture comes from the databases; when they have none,
 * the user can add one (shown to them and their group at once, to everyone after approval).
 */
export function ProductHeader({ product, onPhotoChanged }: { product: Product; onPhotoChanged: () => void }) {
  const [panel, setPanel] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const userUri = usePhotoUri(product.userPhoto);
  const uri = product.imageUrl ?? userUri;
  const scope = product.imageUrl ? undefined : product.userPhoto?.scope;
  const canEdit = !product.imageUrl && (!product.userPhoto || scope === 'own');
  const own = scope === 'own';

  const pick = async (source: 'camera' | 'library') => {
    setMessage(null);
    const r = await pickProductPhoto(source);
    if (!r.ok) {
      if (r.reason === 'NO_PERMISSION') setMessage('Kameran käyttö ei ole sallittu. Salli se puhelimen asetuksista.');
      else if (r.reason === 'FAILED') setMessage('Kuvan käsittely epäonnistui. Yritä uudelleen.');
      return;
    }
    setBusy(true);
    try {
      await saveOwnPhoto(product.gtin, r.base64);
      setPanel(false);
      onPhotoChanged();
      sendPendingPhotos()
        .catch(() => null)
        .finally(onPhotoChanged);
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    setBusy(true);
    try {
      await deleteOwnPhoto(product.gtin);
      setPanel(false);
      onPhotoChanged();
    } finally {
      setBusy(false);
    }
  };

  const name = product.name ?? 'tuote';
  return (
    <View style={{ gap: 10 }}>
      <View style={styles.header}>
        {uri ? (
          <Pressable
            disabled={!own}
            onPress={() => setPanel((v) => !v)}
            accessibilityRole={own ? 'button' : 'image'}
            accessibilityLabel={own ? `Oma tuotekuvasi: ${name}. Vaihda tai poista kuva` : `Tuotekuva: ${name}`}>
            {/* Helps to check at a glance that the scan matched the package in hand. */}
            <Image source={{ uri }} style={styles.photo} contentFit="contain" transition={150} />
          </Pressable>
        ) : canEdit ? (
          <Pressable
            onPress={() => setPanel((v) => !v)}
            accessibilityRole="button"
            accessibilityLabel="Lisää tuotekuva"
            accessibilityState={{ expanded: panel }}
            style={({ pressed }) => [styles.photo, styles.addTile, pressed && { opacity: 0.7 }]}>
            <Icon name="camera-plus-outline" size={30} color={C.primary} />
            <Text style={styles.addText}>Lisää kuva</Text>
          </Pressable>
        ) : product.userPhoto ? (
          // Shown from the server; offline or still loading.
          <View style={[styles.photo, styles.addTile, { borderColor: C.border }]} accessible={false}>
            <Icon name="image-outline" size={30} color={C.textMuted} />
          </View>
        ) : null}
        <View style={{ flex: 1, gap: 4 }}>
          <Text style={styles.name}>{product.name ?? 'Nimetön tuote'}</Text>
          <Text style={styles.meta}>
            {product.brand ? `${product.brand} · ` : ''}EAN {product.gtin}
          </Text>
          {scope && uri ? (
            <View style={styles.badgeRow}>
              <Text style={styles.meta}>Kuva:</Text>
              <ScopeBadge scope={scope} />
            </View>
          ) : null}
        </View>
      </View>

      {panel && canEdit ? (
        <View style={styles.panel}>
          <Text style={styles.panelText}>
            Kuvaa tuotteen etupuoli. Kuva näkyy heti sinulle ja ryhmällesi, muille vasta kun ylläpito on hyväksynyt sen.
          </Text>
          {busy ? <ActivityIndicator color={C.primary} /> : null}
          <BigButton
            icon="camera-outline"
            label={own ? 'Ota uusi kuva' : 'Ota kuva'}
            onPress={() => pick('camera')}
            disabled={busy}
          />
          <BigButton
            icon="image-outline"
            label="Valitse kuvista"
            variant="secondary"
            onPress={() => pick('library')}
            disabled={busy}
          />
          {own ? (
            <BigButton
              icon="trash-can-outline"
              label="Poista kuva"
              variant="secondary"
              onPress={remove}
              disabled={busy}
            />
          ) : null}
        </View>
      ) : null}
      {message ? <Text style={styles.error}>{message}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  photo: { width: 88, height: 88, borderRadius: 12, backgroundColor: '#fff', borderWidth: 1, borderColor: C.border },
  addTile: {
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
    borderStyle: 'dashed',
    borderWidth: 2,
    borderColor: C.primary,
  },
  addText: { fontSize: 13, fontWeight: '800', color: C.primary },
  name: { fontSize: 24, fontWeight: '900', color: C.text },
  meta: { fontSize: 15, color: C.textMuted },
  badgeRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  panel: { gap: 10, backgroundColor: C.surface, borderRadius: 16, padding: 14 },
  panelText: { fontSize: 16, color: C.text },
  error: { fontSize: 15, color: C.red, fontWeight: '700' },
});
