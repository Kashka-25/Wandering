import { DESTINATION_STATUSES, type DestinationStatus } from '@wandering/domain';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { StatusMarker } from './StatusBadge';
import { Text } from './Text';
import { theme } from './theme';

/** Collapsible Atlas legend (PRODUCT_SPEC D-2). Starts collapsed so it never hides the map. */
export function MapLegend({
  initiallyExpanded = false,
  counts,
}: {
  initiallyExpanded?: boolean;
  /** How many places have each status. Shown next to each entry when given. */
  counts?: Record<DestinationStatus, number>;
}) {
  const [expanded, setExpanded] = useState(initiallyExpanded);
  return (
    <View style={styles.container}>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded }}
        accessibilityLabel={expanded ? 'Hide map legend' : 'Show map legend'}
        onPress={() => setExpanded((e) => !e)}
        style={styles.toggle}
      >
        <Text variant="label" color={theme.color.brand}>
          Legend
        </Text>
        <Text variant="caption" color={theme.color.textSecondary}>
          {expanded ? 'Hide' : 'Show'}
        </Text>
      </Pressable>
      {expanded ? (
        <View style={styles.list} testID="map-legend-items">
          {DESTINATION_STATUSES.map((s) => (
            <View key={s} style={styles.item}>
              <StatusMarker status={s} />
              <Text variant="bodySm" style={styles.itemLabel}>
                {theme.status[s].label}
              </Text>
              {counts ? (
                <Text variant="caption" color={theme.color.textSecondary}>
                  {counts[s]}
                </Text>
              ) : null}
            </View>
          ))}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    alignSelf: 'flex-start',
    minWidth: 160,
    borderRadius: theme.radius.md,
    borderWidth: 1,
    borderColor: theme.hairline,
    backgroundColor: theme.palette.parchment[50],
    ...theme.shadow,
  },
  toggle: {
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: theme.space.lg,
    paddingHorizontal: theme.space.md,
  },
  list: { paddingHorizontal: theme.space.md, paddingBottom: theme.space.md, gap: theme.space.sm },
  item: { flexDirection: 'row', alignItems: 'center', gap: theme.space.sm },
  itemLabel: { flex: 1 },
});
