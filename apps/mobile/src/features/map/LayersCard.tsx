import { DESTINATION_STATUSES, type DestinationStatus } from '@wandering/domain';
import type { ReactNode } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { MapCard } from '@/ui/MapCard';
import { StatusMarker } from '@/ui/StatusBadge';
import { Text } from '@/ui/Text';
import { theme } from '@/ui/theme';

/**
 * What the Atlas shows (ADR 0019). It replaces the legend panel: each status is its own key and
 * switch, with its count, and routes and journeys can be hidden too.
 */
export function LayersCard({
  counts,
  hidden,
  onToggle,
  showLines,
  lineCount,
  onToggleLines,
  onClose,
  children,
}: {
  counts: Record<DestinationStatus, number>;
  hidden: ReadonlySet<DestinationStatus>;
  onToggle: (status: DestinationStatus) => void;
  showLines: boolean;
  lineCount: number;
  onToggleLines: () => void;
  onClose: () => void;
  /** More layers below the places and routes (the Celestial Atlas). */
  children?: ReactNode;
}) {
  return (
    <MapCard title="On the map" onClose={onClose} closeLabel="Close layers" testID="map-layers">
      <ScrollView style={styles.scroll} contentContainerStyle={styles.list}>
        {DESTINATION_STATUSES.map((s) => {
          const on = !hidden.has(s);
          const n = counts[s];
          return (
            <Pressable
              key={s}
              style={styles.item}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: on }}
              accessibilityLabel={`${theme.status[s].label}, ${n} ${n === 1 ? 'place' : 'places'}`}
              onPress={() => onToggle(s)}
            >
              <View style={!on && styles.faded}>
                <StatusMarker status={s} />
              </View>
              <Text variant="bodySm" style={[styles.label, !on && styles.faded]}>
                {theme.status[s].label}
              </Text>
              <Text variant="caption" color={theme.color.textSecondary}>
                {on ? n : 'hidden'}
              </Text>
            </Pressable>
          );
        })}
        <Pressable
          style={styles.item}
          accessibilityRole="checkbox"
          accessibilityState={{ checked: showLines }}
          accessibilityLabel={`Routes and journeys, ${lineCount}`}
          onPress={onToggleLines}
        >
          <View style={[styles.line, !showLines && styles.faded]} />
          <Text variant="bodySm" style={[styles.label, !showLines && styles.faded]}>
            Routes and journeys
          </Text>
          <Text variant="caption" color={theme.color.textSecondary}>
            {showLines ? lineCount : 'hidden'}
          </Text>
        </Pressable>
        {children}
      </ScrollView>
    </MapCard>
  );
}

const styles = StyleSheet.create({
  scroll: { maxHeight: 420 },
  list: { gap: 2 },
  item: { minHeight: 40, flexDirection: 'row', alignItems: 'center', gap: theme.space.sm },
  label: { flex: 1 },
  faded: { opacity: 0.35 },
  line: {
    width: 20,
    height: 3,
    borderRadius: 2,
    backgroundColor: theme.route.ink,
  },
});
