import type { DestinationStatus } from '@wandering/domain';
import { ValidationError } from '@wandering/local-data';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useData } from '@/data/DataProvider';
import { formatCoordinates, NEW_PLACE_STATUSES } from '@/features/destinations/destinationCopy';
import { Button } from '@/ui/Button';
import { Card } from '@/ui/Card';
import { ChoiceGroup } from '@/ui/ChoiceGroup';
import { Screen } from '@/ui/Screen';
import { ErrorState } from '@/ui/StateViews';
import { Text } from '@/ui/Text';
import { TextField } from '@/ui/TextField';
import { theme } from '@/ui/theme';

function parseCoordinate(v: string | string[] | undefined, limit: number): number | null {
  const n = typeof v === 'string' ? Number(v) : NaN;
  return Number.isFinite(n) && Math.abs(n) <= limit ? n : null;
}

/** Add a place at a point chosen on the map. Saved on this phone first, then synced. */
export default function NewPlaceScreen() {
  const params = useLocalSearchParams<{ lat?: string; lng?: string }>();
  const lat = parseCoordinate(params.lat, 90);
  const lng = parseCoordinate(params.lng, 180);
  const router = useRouter();
  const { state, notifyLocalChange } = useData();

  const [name, setName] = useState('');
  const [status, setStatus] = useState<DestinationStatus>('wishlist');
  const [intention, setIntention] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const close = () => (router.canGoBack() ? router.back() : router.replace('/atlas'));

  const save = async () => {
    if (state.status !== 'ready' || lat === null || lng === null) return;
    if (!name.trim()) {
      setError('Give the place a name.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await state.destinations.create({
        name: name.trim(),
        location: { lat, lng },
        status,
        intention: intention.trim() || null,
      });
      notifyLocalChange();
      close();
    } catch (e) {
      setError(
        e instanceof ValidationError ? e.message : 'The place could not be saved on this phone.',
      );
      setBusy(false);
    }
  };

  return (
    <Screen
      title="New place"
      subtitle={lat !== null && lng !== null ? formatCoordinates(lat, lng) : undefined}
      accessory={<Button label="Cancel" variant="ghost" onPress={close} />}
    >
      {lat === null || lng === null ? (
        <Card>
          <ErrorState
            title="No location chosen"
            message="Long-press the map, or use “Add a place” on the Atlas, to choose where it is."
          />
        </Card>
      ) : state.status !== 'ready' ? (
        <Card>
          <Text variant="body" color={theme.color.textSecondary}>
            {state.status === 'unavailable' || state.status === 'error'
              ? state.message
              : 'Opening your saved data…'}
          </Text>
        </Card>
      ) : (
        <Card tone="parchment">
          <View style={styles.form}>
            <TextField
              label="Name"
              value={name}
              onChangeText={setName}
              placeholder="e.g. Lisbon, or the café on the corner"
              maxLength={200}
              error={error ?? undefined}
              autoFocus
            />
            <ChoiceGroup
              label="Status"
              value={status}
              options={NEW_PLACE_STATUSES}
              onChange={setStatus}
            />
            <TextField
              label="Why this place? (optional)"
              value={intention}
              onChangeText={setIntention}
              multiline
              maxLength={2000}
              hint="Your intention, in a sentence. Only you can see it."
            />
            <Button label="Save place" onPress={() => void save()} loading={busy} />
            <Text variant="caption" color={theme.color.textSecondary}>
              Private to you. Saved on this phone straight away, and synced when you’re online.
            </Text>
          </View>
        </Card>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({ form: { gap: theme.space.lg } });
