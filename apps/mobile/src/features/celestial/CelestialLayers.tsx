import { BODY_NAMES, LINE_VIEWS, type CelestialBody } from '@wandering/celestial';
import { Pressable, StyleSheet, View } from 'react-native';
import { Button } from '@/ui/Button';
import { Text } from '@/ui/Text';
import { theme } from '@/ui/theme';
import type { CelestialView } from './celestialMap';

const VIEWS: { value: CelestialView; label: string; a11y: string }[] = [
  { value: 'off', label: 'Off', a11y: 'Celestial lines off' },
  { value: 'simple', label: 'Simple', a11y: 'Simple: Sun, Moon, Venus, Mars and Jupiter' },
  { value: 'full', label: 'All 40', a11y: 'All 40 lines' },
];

/** How each angle is drawn, as a key under the planets. */
const ANGLE_KEY = 'MC solid · IC thin · AC long dash · DC short dash';

/**
 * The Celestial Atlas part of "On the map": Off, Simple (20 lines) or All 40, and each planet on or
 * off. Colour is never the only cue: every line is also labelled on the map.
 */
export function CelestialLayers({
  status,
  view,
  onView,
  hidden,
  onToggleBody,
  onAddDetails,
  onAsk,
  onGuide,
}: {
  /** No birth details yet, details without a time, or ready to draw. */
  status: 'not-member' | 'no-chart' | 'no-time' | 'ready';
  view: CelestialView;
  onView: (view: CelestialView) => void;
  hidden: ReadonlySet<CelestialBody>;
  onToggleBody: (body: CelestialBody) => void;
  onAddDetails: () => void;
  /** Ask a question across all your places (shown when the lines are drawn). */
  onAsk?: () => void;
  /** Open the line guide. */
  onGuide?: () => void;
}) {
  return (
    <View style={styles.section}>
      <Text variant="label">Celestial Atlas</Text>
      {status !== 'ready' ? (
        <>
          <Text variant="caption" color={theme.color.textSecondary}>
            {status === 'not-member'
              ? 'See where your planetary lines fall on Earth, and what places may bring up for you.'
              : status === 'no-chart'
                ? 'Add your birth details to see where your planetary lines fall.'
                : 'Add a birth time (even a rough one) to draw your lines.'}
          </Text>
          <Button
            label={
              status === 'not-member'
                ? 'Discover the Celestial Atlas'
                : status === 'no-chart'
                  ? 'Add birth details'
                  : 'Add a birth time'
            }
            variant="secondary"
            size="compact"
            onPress={onAddDetails}
          />
        </>
      ) : (
        <>
          <View
            style={styles.views}
            accessibilityRole="radiogroup"
            accessibilityLabel="Celestial lines"
          >
            {VIEWS.map((v) => {
              const on = v.value === view;
              return (
                <Pressable
                  key={v.value}
                  accessibilityRole="radio"
                  accessibilityLabel={v.a11y}
                  accessibilityState={{ checked: on }}
                  onPress={() => onView(v.value)}
                  style={[styles.view, on && styles.viewOn]}
                >
                  <Text
                    variant="bodySm"
                    color={on ? theme.palette.parchment[50] : theme.color.textPrimary}
                  >
                    {v.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>
          {view !== 'off' ? (
            <>
              <View style={styles.planets}>
                {LINE_VIEWS[view].map((b) => {
                  const on = !hidden.has(b);
                  return (
                    <Pressable
                      key={b}
                      accessibilityRole="checkbox"
                      accessibilityState={{ checked: on }}
                      accessibilityLabel={`${BODY_NAMES[b]} lines`}
                      onPress={() => onToggleBody(b)}
                      style={[styles.planet, !on && styles.faded]}
                    >
                      <View style={[styles.swatch, { backgroundColor: theme.planet[b] }]} />
                      <Text variant="caption">{BODY_NAMES[b]}</Text>
                    </Pressable>
                  );
                })}
              </View>
              <Text variant="caption" color={theme.color.textSecondary}>
                {ANGLE_KEY}
              </Text>
            </>
          ) : null}
          {onAsk ? (
            <Button label="Ask your map" variant="secondary" size="compact" onPress={onAsk} />
          ) : null}
          {onGuide ? (
            <Button label="What the lines mean" variant="ghost" size="compact" onPress={onGuide} />
          ) : null}
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  section: {
    gap: theme.space.xs,
    marginTop: theme.space.sm,
    paddingTop: theme.space.sm,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: theme.hairline,
  },
  views: { flexDirection: 'row', gap: theme.space.xs },
  view: {
    flex: 1,
    minHeight: 40,
    borderRadius: theme.radius.pill,
    borderWidth: 1,
    borderColor: theme.hairline,
    alignItems: 'center',
    justifyContent: 'center',
  },
  viewOn: { backgroundColor: theme.color.brand, borderColor: theme.color.brand },
  planets: { flexDirection: 'row', flexWrap: 'wrap', gap: theme.space.xs },
  planet: {
    minHeight: 36,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: theme.space.sm,
    borderRadius: theme.radius.pill,
    borderWidth: 1,
    borderColor: theme.hairline,
  },
  swatch: { width: 14, height: 4, borderRadius: 2 },
  faded: { opacity: 0.4 },
});
