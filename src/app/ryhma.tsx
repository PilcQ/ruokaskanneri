import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, Share, StyleSheet, Text, TextInput, View } from 'react-native';

import { Icon } from '@/components/Icon';
import { JoinForm } from '@/components/JoinForm';
import { ScopeBadge } from '@/components/ScopeBadge';
import { BigButton, Section, styles as ui } from '@/components/ui';
import {
  clearGroupCorrections,
  createGroup,
  createInvite,
  fetchMyGroup,
  formatInviteCode,
  GROUP_ERROR_TEXT,
  inviteLink,
  leaveGroup,
  removeMember,
  setDisplayName,
  type GroupError,
  type MyGroup,
} from '@/services/groups';
import { C } from '@/theme/colors';

export default function GroupScreen() {
  const [group, setGroup] = useState<MyGroup | null | undefined>(undefined);
  const [error, setError] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [invite, setInvite] = useState<{ code: string; expiresAt: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirmLeave, setConfirmLeave] = useState(false);
  const [editName, setEditName] = useState<string | null>(null);

  const load = useCallback(async () => {
    const r = await fetchMyGroup();
    if (r.ok) {
      setGroup(r.value);
      setError(null);
    } else {
      setError(GROUP_ERROR_TEXT[r.error]);
      setGroup((g) => (g === undefined ? null : g));
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  const run = async (fn: () => Promise<{ ok: boolean; error?: GroupError }>) => {
    setBusy(true);
    setError(null);
    const r = await fn();
    setBusy(false);
    if (!r.ok) setError(GROUP_ERROR_TEXT[r.error ?? 'error']);
    await load();
    return r.ok;
  };

  const makeInvite = async () => {
    setBusy(true);
    const r = await createInvite();
    setBusy(false);
    if (r.ok) setInvite(r.value);
    else setError(GROUP_ERROR_TEXT[r.error]);
  };

  const share = async () => {
    if (!invite) return;
    const message = `Liity Ruokavahdin ryhmääni, niin näemme toistemme tuotekorjaukset. Avaa linkki: ${inviteLink(invite.code)} tai syötä koodi ${formatInviteCode(invite.code)}. Koodi on voimassa 7 päivää.`;
    await Share.share({ message }).catch(() => {});
  };

  if (group === undefined) {
    return (
      <View style={styles.center}>
        <ActivityIndicator size="large" color={C.primary} />
      </View>
    );
  }

  const me = group?.members.find((m) => m.isMe);

  return (
    <ScrollView contentContainerStyle={styles.container} keyboardShouldPersistTaps="handled">
      <View style={styles.intro}>
        <Icon name="account-group-outline" size={36} color={C.scope} />
        <Text style={styles.introText}>
          Ryhmän jäsenet (esim. perhe) näkevät toistensa tuotekorjaukset heti. Muille ne näkyvät vasta, kun ylläpito on
          tarkistanut ne. Allergiaprofiileja ei jaeta: ne pysyvät kunkin omassa puhelimessa.
        </Text>
      </View>
      <ScopeBadge scope="group" />

      {error ? (
        <Text style={styles.err} accessibilityLiveRegion="polite">
          {error}
        </Text>
      ) : null}

      {!group ? (
        <>
          <Section title="Luo uusi ryhmä">
            <TextInput
              value={name}
              onChangeText={setName}
              placeholder="Nimesi ryhmässä, esim. Äiti (valinnainen)"
              placeholderTextColor={C.textMuted}
              maxLength={40}
              style={styles.input}
              accessibilityLabel="Nimesi ryhmässä"
            />
            <BigButton
              icon="account-group-outline"
              label={busy ? 'Luodaan…' : 'Luo ryhmä'}
              onPress={() => run(() => createGroup(name.trim() || null))}
              disabled={busy}
            />
          </Section>
          <Section title="Sait kutsukoodin?">
            <JoinForm onJoined={load} />
          </Section>
        </>
      ) : (
        <>
          <Section title={`Jäsenet (${group.members.length})`}>
            {group.members.map((m) => (
              <View key={m.userId} style={styles.member}>
                <Icon name={m.role === 'owner' ? 'account-star-outline' : 'account-outline'} size={26} color={C.text} />
                <View style={{ flex: 1 }}>
                  <Text style={styles.memberName}>
                    {m.displayName ?? 'Nimetön jäsen'}
                    {m.isMe ? ' (sinä)' : ''}
                  </Text>
                  <Text style={ui.muted}>{m.role === 'owner' ? 'Ryhmän perustaja' : 'Jäsen'}</Text>
                </View>
                {group.amOwner && !m.isMe ? (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`Poista ${m.displayName ?? 'jäsen'} ryhmästä`}
                    onPress={() => run(() => removeMember(m.userId))}
                    hitSlop={8}
                    style={styles.smallBtn}>
                    <Icon name="account-remove-outline" size={22} color={C.red} />
                  </Pressable>
                ) : null}
              </View>
            ))}
            {me ? (
              editName === null ? (
                <Pressable
                  accessibilityRole="button"
                  onPress={() => setEditName(me.displayName ?? '')}
                  style={styles.link}>
                  <Text style={styles.linkText}>Muuta nimeäsi ryhmässä</Text>
                </Pressable>
              ) : (
                <View style={{ gap: 8 }}>
                  <TextInput
                    value={editName}
                    onChangeText={setEditName}
                    maxLength={40}
                    style={styles.input}
                    accessibilityLabel="Nimesi ryhmässä"
                  />
                  <BigButton
                    label="Tallenna nimi"
                    variant="secondary"
                    onPress={async () => {
                      if (await run(() => setDisplayName(editName.trim() || null))) setEditName(null);
                    }}
                  />
                </View>
              )
            ) : null}
          </Section>

          <Section title="Kutsu jäsen">
            {invite ? (
              <View style={styles.inviteBox}>
                <Text style={ui.muted}>Kutsukoodi (voimassa 7 päivää, enintään 10 liittyjää)</Text>
                <Text
                  style={styles.code}
                  selectable
                  accessibilityLabel={`Kutsukoodi ${invite.code.split('').join(' ')}`}>
                  {formatInviteCode(invite.code)}
                </Text>
                <BigButton icon="share-variant-outline" label="Jaa kutsu" onPress={share} />
              </View>
            ) : (
              <BigButton
                icon="account-plus-outline"
                label={busy ? 'Luodaan…' : 'Luo kutsukoodi'}
                onPress={makeInvite}
                disabled={busy}
              />
            )}
          </Section>

          <Section title="Ryhmän lisäykset">
            <Pressable accessibilityRole="button" onPress={() => router.push('/omat')} style={styles.link}>
              <Text style={styles.linkText}>Näytä ryhmän muutokset Omat tiedot -sivulla</Text>
            </Pressable>
          </Section>

          {confirmLeave ? (
            <View style={styles.leaveBox}>
              <Text style={styles.leaveText}>
                Poistutaanko ryhmästä? Et enää näe ryhmän korjauksia, eivätkä muut näe sinun tarkistamattomia
                korjauksiasi.
              </Text>
              <BigButton
                icon="logout"
                label="Kyllä, poistu ryhmästä"
                onPress={async () => {
                  if (await run(() => leaveGroup())) {
                    await clearGroupCorrections();
                    setConfirmLeave(false);
                    setInvite(null);
                  }
                }}
              />
              <BigButton label="Peruuta" variant="secondary" onPress={() => setConfirmLeave(false)} />
            </View>
          ) : (
            <Pressable accessibilityRole="button" onPress={() => setConfirmLeave(true)} style={styles.link}>
              <Text style={[styles.linkText, { color: C.red }]}>Poistu ryhmästä</Text>
            </Pressable>
          )}
        </>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { padding: 16, gap: 16, paddingBottom: 48 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  intro: { flexDirection: 'row', gap: 12, alignItems: 'flex-start' },
  introText: { flex: 1, fontSize: 16, color: C.text, lineHeight: 23 },
  input: {
    borderWidth: 2,
    borderColor: C.border,
    borderRadius: 12,
    paddingHorizontal: 14,
    minHeight: 52,
    fontSize: 18,
    color: C.text,
    backgroundColor: '#fff',
  },
  err: { fontSize: 16, fontWeight: '700', color: C.red },
  member: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 8 },
  memberName: { fontSize: 17, fontWeight: '800', color: C.text },
  smallBtn: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  link: { minHeight: 44, justifyContent: 'center' },
  linkText: { fontSize: 16, fontWeight: '700', color: C.primary, textDecorationLine: 'underline' },
  inviteBox: { gap: 10, backgroundColor: C.scopeSoft, borderRadius: 14, padding: 14 },
  code: { fontSize: 34, fontWeight: '900', letterSpacing: 3, color: C.scope, textAlign: 'center' },
  leaveBox: { gap: 10, backgroundColor: C.redSoft, borderRadius: 14, padding: 14 },
  leaveText: { fontSize: 16, color: C.text },
});
