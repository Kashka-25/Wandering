import { useRouter } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';
import { useLocalQuery } from '@/data/useLocalQuery';
import { bookingProgress } from '@/features/expeditions/bookingCopy';
import { checklistProgress, dateRange, STATUS_LABEL } from '@/features/expeditions/expeditionCopy';
import { routeSummary } from '@/features/routes/routeCopy';
import { ProfileButton } from '@/features/profile/ProfileButton';
import { Button } from '@/ui/Button';
import { Card } from '@/ui/Card';
import { Screen } from '@/ui/Screen';
import { Skeleton } from '@/ui/Skeleton';
import { EmptyState } from '@/ui/StateViews';
import { PlanIcon } from '@/ui/icons';
import { Text } from '@/ui/Text';
import { theme } from '@/ui/theme';
import { t, tn } from '@/i18n';

export default function PlanScreen() {
  const router = useRouter();
  const data = useLocalQuery(
    async (d) => ({
      expeditions: await d.expeditions.list(),
      routes: await d.routes.list(),
      wishlist: (await d.destinations.list()).filter((p) => p.status === 'wishlist').length,
    }),
    [],
  );

  return (
    <Screen
      accessory={<ProfileButton />}
      eyebrow={t('Expeditions')}
      title={t('Plan')}
      subtitle={t('Journeys you’re preparing to undertake.')}
    >
      {data.status === 'unavailable' ? (
        <Card tone="parchment">
          <EmptyState
            icon={<PlanIcon color={theme.palette.olive[600]} size={40} />}
            title={t('Your plans live on your phone')}
            message={data.message}
          />
        </Card>
      ) : data.status === 'loading' ? (
        <Card>
          <Skeleton height={64} />
        </Card>
      ) : data.data.expeditions.length === 0 ? (
        <Card tone="parchment">
          <EmptyState
            icon={<PlanIcon color={theme.palette.olive[600]} size={40} />}
            title={t('No expeditions yet')}
            message={
              data.data.wishlist > 0
                ? tn(
                    data.data.wishlist,
                    'Gather your {count} wishlist place into an expedition and order the itinerary.',
                    'Gather your {count} wishlist places into an expedition and order the itinerary.',
                  )
                : t(
                    'Add places to your wishlist on the Atlas, then gather them into an expedition here.',
                  )
            }
            action={{
              label: t('Plan an expedition'),
              onPress: () => router.push('/expedition/new'),
            }}
          />
        </Card>
      ) : (
        <>
          <Button label={t('Plan an expedition')} onPress={() => router.push('/expedition/new')} />
          {data.data.expeditions.map((x) => {
            const when = dateRange(x);
            const progress = checklistProgress(x);
            return (
              <Pressable
                key={x.id}
                accessibilityRole="button"
                accessibilityLabel={`${x.title}, ${STATUS_LABEL[x.status]}${when ? `, ${when}` : ''}`}
                onPress={() => router.push({ pathname: '/expedition/[id]', params: { id: x.id } })}
              >
                <Card tone={x.status === 'planning' ? 'parchment' : 'plain'}>
                  <View style={styles.card}>
                    <View style={styles.row}>
                      <Text variant="h3" style={styles.grow}>
                        {x.title}
                      </Text>
                      <Text variant="caption" color={theme.color.textSecondary}>
                        {STATUS_LABEL[x.status]}
                      </Text>
                    </View>
                    {when ? <Text variant="bodySm">{when}</Text> : null}
                    <Text variant="caption" color={theme.color.textSecondary}>
                      {[
                        tn(x.itinerary.length, '{count} stop', '{count} stops'),
                        bookingProgress(x),
                        progress,
                        x.regionName,
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    </Text>
                  </View>
                </Card>
              </Pressable>
            );
          })}
        </>
      )}
      {data.status === 'ready' ? (
        <View style={styles.routes}>
          <Text variant="h3" color={theme.color.brand}>
            {t('Routes')}
          </Text>
          {data.data.routes.length === 0 ? (
            <Text variant="bodySm" color={theme.color.textSecondary}>
              {t('Draw the way you’ll travel, through your places or any spot on the map.')}
            </Text>
          ) : null}
          {data.data.routes.map((r) => {
            const expedition = data.data.expeditions.find((x) => x.id === r.expeditionId);
            return (
              <Pressable
                key={r.id}
                accessibilityRole="button"
                accessibilityLabel={`${r.name}, ${routeSummary(r)}`}
                onPress={() => router.push({ pathname: '/route/[id]', params: { id: r.id } })}
              >
                <Card>
                  <View style={styles.card}>
                    <Text variant="h3">{r.name}</Text>
                    <Text variant="caption" color={theme.color.textSecondary}>
                      {[routeSummary(r), expedition?.title].filter(Boolean).join(' · ')}
                    </Text>
                  </View>
                </Card>
              </Pressable>
            );
          })}
          <Button
            label={t('Draw a route')}
            variant="secondary"
            onPress={() => router.push('/route/new')}
          />
        </View>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  card: { gap: theme.space.xs },
  row: { flexDirection: 'row', alignItems: 'baseline', gap: theme.space.sm },
  grow: { flex: 1 },
  routes: { gap: theme.space.md },
});
