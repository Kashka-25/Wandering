import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useSignedIn } from '@/features/auth/AuthProvider';
import {
  myFriends,
  myGroups,
  type FriendGroup,
  type FriendsList,
} from '@/features/social/friendsApi';
import { useLiveShare } from '@/features/social/LiveShare';
import {
  DURATION_LABEL,
  untilLabel,
  type Audience,
  type Precision,
  type ShareDuration,
} from '@/features/social/sharingApi';
import { hasBackgroundLocation, requestBackgroundLocation } from '@/location/backgroundTracker';
import { useIsOffline } from '@/lib/useIsOffline';
import { IS_WEB } from '@/lib/platformSupport';
import { AndroidOnlyNote } from '@/ui/AndroidOnlyNote';
import { Button } from '@/ui/Button';
import { Card } from '@/ui/Card';
import { ChoiceGroup } from '@/ui/ChoiceGroup';
import { Fold } from '@/ui/Fold';
import { Screen } from '@/ui/Screen';
import { Text } from '@/ui/Text';
import { TextField } from '@/ui/TextField';
import { theme } from '@/ui/theme';
import { t, tk, translated } from '@/i18n';

function Pick({
  label,
  checked,
  onPress,
}: {
  label: string;
  checked: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="checkbox"
      accessibilityState={{ checked }}
      accessibilityLabel={label}
      onPress={onPress}
      style={styles.pick}
    >
      <View style={[styles.box, checked && styles.boxOn]}>
        {checked ? (
          <Text variant="caption" color={theme.palette.parchment[50]}>
            ✓
          </Text>
        ) : null}
      </View>
      <Text variant="body">{label}</Text>
    </Pressable>
  );
}

const EXACT_SENTENCE = translated<Audience>({
  all_friends: tk('All your friends can see where you are.'),
  groups: tk('The groups you chose can see where you are.'),
  individuals: tk('The friends you chose can see where you are.'),
});
const APPROXIMATE_SENTENCE = translated<Audience>({
  all_friends: tk('All your friends can see where you are, to about 1 km.'),
  groups: tk('The groups you chose can see where you are, to about 1 km.'),
  individuals: tk('The friends you chose can see where you are, to about 1 km.'),
});

/**
 * Share my location (PRODUCT_SPEC S-1..S-6; ADR 0007). Off until started here, every time: who
 * sees you, for how long, and how precisely. Friends see where you are now, never where you've
 * been, and it ends on its own.
 */
export default function ShareScreen() {
  const router = useRouter();
  const { client } = useSignedIn();
  const offline = useIsOffline();
  const live = useLiveShare();
  const [friends, setFriends] = useState<FriendsList['friends']>([]);
  const [groups, setGroups] = useState<FriendGroup[]>([]);
  const [audience, setAudience] = useState<Audience>('all_friends');
  const [chosen, setChosen] = useState<string[]>([]);
  const [chosenGroups, setChosenGroups] = useState<string[]>([]);
  const [duration, setDuration] = useState<ShareDuration>('1h');
  const [precision, setPrecision] = useState<Precision>('precise');
  const [screenOff, setScreenOff] = useState(false);
  const [status, setStatus] = useState(live.session?.status_text ?? '');
  const [statusNote, setStatusNote] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    void myFriends(client).then(
      (l) => setFriends(l.friends),
      () => undefined,
    );
    void myGroups(client).then(setGroups, () => undefined);
    void hasBackgroundLocation().then(setScreenOff);
  }, [client]);

  const close = () => (router.canGoBack() ? router.back() : router.replace('/social'));
  const toggle = (list: string[], id: string) =>
    list.includes(id) ? list.filter((x) => x !== id) : [...list, id];

  const toggleScreenOff = async () => {
    if (screenOff) return setScreenOff(false);
    const r = await requestBackgroundLocation();
    setScreenOff(r === 'granted');
    if (r !== 'granted')
      setError(
        t(
          'Without “Allow all the time”, Wandering shares only while it’s open. You can change this in your phone’s settings.',
        ),
      );
  };

  const start = async () => {
    setBusy(true);
    setError(null);
    try {
      await live.start({
        audience,
        duration,
        precision,
        members: audience === 'individuals' ? chosen : [],
        groups: audience === 'groups' ? chosenGroups : [],
        screenOff,
        status,
      });
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const stop = async () => {
    setBusy(true);
    setError(null);
    try {
      await live.stop();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  if (live.session) {
    const s = live.session;
    return (
      <Screen
        eyebrow={t('Social Wandering')}
        title={t('You’re sharing your location')}
        accessory={<Button label={t('Done')} variant="ghost" onPress={close} />}
      >
        <Card tone="parchment">
          <View style={styles.section}>
            <Text variant="body">
              {s.precision === 'approximate'
                ? APPROXIMATE_SENTENCE[s.audience]
                : EXACT_SENTENCE[s.audience]}
            </Text>
            <Text variant="h3">{untilLabel(s.expires_at)}</Text>
            <Text variant="bodySm" color={theme.color.textSecondary}>
              {live.mode === 'background'
                ? t('Also with the screen off. A notification shows while you share.')
                : t('Only while Wandering is open on this phone.')}
            </Text>
            <TextField
              label={t('Status (optional)')}
              value={status}
              onChangeText={setStatus}
              maxLength={80}
              placeholder={t('At the beach till 5')}
              hint={t('Friends who see you see this too. It ends when sharing ends.')}
            />
            <Button
              label={status.trim() ? t('Update status') : t('Clear status')}
              variant="secondary"
              onPress={() =>
                void live.setStatus(status).then(
                  () => setStatusNote(status.trim() ? t('Status updated.') : t('Status cleared.')),
                  (e: Error) => setStatusNote(e.message),
                )
              }
              disabled={(s.status_text ?? '') === status.trim()}
            />
            {statusNote ? (
              <Text
                variant="caption"
                color={theme.color.textSecondary}
                accessibilityLiveRegion="polite"
              >
                {statusNote}
              </Text>
            ) : null}
            <Button
              label={t('Stop sharing')}
              variant="destructive"
              onPress={() => void stop()}
              loading={busy}
            />
            {error ? (
              <Text variant="bodySm" color={theme.color.danger} accessibilityRole="alert">
                {error}
              </Text>
            ) : null}
          </View>
        </Card>
      </Screen>
    );
  }

  const ready =
    !offline &&
    friends.length > 0 &&
    (audience === 'all_friends' ||
      (audience === 'individuals' && chosen.length > 0) ||
      (audience === 'groups' && chosenGroups.length > 0));

  return (
    <Screen
      eyebrow={t('Social Wandering')}
      title={t('Share my location')}
      subtitle={t('Friends see where you are now, never where you’ve been.')}
      accessory={<Button label={t('Cancel')} variant="ghost" onPress={close} />}
    >
      <Card>
        <View style={styles.section}>
          <ChoiceGroup
            label={t('Who can see you')}
            value={audience}
            options={[
              { value: 'all_friends', label: t('All friends') },
              { value: 'groups', label: t('Groups') },
              { value: 'individuals', label: t('Chosen friends') },
            ]}
            onChange={setAudience}
          />
          {audience === 'individuals'
            ? friends.map((f) => (
                <Pick
                  key={f.id}
                  label={f.display_name}
                  checked={chosen.includes(f.id)}
                  onPress={() => setChosen(toggle(chosen, f.id))}
                />
              ))
            : null}
          {audience === 'groups' ? (
            groups.length ? (
              groups.map((g) => (
                <Pick
                  key={g.id}
                  label={`${g.name} (${g.members.length})`}
                  checked={chosenGroups.includes(g.id)}
                  onPress={() => setChosenGroups(toggle(chosenGroups, g.id))}
                />
              ))
            ) : (
              <Button
                label={t('Make a group')}
                variant="ghost"
                onPress={() => router.push('/friends/groups')}
              />
            )
          ) : null}
          <ChoiceGroup
            label={t('For how long')}
            value={duration}
            options={(Object.keys(DURATION_LABEL) as ShareDuration[]).map((d) => ({
              value: d,
              label: DURATION_LABEL[d],
            }))}
            onChange={setDuration}
          />
          <ChoiceGroup
            label={t('How precisely')}
            value={precision}
            options={[
              { value: 'precise', label: t('Exactly') },
              { value: 'approximate', label: t('About 1 km') },
            ]}
            onChange={setPrecision}
          />
          <TextField
            label={t('Status (optional)')}
            value={status}
            onChangeText={setStatus}
            maxLength={80}
            placeholder={t('At the beach till 5')}
            hint={t('A short line friends see with you. It ends when sharing ends.')}
          />
          {!IS_WEB ? (
            <Pick
              label={t('Keep sharing with the screen off')}
              checked={screenOff}
              onPress={() => void toggleScreenOff()}
            />
          ) : (
            <AndroidOnlyNote feature="liveShareScreenOff" />
          )}
        </View>
      </Card>

      <Card tone="parchment">
        <View style={styles.section}>
          <Fold title="How sharing works">
            <Text variant="bodySm">
              {t(
                'While you share, Wandering sends your current position to the friends you chose and nobody else. It keeps only the newest one, never a history, and deletes it the moment sharing ends. A friend’s phone could still note what it shows, so share with people you trust.',
              )}
            </Text>
          </Fold>
          {friends.length === 0 ? (
            <Text variant="bodySm" color={theme.color.textSecondary}>
              {t('Add a friend first. Being friends shares nothing on its own.')}
            </Text>
          ) : null}
          {error ? (
            <Text variant="bodySm" color={theme.color.danger} accessibilityRole="alert">
              {error}
            </Text>
          ) : null}
          <Button
            label={offline ? t('Connect to share') : t('Start sharing')}
            onPress={() => void start()}
            loading={busy}
            disabled={!ready}
          />
        </View>
      </Card>
    </Screen>
  );
}

const styles = StyleSheet.create({
  section: { gap: theme.space.md },
  pick: { flexDirection: 'row', alignItems: 'center', gap: theme.space.md, minHeight: 44 },
  box: {
    width: 24,
    height: 24,
    borderRadius: 6,
    borderWidth: 2,
    borderColor: theme.social.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  boxOn: { backgroundColor: theme.social.accent },
});
