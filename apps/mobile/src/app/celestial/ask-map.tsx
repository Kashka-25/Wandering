import { locationReport } from '@wandering/celestial';
import * as SecureStore from 'expo-secure-store';
import type { DestinationStatus } from '@wandering/domain';
import type { LatLng } from '@wandering/geo';
import { Redirect, useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useLocalQuery } from '@/data/useLocalQuery';
import { useSignedIn } from '@/features/auth/AuthProvider';
import { askAtlas, MAP_MAX_PLACES, MAP_QUESTIONS, mapAskBody } from '@/features/celestial/askApi';
import { celestialEnabled } from '@/features/celestial/birthDetails';
import { MembersOnly } from '@/features/celestial/MembersOnly';
import { Disclaimer } from '@/features/celestial/ReportParts';
import { useBirthChart } from '@/features/celestial/useBirthChart';
import { worldReportsFor } from '@/features/celestial/worldReports';
import { PlaceSearch } from '@/features/search/PlaceSearch';
import { useIsOffline } from '@/lib/useIsOffline';
import { Button } from '@/ui/Button';
import { Card } from '@/ui/Card';
import { Fold } from '@/ui/Fold';
import { Screen } from '@/ui/Screen';
import { Skeleton } from '@/ui/Skeleton';
import { Text } from '@/ui/Text';
import { TextField } from '@/ui/TextField';
import { theme } from '@/ui/theme';
import { t } from '@/i18n';

const MINE_ONLY_KEY = 'wandering.celestial.ask.mine';

/** Places you're heading to come first when there are more than the atlas can take at once. */
const ORDER: Record<DestinationStatus, number> = {
  in_progress: 0,
  planned: 1,
  wishlist: 2,
  saved: 3,
  visited: 4,
};

/**
 * Ask your map (29 Nov 2026): one question across all your places (your atlas and expedition
 * stops), answered in Wandering's voice. The phone works out the lines near each place and sends
 * only the places' names and those facts with the question; never your birth details or the
 * places' positions.
 */
function AskMapInner() {
  const router = useRouter();
  const { client } = useSignedIn();
  const offline = useIsOffline();
  const birth = useBirthChart();
  const placesQ = useLocalQuery((d) => d.destinations.list(), []);
  // Any place can join a question without being saved (Cassidy, 29 Nov 2026): a city, a region, a
  // country. Kept only on this screen.
  const [extras, setExtras] = useState<{ key: string; name: string; at: LatLng }[]>([]);
  const places = useMemo(() => {
    if (birth.status !== 'ready' || placesQ.status !== 'ready') return null;
    const saved = [...placesQ.data]
      .sort((a, b) => ORDER[a.status] - ORDER[b.status])
      .map((p) => ({ name: p.name, at: p.location }));
    return [...extras, ...saved]
      .slice(0, MAP_MAX_PLACES)
      .map((p) => ({ name: p.name, report: locationReport(birth.chart, p.at) }));
  }, [birth, placesQ, extras]);
  // The whole world by default (Cassidy's decision, 30 Nov 2026): the atlas also considers
  // well-known places near your lines, worked out here, so "where in the world…" questions work.
  // "Only my places" narrows it to your saved places and any you add, remembered on this device.
  const [mineOnly, setMineOnlyState] = useState(false);
  useEffect(() => {
    let alive = true;
    SecureStore.getItemAsync(MINE_ONLY_KEY)
      .then((v) => alive && setMineOnlyState(v === '1'))
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, []);
  const setMineOnly = (on: boolean) => {
    setMineOnlyState(on);
    void (
      on ? SecureStore.setItemAsync(MINE_ONLY_KEY, '1') : SecureStore.deleteItemAsync(MINE_ONLY_KEY)
    ).catch(() => undefined);
  };
  const world = !mineOnly;
  // Your lines near the world places, worked out in the background as soon as you open the screen.
  const chartKey = birth.status === 'ready' ? (birth.birth.utcInstant ?? '') : '';
  useEffect(() => {
    if (world && birth.status === 'ready') void worldReportsFor(birth.chart, chartKey);
  }, [world, birth, chartKey]);
  const canAsk = world || Boolean(places?.length);
  const [question, setQuestion] = useState('');
  const [asked, setAsked] = useState<{ question: string; answer: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const close = () => (router.canGoBack() ? router.back() : router.replace('/atlas'));

  const ask = async (q: string) => {
    if (!canAsk || !places || birth.status !== 'ready' || !q.trim()) return;
    setBusy(true);
    setError(null);
    try {
      const accuracy = birth.birth.timeAccuracy === 'window' ? 'window' : 'exact';
      const worldReports = world ? await worldReportsFor(birth.chart, chartKey) : [];
      const answer = await askAtlas(client, mapAskBody(q, places, accuracy, worldReports));
      setAsked({ question: q.trim(), answer });
      setQuestion('');
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  // A question typed in the Atlas's ask bar arrives as ?q= and is asked once, straight away.
  const { q: fromBar } = useLocalSearchParams<{ q?: string }>();
  const askedFromBar = useRef(false);
  useEffect(() => {
    // Wait until your places have loaded, so the question goes with them.
    if (askedFromBar.current || !fromBar?.trim() || !canAsk || !places) return;
    askedFromBar.current = true;
    void ask(fromBar);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- ask once, when the places are ready
  }, [fromBar, canAsk, places]);

  if (!celestialEnabled()) return <Redirect href="/atlas" />;

  const loading = birth.status === 'loading' || placesQ.status === 'loading';
  return (
    <Screen
      eyebrow="Celestial Atlas"
      title="Ask your map"
      subtitle={
        places?.length
          ? `Across ${places.length} ${places.length === 1 ? 'place' : 'places'}${world ? ', and the world' : ''}`
          : world
            ? 'Across the world'
            : undefined
      }
      accessory={<Button label={t('Done')} variant="ghost" onPress={close} />}
    >
      {loading ? (
        <Skeleton height={160} />
      ) : birth.status !== 'ready' ? (
        <Card>
          <View style={styles.section}>
            <Text variant="body">Add your birth details, with a time, to ask your map.</Text>
            <Button label="Birth details" onPress={() => router.push('/celestial/birth')} />
          </View>
        </Card>
      ) : (
        <>
          <Card>
            <View style={styles.section}>
              <Text variant="label">Ask about anywhere</Text>
              <Text variant="caption" color={theme.color.textSecondary}>
                {world
                  ? 'The atlas looks across the world near your lines, as well as your saved places. To ask about somewhere specific, add it below. Nothing is saved.'
                  : 'Only your saved places and any you add below. Nothing is saved.'}
              </Text>
              <Pressable
                accessibilityRole="switch"
                accessibilityState={{ checked: mineOnly }}
                accessibilityLabel="Only my places"
                onPress={() => setMineOnly(!mineOnly)}
                style={styles.toggle}
              >
                <View style={[styles.box, mineOnly && styles.boxOn]}>
                  {mineOnly ? (
                    <Text variant="caption" color={theme.palette.parchment[50]}>
                      ✓
                    </Text>
                  ) : null}
                </View>
                <View style={styles.grow}>
                  <Text variant="label">Only my places</Text>
                  <Text variant="caption" color={theme.color.textSecondary}>
                    Leaves out places around the world. Asking across the world sends the names of
                    well-known places near your lines, which shows more of your lines’ pattern;
                    never your birth details.
                  </Text>
                </View>
              </Pressable>
              <PlaceSearch
                onChoose={(r) =>
                  setExtras((xs) =>
                    xs.some((x) => x.key === r.placeRef)
                      ? xs
                      : [
                          {
                            key: r.placeRef,
                            name: [r.name, r.context].filter(Boolean).join(', ').slice(0, 200),
                            at: r.location,
                          },
                          ...xs,
                        ],
                  )
                }
              />
              {extras.length ? (
                <View style={styles.chips} accessibilityLabel="Added to this question">
                  {extras.map((x) => (
                    <Pressable
                      key={x.key}
                      accessibilityRole="button"
                      accessibilityLabel={`Remove ${x.name} from this question`}
                      onPress={() => setExtras((xs) => xs.filter((y) => y.key !== x.key))}
                      style={styles.chip}
                    >
                      <Text variant="caption" numberOfLines={1}>
                        {x.name} ✕
                      </Text>
                    </Pressable>
                  ))}
                </View>
              ) : null}
            </View>
          </Card>
          {asked ? (
            <Card tone="parchment">
              <View style={styles.section}>
                <Text variant="label">{asked.question}</Text>
                <Text variant="body" accessibilityLabel="The atlas's answer">
                  {asked.answer}
                </Text>
                <Button
                  label="Keep as a Moment"
                  variant="secondary"
                  size="compact"
                  onPress={() =>
                    router.push({
                      pathname: '/moment/new',
                      params: {
                        title: 'Asking my map',
                        body: `${asked.question}\n\n${asked.answer}\n\n`,
                        tags: 'celestial',
                      },
                    })
                  }
                />
              </View>
            </Card>
          ) : null}

          <Card>
            <View style={styles.section}>
              <TextField
                label="Your question"
                value={question}
                onChangeText={(t) => {
                  setError(null);
                  setQuestion(t);
                }}
                multiline
                maxLength={500}
                placeholder="Which of my places might suit a creative retreat?"
              />
              <Button
                label={offline ? 'Asking needs a connection' : 'Ask'}
                onPress={() => void ask(question)}
                loading={busy}
                disabled={offline || !question.trim() || !canAsk}
              />
              {!canAsk ? (
                <Text variant="caption" color={theme.color.textSecondary}>
                  Add a place above to ask about it.
                </Text>
              ) : null}
              {error ? (
                <Text variant="bodySm" color={theme.color.danger} accessibilityRole="alert">
                  {error}
                </Text>
              ) : null}
              {!asked ? (
                <View style={styles.suggestions}>
                  {MAP_QUESTIONS.map((q) => (
                    <Pressable
                      key={q}
                      accessibilityRole="button"
                      accessibilityLabel={`Ask: ${q}`}
                      disabled={busy || offline}
                      onPress={() => void ask(q)}
                      style={styles.suggestion}
                    >
                      <Text variant="bodySm">{q}</Text>
                    </Pressable>
                  ))}
                </View>
              ) : null}
            </View>
          </Card>

          <Fold
            title="What is sent"
            summary="Your places' names and their lines. Never your birth details."
          >
            <Text variant="bodySm" color={theme.color.textSecondary}>
              Your question goes to Wandering with the names of these places and the lines near each
              one, worked out on this device. Your birth details and the places' positions stay
              here. Questions and answers aren't kept.
            </Text>
            <Text variant="caption" color={theme.color.textSecondary}>
              {places?.map((p) => p.name).join(' · ')}
            </Text>
          </Fold>
        </>
      )}
      <Disclaimer />
    </Screen>
  );
}

const styles = StyleSheet.create({
  section: { gap: theme.space.sm },
  suggestions: { gap: theme.space.xs },
  toggle: { flexDirection: 'row', alignItems: 'flex-start', gap: theme.space.sm, minHeight: 44 },
  box: {
    width: 24,
    height: 24,
    borderRadius: 6,
    borderWidth: 1.5,
    borderColor: theme.color.brand,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 2,
  },
  boxOn: { backgroundColor: theme.color.brand },
  grow: { flex: 1, gap: 2 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: theme.space.xs },
  chip: {
    minHeight: 32,
    maxWidth: '100%',
    justifyContent: 'center',
    paddingHorizontal: theme.space.md,
    borderRadius: theme.radius.pill,
    borderWidth: 1,
    borderColor: theme.palette.gold[500],
  },
  suggestion: {
    minHeight: 40,
    justifyContent: 'center',
    paddingHorizontal: theme.space.md,
    borderRadius: theme.radius.md,
    borderWidth: 1,
    borderColor: theme.hairline,
  },
});

export default function AskMapScreen() {
  return (
    <MembersOnly>
      <AskMapInner />
    </MembersOnly>
  );
}
