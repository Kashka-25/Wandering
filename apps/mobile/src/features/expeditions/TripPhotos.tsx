import type { Destination, Expedition, Moment, Photo } from '@wandering/local-data';
import { useRouter } from 'expo-router';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useLocalQuery } from '@/data/useLocalQuery';
import { shortDayLabel } from '@/features/journal/momentTime';
import { SavedPhotoThumb } from '@/features/photos/PhotoThumb';
import { Button } from '@/ui/Button';
import { Card } from '@/ui/Card';
import { Text } from '@/ui/Text';
import { theme } from '@/ui/theme';
import { t } from '@/i18n';

const DAY_MS = 86_400_000;

/**
 * The Moments that belong to a trip: written at one of its stops, and (when the trip has dates)
 * within them, give or take a day for travel.
 */
export function tripMoments(
  expedition: Pick<Expedition, 'itinerary' | 'startDate' | 'endDate'>,
  moments: readonly Moment[],
): Moment[] {
  const stops = new Set(expedition.itinerary.map((s) => s.destinationId));
  const from = expedition.startDate ? Date.parse(expedition.startDate) - DAY_MS : -Infinity;
  const to = expedition.endDate ? Date.parse(expedition.endDate) + 2 * DAY_MS : Infinity;
  return moments
    .filter((m) => m.destinationId && stops.has(m.destinationId))
    .filter((m) => {
      const t = Date.parse(m.occurredAt);
      return t >= from && t < to;
    })
    .sort((a, b) => a.occurredAt.localeCompare(b.occurredAt));
}

/**
 * Photos and memories on an expedition (Cassidy, 30 Nov 2026: "upload old expeditions … with
 * images"). They are ordinary private Moments at the trip's stops, so they sync, stay private and
 * appear in the Journal like any other; this card gathers them and adds new ones with one tap.
 */
export function TripPhotos({
  expedition,
  stops,
}: {
  expedition: Expedition;
  stops: readonly Destination[];
}) {
  const router = useRouter();
  const q = useLocalQuery(
    async (d) => {
      const moments = tripMoments(expedition, await d.moments.list());
      const photos: Photo[] = [];
      for (const m of moments) photos.push(...(await d.photos.listFor(m.id)));
      return { moments, photos };
    },
    [expedition.id, expedition.itinerary, expedition.startDate, expedition.endDate],
  );
  const moments = q.status === 'ready' ? q.data.moments : [];
  const photos = q.status === 'ready' ? q.data.photos : [];
  const byId = new Map(stops.map((s) => [s.id, s]));

  const add = (stop: Destination) =>
    router.push({
      pathname: '/moment/new',
      params: {
        destinationId: stop.id,
        title: expedition.title,
        tags: 'trip',
        ...(expedition.startDate ? { date: expedition.startDate } : {}),
      },
    });

  return (
    <Card tone="parchment">
      <View style={styles.section} testID="trip-photos">
        <Text variant="h3">Photos and memories</Text>
        {photos.length ? (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.strip}
            accessibilityLabel={`${photos.length} ${photos.length === 1 ? 'photo' : 'photos'} from this trip`}
          >
            {photos.slice(0, 24).map((p, i) => (
              <Pressable
                key={p.id}
                accessibilityRole="button"
                accessibilityLabel={`Photo ${i + 1}. Open its Moment`}
                onPress={() =>
                  router.push({ pathname: '/moment/[id]', params: { id: p.momentId } })
                }
              >
                <SavedPhotoThumb photo={p} label={`Photo ${i + 1}`} />
              </Pressable>
            ))}
          </ScrollView>
        ) : null}
        {moments.map((m) => (
          <Pressable
            key={m.id}
            accessibilityRole="button"
            accessibilityLabel={`Moment: ${m.title ?? 'Untitled'}, ${shortDayLabel(m.occurredAt, m.tz)}`}
            onPress={() => router.push({ pathname: '/moment/[id]', params: { id: m.id } })}
            style={styles.row}
          >
            <Text variant="body" numberOfLines={1} style={styles.grow}>
              {m.title ?? m.body?.split('\n')[0] ?? t('Moment')}
            </Text>
            <Text variant="caption" color={theme.color.textSecondary}>
              {[
                m.destinationId ? byId.get(m.destinationId)?.name : null,
                shortDayLabel(m.occurredAt, m.tz),
              ]
                .filter(Boolean)
                .join(' · ')}
            </Text>
          </Pressable>
        ))}
        {stops.length === 0 ? (
          <Text variant="bodySm" color={theme.color.textSecondary}>
            Add the places you went first, so your photos and memories have somewhere to live.
          </Text>
        ) : stops.length === 1 ? (
          <Button
            label="Add photos and memories"
            variant="secondary"
            onPress={() => stops[0] && add(stops[0])}
          />
        ) : (
          <>
            <Text variant="caption" color={theme.color.textSecondary}>
              Add photos and memories at:
            </Text>
            <View style={styles.stops}>
              {stops.map((s) => (
                <Button
                  key={s.id}
                  label={s.name}
                  variant="secondary"
                  size="compact"
                  onPress={() => add(s)}
                  accessibilityHint={`Add photos and memories at ${s.name}`}
                />
              ))}
            </View>
          </>
        )}
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  section: { gap: theme.space.sm },
  strip: { gap: theme.space.sm },
  row: {
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.space.sm,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: theme.hairline,
  },
  grow: { flex: 1 },
  stops: { flexDirection: 'row', flexWrap: 'wrap', gap: theme.space.xs },
});
