import { ValidationError, type Moment } from '@wandering/local-data';
import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useData } from '@/data/DataProvider';
import { formatCoordinates, parseTags } from '@/features/destinations/destinationCopy';
import { useDestinations } from '@/features/destinations/useDestinations';
import { currentLocation } from '@/lib/currentLocation';
import { Button } from '@/ui/Button';
import { StatusMarker } from '@/ui/StatusBadge';
import { Text } from '@/ui/Text';
import { TextField } from '@/ui/TextField';
import { theme } from '@/ui/theme';
import { fromLocalParts, toLocalParts } from './momentTime';

export interface MomentDraftStart {
  destinationId?: string | null;
}

/**
 * Write or edit a private Moment. Saved on this phone first, then synced. There is no sharing
 * control here on purpose: a Moment never becomes a Story by itself (ADR 0006).
 */
export function MomentEditor({
  moment,
  start,
  onSaved,
}: {
  moment?: Moment;
  start?: MomentDraftStart;
  onSaved: (m: Moment) => void;
}) {
  const { state, notifyLocalChange } = useData();
  const places = useDestinations();
  const initial = toLocalParts(moment?.occurredAt ?? new Date().toISOString());

  const [title, setTitle] = useState(moment?.title ?? '');
  const [body, setBody] = useState(moment?.body ?? '');
  const [date, setDate] = useState(initial.date);
  const [time, setTime] = useState(initial.time);
  const [tags, setTags] = useState(moment?.tags.join(', ') ?? '');
  const [placeId, setPlaceId] = useState<string | null>(
    moment?.destinationId ?? start?.destinationId ?? null,
  );
  const [location, setLocation] = useState(moment?.location ?? null);
  const [placeQuery, setPlaceQuery] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [locating, setLocating] = useState(false);
  const [busy, setBusy] = useState(false);

  const all = useMemo(() => (places.status === 'ready' ? places.destinations : []), [places]);
  const linked = all.find((p) => p.id === placeId) ?? null;
  const matches = useMemo(() => {
    const q = placeQuery.trim().toLowerCase();
    return (q ? all.filter((p) => p.name.toLowerCase().includes(q)) : all).slice(0, 6);
  }, [all, placeQuery]);

  const locateMe = async () => {
    setLocating(true);
    const r = await currentLocation();
    setLocating(false);
    if (r.ok) setLocation({ lat: r.lat, lng: r.lng });
    else setError(r.message);
  };

  const save = async () => {
    if (state.status !== 'ready') return;
    const occurredAt = fromLocalParts(date, time);
    if (!occurredAt) {
      setError('Use a real date and time, like 2027-05-01 and 07:30.');
      return;
    }
    setBusy(true);
    setError(null);
    const fields = {
      title,
      body,
      occurredAt,
      tags: parseTags(tags),
      destinationId: placeId,
      // A Moment linked to a place, with no position of its own, is pinned at that place.
      location: location ?? linked?.location ?? null,
      placeName: linked?.name ?? null,
    };
    try {
      const saved = moment
        ? await state.moments.update(moment.id, fields)
        : await state.moments.create(fields);
      notifyLocalChange();
      onSaved(saved);
    } catch (e) {
      setError(
        e instanceof ValidationError ? e.message : 'The Moment could not be saved on this phone.',
      );
      setBusy(false);
    }
  };

  return (
    <View style={styles.form}>
      <TextField label="Title" value={title} onChangeText={setTitle} maxLength={200} />
      <TextField
        label="What happened?"
        value={body}
        onChangeText={setBody}
        multiline
        maxLength={20000}
        hint="Private to you. Never shared unless you make a separate Story later."
      />
      <View style={styles.row}>
        <View style={styles.grow}>
          <TextField
            label="Date"
            value={date}
            onChangeText={setDate}
            autoCapitalize="none"
            inputMode="numeric"
          />
        </View>
        <View style={styles.grow}>
          <TextField
            label="Time"
            value={time}
            onChangeText={setTime}
            autoCapitalize="none"
            inputMode="numeric"
          />
        </View>
      </View>
      <TextField
        label="Tags"
        value={tags}
        onChangeText={setTags}
        autoCapitalize="none"
        hint="Separate with commas, e.g. food, sunrise"
      />

      <View style={styles.block}>
        <Text variant="label">Place</Text>
        {linked ? (
          <View style={styles.linked}>
            <StatusMarker status={linked.status} />
            <Text variant="body" style={styles.grow}>
              {linked.name}
            </Text>
            <Button label="Unlink" variant="ghost" onPress={() => setPlaceId(null)} />
          </View>
        ) : all.length === 0 ? (
          <Text variant="caption" color={theme.color.textSecondary}>
            Link a Moment to one of your places once you’ve added some to your atlas.
          </Text>
        ) : (
          <>
            <TextField
              label="Find one of your places"
              value={placeQuery}
              onChangeText={setPlaceQuery}
              autoCapitalize="none"
            />
            {matches.map((p) => (
              <Pressable
                key={p.id}
                accessibilityRole="button"
                accessibilityLabel={`Link to ${p.name}`}
                onPress={() => setPlaceId(p.id)}
                style={styles.match}
              >
                <StatusMarker status={p.status} />
                <Text variant="body">{p.name}</Text>
              </Pressable>
            ))}
          </>
        )}
      </View>

      <View style={styles.block}>
        <Text variant="label">Position</Text>
        <Text variant="caption" color={theme.color.textSecondary}>
          {location
            ? formatCoordinates(location.lat, location.lng)
            : linked
              ? `Shown at ${linked.name}.`
              : 'No position. It appears in your Journal list, not on the map.'}
        </Text>
        <View style={styles.row}>
          <View style={styles.grow}>
            <Button
              label="Use where I am"
              variant="secondary"
              onPress={() => void locateMe()}
              loading={locating}
            />
          </View>
          {location ? (
            <View style={styles.grow}>
              <Button label="Remove position" variant="ghost" onPress={() => setLocation(null)} />
            </View>
          ) : null}
        </View>
      </View>

      {error ? (
        <Text variant="bodySm" color={theme.color.danger} accessibilityRole="alert">
          {error}
        </Text>
      ) : null}
      <Button
        label={moment ? 'Save changes' : 'Save Moment'}
        onPress={() => void save()}
        loading={busy}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  form: { gap: theme.space.lg },
  row: { flexDirection: 'row', gap: theme.space.md },
  grow: { flex: 1 },
  block: { gap: theme.space.sm },
  linked: { flexDirection: 'row', alignItems: 'center', gap: theme.space.sm },
  match: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: theme.space.sm },
});
