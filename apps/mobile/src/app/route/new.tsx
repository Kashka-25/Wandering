import { ValidationError, type RouteWaypoint, type TravelMode } from '@wandering/local-data';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useData } from '@/data/DataProvider';
import { useLocalQuery } from '@/data/useLocalQuery';
import { TRAVEL_MODE_CHOICES } from '@/features/routes/routeCopy';
import { Button } from '@/ui/Button';
import { Card } from '@/ui/Card';
import { ChoiceGroup } from '@/ui/ChoiceGroup';
import { Screen } from '@/ui/Screen';
import { Text } from '@/ui/Text';
import { TextField } from '@/ui/TextField';
import { theme } from '@/ui/theme';
import { t } from '@/i18n';

/**
 * Start a planned route (PRODUCT_SPEC R-1). From an expedition, it can begin with the
 * itinerary's places in order; waypoints are added and arranged on the next screen.
 */
export default function NewRouteScreen() {
  const router = useRouter();
  const { expeditionId } = useLocalSearchParams<{ expeditionId?: string }>();
  const { state, notifyLocalChange } = useData();
  const q = useLocalQuery(
    async (d) => {
      const x = expeditionId ? await d.expeditions.get(String(expeditionId)) : null;
      const places = await d.destinations.list();
      const byId = new Map(places.map((p) => [p.id, p]));
      // Itinerary places that still exist, in order.
      const stops = (x?.itinerary ?? []).flatMap((s) => {
        const p = byId.get(s.destinationId);
        return p ? [p] : [];
      });
      return { expedition: x, stops };
    },
    [expeditionId],
  );

  const [name, setName] = useState('');
  const [mode, setMode] = useState<TravelMode>('walk');
  const [fromItinerary, setFromItinerary] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const expedition = q.status === 'ready' ? q.data.expedition : null;
  const stops = q.status === 'ready' ? q.data.stops : [];
  const canUseItinerary = stops.length >= 2;

  const close = () => (router.canGoBack() ? router.back() : router.replace('/plan'));

  const create = async () => {
    if (state.status !== 'ready') return;
    setBusy(true);
    setError(null);
    try {
      const waypoints: RouteWaypoint[] =
        canUseItinerary && fromItinerary
          ? stops.map((p) => ({
              lat: p.location.lat,
              lng: p.location.lng,
              label: p.name,
              destinationId: p.id,
            }))
          : [];
      const r = await state.routes.create({
        name: name.trim() || (expedition ? `${expedition.title} route` : ''),
        travelMode: mode,
        expeditionId: expedition?.id ?? null,
        waypoints,
      });
      notifyLocalChange();
      router.replace({ pathname: '/route/[id]', params: { id: r.id } });
    } catch (e) {
      setError(
        e instanceof ValidationError ? e.message : t('The route could not be saved on this phone.'),
      );
      setBusy(false);
    }
  };

  return (
    <Screen
      title={t('New route')}
      subtitle={expedition ? t('For {title}', { title: expedition.title }) : undefined}
      accessory={<Button label={t('Cancel')} variant="ghost" onPress={close} />}
    >
      <Card tone="parchment">
        <View style={styles.section}>
          <TextField
            label={t('Name')}
            value={name}
            onChangeText={setName}
            maxLength={200}
            placeholder={
              expedition
                ? t('{title} route', { title: expedition.title })
                : t('e.g. Down the coast')
            }
            error={error ?? undefined}
          />
          <ChoiceGroup
            label={t('Travelling')}
            hint={t('Distances are measured as the crow flies, whichever way you travel.')}
            options={TRAVEL_MODE_CHOICES}
            value={mode}
            onChange={setMode}
          />
          {canUseItinerary ? (
            <Pressable
              accessibilityRole="checkbox"
              accessibilityState={{ checked: fromItinerary }}
              accessibilityLabel={t('Start with the itinerary’s {length} places', {
                length: stops.length,
              })}
              onPress={() => setFromItinerary((v) => !v)}
              style={[styles.option, fromItinerary && styles.selected]}
            >
              <View style={[styles.box, fromItinerary && styles.boxOn]}>
                {fromItinerary ? (
                  <Text variant="label" color={theme.palette.parchment[50]}>
                    ✓
                  </Text>
                ) : null}
              </View>
              <View style={styles.grow}>
                <Text variant="body">
                  {t('Start with the itinerary’s {length} places', { length: stops.length })}
                </Text>
                <Text variant="caption" color={theme.color.textSecondary}>
                  {stops.map((p) => p.name).join(' → ')}
                </Text>
              </View>
            </Pressable>
          ) : (
            <Text variant="bodySm" color={theme.color.textSecondary}>
              {t('Next, add waypoints: your places, or any spot you long-press on the map.')}
            </Text>
          )}
          <Button label={t('Create route')} onPress={() => void create()} loading={busy} />
        </View>
      </Card>
    </Screen>
  );
}

const styles = StyleSheet.create({
  section: { gap: theme.space.md },
  grow: { flex: 1, gap: 2 },
  option: {
    minHeight: 56,
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.space.sm,
    padding: theme.space.md,
    borderRadius: theme.radius.md,
    borderWidth: 1,
    borderColor: theme.hairline,
  },
  selected: { borderColor: theme.color.brand, borderWidth: 2 },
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
});
