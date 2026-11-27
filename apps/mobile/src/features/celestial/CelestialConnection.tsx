import { BODY_NAMES, linesNear, themeList, comparePlaces } from '@wandering/celestial';
import type { LatLng } from '@wandering/geo';
import { useRouter } from 'expo-router';
import * as SecureStore from 'expo-secure-store';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Button } from '@/ui/Button';
import { Card } from '@/ui/Card';
import { Text } from '@/ui/Text';
import { theme } from '@/ui/theme';
import { celestialEnabled } from './birthDetails';
import { useMembership } from './membership';
import { bandLabel } from './ReportParts';
import { useBirthChart } from './useBirthChart';

/**
 * On a place's screen: the lines passing within 500 km of it, if any, with a way into the full
 * reading. Shows nothing when the Celestial Atlas is off, there is no chart, or no line is near.
 */
export function PlaceCelestialRow({
  placeId,
  name,
  location,
}: {
  placeId: string;
  name: string;
  location: LatLng;
}) {
  const router = useRouter();
  const birth = useBirthChart();
  const { access } = useMembership();
  const near = useMemo(
    () => (birth.status === 'ready' ? linesNear(birth.chart, location) : []),
    [birth, location],
  );
  if (!celestialEnabled() || !access?.member || birth.status !== 'ready' || near.length === 0)
    return null;
  const [first, ...rest] = near;
  if (!first) return null;
  return (
    <Card>
      <View style={styles.section}>
        <Text variant="label">Celestial connection</Text>
        <View style={styles.line}>
          <View style={[styles.swatch, { backgroundColor: theme.planet[first.body] }]} />
          <Text variant="body" style={styles.grow}>
            {BODY_NAMES[first.body]} {first.angle} · {bandLabel(first.band)}
            {rest.length ? ` and ${rest.length} more` : ''}
          </Text>
        </View>
        <Button
          label="Celestial reading"
          variant="secondary"
          size="compact"
          onPress={() =>
            router.push({
              pathname: '/celestial/report',
              params: {
                lat: String(location.lat),
                lng: String(location.lng),
                name,
                placeId,
              },
            })
          }
        />
      </View>
    </Card>
  );
}

const hideKey = (expeditionId: string) => `wandering.celestial.hide.${expeditionId}`;

/** Whether this expedition's celestial card is hidden, remembered on this phone. */
function useHidden(expeditionId: string): [hidden: boolean | null, set: (v: boolean) => void] {
  const [hidden, setHidden] = useState<boolean | null>(null);
  useEffect(() => {
    let alive = true;
    SecureStore.getItemAsync(hideKey(expeditionId))
      .then((v) => alive && setHidden(v === '1'))
      .catch(() => alive && setHidden(false));
    return () => {
      alive = false;
    };
  }, [expeditionId]);
  const set = useCallback(
    (v: boolean) => {
      setHidden(v);
      void (
        v
          ? SecureStore.setItemAsync(hideKey(expeditionId), '1')
          : SecureStore.deleteItemAsync(hideKey(expeditionId))
      ).catch(() => undefined);
    },
    [expeditionId],
  );
  return [hidden, set];
}

/**
 * On an expedition: "Your celestial connection", the stops that sit near your lines and what they
 * may bring. Optional: it can be hidden for each expedition.
 */
export function ExpeditionCelestialCard({
  expeditionId,
  stops,
}: {
  expeditionId: string;
  stops: readonly { id: string; name: string; location: LatLng }[];
}) {
  const router = useRouter();
  const birth = useBirthChart();
  const [hidden, setHidden] = useHidden(expeditionId);
  const { access } = useMembership();
  const touched = useMemo(() => {
    if (birth.status !== 'ready') return [];
    return comparePlaces(
      birth.chart,
      stops.map((s) => ({ ...s, ...s.location })),
    ).filter((c) => c.lines.length > 0);
  }, [birth, stops]);

  if (
    !celestialEnabled() ||
    !access?.member ||
    birth.status !== 'ready' ||
    stops.length === 0 ||
    hidden === null
  )
    return null;
  if (hidden) {
    return (
      <Button
        label="Show your celestial connection"
        variant="ghost"
        size="compact"
        onPress={() => setHidden(false)}
      />
    );
  }
  return (
    <Card tone="parchment">
      <View style={styles.section}>
        <Text variant="h3">Your celestial connection</Text>
        {touched.length === 0 ? (
          <Text variant="bodySm" color={theme.color.textSecondary}>
            None of your lines pass within 500 km of this trip’s places: open ground, shaped by what
            you bring.
          </Text>
        ) : (
          touched.map((c) => (
            <View key={c.place.id} style={styles.stop}>
              <Text variant="label">{c.place.name}</Text>
              <Text variant="bodySm" color={theme.color.textSecondary}>
                {c.lines
                  .slice(0, 2)
                  .map(
                    (l) => `${BODY_NAMES[l.body]} ${l.angle} (${bandLabel(l.band).toLowerCase()})`,
                  )
                  .join(', ')}
                {c.themes.length ? `: ${themeList(c.themes)}` : ''}
              </Text>
              <Button
                label={`Reading for ${c.place.name}`}
                variant="ghost"
                size="compact"
                onPress={() =>
                  router.push({
                    pathname: '/celestial/report',
                    params: {
                      lat: String(c.place.lat),
                      lng: String(c.place.lng),
                      name: c.place.name,
                      placeId: c.place.id,
                    },
                  })
                }
              />
            </View>
          ))
        )}
        <Button
          label="Hide for this expedition"
          variant="ghost"
          size="compact"
          onPress={() => setHidden(true)}
        />
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  section: { gap: theme.space.sm },
  line: { flexDirection: 'row', alignItems: 'center', gap: theme.space.sm },
  swatch: { width: 18, height: 5, borderRadius: 3 },
  grow: { flex: 1 },
  stop: { gap: 2 },
});
