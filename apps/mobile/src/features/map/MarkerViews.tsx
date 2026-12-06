import type { MapPin } from '@/features/destinations/clusters';
import { StyleSheet, View } from 'react-native';
import { StatusMarker } from '@/ui/StatusBadge';
import { Text } from '@/ui/Text';
import { theme } from '@/ui/theme';
import { t } from '@/i18n';
import { statusLabel } from '@/ui/statusLabel';

/** Accessible name for a marker: its name and what it is, in words, never colour alone. */
export function pinLabel(pin: MapPin): string {
  return pin.kind === 'place'
    ? `${pin.name}, ${statusLabel(pin.status)}`
    : t('{name}, Moment', { name: pin.name });
}

/** A small journal page: the mark for a Moment, distinct from every place status shape. */
function MomentGlyph() {
  return (
    <View style={styles.moment}>
      <View style={styles.momentLine} />
      <View style={styles.momentLine} />
      <View style={[styles.momentLine, styles.momentLineShort]} />
    </View>
  );
}

/** One pin: a place's status shape, or a Moment's page mark, with its name underneath. */
export function PinMarkerView({ pin, showName }: { pin: MapPin; showName: boolean }) {
  return (
    <View style={styles.place} pointerEvents="none">
      {pin.kind === 'place' ? <StatusMarker status={pin.status} size={28} /> : <MomentGlyph />}
      {showName ? (
        <Text variant="caption" style={styles.name} numberOfLines={1}>
          {pin.name}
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

/** A route waypoint: a brass disc with its number, so order reads without colour. */
export function WaypointMarkerView({ number }: { number: number }) {
  return (
    <View pointerEvents="none" style={styles.waypoint}>
      <Text variant="label" color={theme.route.waypointText}>
        {number}
      </Text>
    </View>
  );
}

export function waypointLabel(number: number, label: string): string {
  return t('Waypoint {number}: {label}', { number, label });
}

export function clusterLabel(count: number): string {
  return t('{count} here. Zoom in to see them.', { count });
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
  moment: {
    width: 22,
    height: 26,
    borderRadius: 4,
    borderWidth: 1.5,
    borderColor: theme.palette.charcoal[900],
    backgroundColor: theme.palette.parchment[50],
    paddingHorizontal: 4,
    paddingTop: 6,
    gap: 3,
  },
  momentLine: { height: 2, borderRadius: 1, backgroundColor: theme.palette.terracotta[600] },
  momentLineShort: { width: '60%' },
  waypoint: {
    minWidth: 26,
    height: 26,
    paddingHorizontal: 4,
    borderRadius: 13,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: theme.route.waypoint,
    borderWidth: 2,
    borderColor: theme.route.ink,
    ...theme.shadow,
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
