/**
 * Test double for the parts of supabase-js the app uses. It is used only
 * in Jest tests, through jest.mock('@/lib/supabase'). Real-server behaviour
 * is covered by the pgTAP suites and the integration tests in
 * packages/local-data.
 */
type Listener = (event: string, session: FakeSession | null) => void;

export interface FakeSession {
  user: { id: string; email: string; user_metadata: Record<string, unknown> };
  access_token: string;
}

export function makeSession(
  id = 'aaaaaaaa-0000-4000-8000-000000000001',
  name = 'Amelia Earhart',
): FakeSession {
  return {
    user: { id, email: 'amelia@test.local', user_metadata: { display_name: name } },
    access_token: 't',
  };
}

export const geocodeFixture = [
  {
    providerId: 'photon',
    placeRef: 'osm:R5400890',
    name: 'Lisbon',
    context: 'Portugal',
    kind: 'city',
    countryCode: 'PT',
    location: { lat: 38.7077507, lng: -9.1365919 },
    bbox: [-9.23, 38.69, -9.09, 38.8],
  },
  {
    providerId: 'photon',
    placeRef: 'osm:W50000',
    name: 'São Jorge Castle',
    context: 'Lisbon, Portugal',
    kind: 'attraction',
    countryCode: 'PT',
    location: { lat: 38.7139, lng: -9.1334 },
  },
];

export function createFakeSupabase(initial: FakeSession | null) {
  let session = initial;
  const listeners = new Set<Listener>();
  const emit = (event: string) => listeners.forEach((l) => l(event, session));
  const calls: { method: string; args: unknown }[] = [];
  let failSettingsWrites = false;
  /** What the `geocode` server function answers. Tests replace it to simulate errors. */
  let geocode: (body: Record<string, unknown>) => { status: number; body: unknown } = (body) =>
    body.mode === 'reverse'
      ? { status: 200, body: { results: [geocodeFixture[1]] } }
      : { status: 200, body: { results: geocodeFixture } };
  /** Celestial Atlas membership, and what the ask-atlas function answers. */
  // Members by default, so Celestial Atlas screens can be tested; tests of the locked state turn it off.
  let member = true;
  let memberUntil: string | null = null;
  /** What redeem_gift_code and claim_kofi_payment answer. */
  let giftAnswer = 'ok';
  let kofiClaimAnswer = 'ok';
  let askAtlas: (body: Record<string, unknown>) => { status: number; body: unknown } = () => ({
    status: 200,
    body: { answer: 'Lisbon may bring warmth and connection. What would you love to share there?' },
  });
  let ticketText: () => { status: number; body: unknown } = () => ({
    status: 200,
    body: { text: '' },
  });
  const tables = {
    profiles: {
      handle: 'amelia_e',
      display_name: 'Amelia Earhart',
      bio: null as string | null,
      avatar_updated_at: null as string | null,
    },
    user_settings: {
      tracking_mode: 'off',
      nearby_discovery_enabled: false,
      nearby_radius_m: 2000,
      default_story_audience: 'all_friends',
      default_share_duration: '1h',
      friend_requests_from: 'everyone',
      raw_track_retention: '365d',
      updated_at: '2026-11-05T12:00:00Z',
    } as Record<string, unknown>,
    account_deletion_requests: null as { requested_at: string; scheduled_for: string } | null,
    destination_status_events: [] as Record<string, unknown>[],
    /** The newest test build, as app_releases holds it (null: none published). */
    app_releases: null as Record<string, unknown> | null,
    /** The Celestial Atlas private backup (null: none). */
    birth_charts: null as Record<string, unknown> | null,
  };

  /**
   * Other people, for Social Wandering. `relation` is from the signed-in person's side; the server's
   * rules (blocks hide people both ways, requests need consent) are mirrored just enough for screens.
   */
  const social = {
    people: [
      {
        id: 'bbbbbbbb-0000-4000-8000-000000000002',
        handle: 'bea_sails',
        display_name: 'Bea Lindqvist',
      },
      {
        id: 'cccccccc-0000-4000-8000-000000000003',
        handle: 'cal_rides',
        display_name: 'Cal Okafor',
      },
      {
        id: 'dddddddd-0000-4000-8000-000000000004',
        handle: 'dee_hikes',
        display_name: 'Dee Marsh',
      },
    ],
    relation: new Map<string, 'friends' | 'requested' | 'incoming'>(),
    blocked: new Set<string>(),
    reports: [] as Record<string, unknown>[],
    /** The signed-in person's sharing session, and the positions they've sent. */
    session: null as Record<string, unknown> | null,
    sent: [] as Record<string, unknown>[],
    /** Friends sharing with the signed-in person (as get_friend_locations returns them). */
    sharingWithMe: [] as Record<string, unknown>[],
    /** Stories, as story_feed returns them, and what was posted, reacted and replied. */
    stories: [] as Record<string, unknown>[],
    posted: [] as Record<string, unknown>[],
    reactions: [] as Record<string, unknown>[],
    replies: [] as Record<string, unknown>[],
    notifications: [] as Record<string, unknown>[],
    /** Invitations to meet and their answers, as sent. */
    meets: [] as Record<string, unknown>[],
    nearby: [] as Record<string, unknown>[],
    feedback: [] as Record<string, unknown>[],
  };
  const personJson = (p: (typeof social.people)[number]) => ({
    ...p,
    avatar_updated_at: null,
    relation: social.relation.get(p.id) ?? 'none',
  });
  const visible = () => social.people.filter((p) => !social.blocked.has(p.id));
  const socialRpc = (fn: string, args: Record<string, unknown>): unknown => {
    const id = String(args.target ?? args.requester ?? args.other ?? args.subject ?? '');
    switch (fn) {
      case 'find_people': {
        const q = String(args.q ?? '')
          .toLowerCase()
          .replace(/^@/, '');
        return q.length < 2
          ? []
          : visible()
              .filter((p) => p.handle.startsWith(q) || p.display_name.toLowerCase().includes(q))
              .map(personJson);
      }
      case 'person': {
        const p = visible().find((x) => x.id === id);
        return p ? personJson(p) : null;
      }
      case 'my_friends': {
        const by = (r: string) =>
          visible()
            .filter((p) => social.relation.get(p.id) === r)
            .map((p) => ({
              ...personJson(p),
              since: '2026-11-01T00:00:00Z',
              requested_at: '2026-11-01T00:00:00Z',
            }));
        return { friends: by('friends'), incoming: by('incoming'), outgoing: by('requested') };
      }
      case 'send_friend_request':
        social.relation.set(id, social.relation.get(id) === 'incoming' ? 'friends' : 'requested');
        return social.relation.get(id) === 'friends' ? 'accepted' : 'pending';
      case 'respond_friend_request':
        if (args.accept) social.relation.set(id, 'friends');
        else social.relation.delete(id);
        return null;
      case 'remove_friend':
        social.relation.delete(id);
        return null;
      case 'report_person':
        social.reports.push(args);
        return 'report-1';
      case 'start_sharing': {
        const minutes = { '15m': 15, '1h': 60, '8h': 480 }[String(args.duration)] as
          number | undefined;
        social.session = {
          id: 'session-1',
          audience: args.audience,
          precision: args.exactness,
          started_at: new Date().toISOString(),
          expires_at: minutes ? new Date(Date.now() + minutes * 60_000).toISOString() : null,
          members: args.members ?? [],
          groups: args.groups ?? [],
        };
        return social.session;
      }
      case 'stop_sharing':
        social.session = null;
        return null;
      case 'my_sharing':
        return social.session;
      case 'update_live_location':
        if (!social.session) return false;
        social.sent.push(args);
        return true;
      case 'get_friend_locations':
        return social.sharingWithMe;
      case 'story_feed':
        return social.stories;
      case 'post_story':
        social.posted.push(args);
        return { id: `story-${social.posted.length}`, photo_path: null, expires_at: null };
      case 'react_to_story':
        social.reactions.push(args);
        return null;
      case 'reply_to_story':
        social.replies.push(args);
        return 'reply-1';
      case 'story_activity':
        return {
          reactions: [],
          replies: social.replies
            .filter((r) => r.story === args.story)
            .map((r, i) => ({
              id: `r${i}`,
              body: r.body,
              created_at: '',
              who: { id: 'me', display_name: 'You' },
            })),
        };
      case 'delete_story':
        social.stories = social.stories.filter((s) => s.id !== args.story);
        return null;
      case 'unread_notifications':
        return social.notifications.filter((n) => !n.read).length;
      case 'my_notifications':
        return social.notifications.map((n) => ({ ...n }));
      case 'mark_notifications_read':
        social.notifications.forEach((n) => (n.read = true));
        return null;
      case 'set_sharing_status':
        if (!social.session) return undefined;
        social.session = {
          ...social.session,
          status_text: String(args.status_text ?? '').trim() || null,
        };
        return social.session;
      case 'ask_to_meet':
      case 'answer_meet':
        social.meets.push({ fn, ...args });
        return null;
      case 'send_feedback':
        social.feedback.push(args);
        return 'feedback-1';
      case 'nearby_friends':
        return social.nearby;
      case 'has_entitlement':
        return member;
      case 'celestial_access':
        return { member, until: memberUntil, open_ended: member && !memberUntil };
      case 'claim_my_kofi_payments':
        return 0;
      case 'redeem_gift_code':
        if (giftAnswer === 'ok') member = true;
        return giftAnswer;
      case 'claim_kofi_payment':
        if (kofiClaimAnswer === 'ok') member = true;
        return kofiClaimAnswer;
      case 'my_blocks':
        return social.people
          .filter((p) => social.blocked.has(p.id))
          .map((p) => ({ ...p, blocked_at: '2026-11-01T00:00:00Z' }));
      default:
        return undefined;
    }
  };

  const client = {
    calls,
    tables,
    failSettingsWrites: (fail: boolean) => {
      failSettingsWrites = fail;
    },
    setGeocode: (fn: typeof geocode) => {
      geocode = fn;
    },
    /** What the ticket-text function answers (ADR 0020). By default: a PDF with no text. */
    setTicketText: (fn: typeof ticketText) => {
      ticketText = fn;
    },
    /** Makes the signed-in person a Celestial Atlas member (or not). */
    setMember: (on: boolean, until: string | null = null) => {
      member = on;
      memberUntil = until;
    },
    setGiftAnswer: (answer: string) => {
      giftAnswer = answer;
    },
    setKofiClaimAnswer: (answer: string) => {
      kofiClaimAnswer = answer;
    },
    setAskAtlas: (fn: typeof askAtlas) => {
      askAtlas = fn;
    },
    /** Private photo storage: the paths of files "uploaded". */
    stored: new Set<string>(),
    storage: {
      from: (bucket: string) => ({
        upload: async (path: string, _body: unknown, opts?: { contentType?: string }) => {
          calls.push({
            method: `storage:upload:${bucket}`,
            args: { path, contentType: opts?.contentType },
          });
          client.stored.add(path);
          return { data: { path }, error: null };
        },
        remove: async (paths: string[]) => {
          for (const p of paths) client.stored.delete(p);
          return { data: [], error: null };
        },
        createSignedUrl: async (path: string) =>
          client.stored.has(path)
            ? { data: { signedUrl: `https://storage.test/${path}?token=t` }, error: null }
            : { data: null, error: new Error('Object not found') },
      }),
    },
    functions: {
      invoke: async (name: string, opts: { body: Record<string, unknown> | ArrayBuffer }) => {
        calls.push({ method: `functions:${name}`, args: opts.body });
        if (name === 'feedback-to-notion') return { data: { filed: 1 }, error: null };
        const body = opts.body as Record<string, unknown>;
        const res =
          name === 'ticket-text'
            ? ticketText()
            : name === 'ask-atlas'
              ? askAtlas(body)
              : geocode(body);
        if (res.status === 200) return { data: res.body, error: null };
        return {
          data: null,
          error: Object.assign(new Error('Edge Function returned a non-2xx status code'), {
            context: new Response(JSON.stringify(res.body), { status: res.status }),
          }),
        };
      },
    },
    auth: {
      getSession: async () => ({ data: { session }, error: null }),
      onAuthStateChange: (cb: Listener) => {
        listeners.add(cb);
        return { data: { subscription: { unsubscribe: () => listeners.delete(cb) } } };
      },
      signInWithPassword: async (args: { email: string; password: string }) => {
        calls.push({ method: 'signInWithPassword', args });
        if (args.password !== 'correct horse battery') {
          return {
            data: { session: null },
            error: { code: 'invalid_credentials', message: 'Invalid login credentials' },
          };
        }
        session = makeSession();
        emit('SIGNED_IN');
        return { data: { session }, error: null };
      },
      signInWithOtp: async (args: unknown) => {
        calls.push({ method: 'signInWithOtp', args });
        return { data: {}, error: null };
      },
      verifyOtp: async (args: unknown) => {
        calls.push({ method: 'verifyOtp', args });
        session = makeSession();
        emit('SIGNED_IN');
        return { data: { session }, error: null };
      },
      signUp: async (args: unknown) => {
        calls.push({ method: 'signUp', args });
        session = makeSession();
        emit('SIGNED_IN');
        return { data: { session }, error: null };
      },
      signOut: async () => {
        calls.push({ method: 'signOut', args: null });
        session = null;
        emit('SIGNED_OUT');
        return { error: null };
      },
      startAutoRefresh: () => undefined,
      stopAutoRefresh: () => undefined,
    },
    social,
    rpc: async (fn: string, args: Record<string, unknown> = {}) => {
      calls.push({ method: 'rpc', args: fn });
      const answer = socialRpc(fn, args);
      if (answer !== undefined) return { data: answer, error: null };
      if (fn === 'export_my_data') {
        return {
          data: {
            format: 'wandering-export',
            version: 1,
            exported_at: '2026-11-05T12:00:00Z',
            settings: tables.user_settings,
            destinations: [],
          },
          error: null,
        };
      }
      if (fn === 'request_account_deletion') {
        tables.account_deletion_requests ??= {
          requested_at: '2026-11-05T12:00:00Z',
          scheduled_for: '2026-11-12T12:00:00Z',
        };
        return { data: tables.account_deletion_requests, error: null };
      }
      if (fn === 'cancel_account_deletion') {
        const had = tables.account_deletion_requests !== null;
        tables.account_deletion_requests = null;
        return { data: had, error: null };
      }
      return { data: [], error: null };
    },
    /** Minimal query builder over one row per table (enough for the screens under test). */
    from: (table: keyof typeof tables) => {
      let patch: Record<string, unknown> | null = null;
      let deleting = false;
      const row = () =>
        table === 'profiles' ? { ...tables.profiles, id: session?.user.id } : tables[table];
      const builder = {
        /** Blocking: hides the person both ways and ends the friendship, as the server's trigger does. */
        insert: async (r: Record<string, unknown>) => {
          calls.push({ method: `insert:${table}`, args: r });
          if ((table as string) === 'blocks') {
            social.blocked.add(String(r.blocked_id));
            social.relation.delete(String(r.blocked_id));
          }
          return { data: null, error: null };
        },
        /** Upsert: the row replaces the table's one row (one per account, as on the server). */
        upsert: async (r: Record<string, unknown>) => {
          calls.push({ method: `upsert:${table}`, args: r });
          (tables as Record<string, unknown>)[table] = r;
          return { data: null, error: null };
        },
        delete: () => {
          deleting = true;
          return builder;
        },
        select: () => builder,
        eq: () => builder,
        is: () => builder,
        order: () => builder,
        /** Awaiting the query itself (no .single()) returns the table as a list. */
        then: (resolve: (v: { data: unknown; error: null }) => unknown) => {
          if (deleting) {
            calls.push({ method: `delete:${table}`, args: null });
            (tables as Record<string, unknown>)[table] = null;
            return Promise.resolve(resolve({ data: null, error: null }));
          }
          // An update awaited without .single(): only a profile photo stamp is accepted.
          if (patch) {
            calls.push({ method: `update:${table}`, args: patch });
            if (table === 'profiles' && Object.keys(patch).every((k) => k === 'avatar_updated_at'))
              Object.assign(tables.profiles, patch);
            return Promise.resolve(resolve({ data: null, error: null }));
          }
          const t = tables[table];
          return Promise.resolve(
            resolve({ data: Array.isArray(t) ? t : t ? [t] : [], error: null }),
          );
        },
        update: (p: Record<string, unknown>) => {
          patch = p;
          return builder;
        },
        single: async () => {
          if (patch) {
            calls.push({ method: `update:${table}`, args: patch });
            if (table !== 'user_settings' || failSettingsWrites)
              return { data: null, error: { code: 'x' } };
            tables.user_settings = { ...tables.user_settings, ...patch };
          }
          return { data: row(), error: null };
        },
        maybeSingle: async () => ({ data: row(), error: null }),
      };
      return builder;
    },
  };
  return client;
}
