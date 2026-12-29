import type { DestinationStatus } from '@wandering/domain';
import { ValidationError } from '@wandering/local-data';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useData } from '@/data/DataProvider';
import { useSignedIn } from '@/features/auth/AuthProvider';
import { nameAt, placeRefFor } from '@/features/search/searchApi';
import { useIsOffline } from '@/lib/useIsOffline';
import { formatCoordinates, NEW_PLACE_STATUSES } from '@/features/destinations/destinationCopy';
import { addToItinerary } from '@/features/expeditions/itinerary';
import { Button } from '@/ui/Button';
import { Card } from '@/ui/Card';
import { ChoiceGroup } from '@/ui/ChoiceGroup';
import { Screen } from '@/ui/Screen';
import { ErrorState } from '@/ui/StateViews';
import { Text } from '@/ui/Text';
import { TextField } from '@/ui/TextField';
import { theme } from '@/ui/theme';
import { t } from '@/i18n';

function parseCoordinate(v: string | string[] | undefined, limit: number): number | null {
  const n = typeof v === 'string' ? Number(v) : NaN;
  return Number.isFinite(n) && Math.abs(n) <= limit ? n : null;
}

type PlaceRef = Record<string, string | null>;

/** Accepts only the small, known shape of a search reference from the URL. */
function parsePlaceRef(v: string | string[] | undefined): PlaceRef | null {
  if (typeof v !== 'string' || v.length > 500) return null;
  try {
    const o = JSON.parse(v) as unknown;
    if (typeof o !== 'object' || o === null) return null;
    const out: PlaceRef = {};
    for (const k of ['provider', 'ref', 'country', 'kind'] as const) {
      const x = (o as Record<string, unknown>)[k];
      out[k] = typeof x === 'string' ? x.slice(0, 100) : null;
    }
    return out.provider && out.ref ? out : null;
  } catch {
    return null;
  }
}

/** Add a place at a point chosen on the map or found by search. Saved on this phone first, then synced. */
export default function NewPlaceScreen() {
  const params = useLocalSearchParams<{
    lat?: string;
    lng?: string;
    name?: string;
    ref?: string;
    /** Added as a stop of this expedition once saved (from its map, ADR 0019). */
    expedition?: string;
    /** A starting intention, e.g. from a Celestial Atlas reading. */
    intention?: string;
    /** Comma-separated tags to save with the place (e.g. "celestial"). */
    tags?: string;
  }>();
  const startTags = typeof params.tags === 'string' ? params.tags.split(',').filter(Boolean) : [];
  const expeditionId = typeof params.expedition === 'string' ? params.expedition : null;
  const lat = parseCoordinate(params.lat, 90);
  const lng = parseCoordinate(params.lng, 180);
  const router = useRouter();
  const { state, notifyLocalChange } = useData();

  const { client } = useSignedIn();
  const offline = useIsOffline();
  const [name, setName] = useState(
    typeof params.name === 'string' ? params.name.slice(0, 200) : '',
  );
  const [placeRef, setPlaceRef] = useState<PlaceRef | null>(() => parsePlaceRef(params.ref));
  const [suggested, setSuggested] = useState(false);
  const typedName = useRef(name);
  useEffect(() => {
    typedName.current = name;
  }, [name]);
  const [status, setStatus] = useState<DestinationStatus>(expeditionId ? 'planned' : 'wishlist');
  const [intention, setIntention] = useState(
    typeof params.intention === 'string' ? params.intention.slice(0, 280) : '',
  );
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // For a point chosen on the map, suggest the name of what is there (when online).
  const fromSearch = Boolean(params.name);
  useEffect(() => {
    if (fromSearch || offline || lat === null || lng === null) return;
    let cancelled = false;
    nameAt(client, { lat, lng })
      .then((r) => {
        // Never overwrite what someone has typed.
        if (cancelled || !r || typedName.current.trim()) return;
        setName(r.name);
        setSuggested(true);
        setPlaceRef(placeRefFor(r));
      })
      .catch(() => undefined); // a name suggestion is optional
    return () => {
      cancelled = true;
    };
  }, [client, fromSearch, offline, lat, lng]);

  const close = () => (router.canGoBack() ? router.back() : router.replace('/atlas'));

  const save = async () => {
    if (state.status !== 'ready' || lat === null || lng === null) return;
    if (!name.trim()) {
      setError(t('Give the place a name.'));
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const place = await state.destinations.create({
        name: name.trim(),
        location: { lat, lng },
        status,
        intention: intention.trim() || null,
        placeRef,
        tags: startTags,
      });
      const x = expeditionId ? await state.expeditions.get(expeditionId) : null;
      if (x) await addToItinerary(state, x, place);
      notifyLocalChange();
      close();
    } catch (e) {
      setError(
        e instanceof ValidationError ? e.message : t('The place could not be saved on this phone.'),
      );
      setBusy(false);
    }
  };

  return (
    <Screen
      title={t('New place')}
      subtitle={lat !== null && lng !== null ? formatCoordinates(lat, lng) : undefined}
      accessory={<Button label={t('Cancel')} variant="ghost" onPress={close} />}
    >
      {lat === null || lng === null ? (
        <Card>
          <ErrorState
            title={t('No location chosen')}
            message={t(
              'Long-press the map, or use “Add a place” on the Atlas, to choose where it is.',
            )}
          />
        </Card>
      ) : state.status !== 'ready' ? (
        <Card>
          <Text variant="body" color={theme.color.textSecondary}>
            {state.status === 'unavailable' || state.status === 'error'
              ? state.message
              : t('Opening your saved data…')}
          </Text>
        </Card>
      ) : (
        <Card tone="parchment">
          <View style={styles.form}>
            <TextField
              label={t('Name')}
              value={name}
              onChangeText={(v) => {
                setName(v);
                if (suggested) {
                  setSuggested(false);
                  setPlaceRef(null);
                }
              }}
              placeholder={t('e.g. Lisbon, or the café on the corner')}
              maxLength={200}
              error={error ?? undefined}
              hint={suggested ? t('Suggested from the map. You can change it.') : undefined}
              autoFocus
            />
            <ChoiceGroup
              label={t('Status')}
              value={status}
              options={NEW_PLACE_STATUSES}
              onChange={setStatus}
            />
            <TextField
              label={t('Why this place? (optional)')}
              value={intention}
              onChangeText={setIntention}
              multiline
              maxLength={2000}
              hint={t('Your intention, in a sentence. Only you can see it.')}
            />
            <Button label={t('Save place')} onPress={() => void save()} loading={busy} />
            <Text variant="caption" color={theme.color.textSecondary}>
              {t(
                'Private to you. Saved on this phone straight away, and synced when you’re online.',
              )}
            </Text>
          </View>
        </Card>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({ form: { gap: theme.space.lg } });
