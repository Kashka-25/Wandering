import { useRouter } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useSignedIn } from '@/features/auth/AuthProvider';
import {
  createGroup,
  deleteGroup,
  GROUP_COLORS,
  myFriends,
  myGroups,
  setMember,
  type FriendGroup,
  type FriendsList,
} from '@/features/social/friendsApi';
import { Button } from '@/ui/Button';
import { Card } from '@/ui/Card';
import { Screen } from '@/ui/Screen';
import { Skeleton } from '@/ui/Skeleton';
import { EmptyState, ErrorState } from '@/ui/StateViews';
import { Text } from '@/ui/Text';
import { TextField } from '@/ui/TextField';
import { theme } from '@/ui/theme';
import { t, tn } from '@/i18n';

/**
 * Friend groups (PRODUCT_SPEC F-3): "Sailing crew", "Family". Used to choose who sees your live
 * location or a Story. Only you can see your groups; friends never learn which they're in.
 */
export default function GroupsScreen() {
  const router = useRouter();
  const { client } = useSignedIn();
  const [groups, setGroups] = useState<FriendGroup[] | null>(null);
  const [friends, setFriends] = useState<FriendsList['friends']>([]);
  const [error, setError] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [open, setOpen] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      const [g, f] = await Promise.all([myGroups(client), myFriends(client)]);
      setGroups(g);
      setFriends(f.friends);
    } catch (e) {
      setError((e as Error).message);
    }
  }, [client]);
  useEffect(() => {
    void load();
  }, [load]);

  const add = async () => {
    if (!name.trim()) return;
    try {
      const color = GROUP_COLORS[(groups?.length ?? 0) % GROUP_COLORS.length] ?? GROUP_COLORS[0];
      const id = await createGroup(client, name, color);
      setName('');
      setOpen(id);
      await load();
    } catch (e) {
      setError((e as Error).message);
    }
  };
  const toggle = async (g: FriendGroup, memberId: string) => {
    try {
      await setMember(client, g.id, memberId, !g.members.includes(memberId));
      await load();
    } catch (e) {
      setError((e as Error).message);
    }
  };

  return (
    <Screen
      title={t('Groups')}
      subtitle={t('Only you can see these. Friends never learn which groups they’re in.')}
      accessory={
        <Button
          label={t('Done')}
          variant="ghost"
          onPress={() => (router.canGoBack() ? router.back() : router.replace('/friends'))}
        />
      }
    >
      <Card tone="parchment">
        <View style={styles.section}>
          <TextField
            label={t('New group')}
            value={name}
            onChangeText={setName}
            maxLength={60}
            placeholder={t('Sailing crew')}
          />
          <Button label={t('Make group')} onPress={() => void add()} disabled={!name.trim()} />
        </View>
      </Card>
      {error ? (
        <Card>
          <ErrorState message={error} onRetry={() => void load()} />
        </Card>
      ) : !groups ? (
        <Card>
          <Skeleton height={48} />
        </Card>
      ) : groups.length === 0 ? (
        <Card>
          <EmptyState
            title={t('No groups yet')}
            message={t('Make one above, then choose who’s in it.')}
          />
        </Card>
      ) : (
        groups.map((g) => (
          <Card key={g.id}>
            <View style={styles.section}>
              <Pressable
                accessibilityRole="button"
                accessibilityState={{ expanded: open === g.id }}
                accessibilityLabel={tn(
                  g.members.length,
                  '{name}, {count} friend',
                  '{name}, {count} friends',
                  {
                    name: g.name,
                  },
                )}
                onPress={() => setOpen(open === g.id ? null : g.id)}
                style={styles.row}
              >
                <View
                  style={[styles.swatch, { backgroundColor: g.color ?? theme.social.accent }]}
                />
                <View style={styles.grow}>
                  <Text variant="body">{g.name}</Text>
                  <Text variant="caption" color={theme.color.textSecondary}>
                    {tn(g.members.length, '{count} friend', '{count} friends')}
                  </Text>
                </View>
              </Pressable>
              {open === g.id ? (
                <>
                  {friends.length === 0 ? (
                    <Text variant="bodySm" color={theme.color.textSecondary}>
                      {t('Add friends first, then put them in groups.')}
                    </Text>
                  ) : (
                    friends.map((f) => {
                      const inIt = g.members.includes(f.id);
                      return (
                        <Pressable
                          key={f.id}
                          accessibilityRole="checkbox"
                          accessibilityState={{ checked: inIt }}
                          accessibilityLabel={f.display_name}
                          onPress={() => void toggle(g, f.id)}
                          style={styles.row}
                        >
                          <View style={[styles.box, inIt && styles.boxOn]}>
                            {inIt ? (
                              <Text variant="caption" color={theme.palette.parchment[50]}>
                                ✓
                              </Text>
                            ) : null}
                          </View>
                          <Text variant="body">{f.display_name}</Text>
                        </Pressable>
                      );
                    })
                  )}
                  <Button
                    label={t('Delete group')}
                    variant="ghost"
                    onPress={() =>
                      void deleteGroup(client, g.id).then(load, (e: Error) => setError(e.message))
                    }
                  />
                </>
              ) : null}
            </View>
          </Card>
        ))
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  section: { gap: theme.space.md },
  row: { flexDirection: 'row', alignItems: 'center', gap: theme.space.md, minHeight: 44 },
  grow: { flex: 1 },
  swatch: { width: 16, height: 16, borderRadius: 8 },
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
