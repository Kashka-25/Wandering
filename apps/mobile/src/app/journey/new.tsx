import { ValidationError, type TravelMode } from '@wandering/local-data';
import { Redirect, useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useLocalQuery } from '@/data/useLocalQuery';
import { defaultJourneyTitle } from '@/features/journeys/journeyCopy';
import { useJourneyRecorder } from '@/features/journeys/JourneyRecorder';
import { hasBackgroundLocation } from '@/location/backgroundTracker';
import { routeSummary, TRAVEL_MODE_CHOICES } from '@/features/routes/routeCopy';
import { IS_WEB } from '@/lib/platformSupport';
import { AndroidOnlyNote } from '@/ui/AndroidOnlyNote';
import { Button } from '@/ui/Button';
import { Card } from '@/ui/Card';
import { ChoiceGroup } from '@/ui/ChoiceGroup';
import { Screen } from '@/ui/Screen';
import { Text } from '@/ui/Text';
import { TextField } from '@/ui/TextField';
import { theme } from '@/ui/theme';
import { t } from '@/i18n';

/** Start recording a journey (PRODUCT_SPEC J-1). Location is asked for only now, on this tap. */
export default function NewJourneyScreen() {
  const router = useRouter();
  const recorder = useJourneyRecorder();
  // Started from an expedition or a route (PRODUCT_SPEC E-3, R-3): the journey belongs to it.
  const params = useLocalSearchParams<{ expeditionId?: string; routeId?: string }>();
  const expeditionId = params.expeditionId ? String(params.expeditionId) : null;
  const routes = useLocalQuery((d) => d.routes.list(), []);
  const expedition = useLocalQuery(
    async (d) => (expeditionId ? d.expeditions.get(expeditionId) : null),
    [expeditionId],
  );
  const [mode, setMode] = useState<TravelMode>('walk');
  const [title, setTitle] = useState('');
  const [routeId, setRouteId] = useState<string | null>(
    params.routeId ? String(params.routeId) : null,
  );
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // Recording with the screen off is a choice for each journey, off unless chosen (privacy first).
  const [screenOff, setScreenOff] = useState(false);
  const askedForBackground = useRef(false);

  // Back from the explanation: switch it on only if Android now allows it.
  useFocusEffect(
    useCallback(() => {
      if (!askedForBackground.current) return;
      askedForBackground.current = false;
      void hasBackgroundLocation().then(setScreenOff);
    }, []),
  );

  const toggleScreenOff = async () => {
    if (screenOff) return setScreenOff(false);
    if (await hasBackgroundLocation()) return setScreenOff(true);
    askedForBackground.current = true;
    router.push('/journey/background');
  };

  // Only one journey at a time: go to the one being recorded.
  if (recorder.active)
    return <Redirect href={{ pathname: '/journey/[id]', params: { id: recorder.active.id } }} />;

  const close = () => (router.canGoBack() ? router.back() : router.replace('/atlas'));
  const suggested = defaultJourneyTitle(new Date(), mode);
  const all = routes.status === 'ready' ? routes.data : [];
  // From an expedition, offer its routes first.
  const planned = expeditionId
    ? [...all].sort(
        (a, b) => Number(b.expeditionId === expeditionId) - Number(a.expeditionId === expeditionId),
      )
    : all;
  const partOf = expedition.status === 'ready' ? expedition.data : null;

  const start = async () => {
    setBusy(true);
    setError(null);
    try {
      const r = await recorder.start(
        {
          title: title.trim() || suggested,
          travelMode: mode,
          plannedRouteId: routeId,
          expeditionId,
        },
        { background: screenOff },
      );
      if (!r.ok) {
        setError(r.message);
        setBusy(false);
        return;
      }
      router.replace({ pathname: '/journey/[id]', params: { id: r.journey.id } });
    } catch (e) {
      setError(e instanceof ValidationError ? e.message : t('The journey could not be started.'));
      setBusy(false);
    }
  };

  return (
    <Screen
      title={t('Start a journey')}
      subtitle={partOf ? t('Part of {title}', { title: partOf.title }) : undefined}
      accessory={<Button label={t('Cancel')} variant="ghost" onPress={close} />}
    >
      <Card tone="parchment">
        <View style={styles.section}>
          <TextField
            label={t('Name')}
            value={title}
            onChangeText={setTitle}
            maxLength={200}
            placeholder={suggested}
            hint={t('Leave it blank to use the suggestion. You can rename it later.')}
            error={error ?? undefined}
          />
          <ChoiceGroup
            label={t('Travelling')}
            options={TRAVEL_MODE_CHOICES}
            value={mode}
            onChange={setMode}
          />
          {planned.length ? (
            <View style={styles.section}>
              <Text variant="label">{t('Following a route (optional)')}</Text>
              {planned.map((r) => (
                <Pressable
                  key={r.id}
                  accessibilityRole="radio"
                  accessibilityState={{ checked: routeId === r.id }}
                  accessibilityLabel={`${r.name}, ${routeSummary(r)}`}
                  onPress={() => setRouteId(routeId === r.id ? null : r.id)}
                  style={[styles.option, routeId === r.id && styles.selected]}
                >
                  <Text variant="body">{r.name}</Text>
                  <Text variant="caption" color={theme.color.textSecondary}>
                    {routeSummary(r)}
                  </Text>
                </Pressable>
              ))}
            </View>
          ) : null}
          {!IS_WEB ? (
            <Pressable
              accessibilityRole="switch"
              accessibilityState={{ checked: screenOff }}
              accessibilityLabel={t('Keep recording with the screen off')}
              accessibilityHint={t(
                'Uses your location in the background while this journey records, with a notification',
              )}
              onPress={() => void toggleScreenOff()}
              style={[styles.option, styles.toggle, screenOff && styles.selected]}
            >
              <View style={styles.grow}>
                <Text variant="body">{t('Keep recording with the screen off')}</Text>
                <Text variant="caption" color={theme.color.textSecondary}>
                  {screenOff
                    ? t('A notification shows while it records.')
                    : t('Off: recording pauses when the screen locks.')}
                </Text>
              </View>
              <View style={[styles.track, screenOff && styles.trackOn]}>
                <View style={[styles.knob, screenOff && styles.knobOn]} />
              </View>
            </Pressable>
          ) : (
            <AndroidOnlyNote feature="backgroundJourneys" />
          )}
          <Button label={t('Start recording')} onPress={() => void start()} loading={busy} />
        </View>
      </Card>
      <Card>
        <View style={styles.section}>
          <Text variant="h3">{t('What’s recorded')}</Text>
          <Text variant="bodySm">
            {t(
              'Your path, distance and time, kept privately on this phone while you go. When you finish, the journey is saved to your atlas. Nothing is shared with anyone.',
            )}
          </Text>
          <Text variant="bodySm" color={theme.color.textSecondary}>
            {t(
              'With the screen off, Android shows a notification for as long as Wandering records, and recording stops the moment you pause or finish.',
            )}
          </Text>
        </View>
      </Card>
    </Screen>
  );
}

const styles = StyleSheet.create({
  section: { gap: theme.space.md },
  option: {
    minHeight: 56,
    justifyContent: 'center',
    gap: 2,
    padding: theme.space.md,
    borderRadius: theme.radius.md,
    borderWidth: 1,
    borderColor: theme.hairline,
  },
  selected: { borderColor: theme.color.brand, borderWidth: 2 },
  toggle: { flexDirection: 'row', alignItems: 'center', gap: theme.space.md },
  grow: { flex: 1, gap: 2 },
  track: {
    width: 44,
    height: 26,
    borderRadius: 13,
    padding: 3,
    backgroundColor: theme.palette.sandstone[300],
  },
  trackOn: { backgroundColor: theme.color.brand },
  knob: { width: 20, height: 20, borderRadius: 10, backgroundColor: theme.palette.parchment[50] },
  knobOn: { transform: [{ translateX: 18 }] },
});
