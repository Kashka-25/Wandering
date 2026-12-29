import { useEffect, useRef, useState, type ComponentRef } from 'react';
import { Linking, Pressable, StyleSheet, TextInput, View } from 'react-native';
import { useSignedIn } from '@/features/auth/AuthProvider';
import { useIsOffline } from '@/lib/useIsOffline';
import { useReveal } from '@/ui/Screen';
import { Text } from '@/ui/Text';
import { theme } from '@/ui/theme';
import { searchPlaces, type PlaceResult } from './searchApi';
import { t } from '@/i18n';

const DEBOUNCE_MS = 350;

/** The credit each provider asks for, shown under its results. Geoapify's free plan needs a link. */
const CREDITS: Record<string, { text: string; url?: string }> = {
  geoapify: {
    text: 'Powered by Geoapify · © OpenStreetMap contributors',
    url: 'https://www.geoapify.com/',
  },
  photon: { text: 'Search by Photon · © OpenStreetMap contributors' },
};

/**
 * Search box over the Atlas. Results come from Wandering's server, which forwards only the text
 * and a coarse map position to the search provider.
 */
export function PlaceSearch({
  near,
  onChoose,
  autoFocus = false,
}: {
  /** The map centre, read when a search runs. Leave out when there is no map (e.g. a birthplace). */
  near?: () => { lat: number; lng: number };
  onChoose: (r: PlaceResult) => void;
  /** Open the keyboard at once (the search box was opened on purpose). */
  autoFocus?: boolean;
}) {
  const { client } = useSignedIn();
  const offline = useIsOffline();
  const [q, setQ] = useState('');
  const [results, setResults] = useState<PlaceResult[] | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const latest = useRef(0);
  const box = useRef<ComponentRef<typeof View>>(null);
  const reveal = useReveal();
  const found = results?.length ?? 0;
  // On a long screen the keyboard can cover the results: scroll the search box to the top.
  useEffect(() => {
    if (found > 0 || message) reveal(box);
  }, [found, message, reveal]);
  // Read the map centre when a search runs; moving the map should not re-run a search.
  const nearRef = useRef(near);
  useEffect(() => {
    nearRef.current = near;
  });

  useEffect(() => {
    const text = q.trim();
    if (text.length < 2 || offline) {
      setResults(null);
      setMessage(null);
      return;
    }
    const ticket = ++latest.current;
    const tmp = setTimeout(async () => {
      setBusy(true);
      try {
        const r = await searchPlaces(client, text, nearRef.current?.());
        if (ticket !== latest.current) return; // a newer search has started
        setResults(r);
        setMessage(r.length === 0 ? t('Nothing found for “{text}”.', { text }) : null);
      } catch (e) {
        if (ticket !== latest.current) return;
        setResults(null);
        setMessage((e as Error).message);
      } finally {
        if (ticket === latest.current) setBusy(false);
      }
    }, DEBOUNCE_MS);
    return () => clearTimeout(tmp);
  }, [q, offline, client]);

  const choose = (r: PlaceResult) => {
    setQ('');
    setResults(null);
    onChoose(r);
  };

  return (
    <View ref={box} style={styles.wrap}>
      <TextInput
        value={q}
        onChangeText={setQ}
        placeholder={offline ? t('Search needs a connection') : t('Search for a place')}
        placeholderTextColor={theme.color.textSecondary}
        editable={!offline}
        accessibilityLabel={t('Search for a place')}
        accessibilityHint={t('Results appear below as you type')}
        autoCorrect={false}
        returnKeyType="search"
        autoFocus={autoFocus}
        style={styles.input}
      />
      {busy ? (
        <Text variant="caption" color={theme.color.textSecondary} style={styles.status}>
          {t('Searching…')}
        </Text>
      ) : null}
      {message ? (
        <Text
          variant="caption"
          color={theme.color.textSecondary}
          style={styles.status}
          accessibilityRole="alert"
        >
          {message}
        </Text>
      ) : null}
      {results && results.length > 0 ? (
        <View style={styles.list} accessibilityRole="list" accessibilityLabel={t('Search results')}>
          {results.map((r) => (
            <Pressable
              key={r.placeRef}
              onPress={() => choose(r)}
              accessibilityRole="button"
              accessibilityLabel={r.context ? `${r.name}, ${r.context}` : r.name}
              style={styles.row}
            >
              <Text variant="label">{r.name}</Text>
              {r.context ? (
                <Text variant="caption" color={theme.color.textSecondary}>
                  {r.context}
                </Text>
              ) : null}
            </Pressable>
          ))}
          <Credit providerId={results[0]?.providerId ?? ''} />
        </View>
      ) : null}
    </View>
  );
}

function Credit({ providerId }: { providerId: string }) {
  const credit = CREDITS[providerId];
  if (!credit) return null;
  const text = (
    <Text variant="caption" color={theme.color.textSecondary} style={styles.credit}>
      {credit.text}
    </Text>
  );
  const { url } = credit;
  return url ? (
    <Pressable onPress={() => void Linking.openURL(url)} accessibilityRole="link">
      {text}
    </Pressable>
  ) : (
    text
  );
}

const styles = StyleSheet.create({
  wrap: {
    alignSelf: 'stretch',
    borderRadius: theme.radius.lg,
    borderWidth: 1,
    borderColor: theme.hairline,
    backgroundColor: theme.palette.parchment[50],
    overflow: 'hidden',
    ...theme.shadow,
  },
  input: {
    minHeight: 44,
    paddingHorizontal: theme.space.lg,
    fontFamily: theme.fonts.body,
    fontSize: 16,
    color: theme.color.textPrimary,
  },
  status: { paddingHorizontal: theme.space.lg, paddingBottom: theme.space.sm },
  list: { borderTopWidth: 1, borderTopColor: theme.hairline },
  row: {
    minHeight: 48,
    justifyContent: 'center',
    paddingHorizontal: theme.space.lg,
    paddingVertical: theme.space.sm,
    borderBottomWidth: 1,
    borderBottomColor: theme.hairline,
  },
  credit: { paddingHorizontal: theme.space.lg, paddingVertical: theme.space.sm },
});
