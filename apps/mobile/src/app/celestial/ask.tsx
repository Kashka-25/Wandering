import { locationReport } from '@wandering/celestial';
import { Redirect, useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useSignedIn } from '@/features/auth/AuthProvider';
import { askAtlas, askBody, isMember, SUGGESTED_QUESTIONS } from '@/features/celestial/askApi';
import { celestialEnabled } from '@/features/celestial/birthDetails';
import { Disclaimer } from '@/features/celestial/ReportParts';
import { useBirthChart } from '@/features/celestial/useBirthChart';
import { useIsOffline } from '@/lib/useIsOffline';
import { Button } from '@/ui/Button';
import { Card } from '@/ui/Card';
import { Screen } from '@/ui/Screen';
import { Skeleton } from '@/ui/Skeleton';
import { Text } from '@/ui/Text';
import { TextField } from '@/ui/TextField';
import { theme } from '@/ui/theme';

/**
 * Ask the atlas (proposal §9.1): a question about one place, answered in Wandering's voice by
 * Claude. The phone sends only the question and the facts for that place (nearby lines, crossings,
 * themes); never the birth details. Part of the Celestial Atlas membership.
 */
export default function AskAtlasScreen() {
  const router = useRouter();
  const { client } = useSignedIn();
  const offline = useIsOffline();
  const params = useLocalSearchParams<{
    lat?: string;
    lng?: string;
    name?: string;
    placeId?: string;
  }>();
  const lat = Number(params.lat);
  const lng = Number(params.lng);
  const name = params.name || 'This place';
  const placeId = typeof params.placeId === 'string' ? params.placeId : null;
  const birth = useBirthChart();
  const report = useMemo(
    () =>
      birth.status === 'ready' && Number.isFinite(lat) && Number.isFinite(lng)
        ? locationReport(birth.chart, { lat, lng })
        : null,
    [birth, lat, lng],
  );
  const [member, setMember] = useState<boolean | null>(null);
  const [question, setQuestion] = useState('');
  const [asked, setAsked] = useState<{ question: string; answer: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let live = true;
    void isMember(client).then((m) => live && setMember(m));
    return () => {
      live = false;
    };
  }, [client]);

  const close = () => (router.canGoBack() ? router.back() : router.replace('/atlas'));
  if (!celestialEnabled()) return <Redirect href="/atlas" />;

  const ask = async (q: string) => {
    if (!report || birth.status !== 'ready' || !q.trim()) return;
    setBusy(true);
    setError(null);
    try {
      const accuracy = birth.birth.timeAccuracy === 'window' ? 'window' : 'exact';
      const answer = await askAtlas(client, askBody(q, name, report, accuracy));
      setAsked({ question: q.trim(), answer });
      setQuestion('');
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen
      eyebrow="Celestial Atlas"
      title="Ask the atlas"
      subtitle={`About ${name}`}
      accessory={<Button label="Done" variant="ghost" onPress={close} />}
    >
      {birth.status === 'loading' || member === null ? (
        <Skeleton height={160} />
      ) : !report ? (
        <Card>
          <Text variant="body">Add your birth details, with a time, to ask about places.</Text>
        </Card>
      ) : !member ? (
        <Card>
          <View style={styles.section}>
            <Text variant="h3">Part of the Celestial Atlas membership</Text>
            <Text variant="bodySm" color={theme.color.textSecondary}>
              Members can ask the atlas about any place, and get a reflective answer drawn from
              their own lines. Your readings, map and comparisons stay free to explore while
              Wandering is being tested.
            </Text>
          </View>
        </Card>
      ) : (
        <>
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
                        ...(placeId ? { destinationId: placeId } : {}),
                        title: `${name}: asking the atlas`,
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
                placeholder="What might this place bring up for me?"
                hint="Only your question and the lines near this place are sent, never your birth details. Questions and answers aren’t kept."
              />
              <Button
                label={offline ? 'Asking needs a connection' : 'Ask'}
                onPress={() => void ask(question)}
                loading={busy}
                disabled={offline || !question.trim()}
              />
              {error ? (
                <Text variant="bodySm" color={theme.color.danger} accessibilityRole="alert">
                  {error}
                </Text>
              ) : null}
              {!asked ? (
                <View style={styles.suggestions}>
                  {SUGGESTED_QUESTIONS.map((q) => (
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
        </>
      )}
      <Disclaimer />
    </Screen>
  );
}

const styles = StyleSheet.create({
  section: { gap: theme.space.sm },
  suggestions: { gap: theme.space.xs },
  suggestion: {
    minHeight: 40,
    justifyContent: 'center',
    paddingHorizontal: theme.space.md,
    borderRadius: theme.radius.md,
    borderWidth: 1,
    borderColor: theme.hairline,
  },
});
