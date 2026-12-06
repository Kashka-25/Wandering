import { ValidationError, type Journey, type JourneyEdit, type Route } from '@wandering/local-data';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { Alert, Platform, StyleSheet, View } from 'react-native';
import { useData } from '@/data/DataProvider';
import { useLocalQuery } from '@/data/useLocalQuery';
import { dayLabel, timeLabel } from '@/features/journal/momentTime';
import { defaultJourneyTitle, formatDuration } from '@/features/journeys/journeyCopy';
import { useJourneyRecorder } from '@/features/journeys/JourneyRecorder';
import { PlanComparisonCard } from '@/features/journeys/PlanComparisonCard';
import type { MapRoute } from '@/features/map/routeLines';
import { WanderingMap, type MapFit, type MapFocus } from '@/features/map/WanderingMap';
import {
  formatDistance,
  routeBounds,
  TRAVEL_MODE_CHOICES,
  TRAVEL_MODE_LABEL,
} from '@/features/routes/routeCopy';
import { Button } from '@/ui/Button';
import { Card } from '@/ui/Card';
import { ChoiceGroup } from '@/ui/ChoiceGroup';
import { Screen } from '@/ui/Screen';
import { Skeleton } from '@/ui/Skeleton';
import { ErrorState } from '@/ui/StateViews';
import { Text } from '@/ui/Text';
import { TextField } from '@/ui/TextField';
import { theme } from '@/ui/theme';
import { t } from '@/i18n';

function confirm(title: string, message: string, action: string): Promise<boolean> {
  if (Platform.OS === 'web')
    return Promise.resolve(globalThis.confirm?.(`${title}\n\n${message}`) ?? false);
  return new Promise((resolve) =>
    Alert.alert(title, message, [
      { text: t('Cancel'), style: 'cancel', onPress: () => resolve(false) },
      { text: action, style: 'destructive', onPress: () => resolve(true) },
    ]),
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.stat} accessible accessibilityLabel={`${label}: ${value}`}>
      <Text variant="caption" color={theme.color.textSecondary}>
        {label}
      </Text>
      <Text variant="h3">{value}</Text>
    </View>
  );
}

/** A journey: recorded live (PRODUCT_SPEC J-1, J-4), then reviewed and kept. */
export default function JourneyScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const recorder = useJourneyRecorder();
  const live = recorder.active?.id === String(id) ? recorder.active : null;
  const q = useLocalQuery(
    async (d) => {
      const journey = live ?? (await d.journeys.get(String(id)));
      const planned = journey?.plannedRouteId ? await d.routes.get(journey.plannedRouteId) : null;
      const placeNames = new Map(
        planned ? (await d.destinations.list()).map((p) => [p.id, p.name] as const) : [],
      );
      return { journey, planned, placeNames };
    },
    [id, live?.status],
  );
  const close = () => (router.canGoBack() ? router.back() : router.replace('/journal'));

  if (q.status === 'loading')
    return (
      <Screen
        title={t('Journey')}
        accessory={<Button label={t('Close')} variant="ghost" onPress={close} />}
      >
        <Card>
          <Skeleton height={240} />
        </Card>
      </Screen>
    );
  const journey = live ?? (q.status === 'ready' ? q.data.journey : null);
  if (!journey)
    return (
      <Screen
        title={t('Journey')}
        accessory={<Button label={t('Close')} variant="ghost" onPress={close} />}
      >
        <Card>
          <ErrorState
            title={t('This journey isn’t here')}
            message={
              q.status === 'unavailable'
                ? q.message
                : t('It may have been removed on another device.')
            }
          />
        </Card>
      </Screen>
    );
  const planned = q.status === 'ready' ? q.data.planned : null;
  const placeNames = q.status === 'ready' ? q.data.placeNames : new Map<string, string>();
  if (!live && journey.status === 'pending_review')
    return <ReviewJourney journey={journey} close={close} />;
  return live ? (
    <LiveJourney journey={live} planned={planned} close={close} />
  ) : (
    <SavedJourney journey={journey} planned={planned} placeNames={placeNames} close={close} />
  );
}

function LiveJourney({
  journey,
  planned,
  close,
}: {
  journey: Journey;
  planned: Route | null;
  close: () => void;
}) {
  const router = useRouter();
  const recorder = useJourneyRecorder();
  const [now, setNow] = useState(Date.now());
  const [busy, setBusy] = useState(false);
  const recording = journey.status === 'recording';

  useEffect(() => {
    const tmp = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(tmp);
  }, []);

  const pts = recorder.points;
  const last = pts.at(-1);
  // Follow the newest position; zoom in on the first one.
  const focus = useMemo<MapFocus | undefined>(
    () => (last ? { key: `${pts.length}`, lat: last.lat, lng: last.lng, zoom: 16 } : undefined),
    [last, pts.length],
  );
  const routes = useMemo<MapRoute[]>(
    () => [
      ...(planned
        ? [
            {
              id: planned.id,
              points: planned.waypoints,
              travelMode: planned.travelMode,
              emphasis: 'muted' as const,
            },
          ]
        : []),
      { id: journey.id, points: pts, travelMode: journey.travelMode, kind: 'journey' as const },
    ],
    [planned, journey.id, journey.travelMode, pts],
  );

  const finish = async () => {
    setBusy(true);
    const saved = await recorder.finish();
    if (saved) router.replace({ pathname: '/journey/[id]', params: { id: saved.id } });
    setBusy(false);
  };
  const discard = async () => {
    const ok = await confirm(
      t('Discard this journey?'),
      t('Its path and time are deleted from this phone. Nothing was shared.'),
      t('Discard'),
    );
    if (!ok) return;
    await recorder.discard();
    close();
  };

  return (
    <Screen
      eyebrow={recording ? t('Recording') : t('Paused')}
      title={journey.title}
      subtitle={`${TRAVEL_MODE_LABEL[journey.travelMode]}${planned ? ` · following ${planned.name}` : ''}`}
      accessory={<Button label={t('Close')} variant="ghost" onPress={close} />}
    >
      <Card tone="parchment">
        <View style={styles.section}>
          <View style={styles.map}>
            <WanderingMap
              experience="atlas"
              accessibilityLabel={t('Map of {title} so far', { title: journey.title })}
              routes={routes}
              focus={focus}
            />
          </View>
          {recorder.problem ? (
            <Text variant="bodySm" color={theme.color.danger} accessibilityRole="alert">
              {recorder.problem}
            </Text>
          ) : pts.length === 0 ? (
            <Text variant="bodySm" color={theme.color.textSecondary}>
              {t('Finding your position… The path appears as you move.')}
            </Text>
          ) : null}
          <View style={styles.stats}>
            <Stat label={t('Distance')} value={formatDistance(journey.distanceM)} />
            <Stat
              label={t('Time')}
              value={formatDuration((now - Date.parse(journey.startedAt)) / 1000)}
            />
            <Stat label={t('Moving')} value={formatDuration(journey.movingS)} />
          </View>
          <Text variant="caption" color={theme.color.textSecondary}>
            {recorder.background
              ? t('Recording with the screen off: a notification shows until you pause or finish.')
              : t('Keep Wandering open while you record.')}{' '}
            {t('Your path stays on this phone until you finish.')}
          </Text>
        </View>
      </Card>
      <Card>
        <View style={styles.section}>
          <Button label={t('Finish and save')} onPress={() => void finish()} loading={busy} />
          {recording ? (
            <Button label={t('Pause')} variant="secondary" onPress={() => void recorder.pause()} />
          ) : (
            <Button
              label={t('Resume')}
              variant="secondary"
              onPress={() => void recorder.resume()}
            />
          )}
          <Button label={t('Discard journey')} variant="ghost" onPress={() => void discard()} />
        </View>
      </Card>
    </Screen>
  );
}

/**
 * A journey automatic mode noticed (J-5): shown only to its owner, on this phone, until they keep
 * it (it then saves and syncs like any journey) or dismiss it (it is gone, never having left).
 */
function ReviewJourney({ journey, close }: { journey: Journey; close: () => void }) {
  const { state, notifyLocalChange } = useData();
  const journeys = state.status === 'ready' ? state.journeys : null;
  const [title, setTitle] = useState(
    defaultJourneyTitle(new Date(journey.startedAt), journey.travelMode),
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fit, setFit] = useState<MapFit | undefined>(undefined);
  useEffect(() => {
    const b = routeBounds(journey.path);
    if (b) setFit({ key: journey.id, bounds: b });
  }, [journey.id, journey.path]);
  const routes = useMemo<MapRoute[]>(
    () => [
      { id: journey.id, points: journey.path, travelMode: journey.travelMode, kind: 'journey' },
    ],
    [journey],
  );
  const lasted = journey.endedAt
    ? (Date.parse(journey.endedAt) - Date.parse(journey.startedAt)) / 1000
    : 0;

  const keep = async () => {
    if (!journeys) return;
    setBusy(true);
    setError(null);
    try {
      await journeys.keep(journey.id, { title });
      notifyLocalChange();
    } catch (e) {
      setError(e instanceof ValidationError ? e.message : t('It could not be kept on this phone.'));
    } finally {
      setBusy(false);
    }
  };
  const dismiss = async () => {
    if (!journeys) return;
    await journeys.dismiss(journey.id);
    notifyLocalChange();
    close();
  };

  return (
    <Screen
      eyebrow={t('Noticed journey')}
      title={t('Keep this journey?')}
      subtitle={`${dayLabel(journey.startedAt)}, ${timeLabel(journey.startedAt)} · ${TRAVEL_MODE_LABEL[journey.travelMode]}`}
      accessory={<Button label={t('Close')} variant="ghost" onPress={close} />}
    >
      <Card tone="parchment">
        <View style={styles.section}>
          <View style={styles.map}>
            <WanderingMap
              experience="atlas"
              accessibilityLabel={t('Map of the noticed journey')}
              routes={routes}
              fit={fit}
            />
          </View>
          <View style={styles.stats}>
            <Stat label={t('Distance')} value={formatDistance(journey.distanceM)} />
            <Stat label={t('Moving')} value={formatDuration(journey.movingS)} />
            <Stat label={t('In all')} value={formatDuration(lasted)} />
          </View>
          <Text variant="bodySm" color={theme.color.textSecondary}>
            {t(
              'Wandering noticed this while automatic journeys were on. Only you can see it, on this phone. Nothing has been sent anywhere.',
            )}
          </Text>
        </View>
      </Card>
      <Card>
        <View style={styles.section}>
          <TextField
            label={t('Name')}
            value={title}
            onChangeText={setTitle}
            maxLength={200}
            error={error ?? undefined}
          />
          <Button label={t('Keep journey')} onPress={() => void keep()} loading={busy} />
          <Button label={t('Dismiss')} variant="ghost" onPress={() => void dismiss()} />
        </View>
      </Card>
    </Screen>
  );
}

function SavedJourney({
  journey,
  planned,
  placeNames,
  close,
}: {
  journey: Journey;
  planned: Route | null;
  placeNames: ReadonlyMap<string, string>;
  close: () => void;
}) {
  const { state, notifyLocalChange } = useData();
  const journeys = state.status === 'ready' ? state.journeys : null;
  const [draft, setDraft] = useState({ title: journey.title, notes: journey.notes ?? '' });
  const [note, setNote] = useState<{ text: string; tone: 'ok' | 'error' } | null>(null);
  const [fit, setFit] = useState<MapFit | undefined>(undefined);

  useEffect(() => {
    const b = routeBounds(journey.path);
    if (b) setFit({ key: journey.id, bounds: b });
  }, [journey.id, journey.path]);

  const routes = useMemo<MapRoute[]>(
    () => [
      ...(planned
        ? [
            {
              id: planned.id,
              points: planned.waypoints,
              travelMode: planned.travelMode,
              emphasis: 'muted' as const,
            },
          ]
        : []),
      {
        id: journey.id,
        points: journey.path,
        travelMode: journey.travelMode,
        kind: 'journey' as const,
      },
    ],
    [planned, journey],
  );
  const lasted = journey.endedAt
    ? (Date.parse(journey.endedAt) - Date.parse(journey.startedAt)) / 1000
    : 0;

  const change = async (edit: JourneyEdit, ok?: string) => {
    if (!journeys) return;
    setNote(null);
    try {
      await journeys.update(journey.id, edit);
      notifyLocalChange();
      if (ok) setNote({ text: ok, tone: 'ok' });
    } catch (e) {
      setNote({
        text:
          e instanceof ValidationError
            ? e.message
            : t('That change could not be saved on this phone.'),
        tone: 'error',
      });
    }
  };
  const remove = async () => {
    if (!journeys) return;
    const ok = await confirm(
      t('Delete {title}?', { title: journey.title }),
      t('The journey is removed from every device, with its path.'),
      t('Delete'),
    );
    if (!ok) return;
    await journeys.remove(journey.id);
    notifyLocalChange();
    close();
  };

  return (
    <Screen
      eyebrow={t('Journey')}
      title={journey.title}
      subtitle={`${dayLabel(journey.startedAt)}, ${timeLabel(journey.startedAt)} · ${TRAVEL_MODE_LABEL[journey.travelMode]}`}
      accessory={<Button label={t('Close')} variant="ghost" onPress={close} />}
    >
      <Card tone="parchment">
        <View style={styles.section}>
          <View style={styles.map}>
            <WanderingMap
              experience="atlas"
              accessibilityLabel={t('Map of {title}', { title: journey.title })}
              routes={routes}
              fit={fit}
            />
          </View>
          <View style={styles.stats}>
            <Stat label={t('Distance')} value={formatDistance(journey.distanceM)} />
            <Stat label={t('Moving')} value={formatDuration(journey.movingS)} />
            <Stat label={t('In all')} value={formatDuration(lasted)} />
          </View>
          {planned ? (
            <Text variant="bodySm" color={theme.color.textSecondary}>
              {t('Planned route “{name}” is shown faintly behind the path you took.', {
                name: planned.name,
              })}
            </Text>
          ) : null}
        </View>
      </Card>

      {planned && journey.path.length > 1 ? (
        <PlanComparisonCard journey={journey} planned={planned} placeNames={placeNames} />
      ) : null}

      {note ? (
        <Text
          variant="bodySm"
          color={note.tone === 'ok' ? theme.palette.olive[600] : theme.color.danger}
          accessibilityRole="alert"
        >
          {note.text}
        </Text>
      ) : null}

      <Card>
        <View style={styles.section}>
          <TextField
            label={t('Name')}
            value={draft.title}
            onChangeText={(v) => setDraft({ ...draft, title: v })}
            maxLength={200}
          />
          <TextField
            label={t('Notes')}
            value={draft.notes}
            onChangeText={(v) => setDraft({ ...draft, notes: v })}
            multiline
            maxLength={5000}
            hint={t('What made this journey worth remembering.')}
          />
          <Button
            label={t('Save details')}
            onPress={() =>
              void change({ title: draft.title, notes: draft.notes }, t('Details saved.'))
            }
          />
          <ChoiceGroup
            label={t('Travelling')}
            options={TRAVEL_MODE_CHOICES}
            value={journey.travelMode}
            onChange={(travelMode) => void change({ travelMode })}
          />
        </View>
      </Card>

      <Card>
        <Button label={t('Delete journey')} variant="destructive" onPress={() => void remove()} />
      </Card>
    </Screen>
  );
}

const styles = StyleSheet.create({
  section: { gap: theme.space.md },
  map: {
    height: 320,
    borderRadius: theme.radius.md,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: theme.hairline,
  },
  stats: { flexDirection: 'row', gap: theme.space.md },
  stat: { flex: 1, gap: 2 },
});
