import { canTransition } from '@wandering/domain';
import {
  moveItem,
  uuidv7,
  ValidationError,
  type Expedition,
  type ExpeditionInput,
} from '@wandering/local-data';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { Alert, Platform, Pressable, StyleSheet, View } from 'react-native';
import { useData } from '@/data/DataProvider';
import { randomBytes } from '@/data/openLocalDatabase';
import { useLocalQuery } from '@/data/useLocalQuery';
import {
  BOOKING_STATUS_LABEL,
  bookingProgress,
  bookingRoute,
  bookingTotals,
  bookingWhen,
  KIND_EMOJI,
  KIND_LABEL,
  sortBookings,
} from '@/features/expeditions/bookingCopy';
import {
  checklistProgress,
  dateRange,
  formatBudget,
  parseAmount,
  STATUS_LABEL,
} from '@/features/expeditions/expeditionCopy';
import { dayLabel } from '@/features/journal/momentTime';
import { formatDistance, routeSummary } from '@/features/routes/routeCopy';
import { PlaceSearch } from '@/features/search/PlaceSearch';
import { placeRefFor, type PlaceResult } from '@/features/search/searchApi';
import { Button } from '@/ui/Button';
import { Card } from '@/ui/Card';
import { IconButton } from '@/ui/IconButton';
import { ArrowDownIcon, ArrowUpIcon, RemoveIcon } from '@/ui/icons';
import { Screen } from '@/ui/Screen';
import { Skeleton } from '@/ui/Skeleton';
import { ErrorState } from '@/ui/StateViews';
import { StatusMarker } from '@/ui/StatusBadge';
import { DateField } from '@/ui/DateField';
import { Text } from '@/ui/Text';
import { TextField } from '@/ui/TextField';
import { theme } from '@/ui/theme';
import { t, tn } from '@/i18n';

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

interface Draft {
  title: string;
  regionName: string;
  startDate: string;
  endDate: string;
  amount: string;
  currency: string;
  intention: string;
  prepNotes: string;
}

const toDraft = (x: Expedition): Draft => ({
  title: x.title,
  regionName: x.regionName ?? '',
  startDate: x.startDate ?? '',
  endDate: x.endDate ?? '',
  amount: x.budget ? String(x.budget.amount) : '',
  currency: x.budget?.currency ?? '',
  intention: x.intention ?? '',
  prepNotes: x.prepNotes ?? '',
});

export default function ExpeditionScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { state, notifyLocalChange } = useData();
  const q = useLocalQuery(
    async (d) => ({
      expedition: await d.expeditions.get(String(id)),
      places: await d.destinations.list(),
      routes: await d.routes.listForExpedition(String(id)),
      journeys: (await d.journeys.list()).filter((j) => j.expeditionId === String(id)),
      documents: await d.documents.listFor(String(id)),
    }),
    [id],
  );

  const [draft, setDraft] = useState<Draft | null>(null);
  const [note, setNote] = useState<{ text: string; tone: 'ok' | 'error' } | null>(null);
  const [newItem, setNewItem] = useState('');
  const [newCompanion, setNewCompanion] = useState('');
  const [adding, setAdding] = useState(false);

  const x = q.status === 'ready' ? q.data.expedition : null;
  const places = q.status === 'ready' ? q.data.places : [];
  const routes = q.status === 'ready' ? q.data.routes : [];
  const journeys = q.status === 'ready' ? q.data.journeys : [];
  const documents = q.status === 'ready' ? q.data.documents : [];
  useEffect(() => {
    if (x) setDraft((d) => d ?? toDraft(x));
  }, [x]);

  const close = () => (router.canGoBack() ? router.back() : router.replace('/plan'));

  /**
   * Adds a searched place to the itinerary. A place already in the atlas (same search result) is
   * reused; otherwise it is saved to the atlas first. Either way it becomes Planned, as when an
   * expedition gathers places.
   */
  const addSearched = async (r: PlaceResult) => {
    if (state.status !== 'ready' || !x) return;
    setNote(null);
    try {
      const known = places.find(
        (p) =>
          (p.placeRef as { ref?: unknown } | null)?.ref === r.placeRef ||
          (p.name === r.name &&
            Math.abs(p.location.lat - r.location.lat) < 0.0005 &&
            Math.abs(p.location.lng - r.location.lng) < 0.0005),
      );
      const place =
        known ??
        (await state.destinations.create({
          name: r.name,
          location: r.location,
          placeRef: placeRefFor(r),
          status: 'wishlist',
        }));
      if (place.status !== 'planned' && canTransition(place.status, 'planned'))
        await state.destinations.setStatus(place.id, 'planned');
      if (x.itinerary.some((s) => s.destinationId === place.id)) {
        setNote({
          text: t('{name} is already in this itinerary.', { name: place.name }),
          tone: 'ok',
        });
        return;
      }
      await state.expeditions.update(x.id, (cur) => ({
        itinerary: [...cur.itinerary, { destinationId: place.id }],
      }));
      notifyLocalChange();
      setNote({
        text: known
          ? t('{name} added to the itinerary.', { name: place.name })
          : t('{name} added to the itinerary and saved to your atlas.', { name: place.name }),
        tone: 'ok',
      });
    } catch (e) {
      setNote({
        text: e instanceof ValidationError ? e.message : t('That place could not be added.'),
        tone: 'error',
      });
    }
  };

  /** Rank search results near this trip: the middle of its stops, when there are any. */
  const searchNear = () => {
    const stops = x?.itinerary
      .map((s) => places.find((p) => p.id === s.destinationId)?.location)
      .filter((l): l is { lat: number; lng: number } => !!l);
    if (!stops || stops.length === 0) return { lat: 0, lng: 0 };
    return {
      lat: stops.reduce((a, l) => a + l.lat, 0) / stops.length,
      lng: stops.reduce((a, l) => a + l.lng, 0) / stops.length,
    };
  };

  const change = async (patch: (cur: Expedition) => Partial<ExpeditionInput>, ok?: string) => {
    if (state.status !== 'ready' || !x) return;
    setNote(null);
    try {
      await state.expeditions.update(x.id, patch);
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

  const saveDetails = () => {
    if (!draft) return;
    const amount = parseAmount(draft.amount);
    const currency = draft.currency.trim().toUpperCase();
    if (amount === 'invalid') {
      setNote({ text: t('Write the budget as a number, like 1200 or 1,200.50.'), tone: 'error' });
      return;
    }
    if ((amount === null) !== (currency === '')) {
      setNote({ text: t('A budget needs both an amount and a currency.'), tone: 'error' });
      return;
    }
    void change(
      () => ({
        title: draft.title,
        regionName: draft.regionName,
        startDate: draft.startDate.trim() || null,
        endDate: draft.endDate.trim() || null,
        budget: amount === null ? null : { amount, currency },
        intention: draft.intention,
        prepNotes: draft.prepNotes,
      }),
      t('Details saved.'),
    );
  };

  const remove = async () => {
    if (state.status !== 'ready' || !x) return;
    const ok = await confirm(
      t('Delete {title}?', { title: x.title }),
      t(
        'The expedition, its bookings and attached tickets are removed from every device. Its places stay in your atlas.',
      ),
      t('Delete'),
    );
    if (!ok) return;
    await state.expeditions.remove(x.id);
    notifyLocalChange();
    close();
  };

  if (q.status === 'loading' || (x && !draft)) {
    return (
      <Screen
        title={t('Expedition')}
        accessory={<Button label={t('Close')} variant="ghost" onPress={close} />}
      >
        <Card>
          <Skeleton height={96} />
        </Card>
      </Screen>
    );
  }
  if (q.status === 'unavailable' || !x || !draft) {
    return (
      <Screen
        title={t('Expedition')}
        accessory={<Button label={t('Close')} variant="ghost" onPress={close} />}
      >
        <Card>
          <ErrorState
            title={t('This expedition isn’t here')}
            message={
              q.status === 'unavailable'
                ? q.message
                : t('It may have been deleted on another device.')
            }
          />
        </Card>
      </Screen>
    );
  }

  const byId = new Map(places.map((p) => [p.id, p]));
  const notYet = places.filter((p) => !x.itinerary.some((s) => s.destinationId === p.id));
  const when = dateRange(x);

  return (
    <Screen
      title={x.title}
      subtitle={[STATUS_LABEL[x.status], when, x.budget ? formatBudget(x.budget) : null]
        .filter(Boolean)
        .join(' · ')}
      accessory={<Button label={t('Close')} variant="ghost" onPress={close} />}
    >
      {note ? (
        <Text
          variant="bodySm"
          color={note.tone === 'ok' ? theme.palette.olive[600] : theme.color.danger}
          accessibilityRole="alert"
        >
          {note.text}
        </Text>
      ) : null}

      <Card tone="parchment">
        <View style={styles.section}>
          <Text variant="h3">{t('Bookings')}</Text>
          {x.bookings.length === 0 ? (
            <Text variant="bodySm" color={theme.color.textSecondary}>
              {t('Keep every flight, stay and transfer in one place, with its tickets attached.')}
            </Text>
          ) : (
            <Text variant="caption" color={theme.color.textSecondary}>
              {[bookingProgress(x), bookingTotals(x)].filter(Boolean).join(' · ')}
            </Text>
          )}
          {sortBookings(x.bookings).map((b) => {
            const when = bookingWhen(b);
            const route = bookingRoute(b);
            const files = documents.filter((d) => d.bookingId === b.id).length;
            const details = [
              when,
              route,
              b.provider,
              files ? tn(files, '{count} ticket', '{count} tickets') : null,
            ].filter(Boolean);
            return (
              <Pressable
                key={b.id}
                accessibilityRole="button"
                accessibilityLabel={`${KIND_LABEL[b.kind]}: ${b.title}, ${BOOKING_STATUS_LABEL[b.status]}${details.length ? `, ${details.join(', ')}` : ''}`}
                onPress={() =>
                  router.push({
                    pathname: '/expedition/booking',
                    params: { expeditionId: x.id, bookingId: b.id },
                  })
                }
                style={styles.booking}
              >
                <Text variant="body" style={styles.bookingIcon}>
                  {KIND_EMOJI[b.kind]}
                </Text>
                <View style={styles.grow}>
                  <Text
                    variant="body"
                    numberOfLines={2}
                    style={b.status === 'cancelled' ? styles.done : undefined}
                  >
                    {b.title}
                  </Text>
                  {details.length ? (
                    <Text variant="caption" color={theme.color.textSecondary}>
                      {details.join(' · ')}
                    </Text>
                  ) : null}
                </View>
                <View style={[styles.pill, b.status === 'booked' && styles.pillBooked]}>
                  <Text
                    variant="caption"
                    color={
                      b.status === 'booked' ? theme.palette.parchment[50] : theme.color.textPrimary
                    }
                  >
                    {b.status === 'booked' ? '✓ ' : ''}
                    {BOOKING_STATUS_LABEL[b.status]}
                  </Text>
                </View>
              </Pressable>
            );
          })}
          <Button
            label={t('Add a booking')}
            variant="secondary"
            onPress={() =>
              router.push({ pathname: '/expedition/booking', params: { expeditionId: x.id } })
            }
          />
        </View>
      </Card>

      <Card>
        <View style={styles.section}>
          <Text variant="h3">{t('Itinerary')}</Text>
          {x.itinerary.length === 0 ? (
            <Text variant="bodySm" color={theme.color.textSecondary}>
              {t('No places yet.')}
            </Text>
          ) : null}
          {x.itinerary.map((stop, i) => {
            const p = byId.get(stop.destinationId);
            const name = p?.name ?? t('A place you removed');
            return (
              <View
                key={stop.destinationId}
                style={styles.stopBlock}
                accessibilityLabel={t('Stop {number}: {name}', { number: i + 1, name })}
              >
                <View style={styles.stop}>
                  <Text variant="label" style={styles.number}>
                    {i + 1}
                  </Text>
                  {p ? <StatusMarker status={p.status} /> : null}
                  <Text variant="body" style={styles.grow} numberOfLines={2}>
                    {name}
                  </Text>
                  <IconButton
                    icon={ArrowUpIcon}
                    label={t('Up')}
                    hint={t('Move {name} earlier', { name })}
                    disabled={i === 0}
                    onPress={() =>
                      void change((cur) => ({ itinerary: moveItem(cur.itinerary, i, i - 1) }))
                    }
                  />
                  <IconButton
                    icon={ArrowDownIcon}
                    label={t('Down')}
                    hint={t('Move {name} later', { name })}
                    disabled={i === x.itinerary.length - 1}
                    onPress={() =>
                      void change((cur) => ({ itinerary: moveItem(cur.itinerary, i, i + 1) }))
                    }
                  />
                  <IconButton
                    icon={RemoveIcon}
                    label={t('Remove')}
                    hint={t('Remove {name} from the itinerary', { name })}
                    tone="danger"
                    onPress={() =>
                      void change((cur) => ({
                        itinerary: cur.itinerary.filter(
                          (s) => s.destinationId !== stop.destinationId,
                        ),
                      }))
                    }
                  />
                </View>
              </View>
            );
          })}
          {adding ? (
            <View style={styles.searchBlock}>
              <Text variant="caption" color={theme.color.textSecondary}>
                {t('Search for any city, town or spot, or pick one from your atlas below.')}
              </Text>
              <PlaceSearch near={searchNear} onChoose={(r) => void addSearched(r)} />
            </View>
          ) : null}
          {adding ? (
            notYet.length === 0 ? (
              <Text variant="bodySm" color={theme.color.textSecondary}>
                {t(
                  'Every place in your atlas is already in this expedition. Search above to add a new one.',
                )}
              </Text>
            ) : (
              notYet.map((p) => (
                <Pressable
                  key={p.id}
                  accessibilityRole="button"
                  accessibilityLabel={t('Add {name}', { name: p.name })}
                  style={styles.pick}
                  onPress={() => {
                    setAdding(false);
                    void change((cur) => ({
                      itinerary: [...cur.itinerary, { destinationId: p.id }],
                    }));
                  }}
                >
                  <StatusMarker status={p.status} />
                  <Text variant="body">{p.name}</Text>
                </Pressable>
              ))
            )
          ) : null}
          <Button
            label={adding ? t('Done adding') : t('Add a place')}
            variant="secondary"
            onPress={() => setAdding((a) => !a)}
          />
        </View>
      </Card>

      <Card>
        <View style={styles.section}>
          <Text variant="h3">{t('Routes')}</Text>
          {routes.length === 0 ? (
            <Text variant="bodySm" color={theme.color.textSecondary}>
              {x.itinerary.length >= 2
                ? t('Draw the way between your stops, and see how far it is.')
                : t('Draw the way you’ll travel, through your places or any spot on the map.')}
            </Text>
          ) : null}
          {routes.map((r) => (
            <Pressable
              key={r.id}
              accessibilityRole="button"
              accessibilityLabel={`${r.name}, ${routeSummary(r)}`}
              onPress={() => router.push({ pathname: '/route/[id]', params: { id: r.id } })}
              style={styles.pick}
            >
              <View style={styles.grow}>
                <Text variant="body">{r.name}</Text>
                <Text variant="caption" color={theme.color.textSecondary}>
                  {routeSummary(r)}
                </Text>
              </View>
            </Pressable>
          ))}
          <Button
            label={t('Draw a route')}
            variant="secondary"
            onPress={() => router.push({ pathname: '/route/new', params: { expeditionId: x.id } })}
          />
        </View>
      </Card>

      <Card>
        <View style={styles.section}>
          <Text variant="h3">{t('Journeys')}</Text>
          {journeys.length === 0 ? (
            <Text variant="bodySm" color={theme.color.textSecondary}>
              {t('Record the way you actually travel. It stays private, like everything here.')}
            </Text>
          ) : null}
          {journeys.map((j) => (
            <Pressable
              key={j.id}
              accessibilityRole="button"
              accessibilityLabel={`${j.title}, ${dayLabel(j.startedAt)}, ${formatDistance(j.distanceM)}`}
              onPress={() => router.push({ pathname: '/journey/[id]', params: { id: j.id } })}
              style={styles.pick}
            >
              <View style={styles.grow}>
                <Text variant="body">{j.title}</Text>
                <Text variant="caption" color={theme.color.textSecondary}>
                  {dayLabel(j.startedAt)} · {formatDistance(j.distanceM)}
                </Text>
              </View>
            </Pressable>
          ))}
          <Button
            label={t('Record a journey')}
            variant="secondary"
            onPress={() =>
              router.push({
                pathname: '/journey/new',
                params: {
                  expeditionId: x.id,
                  ...(routes.length === 1 && routes[0] ? { routeId: routes[0].id } : {}),
                },
              })
            }
          />
        </View>
      </Card>

      <Card>
        <View style={styles.section}>
          <Text variant="h3">{t('Checklist')}</Text>
          {checklistProgress(x) ? (
            <Text variant="caption" color={theme.color.textSecondary}>
              {checklistProgress(x)}
            </Text>
          ) : null}
          {x.checklist.map((item) => (
            <View key={item.id} style={styles.stop}>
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
                style={styles.checkRow}
              >
                <View style={[styles.box, item.done && styles.boxOn]}>
                  {item.done ? (
                    <Text variant="label" color={theme.palette.parchment[50]}>
                      ✓
                    </Text>
                  ) : null}
                </View>
                <Text variant="body" style={[styles.grow, item.done && styles.done]}>
                  {item.label}
                </Text>
              </Pressable>
              <Button
                label={t('Remove')}
                size="compact"
                variant="ghost"
                accessibilityHint={t('Remove “{label}” from the checklist', { label: item.label })}
                onPress={() =>
                  void change((cur) => ({
                    checklist: cur.checklist.filter((c) => c.id !== item.id),
                  }))
                }
              />
            </View>
          ))}
          <View style={styles.row}>
            <View style={styles.grow}>
              <TextField
                label={t('New item')}
                value={newItem}
                onChangeText={setNewItem}
                maxLength={200}
              />
            </View>
          </View>
          <Button
            label={t('Add to checklist')}
            variant="secondary"
            disabled={!newItem.trim()}
            onPress={() => {
              const label = newItem.trim();
              setNewItem('');
              void change((cur) => ({
                checklist: [...cur.checklist, { id: uuidv7(randomBytes), label, done: false }],
              }));
            }}
          />
        </View>
      </Card>

      <Card>
        <View style={styles.section}>
          <Text variant="h3">{t('Travelling with')}</Text>
          <Text variant="caption" color={theme.color.textSecondary}>
            {t('Names only, for your own notes. Adding someone shares nothing with them.')}
          </Text>
          {x.companions.map((c, i) => (
            <View key={`${c.name}-${i}`} style={styles.stop}>
              <Text variant="body" style={styles.grow}>
                {c.name}
              </Text>
              <Button
                label={t('Remove')}
                size="compact"
                variant="ghost"
                accessibilityHint={t('Remove {name}', { name: c.name })}
                onPress={() =>
                  void change((cur) => ({ companions: cur.companions.filter((_, j) => j !== i) }))
                }
              />
            </View>
          ))}
          <TextField
            label={t('Name')}
            value={newCompanion}
            onChangeText={setNewCompanion}
            maxLength={80}
          />
          <Button
            label={t('Add companion')}
            variant="secondary"
            disabled={!newCompanion.trim()}
            onPress={() => {
              const name = newCompanion.trim();
              setNewCompanion('');
              void change((cur) => ({ companions: [...cur.companions, { name }] }));
            }}
          />
        </View>
      </Card>

      <Card>
        <View style={styles.section}>
          <Text variant="h3">{t('Details')}</Text>
          <TextField
            label={t('Title')}
            value={draft.title}
            onChangeText={(v) => setDraft({ ...draft, title: v })}
            maxLength={200}
          />
          <TextField
            label={t('Region')}
            value={draft.regionName}
            onChangeText={(v) => setDraft({ ...draft, regionName: v })}
            maxLength={200}
          />
          <View style={styles.row}>
            <View style={styles.grow}>
              <DateField
                label={t('Start')}
                value={draft.startDate}
                onChange={(v) =>
                  setDraft({
                    ...draft,
                    startDate: v,
                    endDate: v && draft.endDate && draft.endDate < v ? '' : draft.endDate,
                  })
                }
                optional
              />
            </View>
            <View style={styles.grow}>
              <DateField
                label={t('End')}
                value={draft.endDate}
                onChange={(v) => setDraft({ ...draft, endDate: v })}
                optional
                min={draft.startDate}
              />
            </View>
          </View>
          <View style={styles.row}>
            <View style={styles.grow}>
              <TextField
                label={t('Budget')}
                value={draft.amount}
                onChangeText={(v) => setDraft({ ...draft, amount: v })}
                inputMode="decimal"
                placeholder="1200"
              />
            </View>
            <View style={styles.currency}>
              <TextField
                label={t('Currency')}
                value={draft.currency}
                onChangeText={(v) => setDraft({ ...draft, currency: v })}
                autoCapitalize="characters"
                maxLength={3}
                placeholder={t('EUR')}
              />
            </View>
          </View>
          <TextField
            label={t('Intention')}
            value={draft.intention}
            onChangeText={(v) => setDraft({ ...draft, intention: v })}
            multiline
            maxLength={2000}
            hint={t('Why this journey, in a sentence or two.')}
          />
          <TextField
            label={t('Preparation notes')}
            value={draft.prepNotes}
            onChangeText={(v) => setDraft({ ...draft, prepNotes: v })}
            multiline
            maxLength={20000}
          />
          <Button label={t('Save details')} onPress={saveDetails} />
        </View>
      </Card>

      <Card>
        <View style={styles.section}>
          {x.status === 'planning' ? (
            <>
              <Button
                label={t('Mark completed')}
                variant="secondary"
                onPress={() => void change(() => ({ status: 'completed' }), t('Marked completed.'))}
              />
              <Button
                label={t('Set aside')}
                variant="ghost"
                onPress={() => void change(() => ({ status: 'abandoned' }), t('Set aside.'))}
              />
            </>
          ) : (
            <Button
              label={t('Back to planning')}
              variant="secondary"
              onPress={() => void change(() => ({ status: 'planning' }), t('Back to planning.'))}
            />
          )}
          <Button
            label={t('Delete expedition')}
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
  searchBlock: { gap: theme.space.sm },
  row: { flexDirection: 'row', gap: theme.space.md },
  grow: { flex: 1 },
  currency: { width: 110 },
  stop: { flexDirection: 'row', alignItems: 'center', gap: theme.space.xs, minHeight: 44 },
  stopBlock: {
    gap: 0,
    paddingBottom: theme.space.xs,
    borderBottomWidth: 1,
    borderBottomColor: theme.hairline,
  },
  number: { width: 22, textAlign: 'right' },
  pick: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: theme.space.sm },
  checkRow: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.space.sm,
    minHeight: 44,
  },
  box: {
    width: 24,
    height: 24,
    borderRadius: 6,
    borderWidth: 2,
    borderColor: theme.color.brand,
    alignItems: 'center',
    justifyContent: 'center',
  },
  boxOn: { backgroundColor: theme.color.brand },
  booking: {
    minHeight: 52,
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.space.sm,
    paddingBottom: theme.space.xs,
    borderBottomWidth: 1,
    borderBottomColor: theme.hairline,
  },
  bookingIcon: { width: 28, textAlign: 'center' },
  pill: {
    paddingHorizontal: theme.space.sm,
    paddingVertical: 2,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: theme.hairline,
  },
  pillBooked: { backgroundColor: theme.palette.olive[600], borderColor: theme.palette.olive[600] },
  done: { textDecorationLine: 'line-through', color: theme.color.textSecondary },
});
