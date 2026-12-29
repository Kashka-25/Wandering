import { MAX_PHOTOS_PER_MOMENT, ValidationError, type Moment } from '@wandering/local-data';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useData } from '@/data/DataProvider';
import { formatCoordinates, parseTags } from '@/features/destinations/destinationCopy';
import { useDestinations } from '@/features/destinations/useDestinations';
import { useLocalQuery } from '@/data/useLocalQuery';
import { pickPhotos, type ProcessedPhoto } from '@/features/photos/pickPhotos';
import { NewPhotoThumb, SavedPhotoThumb } from '@/features/photos/PhotoThumb';
import { removeLocalFile } from '@/features/photos/storageFiles';
import { currentLocation } from '@/lib/currentLocation';
import { Button } from '@/ui/Button';
import { StatusMarker } from '@/ui/StatusBadge';
import { Text } from '@/ui/Text';
import { DateField, TimeField } from '@/ui/DateField';
import { TextField } from '@/ui/TextField';
import { theme } from '@/ui/theme';
import { fromLocalParts, toLocalParts } from './momentTime';
import { t, tn } from '@/i18n';

export interface MomentDraftStart {
  destinationId?: string | null;
  /** A starting title, body and tags (e.g. a Celestial Atlas reflection). */
  title?: string;
  body?: string;
  tags?: readonly string[];
  /** The day it happened (YYYY-MM-DD), e.g. the start of a past trip. Defaults to today. */
  date?: string;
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
  // An existing Moment is edited in the time zone it was written in; a new one in the phone's.
  const zone = moment?.tz ?? null;
  const initial = toLocalParts(moment?.occurredAt ?? new Date().toISOString(), zone);

  const [title, setTitle] = useState(moment?.title ?? start?.title ?? '');
  const [body, setBody] = useState(moment?.body ?? start?.body ?? '');
  const [date, setDate] = useState(
    !moment && start?.date && /^\d{4}-\d{2}-\d{2}$/.test(start.date) ? start.date : initial.date,
  );
  const [time, setTime] = useState(initial.time);
  const [tags, setTags] = useState(moment?.tags.join(', ') ?? start?.tags?.join(', ') ?? '');
  const [placeId, setPlaceId] = useState<string | null>(
    moment?.destinationId ?? start?.destinationId ?? null,
  );
  const [location, setLocation] = useState(moment?.location ?? null);
  const [placeQuery, setPlaceQuery] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [locating, setLocating] = useState(false);
  const [busy, setBusy] = useState(false);
  const [added, setAdded] = useState<ProcessedPhoto[]>([]);
  const [removedIds, setRemovedIds] = useState<ReadonlySet<string>>(new Set());
  const [picking, setPicking] = useState(false);
  const [photoNote, setPhotoNote] = useState<string | null>(null);

  const saved = useLocalQuery(
    async (d) => (moment ? d.photos.listFor(moment.id) : []),
    [moment?.id],
  );
  const kept = saved.status === 'ready' ? saved.data.filter((p) => !removedIds.has(p.id)) : [];
  const room = MAX_PHOTOS_PER_MOMENT - kept.length - added.length;

  // Photos picked but never saved (the editor was closed) are deleted from the app's folder.
  const savedRef = useRef(false);
  const addedRef = useRef(added);
  useEffect(() => {
    addedRef.current = added;
  }, [added]);
  useEffect(
    () => () => {
      if (!savedRef.current) for (const p of addedRef.current) removeLocalFile(p.localUri);
    },
    [],
  );

  const addPhotos = async (from: 'library' | 'camera') => {
    setPicking(true);
    setPhotoNote(null);
    try {
      const r = await pickPhotos(from, room);
      if (r.ok === 'cancelled') return;
      if (r.ok === false) {
        setPhotoNote(r.message);
        return;
      }
      setAdded((a) => [...a, ...r.photos]);
      if (r.skipped > 0)
        setPhotoNote(
          tn(
            r.skipped,
            '{count} photo was skipped because it couldn’t be prepared safely.',
            '{count} photos were skipped because they couldn’t be prepared safely.',
          ),
        );
    } finally {
      setPicking(false);
    }
  };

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
    const occurredAt = fromLocalParts(date, time, zone);
    if (!occurredAt) {
      setError(t('Use a real date and time, like 2027-05-01 and 07:30.'));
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
      const result = moment
        ? await state.moments.update(moment.id, fields)
        : await state.moments.create(fields);
      for (const id of removedIds) await state.photos.remove(id);
      for (const p of added) await state.photos.add({ ...p, momentId: result.id });
      savedRef.current = true;
      for (const p of saved.status === 'ready' ? saved.data : [])
        if (removedIds.has(p.id) && p.localUri && !p.uploaded) removeLocalFile(p.localUri);
      notifyLocalChange();
      onSaved(result);
    } catch (e) {
      setError(
        e instanceof ValidationError
          ? e.message
          : t('The Moment could not be saved on this phone.'),
      );
      setBusy(false);
    }
  };

  return (
    <View style={styles.form}>
      <TextField label={t('Title')} value={title} onChangeText={setTitle} maxLength={200} />
      <TextField
        label={t('What happened?')}
        value={body}
        onChangeText={setBody}
        multiline
        maxLength={20000}
        hint={t('Private to you. Never shared unless you make a separate Story later.')}
      />
      <View style={styles.row}>
        <View style={styles.grow}>
          <DateField label={t('Date')} value={date} onChange={setDate} />
        </View>
        <View style={styles.grow}>
          <TimeField label={t('Time')} value={time} onChange={setTime} />
        </View>
      </View>
      <TextField
        label={t('Tags')}
        value={tags}
        onChangeText={setTags}
        autoCapitalize="none"
        hint={t('Separate with commas, e.g. food, sunrise')}
      />

      <View style={styles.block}>
        <Text variant="label">{t('Photos')}</Text>
        <Text variant="caption" color={theme.color.textSecondary}>
          {t(
            'Hidden details such as where a photo was taken are removed before it’s saved. Only you can see them.',
          )}
        </Text>
        {kept.length + added.length > 0 ? (
          <View style={styles.photos}>
            {kept.map((p, i) => (
              <SavedPhotoThumb
                key={p.id}
                photo={p}
                label={t('Photo {number}', { number: i + 1 })}
                onRemove={() => setRemovedIds((s) => new Set(s).add(p.id))}
              />
            ))}
            {added.map((p, i) => (
              <NewPhotoThumb
                key={p.id}
                uri={p.localUri}
                label={t('Photo {number}', { number: kept.length + i + 1 })}
                onRemove={() => {
                  removeLocalFile(p.localUri);
                  setAdded((a) => a.filter((x) => x.id !== p.id));
                }}
              />
            ))}
          </View>
        ) : null}
        {room > 0 ? (
          <View style={styles.row}>
            <View style={styles.grow}>
              <Button
                label={t('Add photos')}
                variant="secondary"
                onPress={() => void addPhotos('library')}
                loading={picking}
              />
            </View>
            <View style={styles.grow}>
              <Button
                label={t('Take a photo')}
                variant="secondary"
                onPress={() => void addPhotos('camera')}
                disabled={picking}
              />
            </View>
          </View>
        ) : (
          <Text variant="caption" color={theme.color.textSecondary}>
            {t('{max} photos is the most a Moment can hold.', {
              MAX_PHOTOS_PER_MOMENT,
            })}
          </Text>
        )}
        {photoNote ? (
          <Text variant="bodySm" color={theme.color.textSecondary} accessibilityRole="alert">
            {photoNote}
          </Text>
        ) : null}
      </View>

      <View style={styles.block}>
        <Text variant="label">{t('Place')}</Text>
        {linked ? (
          <View style={styles.linked}>
            <StatusMarker status={linked.status} />
            <Text variant="body" style={styles.grow}>
              {linked.name}
            </Text>
            <Button label={t('Unlink')} variant="ghost" onPress={() => setPlaceId(null)} />
          </View>
        ) : all.length === 0 ? (
          <Text variant="caption" color={theme.color.textSecondary}>
            {t('Link a Moment to one of your places once you’ve added some to your atlas.')}
          </Text>
        ) : (
          <>
            <TextField
              label={t('Find one of your places')}
              value={placeQuery}
              onChangeText={setPlaceQuery}
              autoCapitalize="none"
            />
            {matches.map((p) => (
              <Pressable
                key={p.id}
                accessibilityRole="button"
                accessibilityLabel={t('Link to {name}', { name: p.name })}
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
        <Text variant="label">{t('Position')}</Text>
        <Text variant="caption" color={theme.color.textSecondary}>
          {location
            ? formatCoordinates(location.lat, location.lng)
            : linked
              ? t('Shown at {name}.', { name: linked.name })
              : t('No position. It appears in your Journal list, not on the map.')}
        </Text>
        <View style={styles.row}>
          <View style={styles.grow}>
            <Button
              label={t('Use where I am')}
              variant="secondary"
              onPress={() => void locateMe()}
              loading={locating}
            />
          </View>
          {location ? (
            <View style={styles.grow}>
              <Button
                label={t('Remove position')}
                variant="ghost"
                onPress={() => setLocation(null)}
              />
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
        label={moment ? t('Save changes') : t('Save Moment')}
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
  photos: { flexDirection: 'row', flexWrap: 'wrap', gap: theme.space.sm },
  match: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: theme.space.sm },
});
