import { fireEvent, renderRouter, screen, waitFor } from 'expo-router/testing-library';
import * as DocumentPicker from 'expo-document-picker';
import * as Sharing from 'expo-sharing';
import { Alert, type AlertButton } from 'react-native';
import {
  bookingProgress,
  bookingTotals,
  bookingWhen,
  sortBookings,
} from '@/features/expeditions/bookingCopy';
import { bookingLegs } from '@/features/expeditions/bookingLegs';
import { createFakeSupabase, makeSession } from '@/testing/fakeSupabase';

let mockClient: ReturnType<typeof createFakeSupabase>;

jest.mock('@/lib/supabase', () => ({
  get supabase() {
    return mockClient;
  },
  supabaseConfigError: null,
}));

jest.mock('@/data/openLocalDatabase', () => {
  const { LocalDatabase, migrate } = jest.requireActual('@wandering/local-data');
  const { nodeDriver, testRandomBytes } = jest.requireActual(
    '@wandering/local-data/src/testing/nodeDriver',
  );
  return {
    LocalStorageUnavailableError: class extends Error {},
    randomBytes: testRandomBytes,
    openLocalDatabase: async () => {
      const db = new LocalDatabase(nodeDriver());
      await migrate(db);
      return db;
    },
    removeLocalData: jest.fn(async () => undefined),
  };
});

// --- A tiny in-memory file system standing in for expo-file-system -------------------------
const mockFiles = new Map<string, Uint8Array>();
jest.mock('expo-file-system', () => {
  const join = (...parts: unknown[]) =>
    parts.map((p) => (typeof p === 'string' ? p : (p as { uri: string }).uri)).join('/');
  class File {
    uri: string;
    constructor(...parts: unknown[]) {
      this.uri = join(...parts);
    }
    get exists() {
      return mockFiles.has(this.uri);
    }
    async bytes() {
      const b = mockFiles.get(this.uri);
      if (!b) throw new Error('no such file');
      return b;
    }
    delete() {
      mockFiles.delete(this.uri);
    }
    async copy(dest: File) {
      mockFiles.set(dest.uri, mockFiles.get(this.uri)!);
    }
    async move(dest: File) {
      mockFiles.set(dest.uri, mockFiles.get(this.uri)!);
      mockFiles.delete(this.uri);
      this.uri = dest.uri;
    }
  }
  class Directory {
    uri: string;
    constructor(...parts: unknown[]) {
      this.uri = join(...parts);
    }
    exists = true;
    create() {}
  }
  return { File, Directory, Paths: { document: 'file:///doc', cache: 'file:///cache' } };
});

jest.mock('expo-document-picker', () => ({ getDocumentAsync: jest.fn() }));
jest.mock('expo-sharing', () => ({
  isAvailableAsync: jest.fn(async () => true),
  shareAsync: jest.fn(async () => undefined),
}));

const PDF = new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x37, 0x0a]);

beforeEach(() => {
  mockClient = createFakeSupabase(makeSession());
  mockFiles.clear();
  mockFiles.set('file:///cache/DocumentPicker/eticket.pdf', PDF);
  mockFiles.set('file:///cache/DocumentPicker/notes.pdf', new Uint8Array([1, 2, 3, 4, 5, 6]));
  jest.mocked(DocumentPicker.getDocumentAsync).mockResolvedValue({
    canceled: false,
    assets: [
      {
        uri: 'file:///cache/DocumentPicker/eticket.pdf',
        name: 'Etihad e-ticket.pdf',
        mimeType: 'application/pdf',
        size: PDF.length,
        lastModified: 0,
      },
    ],
  } as never);
});

async function newExpedition(title: string) {
  await renderRouter('./src/app', { initialUrl: '/expedition/new' });
  await fireEvent.changeText(await screen.findByLabelText('Title'), title);
  await fireEvent.press(screen.getByRole('button', { name: 'Start planning' }));
  // Straight to the trail, skipping the guided steps (ADR 0021).
  await fireEvent.press(await screen.findByRole('button', { name: 'Close' }));
  await fireEvent.press(await screen.findByRole('button', { name: 'All details' }));
  expect(await screen.findByText('Bookings')).toBeTruthy();
}

describe('bookings and tickets', () => {
  it('adds a booking, attaches its e-ticket privately, and shows progress', async () => {
    await newExpedition('India, Bali, home');
    expect(screen.getByText(/Keep every flight, stay and transfer in one place/)).toBeTruthy();

    await fireEvent.press(screen.getByRole('button', { name: 'Add a booking' }));
    await fireEvent.changeText(await screen.findByLabelText('Name'), 'Lisbon → Mumbai');
    await fireEvent.press(screen.getByRole('radio', { name: 'Booked' }));
    await fireEvent.changeText(screen.getByLabelText('From'), 'LIS');
    await fireEvent.changeText(screen.getByLabelText('To'), 'BOM');
    await fireEvent.changeText(screen.getByLabelText('Airline or provider'), 'Etihad');
    await fireEvent.changeText(screen.getByLabelText('Booking reference'), 'ey7k2q');
    await fireEvent.changeText(screen.getByLabelText('Price'), '419');
    await fireEvent.changeText(screen.getByLabelText('Currency'), 'eur');
    expect(screen.getByText(/Save the booking first/)).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Save booking' }));
    expect(
      await screen.findByText(/Booking saved. You can attach its tickets below./),
    ).toBeTruthy();

    // Attach the PDF: it is kept on the phone, then uploaded to the owner's private folder.
    await fireEvent.press(screen.getByRole('button', { name: 'Attach a PDF or file' }));
    expect(await screen.findByText('Etihad e-ticket.pdf')).toBeTruthy();
    await waitFor(
      () =>
        expect(mockClient.calls.some((c) => c.method === 'storage:upload:private-documents')).toBe(
          true,
        ),
      { timeout: 5000 },
    );
    const upload = mockClient.calls.find((c) => c.method === 'storage:upload:private-documents')!;
    const { path, contentType } = upload.args as { path: string; contentType: string };
    expect(path).toMatch(/^aaaaaaaa-0000-4000-8000-000000000001\/[0-9a-f-]{36}\.pdf$/);
    expect(contentType).toBe('application/pdf');

    // Opening hands the file to the phone's viewer.
    await fireEvent.press(screen.getByRole('button', { name: 'Open' }));
    await waitFor(() =>
      expect(Sharing.shareAsync).toHaveBeenCalledWith(
        expect.stringMatching(/^file:\/\/\/doc\/documents\/.+\.pdf$/),
        expect.objectContaining({ mimeType: 'application/pdf' }),
      ),
    );

    // Back on the expedition: the booking, its ticket count and the totals.
    await fireEvent.press(screen.getByRole('button', { name: 'Close' }));
    expect(
      await screen.findByRole('button', { name: /^Flight: Lisbon → Mumbai, Booked, .*1 ticket/ }),
    ).toBeTruthy();
    expect(screen.getByText('All 1 booked · 419 EUR booked')).toBeTruthy();
  });

  it('refuses a file that is not really a PDF', async () => {
    jest.mocked(DocumentPicker.getDocumentAsync).mockResolvedValueOnce({
      canceled: false,
      assets: [
        {
          uri: 'file:///cache/DocumentPicker/notes.pdf',
          name: 'notes.pdf',
          mimeType: 'application/pdf',
          size: 6,
          lastModified: 0,
        },
      ],
    } as never);
    await newExpedition('Weekend');
    await fireEvent.press(screen.getByRole('button', { name: 'Add a booking' }));
    await fireEvent.changeText(await screen.findByLabelText('Name'), 'Porto hostel');
    await fireEvent.press(screen.getByRole('button', { name: 'Save booking' }));
    await screen.findByText(/Booking saved/);
    await fireEvent.press(screen.getByRole('button', { name: 'Attach a PDF or file' }));
    expect(
      await screen.findByText('Attach a PDF, or a photo or screenshot of the ticket.'),
    ).toBeTruthy();
    expect(screen.getByText('No tickets attached yet.')).toBeTruthy();
  });

  it('removes a booking together with its tickets', async () => {
    jest
      .spyOn(Alert, 'alert')
      .mockImplementation((_t, _m, buttons?: AlertButton[]) =>
        buttons?.find((b) => b.style === 'destructive')?.onPress?.(),
      );
    await newExpedition('Short trip');
    await fireEvent.press(screen.getByRole('button', { name: 'Add a booking' }));
    await fireEvent.changeText(await screen.findByLabelText('Name'), 'Bali → Melbourne');
    await fireEvent.press(screen.getByRole('button', { name: 'Save booking' }));
    await screen.findByText(/Booking saved/);
    await fireEvent.press(screen.getByRole('button', { name: 'Attach a PDF or file' }));
    await screen.findByText('Etihad e-ticket.pdf');
    await fireEvent.press(screen.getByRole('button', { name: 'Remove booking' }));
    expect(await screen.findByText(/Keep every flight, stay and transfer/)).toBeTruthy();
    expect(screen.queryByText('Bali → Melbourne')).toBeNull();
  });
});

describe('booking copy', () => {
  it('describes times as printed, with no time-zone shifting', () => {
    expect(bookingWhen({ startsAt: '2026-12-11T08:15', endsAt: '2026-12-12T19:50' })).toBe(
      'Fri 11 Dec, 08:15 → Sat 12 Dec, 19:50',
    );
    expect(bookingWhen({ startsAt: '2026-12-17T06:10', endsAt: '2026-12-17T17:50' })).toBe(
      'Thu 17 Dec, 06:10 → 17:50',
    );
    expect(bookingWhen({ startsAt: '2026-12-17' })).toBe('Thu 17 Dec');
    expect(bookingWhen({})).toBeNull();
  });

  it('orders bookings by when they happen and sums prices per currency', () => {
    const b = (id: string, startsAt: string | undefined, status: 'booked' | 'to_book') => ({
      id,
      kind: 'flight' as const,
      status,
      title: id,
      ...(startsAt ? { startsAt } : {}),
    });
    const list = [
      { ...b('bali', '2026-12-21T22:05', 'booked'), price: { amount: 226, currency: 'EUR' } },
      b('undated', undefined, 'to_book'),
      { ...b('lisbon', '2026-12-11T08:15', 'booked'), price: { amount: 419, currency: 'EUR' } },
      { ...b('mumbai', '2026-12-17T06:10', 'to_book'), price: { amount: 199, currency: 'EUR' } },
    ];
    expect(sortBookings(list).map((x) => x.id)).toEqual(['lisbon', 'mumbai', 'bali', 'undated']);
    expect(bookingProgress({ bookings: list })).toBe('2 of 4 booked');
    expect(bookingTotals({ bookings: list })).toBe('645 EUR booked · 199 EUR to go');
    expect(
      bookingTotals({ bookings: [{ ...list[0]!, price: { amount: 32.4, currency: 'EUR' } }] }),
    ).toBe('32.40 EUR booked');
  });
});

const ETIHAD_TEXT = [
  'ETIHAD AIRWAYS E-TICKET RECEIPT',
  'Booking reference: X7KQ2P',
  'EY 22 Lisbon (LIS) Abu Dhabi (AUH) 11 Dec 2026 09:15 11 Dec 2026 19:40',
  'EY 204 Abu Dhabi (AUH) Mumbai (BOM) 12 Dec 2026 14:55 12 Dec 2026 19:45',
  'Total paid: EUR 412,60',
].join('\n');

describe('tickets read into bookings (ADR 0020)', () => {
  it('fills a booking from a PDF ticket, adds its other flight, and closes with Done', async () => {
    mockClient.setTicketText(() => ({ status: 200, body: { text: ETIHAD_TEXT } }));
    await newExpedition('India, Bali, home');
    await fireEvent.press(screen.getByRole('button', { name: 'Add a booking' }));
    await fireEvent.press(await screen.findByRole('button', { name: 'Read a PDF ticket' }));

    expect(await screen.findByText(/Filled in from the ticket\. It has 2 flights/)).toBeTruthy();
    expect(mockClient.calls.some((c) => c.method === 'functions:ticket-text')).toBe(true);
    expect(screen.getByLabelText('Name')).toHaveDisplayValue('Lisbon → Abu Dhabi');
    expect(screen.getByLabelText('From')).toHaveDisplayValue('Lisbon (LIS)');
    expect(screen.getByLabelText('To')).toHaveDisplayValue('Abu Dhabi (AUH)');
    expect(screen.getByLabelText('Booking reference')).toHaveDisplayValue('X7KQ2P');
    expect(screen.getByLabelText('Price')).toHaveDisplayValue('412.6');

    // Done saves both flights, attaches the PDF to the first, and goes back to the expedition.
    await fireEvent.press(screen.getByRole('button', { name: 'Done' }));
    expect(
      await screen.findByRole('button', {
        name: /^Flight: Lisbon → Abu Dhabi, Booked, .*1 ticket/,
      }),
    ).toBeTruthy();
    expect(
      screen.getByRole('button', { name: /^Flight: Abu Dhabi → Mumbai, Booked/ }),
    ).toBeTruthy();

    // The map draws the two booked legs, from the built-in airport table.
    await fireEvent.press(screen.getByRole('button', { name: 'See on map' }));
    expect(await screen.findByText(/2 booked legs drawn/)).toBeTruthy();
  });

  it('says so when a PDF has no flights, and keeps the form for typing', async () => {
    mockClient.setTicketText(() => ({
      status: 200,
      body: { text: 'Hotel voucher. Breakfast 7:00.' },
    }));
    await newExpedition('Weekend');
    await fireEvent.press(screen.getByRole('button', { name: 'Add a booking' }));
    await fireEvent.press(await screen.findByRole('button', { name: 'Read a PDF ticket' }));
    expect(await screen.findByText(/No flight details were found in this PDF/)).toBeTruthy();
    expect(screen.getByLabelText('Name')).toHaveDisplayValue('');
  });

  it('passes on what the server says about a file it cannot read', async () => {
    mockClient.setTicketText(() => ({
      status: 422,
      body: { error: 'That PDF couldn’t be read. Fill in the booking by hand.' },
    }));
    await newExpedition('Weekend');
    await fireEvent.press(screen.getByRole('button', { name: 'Add a booking' }));
    await fireEvent.press(await screen.findByRole('button', { name: 'Read a PDF ticket' }));
    expect(
      await screen.findByText('That PDF couldn’t be read. Fill in the booking by hand.'),
    ).toBeTruthy();
  });

  it('plans a route through a ticket’s airports', async () => {
    mockClient.setTicketText(() => ({ status: 200, body: { text: ETIHAD_TEXT } }));
    await renderRouter('./src/app', { initialUrl: '/route/new' });
    await fireEvent.press(await screen.findByRole('button', { name: 'Plan it from a PDF ticket' }));
    expect(
      await screen.findByText('From the ticket: Lisbon (LIS) → Abu Dhabi (AUH) → Mumbai (BOM)'),
    ).toBeTruthy();
    expect(screen.getByLabelText('Name')).toHaveDisplayValue('Lisbon → Mumbai');
    await fireEvent.press(screen.getByRole('button', { name: 'Create route' }));
    // The route screen opens with the three airports as its waypoints.
    expect(await screen.findAllByText(/Mumbai \(BOM\)/)).not.toHaveLength(0);
    expect(screen.getAllByText(/Abu Dhabi \(AUH\)/)).not.toHaveLength(0);
  });
});

describe('booking legs on the map', () => {
  it('draws flights by airport and skips cancelled or placeless bookings', () => {
    const legs = bookingLegs([
      {
        id: 'a',
        kind: 'flight',
        status: 'booked',
        title: 'Out',
        origin: 'LIS',
        destination: 'BOM',
        startsAt: '2026-12-11',
      },
      {
        id: 'b',
        kind: 'flight',
        status: 'cancelled',
        title: 'Old',
        origin: 'LIS',
        destination: 'DPS',
      },
      { id: 'c', kind: 'stay', status: 'booked', title: 'Ubud', destination: 'Ubud' },
      {
        id: 'd',
        kind: 'train',
        status: 'idea',
        title: 'Coast',
        origin: 'Here',
        destination: 'There',
      },
      {
        id: 'e',
        kind: 'ferry',
        status: 'to_book',
        title: 'Gili',
        startsAt: '2026-12-15',
        originAt: { lat: -8.53, lng: 115.5 },
        destinationAt: { lat: -8.35, lng: 116.04 },
      },
    ]);
    expect(legs.map((l) => [l.id, l.travelMode])).toEqual([
      ['a', 'flight'],
      ['e', 'boat'],
    ]);
    expect(legs[0]!.from.lat).toBeCloseTo(38.78, 1);
  });
});
