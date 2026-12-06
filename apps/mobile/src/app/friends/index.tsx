import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Pressable, StyleSheet, TextInput, View } from 'react-native';
import { useSignedIn } from '@/features/auth/AuthProvider';
import {
  findPeople,
  myFriends,
  respond,
  type FriendsList,
  type Person,
} from '@/features/social/friendsApi';
import { PersonAvatar } from '@/features/social/PersonAvatar';
import { inviteFriend } from '@/features/beta/beta';
import { useIsOffline } from '@/lib/useIsOffline';
import { Button } from '@/ui/Button';
import { Card } from '@/ui/Card';
import { Screen } from '@/ui/Screen';
import { Skeleton } from '@/ui/Skeleton';
import { EmptyState, ErrorState } from '@/ui/StateViews';
import { Text } from '@/ui/Text';
import { theme } from '@/ui/theme';
import { t, tk, translated } from '@/i18n';

const RELATION_NOTE: Record<Person['relation'], string> = translated({
  friends: tk('Friends'),
  requested: tk('Request sent'),
  incoming: tk('Wants to be friends'),
  none: tk(''),
});

function PersonRow({
  p,
  note,
  onPress,
  right,
}: {
  p: Person;
  note?: string;
  onPress: () => void;
  right?: React.ReactNode;
}) {
  return (
    <View style={styles.row}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${p.display_name}, @${p.handle}${note ? `, ${note}` : ''}`}
        onPress={onPress}
        style={styles.who}
      >
        <PersonAvatar id={p.id} name={p.display_name} photoAt={p.avatar_updated_at} />
        <View style={styles.grow}>
          <Text variant="body" numberOfLines={1}>
            {p.display_name}
          </Text>
          <Text variant="caption" color={theme.color.textSecondary} numberOfLines={1}>
            @{p.handle}
            {note ? ` · ${note}` : ''}
          </Text>
        </View>
      </Pressable>
      {right}
    </View>
  );
}

/**
 * Friends (PRODUCT_SPEC F-1): find people by handle or name, answer requests, see your friends.
 * Being friends shares nothing on its own; location and Stories each have their own choice.
 */
export default function FriendsScreen() {
  const router = useRouter();
  const { client, userId } = useSignedIn();
  const offline = useIsOffline();
  const [list, setList] = useState<FriendsList | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [q, setQ] = useState('');
  const [found, setFound] = useState<Person[] | null>(null);
  const [searchNote, setSearchNote] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      setList(await myFriends(client));
    } catch (e) {
      setError((e as Error).message);
    }
  }, [client]);
  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  // Search as you type, after a short pause.
  useEffect(() => {
    const term = q.trim();
    if (term.replace(/^@/, '').length < 2) {
      setFound(null);
      setSearchNote(null);
      return;
    }
    const tmp = setTimeout(() => {
      findPeople(client, term)
        .then((r) => {
          setFound(r);
          setSearchNote(r.length ? null : t('No one by that name or handle.'));
        })
        .catch((e: Error) => setSearchNote(e.message));
    }, 350);
    return () => clearTimeout(tmp);
  }, [client, q]);

  const answer = async (id: string, accept: boolean) => {
    setBusy(id);
    try {
      await respond(client, id, accept);
      await load();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(null);
    }
  };
  const open = (id: string) => router.push({ pathname: '/person/[id]', params: { id } });

  return (
    <Screen
      eyebrow={t('Social Wandering')}
      title={t('Friends')}
      subtitle={t('Being friends shares nothing on its own. You choose each time.')}
      accessory={
        <Button
          label={t('Done')}
          variant="ghost"
          onPress={() => (router.canGoBack() ? router.back() : router.replace('/social'))}
        />
      }
    >
      <Card>
        <View style={styles.section}>
          <TextInput
            value={q}
            onChangeText={setQ}
            placeholder={t('Find people by name or @handle')}
            placeholderTextColor={theme.color.textSecondary}
            accessibilityLabel={t('Find people by name or handle')}
            autoCapitalize="none"
            autoCorrect={false}
            editable={!offline}
            style={styles.search}
          />
          {offline ? (
            <Text variant="caption" color={theme.color.textSecondary}>
              {t('Connect to find people.')}
            </Text>
          ) : null}
          {searchNote ? (
            <Text variant="bodySm" color={theme.color.textSecondary}>
              {searchNote}
            </Text>
          ) : null}
          {found?.map((p) => (
            <PersonRow
              key={p.id}
              p={p}
              note={RELATION_NOTE[p.relation]}
              onPress={() => open(p.id)}
            />
          ))}
        </View>
      </Card>

      {error ? (
        <Card>
          <ErrorState message={error} onRetry={() => void load()} />
        </Card>
      ) : !list ? (
        <Card>
          <View style={styles.section} accessibilityLabel={t('Loading your friends')}>
            <Skeleton height={48} />
            <Skeleton height={48} />
          </View>
        </Card>
      ) : (
        <>
          {list.incoming.length ? (
            <Card tone="parchment">
              <View style={styles.section}>
                <Text variant="h3">{t('Requests')}</Text>
                {list.incoming.map((p) => (
                  <PersonRow
                    key={p.id}
                    p={p}
                    onPress={() => open(p.id)}
                    right={
                      <View style={styles.actions}>
                        <Button
                          label={t('Accept')}
                          size="compact"
                          onPress={() => void answer(p.id, true)}
                          loading={busy === p.id}
                          accessibilityHint={t('Accepts {display_name}’s friend request', {
                            display_name: p.display_name,
                          })}
                        />
                        <Button
                          label={t('Decline')}
                          size="compact"
                          variant="ghost"
                          onPress={() => void answer(p.id, false)}
                          accessibilityHint={t('Declines {display_name}’s friend request', {
                            display_name: p.display_name,
                          })}
                        />
                      </View>
                    }
                  />
                ))}
              </View>
            </Card>
          ) : null}

          <Card>
            <View style={styles.section}>
              <Text variant="h3">{t('Your friends')}</Text>
              {list.friends.length === 0 ? (
                <EmptyState
                  title={t('No friends here yet')}
                  message={t('Find someone above by their name or @handle and send a request.')}
                />
              ) : (
                list.friends.map((p) => <PersonRow key={p.id} p={p} onPress={() => open(p.id)} />)
              )}
              {list.outgoing.length ? (
                <>
                  <Text variant="label" color={theme.color.textSecondary}>
                    {t('Waiting for an answer')}
                  </Text>
                  {list.outgoing.map((p) => (
                    <PersonRow
                      key={p.id}
                      p={p}
                      note={t('Request sent')}
                      onPress={() => open(p.id)}
                    />
                  ))}
                </>
              ) : null}
            </View>
          </Card>

          <Card>
            <View style={styles.section}>
              <Button
                label={t('Invite a friend')}
                onPress={() => void inviteFriend(client, userId)}
              />
              <Button
                label={t('Groups')}
                variant="secondary"
                onPress={() => router.push('/friends/groups')}
              />
              <Text variant="caption" color={theme.color.textSecondary}>
                {t('Groups let you share with some friends and not others. Only you can see them.')}
              </Text>
              <Button
                label={t('Blocked people')}
                variant="ghost"
                onPress={() => router.push('/friends/blocked')}
              />
            </View>
          </Card>
        </>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  section: { gap: theme.space.md },
  row: { flexDirection: 'row', alignItems: 'center', gap: theme.space.sm, minHeight: 52 },
  who: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: theme.space.md },
  grow: { flex: 1 },
  actions: { flexDirection: 'row', gap: theme.space.xs },
  search: {
    minHeight: 48,
    borderRadius: theme.radius.md,
    borderWidth: 1,
    borderColor: theme.hairline,
    paddingHorizontal: theme.space.md,
    fontFamily: theme.fonts.body,
    fontSize: 16,
    color: theme.color.textPrimary,
    backgroundColor: theme.palette.parchment[50],
  },
});
