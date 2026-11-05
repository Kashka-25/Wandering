import { DESTINATION_STATUSES, type DestinationStatus } from '@wandering/domain';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { DeviceSyncStatus } from '@/data/DeviceSyncStatus';
import { useDestinations } from '@/features/destinations/useDestinations';
import type { MapViewport } from '@/features/map/mapItems';
import { WORLD_VIEW } from '@/features/map/mapConfig';
import { MapOfflineNote } from '@/features/map/MapStatus';
import { WanderingMap } from '@/features/map/WanderingMap';
import { ProfileButton } from '@/features/profile/ProfileButton';
import { useIsOffline } from '@/lib/useIsOffline';
import { Button } from '@/ui/Button';
import { MapLegend } from '@/ui/MapLegend';
import { MapScreen } from '@/ui/MapScreen';
import { Text } from '@/ui/Text';
import { theme } from '@/ui/theme';

/** A fixed crosshair in the middle of the map, used to choose where a new place goes. */
function Crosshair() {
  return (
    <View style={styles.crosshairWrap} pointerEvents="none">
      <View style={styles.crosshairH} />
      <View style={styles.crosshairV} />
      <View style={styles.crosshairDot} />
    </View>
  );
}

export default function AtlasScreen() {
  const offline = useIsOffline();
  const router = useRouter();
  const params = useLocalSearchParams<{ add?: string }>();
  const places = useDestinations();
  const [adding, setAdding] = useState(false);
  const center = useRef({ lat: WORLD_VIEW.center[1], lng: WORLD_VIEW.center[0] });

  // "Save a place" from the Compass opens the Atlas ready to choose a spot.
  useEffect(() => {
    if (params.add === '1') {
      setAdding(true);
      router.setParams({ add: undefined });
    }
  }, [params.add, router]);

  const list = places.status === 'ready' ? places.destinations : undefined;
  const counts = useMemo(() => {
    const c = Object.fromEntries(DESTINATION_STATUSES.map((s) => [s, 0])) as Record<
      DestinationStatus,
      number
    >;
    for (const d of list ?? []) c[d.status] += 1;
    return c;
  }, [list]);

  const addAt = (at: { lat: number; lng: number }) => {
    setAdding(false);
    router.push({
      pathname: '/place/new',
      params: { lat: at.lat.toFixed(6), lng: at.lng.toFixed(6) },
    });
  };

  const empty = places.status === 'ready' && places.destinations.length === 0;

  return (
    <MapScreen
      expression="atlas"
      eyebrow="My Wandering"
      title="Atlas"
      accessory={<ProfileButton />}
      map={
        <View style={styles.fill}>
          <WanderingMap
            experience="atlas"
            accessibilityLabel="Your atlas map"
            places={list}
            onSelectPlace={(id) => router.push({ pathname: '/place/[id]', params: { id } })}
            onLongPress={addAt}
            onViewportChange={(v: MapViewport) => {
              center.current = v.center;
            }}
          />
          {adding ? <Crosshair /> : null}
        </View>
      }
      overlay={
        <>
          <DeviceSyncStatus style={styles.status} />
          {offline ? <MapOfflineNote /> : null}
          <MapLegend counts={list ? counts : undefined} />
        </>
      }
      footer={
        adding ? (
          <View style={styles.footer}>
            <Text variant="label">Move the map so the crosshair is on the place.</Text>
            <View style={styles.buttons}>
              <View style={styles.grow}>
                <Button label="Cancel" variant="secondary" onPress={() => setAdding(false)} />
              </View>
              <View style={styles.grow}>
                <Button label="Place it here" onPress={() => addAt(center.current)} />
              </View>
            </View>
          </View>
        ) : places.status === 'unavailable' ? (
          <View style={styles.footer}>
            <Text variant="bodySm" color={theme.color.textSecondary}>
              {places.message}
            </Text>
          </View>
        ) : (
          <View style={styles.footer}>
            {empty ? (
              <Text variant="fieldNote" color={theme.color.textOnParchment}>
                Your atlas is waiting. Long-press the map, or add a place, to mark somewhere you
                dream of, plan or have been.
              </Text>
            ) : null}
            <Button
              label="Add a place"
              variant={empty ? 'primary' : 'secondary'}
              onPress={() => setAdding(true)}
              accessibilityHint="Choose a spot by moving the map under a crosshair"
            />
          </View>
        )
      }
    />
  );
}

const CROSS = 28;
const styles = StyleSheet.create({
  fill: { flex: 1 },
  status: {
    paddingHorizontal: theme.space.md,
    paddingVertical: theme.space.xs,
    borderRadius: theme.radius.pill,
    backgroundColor: theme.palette.parchment[50],
  },
  footer: {
    gap: theme.space.sm,
    padding: theme.space.lg,
    borderRadius: theme.radius.lg,
    borderWidth: 1,
    borderColor: theme.hairline,
    backgroundColor: theme.palette.parchment[50],
    ...theme.shadow,
  },
  buttons: { flexDirection: 'row', gap: theme.space.sm },
  grow: { flex: 1 },
  crosshairWrap: {
    position: 'absolute',
    left: '50%',
    top: '50%',
    width: CROSS,
    height: CROSS,
    marginLeft: -CROSS / 2,
    marginTop: -CROSS / 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  crosshairH: {
    position: 'absolute',
    width: CROSS,
    height: 2,
    backgroundColor: theme.palette.terracotta[600],
  },
  crosshairV: {
    position: 'absolute',
    width: 2,
    height: CROSS,
    backgroundColor: theme.palette.terracotta[600],
  },
  crosshairDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    borderWidth: 2,
    borderColor: theme.palette.terracotta[600],
    backgroundColor: theme.palette.parchment[50],
  },
});
