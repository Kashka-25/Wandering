import {
  ANGLE_MEANINGS,
  ANGLE_NAMES,
  ANGLES,
  BODY_ESSENCES,
  BODY_GLYPHS,
  BODY_NAMES,
  CELESTIAL_BODIES,
  INTERPRETATIONS,
  themeWord,
} from '@wandering/celestial';
import { Redirect, useLocalSearchParams, useRouter } from 'expo-router';
import { StyleSheet, View } from 'react-native';
import { celestialEnabled } from '@/features/celestial/birthDetails';
import { Disclaimer } from '@/features/celestial/ReportParts';
import { Button } from '@/ui/Button';
import { Card } from '@/ui/Card';
import { Fold } from '@/ui/Fold';
import { Screen } from '@/ui/Screen';
import { Text } from '@/ui/Text';
import { theme } from '@/ui/theme';
import { t } from '@/i18n';

/**
 * The line guide (tester feedback, 30 Nov 2026): what each of the 40 lines means, so people can learn
 * the language and make their own interpretation. Open to everyone, no birth details needed.
 */
export default function LineGuideScreen() {
  const router = useRouter();
  // Opened from a line on the map: that planet starts open.
  const { planet } = useLocalSearchParams<{ planet?: string }>();
  const close = () => (router.canGoBack() ? router.back() : router.replace('/celestial'));
  if (!celestialEnabled()) return <Redirect href="/atlas" />;
  return (
    <Screen
      eyebrow="Celestial Atlas"
      title="What the lines mean"
      subtitle="Ten planets, four angles. Read them, then trust your own sense of a place."
      accessory={<Button label={t('Done')} variant="ghost" onPress={close} />}
    >
      <Fold title="How to read a line" summary="The planet says what; the angle says where in life">
        <Text variant="bodySm">
          Each line is a planet on one of four angles. The planet is the quality a place may bring
          forward; the angle is the part of life it touches. Lines are strongest within about 100 km
          and fade by 500 km.
        </Text>
        {ANGLES.map((a) => (
          <View key={a} style={styles.angle}>
            <Text variant="label">
              {a} · {ANGLE_NAMES[a]}
            </Text>
            <Text variant="bodySm" color={theme.color.textSecondary}>
              {ANGLE_MEANINGS[a]}
            </Text>
          </View>
        ))}
      </Fold>

      {CELESTIAL_BODIES.map((b) => (
        <Fold
          key={b}
          title={`${BODY_GLYPHS[b]}  ${BODY_NAMES[b]}`}
          summary={BODY_ESSENCES[b]}
          initiallyOpen={planet === b}
          testID={`guide-${b}`}
        >
          {ANGLES.map((a) => {
            const i = INTERPRETATIONS[b][a];
            return (
              <View key={a} style={styles.line}>
                <View style={styles.lineHead}>
                  <View style={[styles.swatch, { backgroundColor: theme.planet[b] }]} />
                  <Text variant="label">
                    {BODY_NAMES[b]} {a} · {ANGLE_NAMES[a]}
                  </Text>
                </View>
                <Text variant="body">{i.summary}</Text>
                <Text variant="bodySm" color={theme.color.textSecondary}>
                  {i.reflection}
                </Text>
                <Text variant="bodySm" style={styles.invitation}>
                  {i.invitation}
                </Text>
                <Text variant="caption" color={theme.color.textSecondary}>
                  Leans towards: {i.themes.map(themeWord).join(', ')}
                </Text>
              </View>
            );
          })}
        </Fold>
      ))}

      <Card tone="parchment">
        <Text variant="bodySm" color={theme.color.textSecondary}>
          These readings are a starting point, written for Wandering. Your own experience of a place
          is the truest guide.
        </Text>
      </Card>
      <Disclaimer />
    </Screen>
  );
}

const styles = StyleSheet.create({
  angle: { gap: 2 },
  line: {
    gap: theme.space.xs,
    paddingTop: theme.space.md,
    borderTopWidth: 1,
    borderTopColor: theme.hairline,
  },
  lineHead: { flexDirection: 'row', alignItems: 'center', gap: theme.space.sm },
  swatch: { width: 14, height: 4, borderRadius: 2 },
  invitation: { fontStyle: 'italic' },
});
