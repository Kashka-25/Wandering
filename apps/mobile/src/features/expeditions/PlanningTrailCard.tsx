import type { Expedition } from '@wandering/local-data';
import { Pressable, StyleSheet, View } from 'react-native';
import { Button } from '@/ui/Button';
import { Text } from '@/ui/Text';
import { theme } from '@/ui/theme';
import { PLAN_STEPS, planningTrail, STEP_COPY, type PlanStep } from './planningTrail';
import { t } from '@/i18n';

/**
 * The planning trail on an expedition (ADR 0024): how far it is charted, the five steps (each
 * opens its own short screen), and one button for the next step.
 */
export function PlanningTrailCard({
  expedition,
  onOpen,
}: {
  expedition: Expedition;
  onOpen: (step: PlanStep) => void;
}) {
  const trail = planningTrail(expedition);
  const percent = Math.round((trail.doneCount / PLAN_STEPS.length) * 100);
  return (
    <View style={styles.card}>
      <Text variant="label" color={theme.color.textSecondary}>
        {trail.complete
          ? t('Charted · every step done')
          : t('{done} of {total} charted', { done: trail.doneCount, total: PLAN_STEPS.length })}
      </Text>
      <View
        style={styles.bar}
        accessible
        accessibilityRole="progressbar"
        accessibilityLabel={t('Planning')}
        accessibilityValue={{ min: 0, max: PLAN_STEPS.length, now: trail.doneCount }}
      >
        <View style={[styles.fill, { width: `${percent}%` }]} />
      </View>
      <View style={styles.steps}>
        {trail.steps.map((s, i) => {
          const isNext = s.step === trail.next;
          const state = s.done ? t('done') : isNext ? t('next') : t('to do');
          return (
            <Pressable
              key={s.step}
              accessibilityRole="button"
              accessibilityLabel={[t(STEP_COPY[s.step].title), state, s.summary]
                .filter(Boolean)
                .join(', ')}
              onPress={() => onOpen(s.step)}
              style={({ pressed }) => [styles.row, pressed && styles.pressed]}
            >
              <View style={styles.rail}>
                <View
                  style={[styles.dot, s.done ? styles.done : isNext ? styles.next : styles.todo]}
                >
                  <Text
                    variant="caption"
                    color={s.done ? theme.palette.charcoal[900] : theme.color.textSecondary}
                    style={styles.dotText}
                  >
                    {s.done ? '✓' : String(i + 1)}
                  </Text>
                </View>
                {i < trail.steps.length - 1 ? (
                  <View style={[styles.line, s.done && styles.lineDone]} />
                ) : null}
              </View>
              <View style={styles.rowText}>
                <Text variant={isNext ? 'label' : 'body'}>{t(STEP_COPY[s.step].title)}</Text>
                {s.summary ? (
                  <Text variant="caption" color={theme.color.textSecondary} numberOfLines={1}>
                    {s.summary}
                  </Text>
                ) : null}
              </View>
              <Text variant="body" color={theme.color.textSecondary} style={styles.chevron}>
                ›
              </Text>
            </Pressable>
          );
        })}
      </View>
      {trail.next ? (
        <Button
          label={t(STEP_COPY[trail.next].next)}
          onPress={() => trail.next && onOpen(trail.next)}
        />
      ) : null}
    </View>
  );
}

const DOT = 26;
const styles = StyleSheet.create({
  card: {
    gap: theme.space.sm,
    padding: theme.space.lg,
    borderRadius: theme.radius.lg,
    borderWidth: 1,
    borderColor: theme.hairline,
    backgroundColor: theme.palette.parchment[50],
  },
  bar: {
    height: 6,
    borderRadius: 3,
    backgroundColor: theme.palette.parchment[200],
    overflow: 'hidden',
  },
  fill: { height: 6, borderRadius: 3, backgroundColor: theme.palette.gold[500] },
  steps: { marginVertical: theme.space.xs },
  row: { flexDirection: 'row', alignItems: 'stretch', gap: theme.space.md, minHeight: 52 },
  pressed: { opacity: 0.7 },
  rail: { width: DOT, alignItems: 'center' },
  dot: {
    width: DOT,
    height: DOT,
    borderRadius: DOT / 2,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 4,
  },
  dotText: { fontFamily: theme.fonts.bodySemiBold },
  done: {
    backgroundColor: theme.palette.gold[500],
    borderWidth: 2,
    borderColor: theme.palette.earth[700],
  },
  next: {
    backgroundColor: theme.palette.parchment[50],
    borderWidth: 2,
    borderColor: theme.palette.gold[500],
  },
  todo: {
    backgroundColor: theme.palette.parchment[50],
    borderWidth: 2,
    borderStyle: 'dashed',
    borderColor: theme.palette.sandstone[300],
  },
  line: { flex: 1, width: 2, backgroundColor: theme.palette.sandstone[300] },
  lineDone: { backgroundColor: theme.palette.gold[500] },
  rowText: { flex: 1, justifyContent: 'center', paddingVertical: theme.space.xs },
  chevron: { alignSelf: 'center' },
});
