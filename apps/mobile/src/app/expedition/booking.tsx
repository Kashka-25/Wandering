import {
  BOOKING_KINDS,
  BOOKING_STATUSES,
  uuidv7,
  ValidationError,
  type Booking,
  type BookingKind,
  type BookingStatus,
  type ExpeditionDocument,
  type LatLngPoint,
} from '@wandering/local-data';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Alert, Platform, StyleSheet, View } from 'react-native';
import { useData } from '@/data/DataProvider';
import { randomBytes } from '@/data/openLocalDatabase';
import { useLocalQuery } from '@/data/useLocalQuery';
import { useSignedIn } from '@/features/auth/AuthProvider';
import {
  BOOKING_STATUS_LABEL,
  joinDateTime,
  KIND_EMOJI,
  KIND_LABEL,
  splitDateTime,
  timeLabels,
} from '@/features/expeditions/bookingCopy';
import { parseAmount } from '@/features/expeditions/expeditionCopy';
import { locateBookingEnd } from '@/features/expeditions/bookingPlaces';
import { openTicket, pickTicket, type PickedTicket } from '@/features/expeditions/ticketFiles';
import { bookingsFromTicket, readPdfTicket } from '@/features/expeditions/ticketReader';
import { removeLocalFile } from '@/features/photos/storageFiles';
import { Button } from '@/ui/Button';
import { Card } from '@/ui/Card';
import { ChoiceGroup } from '@/ui/ChoiceGroup';
import { DateField, TimeField } from '@/ui/DateField';
import { Screen } from '@/ui/Screen';
import { Skeleton } from '@/ui/Skeleton';
import { ErrorState } from '@/ui/StateViews';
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
  kind: BookingKind;
  status: BookingStatus;
  title: string;
  origin: string;
  destination: string;
  provider: string;
  reference: string;
  startDate: string;
  startTime: string;
  endDate: string;
  endTime: string;
  amount: string;
  currency: string;
  notes: string;
}

const EMPTY: Draft = {
  kind: 'flight',
  status: 'to_book',
  title: '',
  origin: '',
  destination: '',
  provider: '',
  reference: '',
  startDate: '',
  startTime: '',
  endDate: '',
  endTime: '',
  amount: '',
  currency: '',
  notes: '',
};

function toDraft(b: Booking): Draft {
  const s = splitDateTime(b.startsAt);
  const e = splitDateTime(b.endsAt);
  return {
    kind: b.kind,
    status: b.status,
    title: b.title,
    origin: b.origin ?? '',
    destination: b.destination ?? '',
    provider: b.provider ?? '',
    reference: b.reference ?? '',
    startDate: s.date,
    startTime: s.time,
    endDate: e.date,
    endTime: e.time,
    amount: b.price ? String(b.price.amount) : '',
    currency: b.price?.currency ?? '',
    notes: b.notes ?? '',
  };
}

const KIND_OPTIONS = BOOKING_KINDS.map((k) => ({
  value: k,
  label: `${KIND_EMOJI[k]} ${KIND_LABEL[k]}`,
}));
const STATUS_OPTIONS = BOOKING_STATUSES.map((s) => ({ value: s, label: BOOKING_STATUS_LABEL[s] }));

const fileSize = (bytes: number) =>
  bytes >= 1024 * 1024
    ? `${(bytes / 1024 / 1024).toFixed(1)} MB`
    : `${Math.max(1, Math.round(bytes / 1024))} KB`;

/** Adds or edits one booking of an expedition, with its tickets. */
export default function BookingScreen() {
  const params = useLocalSearchParams<{
    expeditionId: string;
    bookingId?: string;
    /** Open straight onto reading a PDF ticket (from the planning trail, ADR 0021). */
    read?: string;
  }>();
  const expeditionId = String(params.expeditionId);
  const router = useRouter();
  const { client } = useSignedIn();
  const { state, notifyLocalChange } = useData();
  const [bookingId, setBookingId] = useState<string | null>(
    params.bookingId ? String(params.bookingId) : null,
  );
  const q = useLocalQuery(
    async (d) => ({
      expedition: await d.expeditions.get(expeditionId),
      documents: await d.documents.listFor(expeditionId),
    }),
    [expeditionId],
  );
  const [draft, setDraft] = useState<Draft | null>(null);
  const [note, setNote] = useState<{ text: string; tone: 'ok' | 'error' } | null>(null);
  const [busy, setBusy] = useState(false);
  /** Just added on this screen: the list may not have caught up yet. */
  const [created, setCreated] = useState(false);
  /** A PDF read on this screen: attached to the booking when it is saved. */
  const [pending, setPending] = useState<PickedTicket | null>(null);
  /** Other flights on that ticket, added as their own bookings when this one is saved. */
  const [extra, setExtra] = useState<Omit<Booking, 'id'>[]>([]);
  /** Map points found with the ticket, for the From and To they were found for. */
  const [found, setFound] = useState<{
    origin?: [string, LatLngPoint];
    destination?: [string, LatLngPoint];
  }>({});

  const x = q.status === 'ready' ? q.data.expedition : null;
  const existing = x && bookingId ? (x.bookings.find((b) => b.id === bookingId) ?? null) : null;
  const tickets: ExpeditionDocument[] =
    q.status === 'ready' && bookingId
      ? q.data.documents.filter((d) => d.bookingId === bookingId)
      : [];

  useEffect(() => {
    if (!x) return;
    setDraft((d) => d ?? (existing ? toDraft(existing) : EMPTY));
  }, [x, existing]);

  const close = () =>
    router.canGoBack()
      ? router.back()
      : router.replace({ pathname: '/expedition/[id]', params: { id: expeditionId } });

  const fail = (e: unknown, fallback: string) =>
    setNote({ text: e instanceof ValidationError ? e.message : fallback, tone: 'error' });

  /** Where From or To is on the map: kept if unchanged, else the ticket's airport, else looked up. */
  const pointFor = async (end: 'origin' | 'destination', text: string) => {
    const t = text.trim();
    if (!t) return undefined;
    const saved =
      existing?.[end] === t
        ? existing?.[end === 'origin' ? 'originAt' : 'destinationAt']
        : undefined;
    if (saved) return saved;
    const fromTicket = found[end];
    if (fromTicket && fromTicket[0] === t) return fromTicket[1];
    return (await locateBookingEnd(client, draft?.kind ?? 'other', t)) ?? undefined;
  };

  const save = async (): Promise<boolean> => {
    if (state.status !== 'ready' || !x || !draft) return false;
    setNote(null);
    const amount = parseAmount(draft.amount);
    const currency = draft.currency.trim().toUpperCase();
    if (amount === 'invalid') {
      setNote({ text: 'Write the price as a number, like 419 or 1,200.50.', tone: 'error' });
      return false;
    }
    if ((amount === null) !== (currency === '')) {
      setNote({ text: 'A price needs both an amount and a currency.', tone: 'error' });
      return false;
    }
    if (!draft.title.trim()) {
      setNote({ text: 'Give the booking a name, like “Lisbon → Mumbai”.', tone: 'error' });
      return false;
    }
    const id = bookingId ?? uuidv7(randomBytes);
    setBusy(true);
    const originAt = draft.kind === 'stay' ? undefined : await pointFor('origin', draft.origin);
    const destinationAt = await pointFor('destination', draft.destination);
    const next: Booking = {
      id,
      kind: draft.kind,
      status: draft.status,
      title: draft.title.trim(),
      ...(joinDateTime(draft.startDate, draft.startTime)
        ? { startsAt: joinDateTime(draft.startDate, draft.startTime) }
        : {}),
      ...(joinDateTime(draft.endDate, draft.endTime)
        ? { endsAt: joinDateTime(draft.endDate, draft.endTime) }
        : {}),
      ...(draft.origin.trim() ? { origin: draft.origin.trim() } : {}),
      ...(draft.destination.trim() ? { destination: draft.destination.trim() } : {}),
      ...(draft.provider.trim() ? { provider: draft.provider.trim() } : {}),
      ...(draft.reference.trim() ? { reference: draft.reference.trim() } : {}),
      ...(amount !== null ? { price: { amount, currency } } : {}),
      ...(draft.notes.trim() ? { notes: draft.notes.trim() } : {}),
      ...(originAt ? { originAt } : {}),
      ...(destinationAt ? { destinationAt } : {}),
    };
    const others: Booking[] = extra.map((b) => ({ ...b, id: uuidv7(randomBytes) }));
    try {
      await state.expeditions.update(x.id, (cur) => ({
        bookings: [
          ...(cur.bookings.some((b) => b.id === id)
            ? cur.bookings.map((b) => (b.id === id ? next : b))
            : [...cur.bookings, next]),
          ...others,
        ],
      }));
      setExtra([]);
      if (pending) {
        await state.documents.add({ ...pending, expeditionId: x.id, bookingId: id });
        setPending(null);
      }
      notifyLocalChange();
      const more = others.length
        ? ` ${others.length === 1 ? 'The other flight was' : `The other ${others.length} flights were`} added too.`
        : '';
      if (!bookingId) {
        setBookingId(id);
        setCreated(true);
        router.setParams({ bookingId: id });
        setNote({ text: `Booking saved.${more} You can attach its tickets below.`, tone: 'ok' });
      } else {
        setNote({ text: `Booking saved.${more}`, tone: 'ok' });
      }
      return true;
    } catch (e) {
      fail(e, 'That booking could not be saved on this phone.');
      return false;
    } finally {
      setBusy(false);
    }
  };

  /** Fills the form from a PDF ticket. Nothing is saved until you save the booking. */
  const fillFromTicket = async () => {
    setNote(null);
    setBusy(true);
    try {
      const picked = await pickTicket('files');
      if (picked.ok === 'cancelled') return;
      if (picked.ok === false) {
        setNote({ text: picked.message, tone: 'error' });
        return;
      }
      if (picked.ticket.mimeType !== 'application/pdf') {
        removeLocalFile(picked.ticket.localUri);
        setNote({
          text: 'Only PDF tickets can be read. You can still attach a photo of it once the booking is saved.',
          tone: 'error',
        });
        return;
      }
      if (pending) removeLocalFile(pending.localUri);
      setPending(picked.ticket);
      const read = bookingsFromTicket(await readPdfTicket(client, picked.ticket.localUri));
      const first = read[0];
      if (!first) {
        setNote({
          text: 'No flight details were found in this PDF. Fill in the booking below; the PDF is attached when you save.',
          tone: 'error',
        });
        return;
      }
      setDraft(toDraft({ ...first, id: '' }));
      setFound({
        ...(first.origin && first.originAt ? { origin: [first.origin, first.originAt] } : {}),
        ...(first.destination && first.destinationAt
          ? { destination: [first.destination, first.destinationAt] }
          : {}),
      });
      setExtra(read.slice(1));
      setNote({
        text:
          read.length > 1
            ? `Filled in from the ticket. It has ${read.length} flights: the first is below, and the others are added as their own bookings when you save. Check the details, then tap Done.`
            : 'Filled in from the ticket. Check the details, then tap Done.',
        tone: 'ok',
      });
    } catch (e) {
      setNote({
        text: e instanceof Error && e.message ? e.message : 'The ticket couldn’t be read.',
        tone: 'error',
      });
    } finally {
      setBusy(false);
    }
  };

  // From the trail's "Read a PDF ticket": open the file picker once the form is ready.
  const readOnOpen = useRef(params.read === '1' && !params.bookingId && Platform.OS !== 'web');
  useEffect(() => {
    if (!readOnOpen.current || !draft) return;
    readOnOpen.current = false;
    void fillFromTicket();
    // fillFromTicket reads the latest state when it runs; this only needs to fire once.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draft]);

  /** Saves what changed, then goes back to the expedition. */
  const done = async () => {
    const changed =
      !draft ||
      (existing
        ? JSON.stringify(toDraft(existing)) !== JSON.stringify(draft)
        : draft.title.trim() !== '') ||
      extra.length > 0 ||
      pending !== null;
    if (!changed || (await save())) close();
  };

  const remove = async () => {
    if (state.status !== 'ready' || !x || !bookingId || !existing) return;
    const ok = await confirm(
      `Remove ${existing.title}?`,
      tickets.length
        ? `Its ${tickets.length === 1 ? 'ticket is' : `${tickets.length} tickets are`} removed too, from every device.`
        : 'It is removed from every device.',
      'Remove',
    );
    if (!ok) return;
    try {
      await state.documents.removeForBooking(x.id, bookingId);
      await state.expeditions.update(x.id, (cur) => ({
        bookings: cur.bookings.filter((b) => b.id !== bookingId),
      }));
      notifyLocalChange();
      close();
    } catch (e) {
      fail(e, 'That booking could not be removed on this phone.');
    }
  };

  const attach = async (from: 'files' | 'gallery' | 'camera') => {
    if (state.status !== 'ready' || !x || !bookingId) return;
    setNote(null);
    setBusy(true);
    try {
      const picked = await pickTicket(from);
      if (picked.ok === 'cancelled') return;
      if (picked.ok === false) {
        setNote({ text: picked.message, tone: 'error' });
        return;
      }
      try {
        await state.documents.add({ ...picked.ticket, expeditionId: x.id, bookingId });
      } catch (e) {
        removeLocalFile(picked.ticket.localUri);
        throw e;
      }
      notifyLocalChange();
      setNote({ text: 'Ticket attached. It stays private to you.', tone: 'ok' });
    } catch (e) {
      fail(e, 'That ticket could not be attached.');
    } finally {
      setBusy(false);
    }
  };

  const open = async (doc: ExpeditionDocument) => {
    if (state.status !== 'ready') return;
    setNote(null);
    try {
      await openTicket(doc, client, state.documents);
    } catch (e) {
      setNote({
        text: e instanceof Error ? e.message : 'That ticket could not be opened.',
        tone: 'error',
      });
    }
  };

  const detach = async (doc: ExpeditionDocument) => {
    if (state.status !== 'ready') return;
    const ok = await confirm(
      `Remove ${doc.fileName}?`,
      'The ticket is removed from Wandering on every device. Your own copy elsewhere is not touched.',
      'Remove',
    );
    if (!ok) return;
    try {
      await state.documents.remove(doc.id);
      notifyLocalChange();
    } catch (e) {
      fail(e, 'That ticket could not be removed.');
    }
  };

  const title = existing ? existing.title : 'New booking';
  const header = (
    <Screen title={title} accessory={<Button label="Close" variant="ghost" onPress={close} />}>
      {q.status === 'loading' || (x && !draft) ? (
        <Card>
          <Skeleton height={96} />
        </Card>
      ) : (
        <Card>
          <ErrorState
            title="This booking isn’t here"
            message={
              q.status === 'unavailable' ? q.message : 'It may have been removed on another device.'
            }
          />
        </Card>
      )}
    </Screen>
  );
  if (q.status !== 'ready' || !x || !draft || (bookingId && !existing && !created)) return header;

  const labels = timeLabels(draft.kind);
  const set = (patch: Partial<Draft>) => setDraft({ ...draft, ...patch });

  return (
    <Screen
      eyebrow={x.title}
      title={title}
      accessory={<Button label="Close" variant="ghost" onPress={close} />}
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

      {Platform.OS !== 'web' ? (
        <Card>
          <View style={styles.section}>
            <Text variant="h3">Fill in from a ticket</Text>
            <Text variant="caption" color={theme.color.textSecondary}>
              Choose the PDF e-ticket or confirmation. Wandering reads the flights, times, booking
              reference and price for you to check. Your server reads the text and keeps nothing.
            </Text>
            <Button
              label="Read a PDF ticket"
              variant="secondary"
              loading={busy}
              onPress={() => void fillFromTicket()}
            />
          </View>
        </Card>
      ) : null}

      <Card tone="parchment">
        <View style={styles.section}>
          <ChoiceGroup
            label="Status"
            options={STATUS_OPTIONS}
            value={draft.status}
            onChange={(status) => set({ status })}
          />
          <ChoiceGroup
            label="Kind"
            options={KIND_OPTIONS}
            value={draft.kind}
            onChange={(kind) => set({ kind })}
          />
          <TextField
            label="Name"
            value={draft.title}
            onChangeText={(v) => set({ title: v })}
            maxLength={200}
            placeholder={draft.kind === 'stay' ? 'Guesthouse in Ubud' : 'Lisbon → Mumbai'}
          />
          {draft.kind !== 'stay' ? (
            <View style={styles.row}>
              <View style={styles.grow}>
                <TextField
                  label="From"
                  value={draft.origin}
                  onChangeText={(v) => set({ origin: v })}
                  maxLength={120}
                  placeholder="LIS"
                />
              </View>
              <View style={styles.grow}>
                <TextField
                  label="To"
                  value={draft.destination}
                  onChangeText={(v) => set({ destination: v })}
                  maxLength={120}
                  placeholder="BOM"
                />
              </View>
            </View>
          ) : (
            <TextField
              label="Address or area"
              value={draft.destination}
              onChangeText={(v) => set({ destination: v })}
              maxLength={120}
            />
          )}
          <TextField
            label={draft.kind === 'stay' ? 'Hotel or host' : 'Airline or provider'}
            value={draft.provider}
            onChangeText={(v) => set({ provider: v })}
            maxLength={120}
          />
        </View>
      </Card>

      <Card>
        <View style={styles.section}>
          <Text variant="h3">When</Text>
          <Text variant="caption" color={theme.color.textSecondary}>
            Local times, as printed on the ticket.
          </Text>
          <View style={styles.row}>
            <View style={styles.grow}>
              <DateField
                label={labels.start}
                value={draft.startDate}
                onChange={(v) => set({ startDate: v, startTime: v ? draft.startTime : '' })}
                optional
              />
            </View>
            <View style={styles.grow}>
              {draft.startDate ? (
                <TimeField
                  label={`${labels.start} time`}
                  value={draft.startTime}
                  onChange={(v) => set({ startTime: v })}
                />
              ) : null}
            </View>
          </View>
          <View style={styles.row}>
            <View style={styles.grow}>
              <DateField
                label={labels.end}
                value={draft.endDate}
                onChange={(v) => set({ endDate: v, endTime: v ? draft.endTime : '' })}
                optional
                min={draft.startDate}
              />
            </View>
            <View style={styles.grow}>
              {draft.endDate ? (
                <TimeField
                  label={`${labels.end} time`}
                  value={draft.endTime}
                  onChange={(v) => set({ endTime: v })}
                />
              ) : null}
            </View>
          </View>
        </View>
      </Card>

      <Card>
        <View style={styles.section}>
          <Text variant="h3">Confirmation</Text>
          <TextField
            label="Booking reference"
            value={draft.reference}
            onChangeText={(v) => set({ reference: v })}
            maxLength={64}
            autoCapitalize="characters"
            autoCorrect={false}
            hint="Kept privately on your devices and your private backup."
          />
          <View style={styles.row}>
            <View style={styles.grow}>
              <TextField
                label="Price"
                value={draft.amount}
                onChangeText={(v) => set({ amount: v })}
                inputMode="decimal"
                placeholder="419"
              />
            </View>
            <View style={styles.currency}>
              <TextField
                label="Currency"
                value={draft.currency}
                onChangeText={(v) => set({ currency: v })}
                autoCapitalize="characters"
                maxLength={3}
                placeholder="EUR"
              />
            </View>
          </View>
          <TextField
            label="Notes"
            value={draft.notes}
            onChangeText={(v) => set({ notes: v })}
            multiline
            maxLength={2000}
            placeholder="Add a checked bag. 19-hour layover in Abu Dhabi."
          />
          <Button label="Save booking" variant="secondary" onPress={() => void save()} />
        </View>
      </Card>

      <Card>
        <View style={styles.section}>
          <Text variant="h3">Tickets</Text>
          {!bookingId ? (
            <Text variant="bodySm" color={theme.color.textSecondary}>
              Save the booking first, then attach its e-ticket or confirmation.
            </Text>
          ) : (
            <>
              <Text variant="caption" color={theme.color.textSecondary}>
                PDFs, screenshots or photos of a ticket, up to 10 MB each. Only you can open them.
              </Text>
              {tickets.length === 0 ? (
                <Text variant="bodySm" color={theme.color.textSecondary}>
                  No tickets attached yet.
                </Text>
              ) : null}
              {tickets.map((d) => (
                <View
                  key={d.id}
                  style={styles.ticket}
                  accessibilityLabel={`${d.fileName}, ${fileSize(d.bytes)}`}
                >
                  <Text variant="body" style={styles.ticketIcon}>
                    {d.mimeType === 'application/pdf' ? '📄' : '🖼️'}
                  </Text>
                  <View style={styles.grow}>
                    <Text variant="body" numberOfLines={1}>
                      {d.fileName}
                    </Text>
                    <Text variant="caption" color={theme.color.textSecondary}>
                      {fileSize(d.bytes)}
                      {d.uploaded
                        ? ' · Backed up privately'
                        : ' · On this phone, backs up when online'}
                    </Text>
                  </View>
                  <Button
                    label="Open"
                    size="compact"
                    variant="secondary"
                    accessibilityHint={`Open ${d.fileName}`}
                    onPress={() => void open(d)}
                  />
                  <Button
                    label="Remove"
                    size="compact"
                    variant="ghost"
                    accessibilityHint={`Remove ${d.fileName}`}
                    onPress={() => void detach(d)}
                  />
                </View>
              ))}
              {Platform.OS === 'web' ? (
                <Text variant="bodySm" color={theme.color.textSecondary}>
                  Attach tickets in the Wandering app on your phone.
                </Text>
              ) : (
                <>
                  <Button
                    label="Attach a PDF or file"
                    variant="secondary"
                    disabled={busy}
                    onPress={() => void attach('files')}
                  />
                  <View style={styles.row}>
                    <View style={styles.grow}>
                      <Button
                        label="From photos"
                        variant="secondary"
                        disabled={busy}
                        onPress={() => void attach('gallery')}
                      />
                    </View>
                    <View style={styles.grow}>
                      <Button
                        label="Take a photo"
                        variant="secondary"
                        disabled={busy}
                        onPress={() => void attach('camera')}
                      />
                    </View>
                  </View>
                </>
              )}
            </>
          )}
        </View>
      </Card>

      <Button
        label="Done"
        onPress={() => void done()}
        loading={busy}
        accessibilityHint="Saves any changes and closes the booking"
      />
      {existing ? (
        <Button label="Remove booking" variant="destructive" onPress={() => void remove()} />
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  section: { gap: theme.space.md },
  row: { flexDirection: 'row', gap: theme.space.md },
  grow: { flex: 1 },
  currency: { width: 110 },
  ticket: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.space.sm,
    minHeight: 44,
    paddingBottom: theme.space.xs,
    borderBottomWidth: 1,
    borderBottomColor: theme.hairline,
  },
  ticketIcon: { width: 28, textAlign: 'center' },
});
