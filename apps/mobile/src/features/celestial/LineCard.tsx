import {
  ANGLE_NAMES,
  BODY_NAMES,
  computeChart,
  INTERPRETATIONS,
  locationReport,
  themeWord,
  type Angle,
  type CelestialBody,
} from '@wandering/celestial';
import type { BirthChart } from '@wandering/local-data';
import { useMemo, useState } from 'react';
import { ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { useSignedIn } from '@/features/auth/AuthProvider';
import { useIsOffline } from '@/lib/useIsOffline';
import { Button } from '@/ui/Button';
import { MapCard } from '@/ui/MapCard';
import { Text } from '@/ui/Text';
import { theme } from '@/ui/theme';
import { askAtlas, askBody } from './askApi';
import { t } from '@/i18n';

/**
 * A celestial line tapped on the map (30 Nov 2026): its name and one-line meaning, and on the same
 * card, without leaving the map, the fuller meaning and an answer from the atlas about the spot that
 * was tapped. Only that spot's facts are sent (the lines near it), never the birth details.
 */
export function LineCard({
  line,
  at,
  chart,
  onClose,
}: {
  line: { body: CelestialBody; angle: Angle };
  at: { lat: number; lng: number };
  chart: BirthChart;
  onClose: () => void;
}) {
  const { client } = useSignedIn();
  const offline = useIsOffline();
  const meaning = INTERPRETATIONS[line.body][line.angle];
  const name = `${BODY_NAMES[line.body]} ${line.angle}`;
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [answer, setAnswer] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const report = useMemo(
    () => (chart.utcInstant ? locationReport(computeChart(new Date(chart.utcInstant)), at) : null),
    [chart.utcInstant, at],
  );

  // Any question, in your own words (30 Nov 2026); empty asks the gentle default.
  const [question, setQuestion] = useState('');
  const ask = async () => {
    if (!report) return;
    setBusy(true);
    setError(null);
    try {
      const accuracy = chart.timeAccuracy === 'window' ? 'window' : 'exact';
      setAnswer(
        await askAtlas(
          client,
          askBody(
            question.trim() || `What might my ${name} line bring up for me here?`,
            `A spot on your ${name} line`,
            report,
            accuracy,
          ),
        ),
      );
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <MapCard
      title={`${name} · ${ANGLE_NAMES[line.angle]}`}
      subtitle={meaning.summary}
      onClose={onClose}
      testID="line-card"
    >
      <ScrollView style={styles.scroll} contentContainerStyle={styles.body}>
        {open ? (
          <>
            <Text variant="bodySm">{meaning.reflection}</Text>
            <Text variant="caption" color={theme.color.textSecondary}>
              Leans towards: {meaning.themes.map(themeWord).join(', ')}
            </Text>
          </>
        ) : null}
        <Text variant="bodySm" color={theme.color.textSecondary} style={styles.invitation}>
          {meaning.invitation}
        </Text>
        {answer ? (
          <View style={styles.answer}>
            <Text variant="label">The atlas</Text>
            <Text variant="bodySm" accessibilityLabel="The atlas's answer">
              {answer}
            </Text>
          </View>
        ) : null}
        {error ? (
          <Text variant="bodySm" color={theme.color.danger} accessibilityRole="alert">
            {error}
          </Text>
        ) : null}
      </ScrollView>
      <TextInput
        value={question}
        onChangeText={(t) => {
          setError(null);
          setQuestion(t);
        }}
        onSubmitEditing={() => void ask()}
        placeholder={`Ask anything about your ${name} line…`}
        placeholderTextColor={theme.color.textSecondary}
        accessibilityLabel="Your question about this line"
        returnKeyType="send"
        maxLength={500}
        style={styles.input}
      />
      <View style={styles.buttons}>
        <View style={styles.grow}>
          <Button
            label={open ? 'Less' : 'What it means'}
            variant="secondary"
            size="compact"
            onPress={() => setOpen((o) => !o)}
          />
        </View>
        <View style={styles.grow}>
          <Button
            label={
              offline
                ? 'Needs a connection'
                : question.trim()
                  ? 'Ask'
                  : answer
                    ? t('Ask again')
                    : 'Ask about it'
            }
            variant="ghost"
            size="compact"
            loading={busy}
            disabled={offline || !report}
            onPress={() => void ask()}
          />
        </View>
      </View>
    </MapCard>
  );
}

const styles = StyleSheet.create({
  scroll: { maxHeight: 280 },
  body: { gap: theme.space.sm },
  invitation: { fontStyle: 'italic' },
  answer: {
    gap: theme.space.xs,
    paddingTop: theme.space.sm,
    borderTopWidth: 1,
    borderTopColor: theme.hairline,
  },
  buttons: { flexDirection: 'row', gap: theme.space.sm },
  input: {
    minHeight: 44,
    paddingHorizontal: theme.space.md,
    borderRadius: theme.radius.md,
    borderWidth: 1,
    borderColor: theme.hairline,
    backgroundColor: theme.palette.parchment[50],
    fontFamily: theme.fonts.body,
    fontSize: 15,
    color: theme.color.textPrimary,
  },
  grow: { flex: 1 },
});
