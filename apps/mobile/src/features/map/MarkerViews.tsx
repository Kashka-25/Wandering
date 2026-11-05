import type { Destination } from '@wandering/local-data';
import { StyleSheet, View } from 'react-native';
import { StatusMarker } from '@/ui/StatusBadge';
import { Text } from '@/ui/Text';
import { theme } from '@/ui/theme';

/** Accessible name for a place marker: name and status in words, never colour alone. */
export function placeLabel(d: Destination): string {
  return `${d.name}, ${theme.status[d.status].label}`;
}

/** One place: its status shape (colour + shape) and its name underneath. */
export function PlaceMarkerView({
  destination,
  showName,
}: {
  destination: Destination;
  showName: boolean;
}) {
  return (
    <View style={styles.place} pointerEvents="none">
      <StatusMarker status={destination.status} size={28} />
      {showName ? (
        <Text variant="caption" style={styles.name} numberOfLines={1}>
          {destination.name}
        </Text>
      ) : null}
    </View>
  );
}

/** Several nearby places, shown as one circle with a count until you zoom in. */
export function ClusterMarkerView({ count }: { count: number }) {
  const size = count < 10 ? 34 : count < 100 ? 40 : 46;
  return (
    <View
      pointerEvents="none"
      style={[styles.cluster, { width: size, height: size, borderRadius: size / 2 }]}
    >
      <Text variant="label" color={theme.palette.parchment[50]}>
        {count}
      </Text>
    </View>
  );
}

export function clusterLabel(count: number): string {
  return `${count} places here. Zoom in to see them.`;
}

const styles = StyleSheet.create({
  place: { alignItems: 'center', gap: 2, maxWidth: 140 },
  name: {
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderRadius: theme.radius.sm,
    backgroundColor: 'rgba(251, 247, 238, 0.92)',
    color: theme.palette.charcoal[900],
    overflow: 'hidden',
  },
  cluster: {
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: theme.palette.forest[700],
    borderWidth: 2,
    borderColor: theme.palette.parchment[50],
    ...theme.shadow,
  },
});
