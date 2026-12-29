import { useRouter } from 'expo-router';
import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, TextInput, View } from 'react-native';
import { useLocalQuery } from '@/data/useLocalQuery';
import {
  buildTimeline,
  tagsInUse,
  TAGS_SHOWN,
  visibleTags,
  type JournalEntry,
} from '@/features/journal/timeline';
import { dayLabel, shortDayLabel, timeLabel } from '@/features/journal/momentTime';
import { formatDistance, TRAVEL_MODE_LABEL } from '@/features/routes/routeCopy';
import type { MapPin } from '@/features/map/mapItems';
import { WanderingMap } from '@/features/map/WanderingMap';
import { ProfileButton } from '@/features/profile/ProfileButton';
import { Button } from '@/ui/Button';
import { Card } from '@/ui/Card';
import { Fold } from '@/ui/Fold';
import { Screen } from '@/ui/Screen';
import { Skeleton } from '@/ui/Skeleton';
import { EmptyState } from '@/ui/StateViews';
import { StatusMarker } from '@/ui/StatusBadge';
import { JournalIcon } from '@/ui/icons';
import { Text } from '@/ui/Text';
import { theme } from '@/ui/theme';
import { t, tn } from '@/i18n';

type View_ = 'list' | 'map';

function Segmented({ value, onChange }: { value: View_; onChange: (v: View_) => void }) {
  return (
    <View style={styles.segmented} accessibilityRole="tablist">
      {(['list', 'map'] as const).map((v) => (
        <Pressable
          key={v}
          accessibilityRole="tab"
          accessibilityState={{ selected: value === v }}
          onPress={() => onChange(v)}
          style={[styles.segment, value === v && styles.segmentOn]}
        >
          <Text
            variant="label"
            color={value === v ? theme.palette.parchment[50] : theme.color.brand}
          >
            {v === 'list' ? t('List') : t('Map')}
          </Text>
        </Pressable>
      ))}
    </View>
  );
}

/**
 * One line per entry: its title and the date it happened (Cassidy's feedback, 27 Nov 2026). The
 * rest is a tap away.
 */
function EntryRow({
  entry,
  photos,
  onPress,
}: {
  entry: JournalEntry;
  photos: number;
  onPress: () => void;
}) {
  const date = shortDayLabel(entry.at, entry.tz);
  const [kind, title, mark] =
    entry.kind === 'moment'
      ? [
          t('Moment'),
          entry.moment.title ?? entry.moment.body?.split('\n')[0]?.slice(0, 80) ?? t('Moment'),
          null,
        ]
      : entry.kind === 'journey'
        ? [t('Journey'), entry.journey.title, <View key="j" style={styles.journeyMark} />]
        : [
            'Visit',
            entry.place
              ? t('Arrived at {name}', { name: entry.place.name })
              : t('Arrived at {name}', { name: t('a place you removed') }),
            entry.place ? <StatusMarker key="v" status="visited" size={14} /> : null,
          ];
  const disabled = entry.kind === 'visit' && !entry.place;
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole={disabled ? 'text' : 'button'}
      accessibilityLabel={`${kind}: ${title}, ${date}${photos ? `, ${tn(photos, '{count} photo', '{count} photos')}` : ''}`}
      style={({ pressed }) => [styles.entry, pressed && styles.pressed]}
    >
      {mark}
      <Text variant="body" numberOfLines={1} style={styles.grow}>
        {title}
      </Text>
      <Text variant="caption" color={theme.color.textSecondary}>
        {date}
      </Text>
    </Pressable>
  );
}

/** Days of the journal shown at once; more on request. */
const DAYS_PER_PAGE = 30;
export default function JournalScreen() {
  const router = useRouter();
  const [view, setView] = useState<View_>('list');
  const [text, setText] = useState('');
  const [tag, setTag] = useState<string | null>(null);
  const [allTags, setAllTags] = useState(false);
  // A long journal is shown a month of days at a time, so it opens quickly.
  const [shownDays, setShownDays] = useState(DAYS_PER_PAGE);

  const data = useLocalQuery(
    async (d) => {
      const [moments, allMoments, visits, places, photoCounts] = await Promise.all([
        d.moments.list({ text, tag: tag ?? undefined }),
        d.moments.list(),
        d.visits.list(),
        d.destinations.list(),
        d.photos.counts(),
      ]);
      const journeys = await d.journeys.list();
      // Noticed by automatic mode, waiting for their owner (J-5).
      const toReview = await d.journeys.pendingReview();
      return { moments, allMoments, visits, places, photoCounts, journeys, toReview };
    },
    [text, tag],
  );

  const ready = data.status === 'ready' ? data.data : null;
  const filtering = Boolean(text.trim() || tag);
  const days = useMemo(
    () =>
      ready
        ? buildTimeline(
            ready.moments,
            // Visits have no text or tags, so they are shown only when nothing is being filtered.
            filtering ? [] : ready.visits,
            ready.places,
            // Journeys have no text or tags either.
            filtering ? [] : ready.journeys,
          )
        : [],
    [ready, filtering],
  );
  const tags = useMemo(() => (ready ? tagsInUse(ready.allMoments) : []), [ready]);
  const pins = useMemo<MapPin[]>(
    () =>
      ready
        ? ready.moments.flatMap((m) =>
            m.location
              ? [
                  {
                    kind: 'moment' as const,
                    id: m.id,
                    name: m.title ?? m.placeName ?? t('Moment'),
                    location: m.location,
                  },
                ]
              : [],
          )
        : [],
    [ready],
  );

  const open = (e: JournalEntry) =>
    e.kind === 'moment'
      ? router.push({ pathname: '/moment/[id]', params: { id: e.id } })
      : e.kind === 'journey'
        ? router.push({ pathname: '/journey/[id]', params: { id: e.id } })
        : e.place && router.push({ pathname: '/place/[id]', params: { id: e.place.id } });

  const empty =
    ready &&
    ready.allMoments.length === 0 &&
    ready.visits.length === 0 &&
    ready.journeys.length === 0 &&
    ready.toReview.length === 0;

  return (
    <Screen
      accessory={<ProfileButton />}
      eyebrow={t('Field notes')}
      title={t('Journal')}
      subtitle={t('Private to you.')}
    >
      {data.status === 'unavailable' ? (
        <Card tone="parchment">
          <EmptyState
            icon={<JournalIcon color={theme.palette.olive[600]} size={40} />}
            title={t('Your journal lives on your phone')}
            message={data.message}
          />
        </Card>
      ) : data.status === 'loading' ? (
        <Card>
          <View style={styles.gap} accessibilityLabel={t('Loading your journal')}>
            <Skeleton height={48} />
            <Skeleton height={96} />
          </View>
        </Card>
      ) : empty ? (
        <Card tone="parchment">
          <EmptyState
            icon={<JournalIcon color={theme.palette.olive[600]} size={40} />}
            title={t('Your journal is empty')}
            message={t('Moments you record are private to you. Always.')}
            action={{ label: t('Write a Moment'), onPress: () => router.push('/moment/new') }}
            footnote={t('Checking in at a place adds it here too.')}
          />
        </Card>
      ) : (
        <>
          {ready && ready.toReview.length > 0 ? (
            <Card tone="parchment">
              <View style={styles.gap}>
                <Text variant="h3">{t('To review')}</Text>
                <Text variant="bodySm" color={theme.color.textSecondary}>
                  {t('Nothing is kept until you say so.')}
                </Text>
                {ready.toReview.map((j) => (
                  <Pressable
                    key={j.id}
                    accessibilityRole="button"
                    accessibilityLabel={t('Review: {mode}, {dayLabel}, {timeLabel}, {distance}', {
                      mode: TRAVEL_MODE_LABEL[j.travelMode],
                      dayLabel: dayLabel(j.startedAt),
                      timeLabel: timeLabel(j.startedAt),
                      distance: formatDistance(j.distanceM),
                    })}
                    onPress={() => router.push({ pathname: '/journey/[id]', params: { id: j.id } })}
                    style={styles.reviewRow}
                  >
                    <View style={styles.journeyMark} />
                    <View style={styles.grow}>
                      <Text variant="body">
                        {TRAVEL_MODE_LABEL[j.travelMode]} · {formatDistance(j.distanceM)}
                      </Text>
                      <Text variant="caption" color={theme.color.textSecondary}>
                        {dayLabel(j.startedAt)}, {timeLabel(j.startedAt)}
                      </Text>
                    </View>
                    <Text variant="label" color={theme.color.brand}>
                      {t('Review')}
                    </Text>
                  </Pressable>
                ))}
              </View>
            </Card>
          ) : null}
          <View style={styles.actions}>
            <View style={styles.grow}>
              <Button label={t('New Moment')} onPress={() => router.push('/moment/new')} />
            </View>
            <View style={styles.grow}>
              <Button
                label={t('Check in')}
                variant="secondary"
                onPress={() => router.push('/check-in')}
              />
            </View>
          </View>
          <Fold
            title={t('Search and tags')}
            summary={filtering ? t('Filtering') : undefined}
            initiallyOpen={filtering}
          >
            <TextInput
              value={text}
              onChangeText={setText}
              placeholder={t('Search your Moments')}
              placeholderTextColor={theme.color.textSecondary}
              accessibilityLabel={t('Search your Moments')}
              style={styles.search}
            />
            {tags.length ? (
              <View style={styles.tags} accessibilityLabel={t('Filter by tag')}>
                {visibleTags(tags, tag, allTags).map((tmp) => (
                  <Pressable
                    key={tmp}
                    accessibilityRole="checkbox"
                    accessibilityState={{ checked: tag === tmp }}
                    accessibilityLabel={t('Tag {tag}', { tag: tmp })}
                    onPress={() => setTag(tag === tmp ? null : tmp)}
                    style={[styles.tag, tag === tmp && styles.tagOn]}
                  >
                    <Text
                      variant="caption"
                      color={tag === tmp ? theme.palette.parchment[50] : theme.color.brand}
                    >
                      #{tmp}
                    </Text>
                  </Pressable>
                ))}
                {tags.length > TAGS_SHOWN ? (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityState={{ expanded: allTags }}
                    onPress={() => setAllTags((a) => !a)}
                    style={styles.moreTags}
                  >
                    <Text variant="caption" color={theme.color.brand}>
                      {allTags
                        ? t('Fewer tags')
                        : t('More tags ({count})', { count: tags.length - TAGS_SHOWN })}
                    </Text>
                  </Pressable>
                ) : null}
              </View>
            ) : null}
          </Fold>
          <Segmented value={view} onChange={setView} />

          {view === 'map' ? (
            <View style={styles.map}>
              <WanderingMap
                experience="atlas"
                accessibilityLabel={t('Map of your Moments')}
                pins={pins}
                onSelectPin={(p) => router.push({ pathname: '/moment/[id]', params: { id: p.id } })}
              />
              {pins.length === 0 ? (
                <Text variant="caption" color={theme.color.textSecondary} style={styles.mapNote}>
                  {filtering
                    ? t('No matching Moments have a position.')
                    : t('None of your Moments has a position yet.')}
                </Text>
              ) : null}
            </View>
          ) : days.length === 0 ? (
            <Card>
              <Text variant="body" color={theme.color.textSecondary}>
                {t('Nothing matches. Try other words or another tag.')}
              </Text>
            </Card>
          ) : (
            <Card>
              <View style={styles.list}>
                {days
                  .slice(0, shownDays)
                  .flatMap((d) => d.entries)
                  .map((e) => (
                    <EntryRow
                      key={`${e.kind}-${e.id}`}
                      entry={e}
                      photos={e.kind === 'moment' ? (ready?.photoCounts.get(e.id) ?? 0) : 0}
                      onPress={() => open(e)}
                    />
                  ))}
              </View>
            </Card>
          )}
          {days.length > shownDays ? (
            <Button
              label={t('Show earlier days')}
              variant="secondary"
              onPress={() => setShownDays((n) => n + DAYS_PER_PAGE)}
              accessibilityHint={tn(
                days.length - shownDays,
                '{count} more day',
                '{count} more days',
              )}
            />
          ) : null}
        </>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  gap: { gap: theme.space.md },
  grow: { flex: 1 },
  actions: { flexDirection: 'row', gap: theme.space.sm },
  search: {
    minHeight: 44,
    paddingHorizontal: theme.space.lg,
    borderRadius: theme.radius.lg,
    borderWidth: 1,
    borderColor: theme.hairline,
    backgroundColor: theme.palette.parchment[50],
    fontFamily: theme.fonts.body,
    fontSize: 16,
    color: theme.color.textPrimary,
  },
  tags: { flexDirection: 'row', flexWrap: 'wrap', gap: theme.space.sm },
  // A short terracotta stroke: the mark of a recorded journey, as on the map.
  note: { fontStyle: 'italic' },
  reviewRow: { flexDirection: 'row', alignItems: 'center', gap: theme.space.md, minHeight: 48 },
  journeyMark: { width: 16, height: 4, borderRadius: 2, backgroundColor: theme.route.journey },
  moreTags: { minHeight: 36, justifyContent: 'center', paddingHorizontal: theme.space.sm },
  tag: {
    minHeight: 32,
    justifyContent: 'center',
    paddingHorizontal: theme.space.md,
    borderRadius: theme.radius.pill,
    borderWidth: 1,
    borderColor: theme.color.brand,
  },
  tagOn: { backgroundColor: theme.color.brand },
  segmented: {
    flexDirection: 'row',
    alignSelf: 'flex-start',
    borderRadius: theme.radius.pill,
    borderWidth: 1,
    borderColor: theme.color.brand,
    overflow: 'hidden',
  },
  segment: { minHeight: 40, minWidth: 80, alignItems: 'center', justifyContent: 'center' },
  segmentOn: { backgroundColor: theme.color.brand },
  list: { gap: 0 },
  entry: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.space.sm,
    minHeight: 44,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: theme.hairline,
  },
  pressed: { opacity: 0.7 },
  visitRow: { flexDirection: 'row', alignItems: 'center', gap: theme.space.sm },
  map: {
    height: 420,
    borderRadius: theme.radius.lg,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: theme.hairline,
  },
  mapNote: {
    position: 'absolute',
    left: theme.space.md,
    bottom: theme.space.md,
    paddingHorizontal: theme.space.sm,
    backgroundColor: theme.palette.parchment[50],
    borderRadius: theme.radius.sm,
  },
});
