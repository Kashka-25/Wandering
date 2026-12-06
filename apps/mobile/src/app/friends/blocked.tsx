import { useRouter } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useSignedIn } from '@/features/auth/AuthProvider';
import { myBlocks, unblock } from '@/features/social/friendsApi';
import { Button } from '@/ui/Button';
import { Card } from '@/ui/Card';
import { Screen } from '@/ui/Screen';
import { Skeleton } from '@/ui/Skeleton';
import { EmptyState, ErrorState } from '@/ui/StateViews';
import { Text } from '@/ui/Text';
import { theme } from '@/ui/theme';
import { t } from '@/i18n';

/** People you've blocked. Unblocking doesn't make you friends again. */
export default function BlockedScreen() {
  const router = useRouter();
  const { client, userId } = useSignedIn();
  const [list, setList] = useState<Awaited<ReturnType<typeof myBlocks>> | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      setList(await myBlocks(client));
    } catch (e) {
      setError((e as Error).message);
    }
  }, [client]);
  useEffect(() => {
    void load();
  }, [load]);

  return (
    <Screen
      title={t('Blocked people')}
      subtitle={t('They can’t find you or see anything of yours. They aren’t told.')}
      accessory={
        <Button
          label={t('Done')}
          variant="ghost"
          onPress={() => (router.canGoBack() ? router.back() : router.replace('/friends'))}
        />
      }
    >
      <Card>
        {error ? (
          <ErrorState message={error} onRetry={() => void load()} />
        ) : !list ? (
          <Skeleton height={48} />
        ) : list.length === 0 ? (
          <EmptyState
            title={t('No one is blocked')}
            message={t('You can block someone from their profile.')}
          />
        ) : (
          <View style={styles.section}>
            {list.map((b) => (
              <View key={b.id} style={styles.row}>
                <View style={styles.grow}>
                  <Text variant="body">{b.display_name}</Text>
                  <Text variant="caption" color={theme.color.textSecondary}>
                    @{b.handle}
                  </Text>
                </View>
                <Button
                  label={t('Unblock')}
                  size="compact"
                  variant="secondary"
                  accessibilityHint={t(
                    'Unblocks {display_name}. You won’t be friends again unless one of you asks.',
                    { display_name: b.display_name },
                  )}
                  onPress={() =>
                    void unblock(client, userId, b.id).then(load, (e: Error) => setError(e.message))
                  }
                />
              </View>
            ))}
          </View>
        )}
      </Card>
    </Screen>
  );
}

const styles = StyleSheet.create({
  section: { gap: theme.space.md },
  row: { flexDirection: 'row', alignItems: 'center', gap: theme.space.md, minHeight: 48 },
  grow: { flex: 1 },
});
