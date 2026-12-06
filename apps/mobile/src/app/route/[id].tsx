import { legDistancesM } from '@wandering/geo';
import {
  MAX_WAYPOINTS,
  moveItem,
  ValidationError,
  type Route,
  type RouteInput,
  type RouteWaypoint,
} from '@wandering/local-data';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { Alert, Platform, Pressable, StyleSheet, View } from 'react-native';
import { useData } from '@/data/DataProvider';
import { useLocalQuery } from '@/data/useLocalQuery';
import type { MapPin } from '@/features/destinations/clusters';
import { dayLabel } from '@/features/journal/momentTime';
import type { MapRoute, MapWaypoint } from '@/features/map/routeLines';
import { WanderingMap, type MapFit } from '@/features/map/WanderingMap';
import {
  formatDistance,
  routeBounds,
  routeSummary,
  TRAVEL_MODE_CHOICES,
  waypointName,
} from '@/features/routes/routeCopy';
import { Button } from '@/ui/Button';
import { Card } from '@/ui/Card';
import { IconButton } from '@/ui/IconButton';
import { ArrowDownIcon, ArrowUpIcon, RemoveIcon } from '@/ui/icons';
import { ChoiceGroup } from '@/ui/ChoiceGroup';
import { Screen } from '@/ui/Screen';
import { Skeleton } from '@/ui/Skeleton';
import { ErrorState } from '@/ui/StateViews';
import { StatusMarker } from '@/ui/StatusBadge';
import { Text } from '@/ui/Text';
import { TextField } from '@/ui/TextField';
import { theme } from '@/ui/theme';
import { t } from '@/i18n';

function confirm(title: string, message: string, action: string): Promise<boolean> {
  if (Platform.OS === 'web')
    return Promise.resolve(globalThis.confirm?.(`${title}\n\n${message}`) ?? false);
  return new Promise((resolve) =>
    Alert.alert(title, message, [
      { text: t('Cancel'), style: 'cancel', onPress: () => resolve(false) },
      { text: action, style: 'destructive', onPress: () => resolve(true) },
    ]),
  );
}

/** Route editor (PRODUCT_SPEC R-1, R-2): waypoints on the map, their order, distances and travel mode. */
export default function RouteScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { state, notifyLocalChange } = useData();
  const q = useLocalQuery(
    async (d) => {
      const route = await d.routes.get(String(id));
      const expedition = route?.expeditionId ? await d.expeditions.get(route.expeditionId) : null;
      const followed = (await d.journeys.list()).filter((j) => j.plannedRouteId === String(id));
      return { route, expedition, places: await d.destinations.list(), followed };
    },
    [id],
  );

  const [draft, setDraft] = useState<{ name: string; notes: string } | null>(null);
  const [note, setNote] = useState<{ text: string; tone: 'ok' | 'error' } | null>(null);
  const [adding, setAdding] = useState(false);
  // The line inks in when the route opens, and again on "Draw it again".
  const [inkKey, setInkKey] = useState(`${String(id)}:open`);
  const [fit, setFit] = useState<MapFit | undefined>(undefined);

  const r = q.status === 'ready' ? q.data.route : null;
  const places = useMemo(() => (q.status === 'ready' ? q.data.places : []), [q]);
  const expedition = q.status === 'ready' ? q.data.expedition : null;

  useEffect(() => {
    if (r) setDraft((d) => d ?? { name: r.name, notes: r.notes ?? '' });
  }, [r]);

  // Frame the whole route once, when it first loads.
  const loaded = r !== null;
  useEffect(() => {
    if (!loaded || !r) return;
    const b = routeBounds(r.waypoints);
    if (b) setFit({ key: `${r.id}:open`, bounds: b });
    // Only on first load; later edits keep the view where the person left it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loaded]);

  const byId = useMemo(() => new Map(places.map((p) => [p.id, p])), [places]);
  const nameOf = (w: RouteWaypoint) =>
    waypointName(w, w.destinationId ? byId.get(w.destinationId)?.name : undefined);

  const mapRoutes = useMemo<MapRoute[]>(
    () =>
      r ? [{ id: r.id, points: r.waypoints, travelMode: r.travelMode, emphasis: 'active' }] : [],
    [r],
  );
  const mapWaypoints = useMemo<MapWaypoint[]>(
    () =>
      (r?.waypoints ?? []).map((w, i) => ({
        key: `wp:${i}:${w.lat}:${w.lng}`,
        lat: w.lat,
        lng: w.lng,
        number: i + 1,
        label: waypointName(w, w.destinationId ? byId.get(w.destinationId)?.name : undefined),
      })),
    [r, byId],
  );
  const pins = useMemo<MapPin[]>(
    () =>
      places.map((p) => ({
        kind: 'place',
        id: p.id,
        name: p.name,
        location: p.location,
        status: p.status,
      })),
    [places],
  );

  const close = () => (router.canGoBack() ? router.back() : router.replace('/plan'));

  const change = async (patch: (cur: Route) => Partial<RouteInput>, ok?: string) => {
    if (state.status !== 'ready' || !r) return;
    setNote(null);
    try {
      await state.routes.update(r.id, patch);
      notifyLocalChange();
      if (ok) setNote({ text: ok, tone: 'ok' });
    } catch (e) {
      setNote({
        text:
          e instanceof ValidationError
            ? e.message
            : t('That change could not be saved on this phone.'),
        tone: 'error',
      });
    }
  };

  const addWaypoint = (w: RouteWaypoint) => {
    if (r && r.waypoints.length >= MAX_WAYPOINTS) {
      setNote({
        text: t('A route can have up to {MAX_WAYPOINTS} waypoints.', { MAX_WAYPOINTS }),
        tone: 'error',
      });
      return;
    }
    void change((cur) => ({ waypoints: [...cur.waypoints, w] }));
  };

  const remove = async () => {
    if (state.status !== 'ready' || !r) return;
    const ok = await confirm(
      t('Delete {name}?', { name: r.name }),
      t('The route is removed from every device. Its places stay in your atlas.'),
      t('Delete'),
    );
    if (!ok) return;
    await state.routes.remove(r.id);
    notifyLocalChange();
    close();
  };

  if (q.status === 'loading' || (r && !draft)) {
    return (
      <Screen
        title={t('Route')}
        accessory={<Button label={t('Close')} variant="ghost" onPress={close} />}
      >
        <Card>
          <Skeleton height={240} />
        </Card>
      </Screen>
    );
  }
  if (q.status === 'unavailable' || !r || !draft) {
    return (
      <Screen
        title={t('Route')}
        accessory={<Button label={t('Close')} variant="ghost" onPress={close} />}
      >
        <Card>
          <ErrorState
            title={t('This route isn’t here')}
            message={
              q.status === 'unavailable'
                ? q.message
                : t('It may have been deleted on another device.')
            }
          />
        </Card>
      </Screen>
    );
  }

  const followed = q.status === 'ready' ? q.data.followed : [];
  const legs = legDistancesM(r.waypoints);
  const notYet = places.filter((p) => !r.waypoints.some((w) => w.destinationId === p.id));

  return (
    <Screen
      title={r.name}
      subtitle={[
        routeSummary(r),
        expedition ? t('Part of {title}', { title: expedition.title }) : null,
      ]
        .filter(Boolean)
        .join(' · ')}
      accessory={<Button label={t('Close')} variant="ghost" onPress={close} />}
    >
      <Card tone="parchment">
        <View style={styles.section}>
          <View style={styles.map}>
            <WanderingMap
              experience="atlas"
              accessibilityLabel={t('Map of {name}', { name: r.name })}
              pins={pins}
              onSelectPin={(pin) => {
                if (pin.kind !== 'place') return;
                addWaypoint({
                  lat: pin.location.lat,
                  lng: pin.location.lng,
                  label: pin.name,
                  destinationId: pin.id,
                });
              }}
              onLongPress={(at) => addWaypoint({ lat: at.lat, lng: at.lng })}
              routes={mapRoutes}
              waypoints={mapWaypoints}
              inkKey={inkKey}
              fit={fit}
            />
          </View>
          <Text variant="caption" color={theme.color.textSecondary}>
            {t(
              'Tap one of your places, or long-press anywhere on the map, to add the next waypoint.',
            )}
          </Text>
          <View style={styles.row}>
            <View style={styles.grow}>
              <Button
                label={t('Show the whole route')}
                variant="secondary"
                disabled={r.waypoints.length === 0}
                onPress={() => {
                  const b = routeBounds(r.waypoints);
                  if (b) setFit({ key: `${r.id}:${Date.now()}`, bounds: b });
                }}
              />
            </View>
            <View style={styles.grow}>
              <Button
                label={t('Draw it again')}
                variant="ghost"
                disabled={r.waypoints.length < 2}
                onPress={() => setInkKey(`${r.id}:${Date.now()}`)}
              />
            </View>
          </View>
        </View>
      </Card>

      {note ? (
        <Text
          variant="bodySm"
          color={note.tone === 'ok' ? theme.palette.olive[600] : theme.color.danger}
          accessibilityRole="alert"
        >
          {note.text}
        </Text>
      ) : null}

      <Card>
        <View style={styles.section}>
          <Text variant="h3">{t('Waypoints')}</Text>
          {r.waypoints.length >= 2 ? (
            <Text
              variant="bodySm"
              accessibilityLabel={t('Total distance {distance}', {
                distance: formatDistance(legs.reduce((s, d) => s + d, 0)),
              })}
            >
              {t('{formatDistance} in all, as the crow flies', {
                formatDistance: formatDistance(legs.reduce((s, d) => s + d, 0)),
              })}
            </Text>
          ) : (
            <Text variant="bodySm" color={theme.color.textSecondary}>
              {r.waypoints.length === 0
                ? t('No waypoints yet. A route needs at least two.')
                : t('Add one more waypoint to draw the route.')}
            </Text>
          )}
          {r.waypoints.map((w, i) => {
            const name = nameOf(w);
            const place = w.destinationId ? byId.get(w.destinationId) : undefined;
            return (
              <View key={`${i}:${w.lat}:${w.lng}`} style={styles.gapless}>
                {i > 0 ? (
                  <Text
                    variant="caption"
                    color={theme.color.textSecondary}
                    style={styles.leg}
                    accessibilityLabel={t('{formatDistance} from the waypoint before', {
                      formatDistance: formatDistance(legs[i - 1] ?? 0),
                    })}
                  >
                    ↓ {formatDistance(legs[i - 1] ?? 0)}
                  </Text>
                ) : null}
                <View
                  style={styles.stopBlock}
                  accessibilityLabel={t('Waypoint {number} of {length}: {name}', {
                    number: i + 1,
                    length: r.waypoints.length,
                    name,
                  })}
                >
                  <View style={styles.stop}>
                    <View style={styles.number}>
                      <Text variant="label" color={theme.route.waypointText}>
                        {i + 1}
                      </Text>
                    </View>
                    {place ? <StatusMarker status={place.status} /> : null}
                    <Text variant="body" style={styles.grow} numberOfLines={2}>
                      {name}
                    </Text>
                    <IconButton
                      icon={ArrowUpIcon}
                      label={t('Up')}
                      hint={t('Move {name} earlier', { name })}
                      disabled={i === 0}
                      onPress={() =>
                        void change((cur) => ({ waypoints: moveItem(cur.waypoints, i, i - 1) }))
                      }
                    />
                    <IconButton
                      icon={ArrowDownIcon}
                      label={t('Down')}
                      hint={t('Move {name} later', { name })}
                      disabled={i === r.waypoints.length - 1}
                      onPress={() =>
                        void change((cur) => ({ waypoints: moveItem(cur.waypoints, i, i + 1) }))
                      }
                    />
                    <IconButton
                      icon={RemoveIcon}
                      label={t('Remove')}
                      hint={t('Remove {name} from the route', { name })}
                      tone="danger"
                      onPress={() =>
                        void change((cur) => ({
                          waypoints: cur.waypoints.filter((_, j) => j !== i),
                        }))
                      }
                    />
                  </View>
                </View>
              </View>
            );
          })}
          {adding ? (
            notYet.length === 0 ? (
              <Text variant="bodySm" color={theme.color.textSecondary}>
                {t('Every place in your atlas is already on this route.')}
              </Text>
            ) : (
              notYet.map((p) => (
                <Pressable
                  key={p.id}
                  accessibilityRole="button"
                  accessibilityLabel={t('Add {name}', { name: p.name })}
                  style={styles.pick}
                  onPress={() => {
                    setAdding(false);
                    addWaypoint({
                      lat: p.location.lat,
                      lng: p.location.lng,
                      label: p.name,
                      destinationId: p.id,
                    });
                  }}
                >
                  <StatusMarker status={p.status} />
                  <Text variant="body">{p.name}</Text>
                </Pressable>
              ))
            )
          ) : null}
          <Button
            label={adding ? t('Done adding') : t('Add one of your places')}
            variant="secondary"
            onPress={() => setAdding((a) => !a)}
          />
        </View>
      </Card>

      <Card>
        <View style={styles.section}>
          <Text variant="h3">{t('Journeys along it')}</Text>
          {followed.length === 0 ? (
            <Text variant="bodySm" color={theme.color.textSecondary}>
              {t(
                'Record this route as you travel it, then see how the day compared with the plan.',
              )}
            </Text>
          ) : null}
          {followed.map((j) => (
            <Pressable
              key={j.id}
              accessibilityRole="button"
              accessibilityLabel={`${j.title}, ${dayLabel(j.startedAt)}, ${formatDistance(j.distanceM)}`}
              onPress={() => router.push({ pathname: '/journey/[id]', params: { id: j.id } })}
              style={styles.pick}
            >
              <View style={styles.grow}>
                <Text variant="body">{j.title}</Text>
                <Text variant="caption" color={theme.color.textSecondary}>
                  {dayLabel(j.startedAt)} · {formatDistance(j.distanceM)}
                </Text>
              </View>
            </Pressable>
          ))}
          {r.waypoints.length >= 2 ? (
            <Button
              label={t('Record this route')}
              variant="secondary"
              onPress={() =>
                router.push({
                  pathname: '/journey/new',
                  params: {
                    routeId: r.id,
                    ...(r.expeditionId ? { expeditionId: r.expeditionId } : {}),
                  },
                })
              }
            />
          ) : null}
        </View>
      </Card>

      <Card>
        <View style={styles.section}>
          <ChoiceGroup
            label={t('Travelling')}
            hint={t('Flights and crossings are drawn dashed.')}
            options={TRAVEL_MODE_CHOICES}
            value={r.travelMode}
            onChange={(travelMode) => void change(() => ({ travelMode }))}
          />
        </View>
      </Card>

      <Card>
        <View style={styles.section}>
          <Text variant="h3">{t('Details')}</Text>
          <TextField
            label={t('Name')}
            value={draft.name}
            onChangeText={(v) => setDraft({ ...draft, name: v })}
            maxLength={200}
          />
          <TextField
            label={t('Route notes')}
            value={draft.notes}
            onChangeText={(v) => setDraft({ ...draft, notes: v })}
            multiline
            maxLength={5000}
            hint={t('Tickets, timings, where to stop for lunch.')}
          />
          <Button
            label={t('Save details')}
            onPress={() =>
              void change(() => ({ name: draft.name, notes: draft.notes }), t('Details saved.'))
            }
          />
        </View>
      </Card>

      <Card>
        <View style={styles.section}>
          {expedition ? (
            <Button
              label={t('Open {title}', { title: expedition.title })}
              variant="secondary"
              onPress={() =>
                router.push({ pathname: '/expedition/[id]', params: { id: expedition.id } })
              }
            />
          ) : null}
          <Button label={t('Delete route')} variant="destructive" onPress={() => void remove()} />
        </View>
      </Card>
    </Screen>
  );
}

const styles = StyleSheet.create({
  section: { gap: theme.space.md },
  map: {
    height: 320,
    borderRadius: theme.radius.md,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: theme.hairline,
  },
  row: { flexDirection: 'row', gap: theme.space.md },
  grow: { flex: 1 },
  gapless: { gap: 0 },
  leg: { paddingLeft: 36, paddingVertical: 2 },
  stop: { flexDirection: 'row', alignItems: 'center', gap: theme.space.xs, minHeight: 44 },
  stopBlock: {
    paddingBottom: theme.space.xs,
    borderBottomWidth: 1,
    borderBottomColor: theme.hairline,
  },
  number: {
    minWidth: 26,
    height: 26,
    borderRadius: 13,
    paddingHorizontal: 4,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: theme.route.waypoint,
    borderWidth: 2,
    borderColor: theme.route.ink,
  },
  pick: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: theme.space.sm },
});
