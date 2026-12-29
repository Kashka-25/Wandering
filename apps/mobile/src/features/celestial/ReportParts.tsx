import {
  ANGLE_MEANINGS,
  ANGLE_NAMES,
  BANDS,
  BODY_NAMES,
  DISCLAIMER,
  type Band,
  type ReportLine,
} from '@wandering/celestial';
import { StyleSheet, View } from 'react-native';
import { Card } from '@/ui/Card';
import { Text } from '@/ui/Text';
import { theme } from '@/ui/theme';

export const bandLabel = (band: Band) => BANDS.find((b) => b.band === band)?.label ?? band;

/** "about 120 km away", rounded so it never reads as more precise than it is. */
export function aboutKm(km: number): string {
  if (km < 10) return 'right here';
  const rounded = km < 100 ? Math.round(km / 5) * 5 : Math.round(km / 10) * 10;
  return `about ${rounded} km away`;
}

/** One line near a place: its name, how close it passes, and what it may bring. */
export function ReportLineCard({ line }: { line: ReportLine }) {
  const name = `${BODY_NAMES[line.body]} ${ANGLE_NAMES[line.angle]}`;
  return (
    <Card>
      <View
        style={styles.section}
        accessible
        accessibilityLabel={`${name}, ${bandLabel(line.band)}, ${aboutKm(line.km)}`}
      >
        <View style={styles.head}>
          <View style={[styles.swatch, { backgroundColor: theme.planet[line.body] }]} />
          <Text variant="h3" style={styles.grow}>
            {name}
          </Text>
        </View>
        <Text variant="caption" color={theme.color.textSecondary}>
          {bandLabel(line.band)} · {aboutKm(line.km)} · {ANGLE_MEANINGS[line.angle]}
        </Text>
      </View>
      <View style={styles.section}>
        <Text variant="body">{line.interpretation.summary}</Text>
        <Text variant="bodySm" color={theme.color.textSecondary}>
          {line.interpretation.reflection}
        </Text>
        <Text variant="bodySm" style={styles.invitation} color={theme.color.textOnParchment}>
          {line.interpretation.invitation}
        </Text>
      </View>
    </Card>
  );
}

/** Said wherever a place is interpreted. */
export function Disclaimer() {
  return (
    <Card tone="parchment">
      <Text variant="caption" color={theme.color.textSecondary} accessibilityRole="text">
        {DISCLAIMER}
      </Text>
    </Card>
  );
}

const styles = StyleSheet.create({
  section: { gap: theme.space.xs },
  head: { flexDirection: 'row', alignItems: 'center', gap: theme.space.sm },
  grow: { flex: 1 },
  swatch: { width: 18, height: 5, borderRadius: 3 },
  invitation: { fontStyle: 'italic', marginTop: theme.space.xs },
});
