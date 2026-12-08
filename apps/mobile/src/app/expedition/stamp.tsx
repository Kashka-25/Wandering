import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useRef } from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, Vibration, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useLocalQuery } from '@/data/useLocalQuery';
import { dateRange } from '@/features/expeditions/expeditionCopy';
import { tripStats } from '@/features/expeditions/planningTrail';
import { Stamp, type StampKind } from '@/features/expeditions/Stamp';
import { Button } from '@/ui/Button';
import { Text } from '@/ui/Text';
import { theme } from '@/ui/theme';
import { intlLocale, t, tn } from '@/i18n';

/**
 * The moment an expedition earns a stamp (ADR 0024): charted (every planning step done) or
 * complete. With `fresh`, the stamp presses onto the page with a short buzz; opened from the
 * passport it is simply shown.
 */
export default function StampScreen() {
  const params = useLocalSearchParams<{ id: string; kind?: string; fresh?: string }>();
  const id = String(params.id);
  const kind: StampKind = params.kind === 'completed' ? 'completed' : 'charted';
  const fresh = params.fresh === '1';
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const q = useLocalQuery(
    async (d) => ({ expedition: await d.expeditions.get(id), places: await d.destinations.list() }),
    [id],
  );
  const x = q.status === 'ready' ? q.data.expedition : null;
  const day = x ? (kind === 'charted' ? x.chartedOn : x.completedOn) : null;

  // A short double buzz as the stamp lands (no extra permission: the app already may vibrate).
  const buzzed = useRef(false);
  useEffect(() => {
    if (!fresh || !day || buzzed.current || Platform.OS === 'web') return;
    buzzed.current = true;
    const t = setTimeout(() => Vibration.vibrate([0, 35, 70, 60]), 250);
    return () => clearTimeout(t);
  }, [fresh, day]);

  const close = () =>
    router.canGoBack()
      ? router.back()
      : router.replace({ pathname: '/expedition/[id]', params: { id } });

  if (!x || !day) {
    return (
      <View style={[styles.root, { paddingTop: insets.top + theme.space.xl }]}>
        <Text variant="body" color={theme.palette.parchment[50]}>
          {q.status === 'loading' ? '' : t('This stamp isn’t here.')}
        </Text>
        {q.status !== 'loading' ? (
          <Button label={t('Close')} variant="secondary" onPress={close} />
        ) : null}
      </View>
    );
  }

  const stats = tripStats(x, q.status === 'ready' ? q.data.places : []);
  const chips = [
    stats.stops ? tn(stats.stops, '{count} stop', '{count} stops') : null,
    stats.days ? tn(stats.days, '{count} day', '{count} days') : null,
    stats.km ? t('{km} km', { km: stats.km.toLocaleString(intlLocale() ?? 'en-GB') }) : null,
    stats.booked ? t('{count} booked', { count: stats.booked }) : null,
  ].filter((c): c is string => Boolean(c));

  return (
    <ScrollView
      style={styles.scroll}
      contentContainerStyle={[
        styles.root,
        { paddingTop: insets.top + theme.space.xl, paddingBottom: insets.bottom + theme.space.xl },
      ]}
    >
      <Text variant="caption" color={theme.palette.gold[300]} style={styles.eyebrow}>
        {kind === 'charted' ? t('A NEW STAMP') : t('WELCOME HOME')}
      </Text>
      <Stamp kind={kind} day={day} title={x.title} size={210} arrive={fresh} />
      <View style={styles.words}>
        <Text
          variant="h1"
          color={theme.palette.parchment[50]}
          style={styles.center}
          accessibilityRole="header"
        >
          {x.title}
        </Text>
        <Text variant="lead" color={theme.palette.parchment[100]} style={styles.center}>
          {kind === 'charted' ? t('is charted and ready for the road.') : t('is complete.')}
        </Text>
        {dateRange(x) ? (
          <Text variant="bodySm" color={theme.palette.sandstone[300]} style={styles.center}>
            {dateRange(x)}
          </Text>
        ) : null}
      </View>
      {chips.length ? (
        <View style={styles.chips}>
          {chips.map((c) => (
            <View key={c} style={styles.chip}>
              <Text variant="label" color={theme.palette.charcoal[900]}>
                {c}
              </Text>
            </View>
          ))}
        </View>
      ) : null}
      {x.intention && kind === 'charted' ? (
        <Text variant="fieldNote" color={theme.palette.parchment[100]} style={styles.center}>
          “{x.intention}”
        </Text>
      ) : null}
      <View style={styles.buttons}>
        <Button label={fresh ? t('See the trip') : t('Close')} onPress={close} />
        {/* Outlined in parchment: the standard secondary button doesn't show on forest green. */}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('Open my passport')}
          onPress={() => router.push('/passport')}
          style={({ pressed }) => [styles.outline, pressed && styles.pressed]}
        >
          <Text variant="label" color={theme.palette.parchment[50]}>
            {t('Open my passport')}
          </Text>
        </Pressable>
      </View>
      <Text variant="caption" color={theme.palette.sandstone[300]} style={styles.center}>
        {fresh ? t('This stamp is kept in your passport on Plan.') : ''}
      </Text>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  scroll: { flex: 1, backgroundColor: theme.palette.forest[700] },
  root: {
    flexGrow: 1,
    alignItems: 'center',
    gap: theme.space.lg,
    paddingHorizontal: theme.space.xl,
    backgroundColor: theme.palette.forest[700],
  },
  eyebrow: { letterSpacing: 2 },
  words: { alignItems: 'center', gap: theme.space.xs },
  center: { textAlign: 'center' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: theme.space.sm },
  chip: {
    paddingHorizontal: theme.space.md,
    paddingVertical: theme.space.xs,
    borderRadius: theme.radius.pill,
    backgroundColor: theme.palette.parchment[100],
  },
  buttons: { alignSelf: 'stretch', gap: theme.space.sm },
  outline: {
    minHeight: 48,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: theme.radius.md,
    borderWidth: 1.5,
    borderColor: theme.palette.parchment[100],
  },
  pressed: { opacity: 0.7 },
});
