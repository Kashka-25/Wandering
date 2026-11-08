import { DESTINATION_STATUSES, type DestinationStatus } from '@wandering/domain';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { StatusMarker } from './StatusBadge';
import { Text } from './Text';
import { theme } from './theme';

/**
 * Collapsible Atlas legend (PRODUCT_SPEC D-2). Starts collapsed so it never hides the map.
 * With `onToggle`, each entry is also a filter: tap it to show or hide places with that status.
 */
export function MapLegend({
  initiallyExpanded = false,
  counts,
  hidden,
  onToggle,
}: {
  initiallyExpanded?: boolean;
  /** How many places have each status. Shown next to each entry when given. */
  counts?: Record<DestinationStatus, number>;
  hidden?: ReadonlySet<DestinationStatus>;
  onToggle?: (status: DestinationStatus) => void;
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
          {DESTINATION_STATUSES.map((s) => {
            const off = hidden?.has(s) ?? false;
            const content = (
              <>
                <View style={off ? styles.faded : undefined}>
                  <StatusMarker status={s} />
                </View>
                <Text variant="bodySm" style={[styles.itemLabel, off && styles.faded]}>
                  {theme.status[s].label}
                </Text>
                {counts ? (
                  <Text variant="caption" color={theme.color.textSecondary}>
                    {off ? 'hidden' : counts[s]}
                  </Text>
                ) : null}
              </>
            );
            if (!onToggle)
              return (
                <View key={s} style={styles.item}>
                  {content}
                </View>
              );
            const n = counts?.[s];
            return (
              <Pressable
                key={s}
                style={[styles.item, styles.toggleItem]}
                accessibilityRole="checkbox"
                accessibilityState={{ checked: !off }}
                accessibilityLabel={`${theme.status[s].label}${n === undefined ? '' : `, ${n} ${n === 1 ? 'place' : 'places'}`}`}
                accessibilityHint={
                  off ? 'Show these places on the map' : 'Hide these places from the map'
                }
                onPress={() => onToggle(s)}
              >
                {content}
              </Pressable>
            );
          })}
          {onToggle ? (
            <Text variant="caption" color={theme.color.textSecondary}>
              Tap a status to show or hide it.
            </Text>
          ) : null}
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
  toggleItem: { minHeight: 36 },
  faded: { opacity: 0.4 },
});
