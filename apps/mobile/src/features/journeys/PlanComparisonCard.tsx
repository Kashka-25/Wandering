import { comparePlan } from '@wandering/geo';
import type { Journey, Route } from '@wandering/local-data';
import { useMemo } from 'react';
import { StyleSheet, View } from 'react-native';
import { formatDistance, waypointName } from '@/features/routes/routeCopy';
import { Card } from '@/ui/Card';
import { Text } from '@/ui/Text';
import { theme } from '@/ui/theme';
import { t, tn } from '@/i18n';

/** "+0.7 km longer", "0.3 km shorter", "about the same". */
export function differenceWords(differenceM: number, plannedM: number): string {
  if (Math.abs(differenceM) < Math.max(50, plannedM * 0.03)) return t('About the same distance');
  const distance = formatDistance(Math.abs(differenceM));
  return differenceM > 0
    ? t('{distance} longer', { distance })
    : t('{distance} shorter', { distance });
}

/**
 * Planned vs recorded (PRODUCT_SPEC R-3): what you planned, what you did, which stops you reached
 * and how much of the way followed the plan. Shown on a saved journey that followed a route.
 */
export function PlanComparisonCard({
  journey,
  planned,
  placeNames,
}: {
  journey: Journey;
  planned: Route;
  placeNames: ReadonlyMap<string, string>;
}) {
  const c = useMemo(
    () => comparePlan(planned.waypoints, journey.path, journey.travelMode, journey.distanceM),
    [planned.waypoints, journey.path, journey.travelMode, journey.distanceM],
  );
  const reached = c.stops.filter((s) => s.reached).length;
  const share = Math.round(c.onPlanShare * 100);

  return (
    <Card>
      <View style={styles.section}>
        <Text variant="h3">{t('Planned vs recorded')}</Text>
        <View style={styles.row}>
          <View
            style={styles.stat}
            accessible
            accessibilityLabel={t('Planned: {distance}', {
              distance: formatDistance(c.plannedM),
            })}
          >
            <Text variant="caption" color={theme.color.textSecondary}>
              {t('Planned')}
            </Text>
            <Text variant="h3">{formatDistance(c.plannedM)}</Text>
          </View>
          <View
            style={styles.stat}
            accessible
            accessibilityLabel={t('Recorded: {distance}', {
              distance: formatDistance(c.recordedM),
            })}
          >
            <Text variant="caption" color={theme.color.textSecondary}>
              {t('Recorded')}
            </Text>
            <Text variant="h3">{formatDistance(c.recordedM)}</Text>
          </View>
        </View>
        <Text variant="bodySm">
          {t('{difference}. {share}% of your path followed the plan.', {
            difference: differenceWords(c.differenceM, c.plannedM),
            share,
          })}
        </Text>
        <Text variant="label">
          {tn(
            c.stops.length,
            'Reached {reached} of {count} stop',
            'Reached {reached} of {count} stops',
            {
              reached,
            },
          )}
        </Text>
        <View style={styles.stops}>
          {c.stops.map((s) => {
            const w = planned.waypoints[s.index];
            if (!w) return null;
            const name = waypointName(
              w,
              w.destinationId ? placeNames.get(w.destinationId) : undefined,
            );
            return (
              <View
                key={s.index}
                style={styles.stop}
                accessible
                accessibilityLabel={
                  s.reached
                    ? t('{name}: reached', { name })
                    : t('{name}: missed, closest {distance} away', {
                        name,
                        distance: formatDistance(s.closestM),
                      })
                }
              >
                <View style={[styles.dot, s.reached ? styles.dotReached : styles.dotMissed]} />
                <Text variant="bodySm" style={styles.stopName} numberOfLines={2}>
                  {name}
                </Text>
                <Text
                  variant="caption"
                  color={s.reached ? theme.palette.olive[600] : theme.color.textSecondary}
                >
                  {s.reached ? t('Reached') : `${formatDistance(s.closestM)} away`}
                </Text>
              </View>
            );
          })}
        </View>
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  section: { gap: theme.space.md },
  row: { flexDirection: 'row', gap: theme.space.lg },
  stat: { flex: 1, gap: 2 },
  stops: { gap: theme.space.sm },
  stop: { flexDirection: 'row', alignItems: 'center', gap: theme.space.sm },
  stopName: { flex: 1 },
  dot: { width: 10, height: 10, borderRadius: 5, borderWidth: 2 },
  dotReached: { backgroundColor: theme.route.journey, borderColor: theme.route.journey },
  dotMissed: { backgroundColor: 'transparent', borderColor: theme.color.textSecondary },
});
