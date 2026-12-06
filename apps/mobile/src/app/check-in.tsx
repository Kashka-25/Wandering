import { canTransition } from '@wandering/domain';
import { ValidationError, type Destination } from '@wandering/local-data';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useData } from '@/data/DataProvider';
import { useSignedIn } from '@/features/auth/AuthProvider';
import { formatCoordinates } from '@/features/destinations/destinationCopy';
import { useDestinations } from '@/features/destinations/useDestinations';
import { formatDistance, placesNear } from '@/features/journal/checkIn';
import { nameAt, placeRefFor } from '@/features/search/searchApi';
import { currentLocation } from '@/lib/currentLocation';
import { useIsOffline } from '@/lib/useIsOffline';
import { Button } from '@/ui/Button';
import { Card } from '@/ui/Card';
import { Screen } from '@/ui/Screen';
import { StatusMarker } from '@/ui/StatusBadge';
import { Text } from '@/ui/Text';
import { TextField } from '@/ui/TextField';
import { theme } from '@/ui/theme';
import { t } from '@/i18n';

type Here = { lat: number; lng: number; accuracyM: number | null };
type Target = { kind: 'place'; place: Destination } | { kind: 'new' };

/**
 * "Check in here": records that you are at a place, once, with your permission.
 * Nothing is tracked, and nothing is shared. A check-in adds a visit (revisits keep the old ones),
 * marks the place visited, and can save a short private Moment.
 */
export default function CheckInScreen() {
  const params = useLocalSearchParams<{ destinationId?: string }>();
  const router = useRouter();
  const { client } = useSignedIn();
  const offline = useIsOffline();
  const { state, notifyLocalChange } = useData();
  const places = useDestinations();

  const [here, setHere] = useState<Here | null>(null);
  const [locating, setLocating] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [target, setTarget] = useState<Target | null>(null);
  const [newName, setNewName] = useState('');
  const [suggestedRef, setSuggestedRef] = useState<Record<string, string | null> | null>(null);
  const [note, setNote] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const close = () => (router.canGoBack() ? router.back() : router.replace('/journal'));
  const list = places.status === 'ready' ? places.destinations : [];
  const near = here ? placesNear(list, here) : [];

  // Checking in from a place's card: that place is already chosen.
  useEffect(() => {
    if (!params.destinationId || target || places.status !== 'ready') return;
    const p = places.destinations.find((d) => d.id === params.destinationId);
    if (p) setTarget({ kind: 'place', place: p });
  }, [params.destinationId, places, target]);

  const locate = async () => {
    setLocating(true);
    setProblem(null);
    const r = await currentLocation();
    setLocating(false);
    if (!r.ok) {
      setProblem(r.message);
      return;
    }
    setHere({ lat: r.lat, lng: r.lng, accuracyM: r.accuracyM });
    if (!target) {
      const nearest = placesNear(list, r)[0];
      setTarget(nearest ? { kind: 'place', place: nearest.place } : { kind: 'new' });
    }
    // Suggest a name for a new place here (sends only this point to Wandering's search proxy).
    if (!offline) {
      nameAt(client, r)
        .then((found) => {
          if (!found) return;
          setNewName((n) => n || found.name);
          setSuggestedRef(placeRefFor(found));
        })
        .catch(() => undefined);
    }
  };

  const checkIn = async () => {
    if (state.status !== 'ready' || !target) return;
    setBusy(true);
    setError(null);
    try {
      let place: Destination;
      if (target.kind === 'new') {
        if (!here) throw new ValidationError(t('Find your position first.'));
        if (!newName.trim()) throw new ValidationError(t('Give this place a name.'));
        place = await state.destinations.create({
          name: newName.trim(),
          location: { lat: here.lat, lng: here.lng },
          status: 'visited',
          placeRef: suggestedRef,
        });
      } else {
        place = target.place;
        if (place.status !== 'visited' && canTransition(place.status, 'visited')) {
          place = await state.destinations.setStatus(place.id, 'visited');
        }
      }
      await state.visits.create({ destinationId: place.id, notes: note.trim() || null });
      if (note.trim()) {
        await state.moments.create({
          title: t('At {name}', { name: place.name }),
          body: note.trim(),
          destinationId: place.id,
          location: here ? { lat: here.lat, lng: here.lng } : place.location,
          placeName: place.name,
        });
      }
      notifyLocalChange();
      router.replace({ pathname: '/place/[id]', params: { id: place.id } });
    } catch (e) {
      setError(
        e instanceof ValidationError
          ? e.message
          : t('The check-in could not be saved on this phone.'),
      );
      setBusy(false);
    }
  };

  if (places.status === 'unavailable') {
    return (
      <Screen
        title={t('Check in')}
        accessory={<Button label={t('Close')} variant="ghost" onPress={close} />}
      >
        <Card>
          <Text variant="body" color={theme.color.textSecondary}>
            {places.message}
          </Text>
        </Card>
      </Screen>
    );
  }

  return (
    <Screen
      title={t('Check in')}
      subtitle={t('Mark that you’re here. Only you will see it.')}
      accessory={<Button label={t('Close')} variant="ghost" onPress={close} />}
    >
      <Card tone="parchment">
        <View style={styles.section}>
          {here ? (
            <Text variant="bodySm" color={theme.color.textSecondary}>
              {here.accuracyM
                ? t('You’re at {coordinates} (within about {distance}).', {
                    coordinates: formatCoordinates(here.lat, here.lng),
                    distance: formatDistance(here.accuracyM),
                  })
                : t('You’re at {coordinates}.', {
                    coordinates: formatCoordinates(here.lat, here.lng),
                  })}
            </Text>
          ) : (
            <Text variant="bodySm" color={theme.color.textSecondary}>
              {t('Wandering asks for your position once, now. It isn’t tracked and isn’t shared.')}
            </Text>
          )}
          <Button
            label={here ? t('Find me again') : t('Use my location')}
            variant={here ? 'secondary' : 'primary'}
            onPress={() => void locate()}
            loading={locating}
          />
          {problem ? (
            <Text variant="bodySm" color={theme.color.danger} accessibilityRole="alert">
              {problem}
            </Text>
          ) : null}
        </View>
      </Card>

      {here || target ? (
        <Card>
          <View
            style={styles.section}
            accessibilityRole="radiogroup"
            accessibilityLabel={t('Where are you?')}
          >
            <Text variant="h3">{t('Where are you?')}</Text>
            {(target?.kind === 'place' && !near.some((n) => n.place.id === target.place.id)
              ? [{ place: target.place, distanceM: NaN }, ...near]
              : near
            ).map(({ place, distanceM }) => {
              const selected = target?.kind === 'place' && target.place.id === place.id;
              return (
                <Pressable
                  key={place.id}
                  accessibilityRole="radio"
                  accessibilityState={{ checked: selected }}
                  accessibilityLabel={`${place.name}${Number.isNaN(distanceM) ? '' : `, ${formatDistance(distanceM)} away`}`}
                  onPress={() => setTarget({ kind: 'place', place })}
                  style={[styles.option, selected && styles.selected]}
                >
                  <StatusMarker status={place.status} />
                  <Text variant={selected ? 'label' : 'body'} style={styles.grow}>
                    {place.name}
                  </Text>
                  {Number.isNaN(distanceM) ? null : (
                    <Text variant="caption" color={theme.color.textSecondary}>
                      {formatDistance(distanceM)}
                    </Text>
                  )}
                </Pressable>
              );
            })}
            {here ? (
              <Pressable
                accessibilityRole="radio"
                accessibilityState={{ checked: target?.kind === 'new' }}
                accessibilityLabel={t('A new place here')}
                onPress={() => setTarget({ kind: 'new' })}
                style={[styles.option, target?.kind === 'new' && styles.selected]}
              >
                <Text variant={target?.kind === 'new' ? 'label' : 'body'}>
                  {t('A new place here')}
                </Text>
              </Pressable>
            ) : null}
            {target?.kind === 'new' ? (
              <TextField
                label={t('Name of this place')}
                value={newName}
                onChangeText={(v) => {
                  setNewName(v);
                  setSuggestedRef(null);
                }}
                maxLength={200}
              />
            ) : null}
            <TextField
              label={t('A note (optional)')}
              value={note}
              onChangeText={setNote}
              multiline
              maxLength={5000}
              hint={t('Saved as a private Moment too.')}
            />
            {error ? (
              <Text variant="bodySm" color={theme.color.danger} accessibilityRole="alert">
                {error}
              </Text>
            ) : null}
            <Button
              label={t('Check in')}
              onPress={() => void checkIn()}
              loading={busy}
              disabled={!target}
            />
          </View>
        </Card>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  section: { gap: theme.space.md },
  option: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.space.sm,
    paddingHorizontal: theme.space.md,
    borderRadius: theme.radius.md,
    borderWidth: 1,
    borderColor: theme.hairline,
  },
  selected: { borderColor: theme.color.brand, borderWidth: 2 },
  grow: { flex: 1 },
});
