import { ValidationError, type TravelMode } from '@wandering/local-data';
import { Redirect, useRouter } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useLocalQuery } from '@/data/useLocalQuery';
import { defaultJourneyTitle } from '@/features/journeys/journeyCopy';
import { useJourneyRecorder } from '@/features/journeys/JourneyRecorder';
import { routeSummary, TRAVEL_MODE_CHOICES } from '@/features/routes/routeCopy';
import { Button } from '@/ui/Button';
import { Card } from '@/ui/Card';
import { ChoiceGroup } from '@/ui/ChoiceGroup';
import { Screen } from '@/ui/Screen';
import { Text } from '@/ui/Text';
import { TextField } from '@/ui/TextField';
import { theme } from '@/ui/theme';

/** Start recording a journey (PRODUCT_SPEC J-1). Location is asked for only now, on this tap. */
export default function NewJourneyScreen() {
  const router = useRouter();
  const recorder = useJourneyRecorder();
  const routes = useLocalQuery((d) => d.routes.list(), []);
  const [mode, setMode] = useState<TravelMode>('walk');
  const [title, setTitle] = useState('');
  const [routeId, setRouteId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // Only one journey at a time: go to the one being recorded.
  if (recorder.active)
    return <Redirect href={{ pathname: '/journey/[id]', params: { id: recorder.active.id } }} />;

  const close = () => (router.canGoBack() ? router.back() : router.replace('/atlas'));
  const suggested = defaultJourneyTitle(new Date(), mode);
  const planned = routes.status === 'ready' ? routes.data : [];

  const start = async () => {
    setBusy(true);
    setError(null);
    try {
      const r = await recorder.start({
        title: title.trim() || suggested,
        travelMode: mode,
        plannedRouteId: routeId,
      });
      if (!r.ok) {
        setError(r.message);
        setBusy(false);
        return;
      }
      router.replace({ pathname: '/journey/[id]', params: { id: r.journey.id } });
    } catch (e) {
      setError(e instanceof ValidationError ? e.message : 'The journey could not be started.');
      setBusy(false);
    }
  };

  return (
    <Screen
      title="Start a journey"
      accessory={<Button label="Cancel" variant="ghost" onPress={close} />}
    >
      <Card tone="parchment">
        <View style={styles.section}>
          <TextField
            label="Name"
            value={title}
            onChangeText={setTitle}
            maxLength={200}
            placeholder={suggested}
            hint="Leave it blank to use the suggestion. You can rename it later."
            error={error ?? undefined}
          />
          <ChoiceGroup
            label="Travelling"
            options={TRAVEL_MODE_CHOICES}
            value={mode}
            onChange={setMode}
          />
          {planned.length ? (
            <View style={styles.section}>
              <Text variant="label">Following a route (optional)</Text>
              {planned.map((r) => (
                <Pressable
                  key={r.id}
                  accessibilityRole="radio"
                  accessibilityState={{ checked: routeId === r.id }}
                  accessibilityLabel={`${r.name}, ${routeSummary(r)}`}
                  onPress={() => setRouteId(routeId === r.id ? null : r.id)}
                  style={[styles.option, routeId === r.id && styles.selected]}
                >
                  <Text variant="body">{r.name}</Text>
                  <Text variant="caption" color={theme.color.textSecondary}>
                    {routeSummary(r)}
                  </Text>
                </Pressable>
              ))}
            </View>
          ) : null}
          <Button label="Start recording" onPress={() => void start()} loading={busy} />
        </View>
      </Card>
      <Card>
        <View style={styles.section}>
          <Text variant="h3">What’s recorded</Text>
          <Text variant="bodySm">
            Your path, distance and time, kept privately on this phone while you go. When you
            finish, the journey is saved to your atlas. Nothing is shared with anyone.
          </Text>
          <Text variant="bodySm" color={theme.color.textSecondary}>
            For now, recording works while Wandering is open. Recording with the screen off comes
            next, with a notification while it runs.
          </Text>
        </View>
      </Card>
    </Screen>
  );
}

const styles = StyleSheet.create({
  section: { gap: theme.space.md },
  option: {
    minHeight: 56,
    justifyContent: 'center',
    gap: 2,
    padding: theme.space.md,
    borderRadius: theme.radius.md,
    borderWidth: 1,
    borderColor: theme.hairline,
  },
  selected: { borderColor: theme.color.brand, borderWidth: 2 },
});
