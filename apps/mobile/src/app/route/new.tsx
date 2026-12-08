import { ValidationError, type RouteWaypoint, type TravelMode } from '@wandering/local-data';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { Platform, Pressable, StyleSheet, View } from 'react-native';
import { useData } from '@/data/DataProvider';
import { useLocalQuery } from '@/data/useLocalQuery';
import { useSignedIn } from '@/features/auth/AuthProvider';
import { pickTicket } from '@/features/expeditions/ticketFiles';
import { readPdfTicket } from '@/features/expeditions/ticketReader';
import { removeLocalFile } from '@/features/photos/storageFiles';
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
  const { client } = useSignedIn();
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
  /** Airports read from a ticket, in flying order (ADR 0023). They replace the itinerary. */
  const [fromTicket, setFromTicket] = useState<RouteWaypoint[] | null>(null);
  const [reading, setReading] = useState(false);
  const [ticketNote, setTicketNote] = useState<string | null>(null);

  const expedition = q.status === 'ready' ? q.data.expedition : null;
  const stops = q.status === 'ready' ? q.data.stops : [];
  const canUseItinerary = stops.length >= 2;

  const close = () => (router.canGoBack() ? router.back() : router.replace('/plan'));

  const create = async () => {
    if (state.status !== 'ready') return;
    setBusy(true);
    setError(null);
    try {
      const waypoints: RouteWaypoint[] = fromTicket
        ? fromTicket
        : canUseItinerary && fromItinerary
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

  /** Reads a PDF ticket and plans the route through its airports. The PDF isn't kept. */
  const readTicketFile = async () => {
    setTicketNote(null);
    setReading(true);
    let uri: string | null = null;
    try {
      const picked = await pickTicket('files');
      if (picked.ok === 'cancelled') return;
      if (picked.ok === false) return setTicketNote(picked.message);
      uri = picked.ticket.localUri;
      if (picked.ticket.mimeType !== 'application/pdf')
        return setTicketNote(t('Only PDF tickets can be read.'));
      const ticket = await readPdfTicket(client, uri);
      const stops: RouteWaypoint[] = [];
      for (const f of ticket.flights)
        for (const a of [f.from, f.to])
          if (stops.at(-1)?.label !== `${a.town} (${a.code})`)
            stops.push({ lat: a.lat, lng: a.lng, label: `${a.town} (${a.code})` });
      if (stops.length < 2)
        return setTicketNote(
          t('No flights were found in this PDF. Add waypoints on the next screen.'),
        );
      setFromTicket(stops);
      setMode('flight');
      const first = ticket.flights[0];
      const last = ticket.flights.at(-1);
      if (!name.trim() && first && last) setName(`${first.from.town} → ${last.to.town}`);
    } catch (e) {
      setTicketNote(
        e instanceof Error && e.message ? e.message : t('The ticket couldn’t be read.'),
      );
    } finally {
      if (uri) removeLocalFile(uri);
      setReading(false);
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
          {Platform.OS !== 'web' ? (
            <View style={styles.ticket}>
              <Button
                label={fromTicket ? t('Read a different ticket') : t('Plan it from a PDF ticket')}
                variant="secondary"
                loading={reading}
                onPress={() => void readTicketFile()}
                accessibilityHint={t(
                  'Reads the flights on an e-ticket and plans the route through their airports',
                )}
              />
              {fromTicket ? (
                <Text variant="caption" color={theme.color.textSecondary}>
                  {t('From the ticket: {stops}', {
                    stops: fromTicket.map((w) => w.label).join(' → '),
                  })}
                </Text>
              ) : null}
              {ticketNote ? (
                <Text variant="caption" color={theme.color.danger} accessibilityRole="alert">
                  {ticketNote}
                </Text>
              ) : null}
            </View>
          ) : null}
          {fromTicket ? null : canUseItinerary ? (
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
  ticket: { gap: theme.space.xs },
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
