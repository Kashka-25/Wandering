import { DESTINATION_STATUSES, type DestinationStatus } from '@wandering/domain';
import { Pressable, StyleSheet, View } from 'react-native';
import { MapCard } from '@/ui/MapCard';
import { StatusMarker } from '@/ui/StatusBadge';
import { Text } from '@/ui/Text';
import { theme } from '@/ui/theme';
import { statusLabel } from '@/ui/statusLabel';
import { t, tn } from '@/i18n';

/**
 * What the Atlas shows (ADR 0022). It replaces the legend panel: each status is its own key and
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
}: {
  counts: Record<DestinationStatus, number>;
  hidden: ReadonlySet<DestinationStatus>;
  onToggle: (status: DestinationStatus) => void;
  showLines: boolean;
  lineCount: number;
  onToggleLines: () => void;
  onClose: () => void;
}) {
  return (
    <MapCard
      title={t('On the map')}
      onClose={onClose}
      closeLabel={t('Close layers')}
      testID="map-layers"
    >
      <View style={styles.list}>
        {DESTINATION_STATUSES.map((s) => {
          const on = !hidden.has(s);
          const n = counts[s];
          return (
            <Pressable
              key={s}
              style={styles.item}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: on }}
              accessibilityLabel={tn(n, '{status}, {count} place', '{status}, {count} places', {
                status: statusLabel(s),
              })}
              onPress={() => onToggle(s)}
            >
              <View style={!on && styles.faded}>
                <StatusMarker status={s} />
              </View>
              <Text variant="bodySm" style={[styles.label, !on && styles.faded]}>
                {statusLabel(s)}
              </Text>
              <Text variant="caption" color={theme.color.textSecondary}>
                {on ? n : t('hidden')}
              </Text>
            </Pressable>
          );
        })}
        <Pressable
          style={styles.item}
          accessibilityRole="checkbox"
          accessibilityState={{ checked: showLines }}
          accessibilityLabel={t('Routes and journeys, {count}', { count: lineCount })}
          onPress={onToggleLines}
        >
          <View style={[styles.line, !showLines && styles.faded]} />
          <Text variant="bodySm" style={[styles.label, !showLines && styles.faded]}>
            {t('Routes and journeys')}
          </Text>
          <Text variant="caption" color={theme.color.textSecondary}>
            {showLines ? lineCount : t('hidden')}
          </Text>
        </Pressable>
      </View>
    </MapCard>
  );
}

const styles = StyleSheet.create({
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
