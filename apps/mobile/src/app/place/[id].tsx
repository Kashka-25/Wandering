import { allowedNextStatuses, type DestinationStatus } from '@wandering/domain';
import { ValidationError, type Destination } from '@wandering/local-data';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Alert, Platform, StyleSheet, View } from 'react-native';
import { useData } from '@/data/DataProvider';
import { useSignedIn } from '@/features/auth/AuthProvider';
import {
  formatCoordinates,
  parseTags,
  transitionLabel,
} from '@/features/destinations/destinationCopy';
import { loadStatusHistory, type StatusEvent } from '@/features/destinations/historyApi';
import { useDestination } from '@/features/destinations/useDestinations';
import { useLocalQuery } from '@/data/useLocalQuery';
import { dayLabel } from '@/features/journal/momentTime';
import { PlaceCelestialRow } from '@/features/celestial/CelestialConnection';
import { useIsOffline } from '@/lib/useIsOffline';
import { Button } from '@/ui/Button';
import { Card } from '@/ui/Card';
import { Screen } from '@/ui/Screen';
import { Skeleton } from '@/ui/Skeleton';
import { ErrorState } from '@/ui/StateViews';
import { StatusBadge } from '@/ui/StatusBadge';
import { DateField } from '@/ui/DateField';
import { Text } from '@/ui/Text';
import { TextField } from '@/ui/TextField';
import { theme } from '@/ui/theme';

function confirm(title: string, message: string, action: string): Promise<boolean> {
  if (Platform.OS === 'web')
    return Promise.resolve(globalThis.confirm?.(`${title}\n\n${message}`) ?? false);
  return new Promise((resolve) =>
    Alert.alert(title, message, [
      { text: 'Cancel', style: 'cancel', onPress: () => resolve(false) },
      { text: action, style: 'destructive', onPress: () => resolve(true) },
    ]),
  );
}

interface Draft {
  name: string;
  intention: string;
  notes: string;
  tags: string;
  estStart: string;
  estEnd: string;
}

const toDraft = (d: Destination): Draft => ({
  name: d.name,
  intention: d.intention ?? '',
  notes: d.notes ?? '',
  tags: d.tags.join(', '),
  estStart: d.estStart ?? '',
  estEnd: d.estEnd ?? '',
});

const SYNC_TEXT: Record<Destination['syncState'], string> = {
  synced: 'Synced',
  pending: 'Saved on this phone · waiting to sync',
  conflict: 'Changed on another device · your version was kept aside for review',
};

function formatWhen(iso: string): string {
  return new Date(iso).toLocaleDateString(undefined, {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

function History({ id, version }: { id: string; version: string }) {
  const { client } = useSignedIn();
  const offline = useIsOffline();
  const [events, setEvents] = useState<StatusEvent[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      setEvents(await loadStatusHistory(client, id));
    } catch (e) {
      setError((e as Error).message);
    }
  }, [client, id]);

  useEffect(() => {
    if (!offline) void load();
  }, [load, offline, version]);

  if (offline && !events)
    return (
      <Text variant="bodySm" color={theme.color.textSecondary}>
        History appears when you’re online.
      </Text>
    );
  if (error) return <ErrorState message={error} onRetry={() => void load()} />;
  if (!events) return <Skeleton height={40} />;
  if (events.length === 0)
    return (
      <Text variant="bodySm" color={theme.color.textSecondary}>
        History starts once this place has synced.
      </Text>
    );
  return (
    <View style={styles.history} accessibilityRole="list">
      {events.map((e, i) => (
        <View key={`${e.changed_at}-${i}`} style={styles.historyRow} accessibilityRole="text">
          <Text variant="caption" color={theme.color.textSecondary} style={styles.when}>
            {formatWhen(e.changed_at)}
          </Text>
          <Text variant="bodySm">
            {e.from_status
              ? `${theme.status[e.from_status].label} → ${theme.status[e.to_status].label}`
              : `Added as ${theme.status[e.to_status].label}`}
          </Text>
        </View>
      ))}
    </View>
  );
}

/** Visits to this place and Moments linked to it, newest first. */
function Memories({ id }: { id: string }) {
  const router = useRouter();
  const q = useLocalQuery(
    async (d) => ({
      visits: await d.visits.list(id),
      moments: await d.moments.list({ destinationId: id }),
    }),
    [id],
  );
  if (q.status !== 'ready') return <Skeleton height={40} />;
  const { visits, moments } = q.data;
  return (
    <View style={styles.history}>
      <Text variant="bodySm" color={theme.color.textSecondary}>
        {!visits[0]
          ? 'No visits yet.'
          : `${visits.length} ${visits.length === 1 ? 'visit' : 'visits'}, most recently ${dayLabel(visits[0].arrivedAt)}.`}
      </Text>
      {moments.map((m) => (
        <Button
          key={m.id}
          label={m.title ?? m.body?.slice(0, 60) ?? 'Moment'}
          variant="ghost"
          onPress={() => router.push({ pathname: '/moment/[id]', params: { id: m.id } })}
        />
      ))}
      <View style={styles.dates}>
        <View style={styles.date}>
          <Button
            label="Check in here"
            variant="secondary"
            onPress={() => router.push({ pathname: '/check-in', params: { destinationId: id } })}
          />
        </View>
        <View style={styles.date}>
          <Button
            label="New Moment here"
            variant="secondary"
            onPress={() => router.push({ pathname: '/moment/new', params: { destinationId: id } })}
          />
        </View>
      </View>
    </View>
  );
}

export default function PlaceScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { state, notifyLocalChange } = useData();
  const place = useDestination(id ?? '');

  const [draft, setDraft] = useState<Draft | null>(null);
  const [note, setNote] = useState<{ text: string; tone: 'ok' | 'error' } | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (place) setDraft((d) => d ?? toDraft(place));
  }, [place]);

  const close = () => (router.canGoBack() ? router.back() : router.replace('/atlas'));
  const repo = state.status === 'ready' ? state.destinations : null;

  const run = async (work: () => Promise<unknown>, ok: string) => {
    setBusy(true);
    setNote(null);
    try {
      await work();
      notifyLocalChange();
      setNote({ text: ok, tone: 'ok' });
    } catch (e) {
      setNote({
        text:
          e instanceof ValidationError
            ? e.message
            : 'That change could not be saved on this phone.',
        tone: 'error',
      });
    } finally {
      setBusy(false);
    }
  };

  const changeStatus = (to: DestinationStatus) =>
    repo && place && run(() => repo.setStatus(place.id, to), `Now: ${theme.status[to].label}.`);

  // Saved: back to where you came from (the Journal or the Atlas), where the dates now show.
  const saveDetails = () =>
    repo &&
    place &&
    draft &&
    run(async () => {
      await repo.update(place.id, {
        name: draft.name.trim(),
        intention: draft.intention.trim() || null,
        notes: draft.notes.trim() || null,
        tags: parseTags(draft.tags),
        estStart: draft.estStart.trim() || null,
        estEnd: draft.estEnd.trim() || null,
      });
      close();
    }, 'Details saved.');

  const remove = async () => {
    if (!repo || !place) return;
    const ok = await confirm(
      `Remove ${place.name}?`,
      'It disappears from your atlas on every device. Its status history stays in your data export until you delete your account.',
      'Remove',
    );
    if (!ok) return;
    await repo.remove(place.id);
    notifyLocalChange();
    close();
  };

  if (place === null) {
    return (
      <Screen title="Place" accessory={<Button label="Close" variant="ghost" onPress={close} />}>
        <Card>
          <ErrorState
            title="This place isn’t here"
            message="It may have been removed on another device."
          />
        </Card>
      </Screen>
    );
  }
  if (!place || !draft) {
    return (
      <Screen title="Place" accessory={<Button label="Close" variant="ghost" onPress={close} />}>
        <Card>
          <View style={styles.section} accessibilityLabel="Loading the place">
            <Skeleton height={32} />
            <Skeleton height={96} />
          </View>
        </Card>
      </Screen>
    );
  }

  return (
    <Screen
      title={place.name}
      subtitle={formatCoordinates(place.location.lat, place.location.lng)}
      accessory={<Button label="Close" variant="ghost" onPress={close} />}
    >
      <Card tone="parchment">
        <View style={styles.section}>
          <View style={styles.statusRow}>
            <StatusBadge status={place.status} />
            <Text variant="caption" color={theme.color.textSecondary}>
              {SYNC_TEXT[place.syncState]}
            </Text>
          </View>
          <View style={styles.actions}>
            {allowedNextStatuses(place.status).map((to) => (
              <Button
                key={to}
                label={transitionLabel(place.status, to)}
                variant={to === 'visited' ? 'primary' : 'secondary'}
                onPress={() => void changeStatus(to)}
                disabled={busy}
              />
            ))}
          </View>
          {note ? (
            <Text
              variant="bodySm"
              color={note.tone === 'ok' ? theme.palette.olive[600] : theme.color.danger}
              accessibilityRole="alert"
            >
              {note.text}
            </Text>
          ) : null}
        </View>
      </Card>

      <PlaceCelestialRow placeId={place.id} name={place.name} location={place.location} />

      <Card>
        <View style={styles.section}>
          <Text variant="h3">Details</Text>
          <TextField
            label="Name"
            value={draft.name}
            onChangeText={(v) => setDraft({ ...draft, name: v })}
            maxLength={200}
          />
          <TextField
            label="Why this place?"
            value={draft.intention}
            onChangeText={(v) => setDraft({ ...draft, intention: v })}
            multiline
            maxLength={2000}
          />
          <TextField
            label="Notes"
            value={draft.notes}
            onChangeText={(v) => setDraft({ ...draft, notes: v })}
            multiline
            maxLength={20000}
          />
          <TextField
            label="Tags"
            value={draft.tags}
            onChangeText={(v) => setDraft({ ...draft, tags: v })}
            autoCapitalize="none"
            hint="Separate with commas, e.g. food, coast"
          />
          <View style={styles.dates}>
            <View style={styles.date}>
              <DateField
                label="From (approx.)"
                value={draft.estStart}
                // A new start after the end clears the end, so the two always make sense.
                onChange={(v) =>
                  setDraft({
                    ...draft,
                    estStart: v,
                    estEnd: v && draft.estEnd && draft.estEnd < v ? '' : draft.estEnd,
                  })
                }
                optional
              />
            </View>
            <View style={styles.date}>
              <DateField
                label="To (approx.)"
                value={draft.estEnd}
                onChange={(v) => setDraft({ ...draft, estEnd: v })}
                optional
                min={draft.estStart}
              />
            </View>
          </View>
          <Button label="Save details" onPress={() => void saveDetails()} loading={busy} />
        </View>
      </Card>

      <Card tone="parchment">
        <View style={styles.section}>
          <Text variant="h3">Visits and Moments</Text>
          <Memories id={place.id} />
        </View>
      </Card>

      <Card>
        <View style={styles.section}>
          <Text variant="h3">History</Text>
          <History id={place.id} version={`${place.status}-${place.syncState}`} />
        </View>
      </Card>

      <Card>
        <View style={styles.section}>
          <Button
            label="Remove from my atlas"
            variant="destructive"
            onPress={() => void remove()}
          />
        </View>
      </Card>
    </Screen>
  );
}

const styles = StyleSheet.create({
  section: { gap: theme.space.md },
  statusRow: { gap: theme.space.xs },
  actions: { gap: theme.space.sm },
  history: { gap: theme.space.sm },
  historyRow: { flexDirection: 'row', gap: theme.space.md, alignItems: 'baseline' },
  when: { minWidth: 92 },
  dates: { flexDirection: 'row', gap: theme.space.md },
  date: { flex: 1 },
});
