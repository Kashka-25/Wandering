import { uuidv7, ValidationError, type Expedition } from '@wandering/local-data';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { Platform, Pressable, StyleSheet, View } from 'react-native';
import { useData } from '@/data/DataProvider';
import { randomBytes } from '@/data/openLocalDatabase';
import { useLocalQuery } from '@/data/useLocalQuery';
import {
  BOOKING_STATUS_LABEL,
  bookingWhen,
  KIND_EMOJI,
  sortBookings,
} from '@/features/expeditions/bookingCopy';
import {
  addSearchedToItinerary,
  addToItinerary,
  itineraryCentre,
  itineraryStops,
} from '@/features/expeditions/itinerary';
import {
  isPlanStep,
  PLAN_STEPS,
  READY_SUGGESTIONS,
  STEP_COPY,
  stepAfter,
  stepDone,
  tripDays,
  type PlanStep,
} from '@/features/expeditions/planningTrail';
import { PlaceSearch } from '@/features/search/PlaceSearch';
import { Button } from '@/ui/Button';
import { DateField } from '@/ui/DateField';
import { IconButton } from '@/ui/IconButton';
import { RemoveIcon } from '@/ui/icons';
import { Screen } from '@/ui/Screen';
import { Skeleton } from '@/ui/Skeleton';
import { ErrorState } from '@/ui/StateViews';
import { Text } from '@/ui/Text';
import { TextField } from '@/ui/TextField';
import { theme } from '@/ui/theme';
import { t, tn } from '@/i18n';

/**
 * One step of the planning trail (ADR 0024): a friendly question, the simplest way to answer it,
 * and Continue. Opened from the trail it goes back there; for a new expedition (`guided`) it walks
 * through all five steps in turn.
 */
export default function PlanStepScreen() {
  const params = useLocalSearchParams<{ id: string; step: string; guided?: string }>();
  const id = String(params.id);
  const step: PlanStep = isPlanStep(params.step) ? params.step : 'dream';
  const guided = params.guided === '1';
  const router = useRouter();
  const { state, notifyLocalChange } = useData();
  const q = useLocalQuery(
    async (d) => ({ expedition: await d.expeditions.get(id), places: await d.destinations.list() }),
    [id],
  );
  const x = q.status === 'ready' ? q.data.expedition : null;
  const places = q.status === 'ready' ? q.data.places : [];

  const [note, setNote] = useState<{ text: string; tone: 'ok' | 'error' } | null>(null);
  const [title, setTitle] = useState<string | null>(null);
  const [intention, setIntention] = useState('');
  const [region, setRegion] = useState('');
  const [start, setStart] = useState('');
  const [end, setEnd] = useState('');
  const [newItem, setNewItem] = useState('');
  const [loaded, setLoaded] = useState(false);
  useEffect(() => {
    if (!x || loaded) return;
    setLoaded(true);
    setTitle(x.title);
    setIntention(x.intention ?? '');
    setRegion(x.regionName ?? '');
    setStart(x.startDate ?? '');
    setEnd(x.endDate ?? '');
  }, [x, loaded]);

  const trail = () => router.replace({ pathname: '/expedition/[id]', params: { id } });
  const close = () => (guided || !router.canGoBack() ? trail() : router.back());
  const onward = () => {
    const next = guided ? stepAfter(step) : null;
    if (next)
      router.replace({ pathname: '/expedition/step', params: { id, step: next, guided: '1' } });
    else close();
  };

  const change = async (patch: (cur: Expedition) => Partial<Expedition>, ok?: string) => {
    if (state.status !== 'ready' || !x) return false;
    setNote(null);
    try {
      await state.expeditions.update(x.id, patch);
      notifyLocalChange();
      if (ok) setNote({ text: ok, tone: 'ok' });
      return true;
    } catch (e) {
      setNote({
        text: e instanceof ValidationError ? e.message : t('That couldn’t be saved on this phone.'),
        tone: 'error',
      });
      return false;
    }
  };

  /** Saves what this step's fields hold, then moves on. */
  const proceed = async () => {
    if (step === 'dream') {
      if (!title?.trim()) return setNote({ text: t('Give the expedition a name.'), tone: 'error' });
      if (!(await change(() => ({ title: title.trim(), intention, regionName: region })))) return;
    }
    if (step === 'dates') {
      if (start && end && end < start)
        return setNote({ text: t('The trip ends before it starts.'), tone: 'error' });
      if (!(await change(() => ({ startDate: start || null, endDate: end || null })))) return;
    }
    onward();
  };

  if (q.status !== 'ready' || !x) {
    return (
      <Screen
        title={t('Plan')}
        accessory={<Button label={t('Close')} variant="ghost" onPress={close} />}
      >
        {q.status === 'loading' ? (
          <Skeleton height={120} />
        ) : (
          <ErrorState
            title={t('This expedition isn’t here')}
            message={t('It may have been removed on another device.')}
          />
        )}
      </Screen>
    );
  }

  const n = PLAN_STEPS.indexOf(step) + 1;
  const copy = STEP_COPY[step];
  const stops = itineraryStops(x, places);
  const wishlist = places.filter(
    (p) =>
      (p.status === 'wishlist' || p.status === 'planned') &&
      !x.itinerary.some((s) => s.destinationId === p.id),
  );
  const days = tripDays({ startDate: start || null, endDate: end || null });
  const done = stepDone(x, step);

  return (
    <Screen
      eyebrow={`${t('Step {n} of {total}', { n, total: PLAN_STEPS.length })} · ${x.title}`}
      title={t(copy.question)}
      accessory={<Button label={t('Close')} variant="ghost" onPress={close} />}
    >
      <View
        style={styles.segments}
        accessible
        accessibilityRole="progressbar"
        accessibilityLabel={t('Step {n} of {total}', { n, total: PLAN_STEPS.length })}
      >
        {PLAN_STEPS.map((s) => (
          <View
            key={s}
            style={[styles.segment, (stepDone(x, s) || s === step) && styles.segmentOn]}
          />
        ))}
      </View>
      <Text variant="body" color={theme.color.textSecondary}>
        {t(copy.help)}
      </Text>
      {note ? (
        <Text
          variant="bodySm"
          color={note.tone === 'ok' ? theme.palette.olive[600] : theme.color.danger}
          accessibilityRole="alert"
        >
          {note.text}
        </Text>
      ) : null}

      {step === 'dream' ? (
        <View style={styles.block}>
          <TextField
            label={t('Name')}
            value={title ?? ''}
            onChangeText={setTitle}
            maxLength={200}
            placeholder={t('India, Bali, home')}
          />
          <TextField
            label={t('Why are you going?')}
            value={intention}
            onChangeText={setIntention}
            multiline
            maxLength={2000}
            placeholder={t('Slow days in Bali, and home for Christmas.')}
          />
          <TextField
            label={t('Region (optional)')}
            value={region}
            onChangeText={setRegion}
            maxLength={200}
            placeholder={t('South Asia and Indonesia')}
          />
        </View>
      ) : null}

      {step === 'places' ? (
        <View style={styles.block}>
          <PlaceSearch
            near={() => itineraryCentre(stops) ?? { lat: 0, lng: 0 }}
            onChoose={(r) => {
              if (state.status !== 'ready') return;
              setNote(null);
              addSearchedToItinerary(state, x, places, r).then(
                (text) => {
                  notifyLocalChange();
                  setNote({ text, tone: 'ok' });
                },
                () => setNote({ text: t('That place could not be added.'), tone: 'error' }),
              );
            }}
          />
          {stops.length ? (
            <View style={styles.list}>
              {stops.map((p, i) => (
                <View
                  key={p.id}
                  style={styles.item}
                  accessibilityLabel={t('Stop {number}: {name}', { number: i + 1, name: p.name })}
                >
                  <View style={styles.num}>
                    <Text variant="caption" color={theme.palette.charcoal[900]}>
                      {i + 1}
                    </Text>
                  </View>
                  <Text variant="body" style={styles.grow}>
                    {p.name}
                  </Text>
                  <IconButton
                    icon={RemoveIcon}
                    label={t('Remove {name} from the itinerary', { name: p.name })}
                    onPress={() =>
                      void change((cur) => ({
                        itinerary: cur.itinerary.filter((s) => s.destinationId !== p.id),
                      }))
                    }
                  />
                </View>
              ))}
            </View>
          ) : null}
          {wishlist.length ? (
            <View style={styles.block}>
              <Text variant="label">{t('From your atlas')}</Text>
              <View style={styles.chips}>
                {wishlist.slice(0, 12).map((p) => (
                  <Pressable
                    key={p.id}
                    accessibilityRole="button"
                    accessibilityLabel={t('Add {name}', { name: p.name })}
                    onPress={() => {
                      if (state.status !== 'ready') return;
                      addToItinerary(state, x, p).then(
                        (text) => {
                          notifyLocalChange();
                          setNote({ text, tone: 'ok' });
                        },
                        () => setNote({ text: t('That place could not be added.'), tone: 'error' }),
                      );
                    }}
                    style={styles.chip}
                  >
                    <Text variant="bodySm">+ {p.name}</Text>
                  </Pressable>
                ))}
              </View>
            </View>
          ) : null}
          <Button
            label={t('Open the map')}
            variant="secondary"
            onPress={() => router.push({ pathname: '/expedition/map', params: { id } })}
            accessibilityHint={t('Move around the map, and hold it to add a stop')}
          />
        </View>
      ) : null}

      {step === 'dates' ? (
        <View style={styles.block}>
          <DateField label={t('Leaving')} value={start} onChange={setStart} optional />
          <DateField label={t('Back')} value={end} onChange={setEnd} optional min={start} />
          {days ? (
            <Text variant="h3" color={theme.color.brand}>
              {tn(days, '{count} day of wandering', '{count} days of wandering')}
            </Text>
          ) : null}
        </View>
      ) : null}

      {step === 'bookings' ? (
        <View style={styles.block}>
          {Platform.OS !== 'web' ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t('Read a PDF ticket')}
              accessibilityHint={t(
                'Choose an e-ticket; Wandering fills in a booking for you to check',
              )}
              onPress={() =>
                router.push({
                  pathname: '/expedition/booking',
                  params: { expeditionId: id, read: '1' },
                })
              }
              style={({ pressed }) => [styles.drop, pressed && styles.pressed]}
            >
              <Text variant="h3" color={theme.palette.earth[700]}>
                📄 {t('Read a PDF ticket')}
              </Text>
              <Text variant="caption" color={theme.color.textSecondary}>
                {t('Flights, times and references, filled in for you')}
              </Text>
            </Pressable>
          ) : null}
          {sortBookings(x.bookings).map((b) => (
            <Pressable
              key={b.id}
              accessibilityRole="button"
              accessibilityLabel={t('{name}, {label}. Open', {
                name: b.title,
                label: BOOKING_STATUS_LABEL[b.status],
              })}
              onPress={() =>
                router.push({
                  pathname: '/expedition/booking',
                  params: { expeditionId: id, bookingId: b.id },
                })
              }
              style={styles.booking}
            >
              <Text variant="body">{KIND_EMOJI[b.kind]}</Text>
              <View style={styles.grow}>
                <Text variant="body" numberOfLines={1}>
                  {b.title}
                </Text>
                <Text variant="caption" color={theme.color.textSecondary}>
                  {[bookingWhen(b), BOOKING_STATUS_LABEL[b.status]].filter(Boolean).join(' · ')}
                </Text>
              </View>
            </Pressable>
          ))}
          <Button
            label={t('Add one by hand')}
            variant="secondary"
            onPress={() =>
              router.push({ pathname: '/expedition/booking', params: { expeditionId: id } })
            }
          />
        </View>
      ) : null}

      {step === 'ready' ? (
        <View style={styles.block}>
          {x.checklist.map((item) => (
            <View key={item.id} style={styles.item}>
              <Pressable
                accessibilityRole="checkbox"
                accessibilityState={{ checked: item.done }}
                accessibilityLabel={item.label}
                onPress={() =>
                  void change((cur) => ({
                    checklist: cur.checklist.map((c) =>
                      c.id === item.id ? { ...c, done: !c.done } : c,
                    ),
                  }))
                }
                style={styles.check}
              >
                <View style={[styles.box, item.done && styles.boxOn]}>
                  {item.done ? (
                    <Text variant="label" color={theme.palette.charcoal[900]}>
                      ✓
                    </Text>
                  ) : null}
                </View>
                <Text variant="body" style={[styles.grow, item.done && styles.struck]}>
                  {item.label}
                </Text>
              </Pressable>
            </View>
          ))}
          <View style={styles.chips}>
            {READY_SUGGESTIONS.filter(
              (s) => !x.checklist.some((c) => c.label.toLowerCase() === t(s).toLowerCase()),
            ).map((s) => (
              <Pressable
                key={s}
                accessibilityRole="button"
                accessibilityLabel={t('Add {item} to the list', { item: t(s) })}
                onPress={() =>
                  void change((cur) => ({
                    checklist: [
                      ...cur.checklist,
                      { id: uuidv7(randomBytes), label: t(s), done: false },
                    ],
                  }))
                }
                style={styles.chip}
              >
                <Text variant="bodySm">+ {t(s)}</Text>
              </Pressable>
            ))}
          </View>
          <View style={styles.row}>
            <View style={styles.grow}>
              <TextField
                label={t('Something else')}
                value={newItem}
                onChangeText={setNewItem}
                maxLength={200}
                placeholder={t('Rain jacket')}
              />
            </View>
          </View>
          <Button
            label={t('Add to the list')}
            variant="secondary"
            onPress={() => {
              const label = newItem.trim();
              if (!label) return;
              setNewItem('');
              void change((cur) => ({
                checklist: [...cur.checklist, { id: uuidv7(randomBytes), label, done: false }],
              }));
            }}
          />
        </View>
      ) : null}

      <View style={styles.footer}>
        <Button
          label={guided && stepAfter(step) ? t('Continue') : t('Done')}
          onPress={() => void proceed()}
        />
        {!done && step !== 'dream' ? (
          <Button label={t('Skip for now')} variant="ghost" onPress={onward} />
        ) : null}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  segments: { flexDirection: 'row', gap: theme.space.xs },
  segment: { flex: 1, height: 5, borderRadius: 3, backgroundColor: theme.palette.parchment[200] },
  segmentOn: { backgroundColor: theme.palette.gold[500] },
  block: { gap: theme.space.md },
  list: { gap: theme.space.xs },
  item: { flexDirection: 'row', alignItems: 'center', gap: theme.space.sm, minHeight: 44 },
  num: {
    width: 26,
    height: 26,
    borderRadius: 13,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: theme.palette.gold[500],
    borderWidth: 1.5,
    borderColor: theme.palette.earth[700],
  },
  grow: { flex: 1 },
  row: { flexDirection: 'row', gap: theme.space.sm },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: theme.space.sm },
  chip: {
    minHeight: 40,
    justifyContent: 'center',
    paddingHorizontal: theme.space.md,
    borderRadius: theme.radius.pill,
    borderWidth: 1,
    borderColor: theme.palette.sandstone[300],
    backgroundColor: theme.palette.parchment[50],
  },
  drop: {
    alignItems: 'center',
    gap: theme.space.xs,
    padding: theme.space.lg,
    borderRadius: theme.radius.lg,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: theme.palette.gold[500],
  },
  pressed: { opacity: 0.7 },
  booking: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.space.sm,
    minHeight: 52,
    paddingHorizontal: theme.space.md,
    borderRadius: theme.radius.md,
    borderWidth: 1,
    borderColor: theme.hairline,
  },
  check: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: theme.space.sm },
  box: {
    width: 24,
    height: 24,
    borderRadius: 6,
    borderWidth: 2,
    borderColor: theme.palette.gold[500],
    alignItems: 'center',
    justifyContent: 'center',
  },
  boxOn: { backgroundColor: theme.palette.gold[500] },
  struck: { textDecorationLine: 'line-through', color: theme.color.textSecondary },
  footer: { gap: theme.space.sm, marginTop: theme.space.md },
});
