import { useRouter } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';
import { useLocalQuery } from '@/data/useLocalQuery';
import { checklistProgress, dateRange, STATUS_LABEL } from '@/features/expeditions/expeditionCopy';
import { ProfileButton } from '@/features/profile/ProfileButton';
import { Button } from '@/ui/Button';
import { Card } from '@/ui/Card';
import { Screen } from '@/ui/Screen';
import { Skeleton } from '@/ui/Skeleton';
import { EmptyState } from '@/ui/StateViews';
import { PlanIcon } from '@/ui/icons';
import { Text } from '@/ui/Text';
import { theme } from '@/ui/theme';

export default function PlanScreen() {
  const router = useRouter();
  const data = useLocalQuery(
    async (d) => ({
      expeditions: await d.expeditions.list(),
      wishlist: (await d.destinations.list()).filter((p) => p.status === 'wishlist').length,
    }),
    [],
  );

  return (
    <Screen
      accessory={<ProfileButton />}
      eyebrow="Expeditions"
      title="Plan"
      subtitle="Journeys you’re preparing to undertake."
    >
      {data.status === 'unavailable' ? (
        <Card tone="parchment">
          <EmptyState
            icon={<PlanIcon color={theme.palette.olive[600]} size={40} />}
            title="Your plans live on your phone"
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
            title="No expeditions yet"
            message={
              data.data.wishlist > 0
                ? `Gather your ${data.data.wishlist} wishlist ${data.data.wishlist === 1 ? 'place' : 'places'} into an expedition and order the itinerary.`
                : 'Add places to your wishlist on the Atlas, then gather them into an expedition here.'
            }
            action={{ label: 'Plan an expedition', onPress: () => router.push('/expedition/new') }}
          />
        </Card>
      ) : (
        <>
          <Button label="Plan an expedition" onPress={() => router.push('/expedition/new')} />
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
                        `${x.itinerary.length} ${x.itinerary.length === 1 ? 'stop' : 'stops'}`,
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
    </Screen>
  );
}

const styles = StyleSheet.create({
  card: { gap: theme.space.xs },
  row: { flexDirection: 'row', alignItems: 'baseline', gap: theme.space.sm },
  grow: { flex: 1 },
});
