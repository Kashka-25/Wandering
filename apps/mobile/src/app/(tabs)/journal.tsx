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
import { dayLabel, timeLabel } from '@/features/journal/momentTime';
import { formatDuration } from '@/features/journeys/journeyCopy';
import { dateRange } from '@/features/expeditions/expeditionCopy';
import { formatDistance, TRAVEL_MODE_LABEL } from '@/features/routes/routeCopy';
import type { MapPin } from '@/features/map/mapItems';
import { WanderingMap } from '@/features/map/WanderingMap';
import { ProfileButton } from '@/features/profile/ProfileButton';
import { Button } from '@/ui/Button';
import { Card } from '@/ui/Card';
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

function EntryRow({
  entry,
  photos,
  onPress,
}: {
  entry: JournalEntry;
  photos: number;
  onPress: () => void;
}) {
  if (entry.kind === 'moment') {
    const m = entry.moment;
    const photoText = photos ? tn(photos, '{count} photo', '{count} photos') : null;
    const heading = m.title ?? m.body?.split('\n')[0]?.slice(0, 80) ?? t('Moment');
    return (
      <Pressable
        onPress={onPress}
        accessibilityRole="button"
        accessibilityLabel={
          m.placeName
            ? t('Moment: {heading}, {time}, at {place}', {
                heading,
                time: timeLabel(m.occurredAt, m.tz),
                place: m.placeName,
              })
            : t('Moment: {heading}, {time}', { heading, time: timeLabel(m.occurredAt, m.tz) })
        }
        style={styles.entry}
      >
        <Text variant="caption" color={theme.color.textSecondary} style={styles.time}>
          {timeLabel(m.occurredAt, m.tz)}
        </Text>
        <View style={styles.entryText}>
          <Text variant="label">{heading}</Text>
          {m.title && m.body ? (
            <Text variant="fieldNote" color={theme.color.textOnParchment} numberOfLines={2}>
              {m.body}
            </Text>
          ) : null}
          {m.placeName || m.tags.length || photoText ? (
            <Text variant="caption" color={theme.color.textSecondary}>
              {[photoText, m.placeName, ...m.tags.map((tmp) => `#${tmp}`)]
                .filter(Boolean)
                .join(' · ')}
            </Text>
          ) : null}
        </View>
      </Pressable>
    );
  }
  if (entry.kind === 'journey') {
    const j = entry.journey;
    const summary = `${formatDistance(j.distanceM)} · ${formatDuration(j.movingS)} moving`;
    return (
      <Pressable
        onPress={onPress}
        accessibilityRole="button"
        accessibilityLabel={t('Journey: {title}, {timeLabel}, {summary}', {
          title: j.title,
          timeLabel: timeLabel(entry.at),
          summary,
        })}
        style={styles.entry}
      >
        <Text variant="caption" color={theme.color.textSecondary} style={styles.time}>
          {timeLabel(entry.at)}
        </Text>
        <View style={styles.entryText}>
          <View style={styles.visitRow}>
            <View style={styles.journeyMark} />
            <Text variant="label">{j.title}</Text>
          </View>
          <Text variant="caption" color={theme.color.textSecondary}>
            {summary}
          </Text>
        </View>
      </Pressable>
    );
  }
  const place = entry.place;
  const name = place?.name ?? t('a place you removed');
  // The stay's dates and a hint of your note, so the place reads well straight from the Journal.
  const stay = place ? dateRange({ startDate: place.estStart, endDate: place.estEnd }) : null;
  const note = place?.notes?.trim().split('\n')[0]?.trim() || null;
  return (
    <Pressable
      onPress={onPress}
      disabled={!place}
      accessibilityRole={place ? 'button' : 'text'}
      accessibilityLabel={[
        t('Visit: arrived at {name}, {time}', { name, time: timeLabel(entry.at) }),
        stay ? `, ${stay}` : '',
        note ? t('. Note: {note}', { note }) : '',
      ].join('')}
      style={styles.entry}
    >
      <Text variant="caption" color={theme.color.textSecondary} style={styles.time}>
        {timeLabel(entry.at)}
      </Text>
      <View style={styles.entryText}>
        <View style={styles.visitRow}>
          {place ? <StatusMarker status="visited" size={16} /> : null}
          <Text variant="body">{t('Arrived at {name}', { name })}</Text>
        </View>
        {stay ? (
          <Text variant="caption" color={theme.color.textSecondary}>
            {stay}
          </Text>
        ) : null}
        {note ? (
          <Text
            variant="caption"
            color={theme.color.textSecondary}
            numberOfLines={1}
            style={styles.note}
          >
            {note}
          </Text>
        ) : null}
      </View>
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
      subtitle={t('Moments that shaped your journey. Private to you.')}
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
                  {t(
                    'Journeys Wandering noticed. Only you can see them, and nothing is kept until you say so.',
                  )}
                </Text>
                {ready.toReview.map((j) => (
                  <Pressable
                    key={j.id}
                    accessibilityRole="button"
                    accessibilityLabel={t(
                      'Review: {mode}, {dayLabel}, {timeLabel}, {formatDistance}',
                      {
                        mode: TRAVEL_MODE_LABEL[j.travelMode],
                        dayLabel: dayLabel(j.startedAt),
                        timeLabel: timeLabel(j.startedAt),
                        formatDistance: formatDistance(j.distanceM),
                      },
                    )}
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
                  accessibilityLabel={t('Tag {tmp}', { tmp })}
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
            days.slice(0, shownDays).map((d) => (
              <Card key={d.day} tone="parchment">
                <View style={styles.gap}>
                  <Text variant="h3" color={theme.color.brand}>
                    {dayLabel(d.entries[0]?.at ?? d.day, d.entries[0]?.tz)}
                  </Text>
                  {d.entries.map((e) => (
                    <EntryRow
                      key={`${e.kind}-${e.id}`}
                      entry={e}
                      photos={e.kind === 'moment' ? (ready?.photoCounts.get(e.id) ?? 0) : 0}
                      onPress={() => open(e)}
                    />
                  ))}
                </View>
              </Card>
            ))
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
  entry: {
    flexDirection: 'row',
    gap: theme.space.md,
    paddingVertical: theme.space.xs,
    minHeight: 44,
  },
  time: { width: 48, paddingTop: 2 },
  entryText: { flex: 1, gap: 2 },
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
