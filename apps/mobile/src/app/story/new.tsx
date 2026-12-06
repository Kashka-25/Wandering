import * as ImagePicker from 'expo-image-picker';
import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { Image, Pressable, StyleSheet, View } from 'react-native';
import { useSignedIn } from '@/features/auth/AuthProvider';
import {
  myFriends,
  myGroups,
  type FriendGroup,
  type FriendsList,
} from '@/features/social/friendsApi';
import type { Audience } from '@/features/social/sharingApi';
import { postStory, STORY_LENGTHS } from '@/features/social/storiesApi';
import { useIsOffline } from '@/lib/useIsOffline';
import { Button } from '@/ui/Button';
import { Card } from '@/ui/Card';
import { ChoiceGroup } from '@/ui/ChoiceGroup';
import { Screen } from '@/ui/Screen';
import { Text } from '@/ui/Text';
import { TextField } from '@/ui/TextField';
import { theme } from '@/ui/theme';
import { t } from '@/i18n';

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

/**
 * A new Story (PRODUCT_SPEC ST-1, ST-2): written here, on purpose, never copied out of anything
 * private (ADR 0006). Audience and how long it lasts are chosen before it's shared.
 */
export default function NewStoryScreen() {
  const router = useRouter();
  const { client } = useSignedIn();
  const offline = useIsOffline();
  const [body, setBody] = useState('');
  const [place, setPlace] = useState('');
  const [photo, setPhoto] = useState<{ uri: string; width: number; height: number } | null>(null);
  const [audience, setAudience] = useState<Audience>('all_friends');
  const [chosen, setChosen] = useState<string[]>([]);
  const [chosenGroups, setChosenGroups] = useState<string[]>([]);
  const [hours, setHours] = useState<'24' | '72' | '168'>('24');
  const [friends, setFriends] = useState<FriendsList['friends']>([]);
  const [groups, setGroups] = useState<FriendGroup[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    void myFriends(client).then(
      (l) => setFriends(l.friends),
      () => undefined,
    );
    void myGroups(client).then(setGroups, () => undefined);
  }, [client]);

  const close = () => (router.canGoBack() ? router.back() : router.replace('/social'));
  const toggle = (list: string[], id: string) =>
    list.includes(id) ? list.filter((x) => x !== id) : [...list, id];

  const choosePhoto = async () => {
    const picked = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: 'images',
      quality: 1,
      exif: false,
    });
    const a = picked.canceled ? null : picked.assets[0];
    if (a) setPhoto({ uri: a.uri, width: a.width, height: a.height });
  };

  const share = async () => {
    setBusy(true);
    setError(null);
    try {
      await postStory(client, {
        body,
        placeLabel: place,
        audience,
        members: audience === 'individuals' ? chosen : [],
        groups: audience === 'groups' ? chosenGroups : [],
        hours: Number(hours) as 24 | 72 | 168,
        photo,
      });
      router.replace('/social');
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  };

  const ready =
    !offline &&
    friends.length > 0 &&
    (body.trim().length > 0 || photo !== null) &&
    (audience === 'all_friends' ||
      (audience === 'individuals' && chosen.length > 0) ||
      (audience === 'groups' && chosenGroups.length > 0));

  return (
    <Screen
      eyebrow={t('Share with friends')}
      title={t('New Story')}
      subtitle={t('Only the friends you choose see it, and it ends on its own.')}
      accessory={<Button label={t('Cancel')} variant="ghost" onPress={close} />}
    >
      <Card>
        <View style={styles.section}>
          <TextField
            label={t('What’s happening?')}
            value={body}
            onChangeText={setBody}
            maxLength={2000}
            multiline
          />
          {photo ? (
            <View style={styles.section}>
              <Image
                source={{ uri: photo.uri }}
                style={[styles.photo, { aspectRatio: photo.width / Math.max(1, photo.height) }]}
                accessibilityLabel={t('The photo for this Story')}
              />
              <Button label={t('Remove photo')} variant="ghost" onPress={() => setPhoto(null)} />
            </View>
          ) : (
            <Button
              label={t('Add a photo')}
              variant="secondary"
              onPress={() => void choosePhoto()}
            />
          )}
          <TextField
            label={t('Where (optional)')}
            value={place}
            onChangeText={setPlace}
            maxLength={120}
            placeholder={t('Lisbon')}
            hint={t('A name you write. Your position is never attached.')}
          />
        </View>
      </Card>

      <Card>
        <View style={styles.section}>
          <ChoiceGroup
            label={t('Who can see it')}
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
          {audience === 'groups'
            ? groups.map((g) => (
                <Pick
                  key={g.id}
                  label={`${g.name} (${g.members.length})`}
                  checked={chosenGroups.includes(g.id)}
                  onPress={() => setChosenGroups(toggle(chosenGroups, g.id))}
                />
              ))
            : null}
          <ChoiceGroup
            label={t('It ends after')}
            value={hours}
            options={STORY_LENGTHS.map((l) => ({ value: l.value, label: l.label }))}
            onChange={setHours}
          />
        </View>
      </Card>

      <Card tone="parchment">
        <View style={styles.section}>
          {photo ? (
            <Text variant="bodySm" color={theme.color.textSecondary}>
              {t(
                'The photo is cleaned first: its hidden details, including where it was taken, are removed.',
              )}
            </Text>
          ) : null}
          {friends.length === 0 ? (
            <Text variant="bodySm" color={theme.color.textSecondary}>
              {t('Add a friend first. Stories are only ever seen by friends you choose.')}
            </Text>
          ) : null}
          {error ? (
            <Text variant="bodySm" color={theme.color.danger} accessibilityRole="alert">
              {error}
            </Text>
          ) : null}
          <Button
            label={offline ? t('Connect to share') : t('Share Story')}
            onPress={() => void share()}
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
  photo: { width: '100%', borderRadius: theme.radius.md },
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
