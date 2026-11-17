import { describe, expect, it } from 'vitest';
import { ValidationError } from './destinations';
import {
  cleanFileName,
  DocumentsRepository,
  MAX_DOCUMENT_BYTES,
  type DocumentFiles,
  type DocumentMimeType,
} from './documents';
import { LocalDatabase } from './driver';
import { ExpeditionsRepository, expeditionsSpec, type Booking } from './expeditions';
import { migrate } from './schema';
import { nodeDriver, testRandomBytes } from './testing/nodeDriver';

const OWNER = 'aaaaaaaa-0000-4000-8000-000000000001';

class FakeFiles implements DocumentFiles {
  stored = new Map<string, string>();
  offline = false;
  async upload(path: string, _uri: string, mime: DocumentMimeType) {
    if (this.offline) throw new Error('Network request failed');
    this.stored.set(path, mime);
  }
  async remove(path: string) {
    if (this.offline) throw new Error('Network request failed');
    this.stored.delete(path);
  }
}

const flight: Booking = {
  id: 'b-flight',
  kind: 'flight',
  status: 'booked',
  title: 'Lisbon → Mumbai',
  startsAt: '2026-12-11T08:15',
  endsAt: '2026-12-12T19:50',
  origin: 'LIS',
  destination: 'BOM',
  provider: 'Etihad',
  reference: 'ABC123',
  price: { amount: 419, currency: 'EUR' },
};

async function setup() {
  const db = new LocalDatabase(nodeDriver());
  await migrate(db);
  let t = Date.parse('2026-11-17T10:00:00Z');
  const deps = {
    db,
    ownerId: OWNER,
    randomBytes: testRandomBytes,
    now: () => new Date((t += 1000)),
  };
  const expeditions = new ExpeditionsRepository(deps);
  const docs = new DocumentsRepository(deps);
  const x = await expeditions.create({ title: 'India, Bali, home', bookings: [flight] });
  const outbox = () =>
    db.all<{ op: string; row_id: string; payload: string }>(
      "SELECT op, row_id, payload FROM outbox WHERE table_name = 'expedition_documents' ORDER BY seq",
    );
  let n = 0;
  const add = (
    overrides: Partial<{
      bookingId: string | null;
      mimeType: DocumentMimeType;
      bytes: number;
      fileName: string;
    }> = {},
  ) =>
    docs.add({
      id: `00000000-0000-7000-8000-${String(++n).padStart(12, '0')}`,
      expeditionId: x.id,
      bookingId: flight.id,
      fileName: 'e-ticket.pdf',
      mimeType: 'application/pdf',
      localUri: `file:///app/documents/${n}.pdf`,
      bytes: 120_000,
      ...overrides,
    });
  return { db, expeditions, docs, x, outbox, add, files: new FakeFiles() };
}

describe('bookings on an expedition', () => {
  it('keeps bookings with the expedition and sends only the fields that are set', async () => {
    const { db, expeditions, x } = await setup();
    expect((await expeditions.get(x.id))?.bookings).toEqual([flight]);
    const queued = await db.all<{ payload: string }>(
      "SELECT payload FROM outbox WHERE table_name = 'expeditions'",
    );
    const sent = JSON.parse(queued[0]!.payload).bookings[0];
    expect(sent).toEqual({
      id: 'b-flight',
      kind: 'flight',
      status: 'booked',
      title: 'Lisbon → Mumbai',
      starts_at: '2026-12-11T08:15',
      ends_at: '2026-12-12T19:50',
      origin: 'LIS',
      destination: 'BOM',
      provider: 'Etihad',
      reference: 'ABC123',
      price_amount: 419,
      price_currency: 'EUR',
    });
  });

  it('refuses bookings the server would refuse', async () => {
    const { expeditions, x } = await setup();
    const bad: Partial<Booking>[] = [
      { title: ' ' },
      { startsAt: '11/12/2026' },
      { price: { amount: -1, currency: 'EUR' } },
      { price: { amount: 10, currency: 'eur' } },
      { reference: 'x'.repeat(65) },
    ];
    for (const b of bad)
      await expect(
        expeditions.update(x.id, () => ({ bookings: [{ ...flight, ...b }] })),
      ).rejects.toBeInstanceOf(ValidationError);
    await expect(
      expeditions.update(x.id, () => ({ bookings: [flight, flight] })),
    ).rejects.toBeInstanceOf(ValidationError);
  });

  it('reads bookings that arrive from the server', async () => {
    const { db, expeditions, x } = await setup();
    await db.transaction((tx) =>
      expeditionsSpec.applyServerRow(
        tx,
        {
          id: x.id,
          title: x.title,
          status: 'planning',
          bookings: [
            { id: 'b2', kind: 'stay', status: 'to_book', title: 'Ubud guesthouse', notes: 'Pool' },
          ],
          updated_at: '2026-11-17T11:00:00Z',
          deleted_at: null,
        },
        OWNER,
      ),
    );
    expect((await expeditions.get(x.id))?.bookings).toEqual([
      { id: 'b2', kind: 'stay', status: 'to_book', title: 'Ubud guesthouse', notes: 'Pool' },
    ]);
  });
});

describe('ticket files on the device', () => {
  it('uploads the file before telling the server about it', async () => {
    const { docs, x, outbox, add, files } = await setup();
    const d = await add();
    expect(d.objectPath).toBe(`${OWNER}/${d.id}.pdf`);
    expect(d.bookingId).toBe(flight.id);
    expect(await outbox()).toEqual([]);

    expect(await docs.uploadPending(files)).toEqual({ uploaded: 1, waiting: 0 });
    expect(files.stored.get(d.objectPath)).toBe('application/pdf');
    const queued = await outbox();
    expect(queued.map((q) => q.op)).toEqual(['upsert']);
    expect(JSON.parse(queued[0]!.payload)).toMatchObject({
      expedition_id: x.id,
      booking_id: flight.id,
      file_name: 'e-ticket.pdf',
      mime_type: 'application/pdf',
    });
    expect((await docs.listFor(x.id))[0]?.uploaded).toBe(true);
  });

  it('keeps photos of tickets as JPEG files', async () => {
    const { add } = await setup();
    const d = await add({ mimeType: 'image/jpeg', fileName: 'boarding pass.jpg' });
    expect(d.objectPath).toBe(`${OWNER}/${d.id}.jpg`);
  });

  it('waits and retries when offline', async () => {
    const { docs, add, files } = await setup();
    await add();
    files.offline = true;
    expect(await docs.uploadPending(files)).toEqual({ uploaded: 0, waiting: 1 });
    files.offline = false;
    expect(await docs.uploadPending(files)).toEqual({ uploaded: 1, waiting: 0 });
  });

  it('refuses files that are too big, empty, or of another type', async () => {
    const { add } = await setup();
    await expect(add({ bytes: MAX_DOCUMENT_BYTES + 1 })).rejects.toBeInstanceOf(ValidationError);
    await expect(add({ bytes: 0 })).rejects.toBeInstanceOf(ValidationError);
    await expect(add({ mimeType: 'text/html' as DocumentMimeType })).rejects.toBeInstanceOf(
      ValidationError,
    );
    await expect(add({ bookingId: 'no-such-booking' })).rejects.toBeInstanceOf(ValidationError);
  });

  it('tidies away a removed file the server never heard of', async () => {
    const { docs, x, add, files, outbox } = await setup();
    const d = await add();
    await docs.uploadPending(files);
    // Uploaded and queued, but not yet confirmed by the server: removing forgets it entirely.
    await docs.remove(d.id);
    await docs.uploadPending(files);
    expect(files.stored.size).toBe(0);
    expect(await outbox()).toEqual([]);
    expect(await docs.listFor(x.id)).toEqual([]);
  });

  it('removes the tickets of a removed booking, and of a removed expedition', async () => {
    const { docs, expeditions, x, add } = await setup();
    await add();
    await add({ bookingId: null });
    expect(await docs.removeForBooking(x.id, flight.id)).toBe(1);
    expect((await docs.listFor(x.id)).map((d) => d.bookingId)).toEqual([null]);
    await expeditions.remove(x.id);
    expect(await docs.listFor(x.id)).toEqual([]);
  });

  it('cleans up file names', () => {
    expect(cleanFileName('C:\\Users\\me\\Downloads\\ticket.pdf', 'application/pdf')).toBe(
      'ticket.pdf',
    );
    expect(cleanFileName('  ', 'image/jpeg')).toBe('Ticket.jpg');
    expect(cleanFileName('a\u0000b.pdf', 'application/pdf')).toBe('ab.pdf');
  });
});
