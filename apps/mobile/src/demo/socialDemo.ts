/**
 * Social Wandering for the web demo: two made-up friends of the made-up traveller Rowan Avery, with
 * made-up positions, Stories and activity. Everything lives in the visitor's browser; nothing is
 * sent anywhere, and no real person is shown. Times are relative to now, so the demo always looks
 * current.
 */
const MIRA = '00000000-0000-4000-8000-00000000f001';
const TOMAS = '00000000-0000-4000-8000-00000000f002';

const ago = (minutes: number) => new Date(Date.now() - minutes * 60_000).toISOString();
const ahead = (minutes: number) => new Date(Date.now() + minutes * 60_000).toISOString();

const people = {
  [MIRA]: { id: MIRA, handle: 'mira_maps', display_name: 'Mira Okonkwo', avatar_updated_at: null },
  [TOMAS]: {
    id: TOMAS,
    handle: 'tomas_rides',
    display_name: 'Tomás Reyes',
    avatar_updated_at: null,
  },
};

export function demoSocial(fn: string, args: Record<string, unknown>): { data: unknown } | null {
  switch (fn) {
    case 'my_friends':
      return {
        data: {
          friends: Object.values(people).map((p) => ({
            ...p,
            relation: 'friends',
            since: ago(60 * 24 * 90),
          })),
          incoming: [],
          outgoing: [],
        },
      };
    case 'person': {
      const p = people[String(args.other) as keyof typeof people];
      return { data: p ? { ...p, relation: 'friends' } : null };
    }
    case 'get_friend_locations':
      // Two friends out in Lisbon: one live by the castle, one seen a few minutes ago in Campo de Ourique, roughly.
      return {
        data: [
          {
            friend_id: MIRA,
            ...people[MIRA],
            lat: 38.7139,
            lng: -9.1334,
            accuracy_m: 12,
            recorded_at: ago(1),
            precision: 'precise',
            expires_at: ahead(45),
            status_text: 'Up at the castle till 5',
          },
          {
            friend_id: TOMAS,
            ...people[TOMAS],
            lat: 38.72,
            lng: -9.16,
            accuracy_m: 1000,
            recorded_at: ago(7),
            precision: 'approximate',
            expires_at: null,
          },
        ],
      };
    case 'story_feed':
      return {
        data: [
          {
            id: 'demo-story-1',
            mine: false,
            author: people[MIRA],
            body: 'Found the best pastéis de nata in Belém. Coffee at the miradouro at 5?',
            place_label: 'Belém, Lisbon',
            photo_path: null,
            created_at: ago(90),
            expires_at: ahead(60 * 22.5),
            my_reaction: null,
            reactions: null,
            replies: null,
          },
          {
            id: 'demo-story-2',
            mine: false,
            author: people[TOMAS],
            body: 'Cycled the coast road to Cascais. 32 km of sea air.',
            place_label: 'Cascais',
            photo_path: null,
            created_at: ago(60 * 5),
            expires_at: ahead(60 * 67),
            my_reaction: '🙌',
            reactions: null,
            replies: null,
          },
        ],
      };
    case 'story_activity':
      return { data: { reactions: [], replies: [] } };
    case 'react_to_story':
      return { data: null };
    case 'unread_notifications':
      return { data: 1 };
    case 'my_notifications':
      return {
        data: [
          {
            id: 'demo-n1',
            type: 'friend_accepted',
            subject_type: 'user',
            subject_id: MIRA,
            payload: {},
            read: false,
            created_at: ago(30),
            actor: people[MIRA],
          },
        ],
      };
    case 'mark_notifications_read':
      return { data: null };
    case 'my_sharing':
      return { data: null };
    case 'ask_to_meet':
    case 'answer_meet':
      return { data: null }; // made-up friends: nothing is sent anywhere
    case 'nearby_friends':
      return { data: [] };
    case 'my_groups':
      return { data: [] };
    default:
      return null;
  }
}
