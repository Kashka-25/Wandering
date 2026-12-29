import { BODY_NAMES, comparePlaces, themeList } from '@wandering/celestial';
import { Redirect, useLocalSearchParams, useRouter } from 'expo-router';
import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { MembersOnly } from '@/features/celestial/MembersOnly';
import { celestialEnabled } from '@/features/celestial/birthDetails';
import { bandLabel, Disclaimer } from '@/features/celestial/ReportParts';
import { useBirthChart } from '@/features/celestial/useBirthChart';
import { useDestinations } from '@/features/destinations/useDestinations';
import { Button } from '@/ui/Button';
import { Card } from '@/ui/Card';
import { Screen } from '@/ui/Screen';
import { Skeleton } from '@/ui/Skeleton';
import { Text } from '@/ui/Text';
import { theme } from '@/ui/theme';
import { t } from '@/i18n';

const MAX = 4;

interface Candidate {
  key: string;
  name: string;
  lat: number;
  lng: number;
}

/**
 * Places side by side by theme (proposal §4.4): what each may bring, in words, with the lines that
 * touch it. No scores, no ranking, no "best place". Up to four places: the one you came from and
 * any of your saved places.
 */
function CelestialCompareScreenInner() {
  const router = useRouter();
  const params = useLocalSearchParams<{ lat?: string; lng?: string; name?: string }>();
  const birth = useBirthChart();
  const places = useDestinations();

  const candidates = useMemo<Candidate[]>(() => {
    const out: Candidate[] = [];
    const lat = Number(params.lat);
    const lng = Number(params.lng);
    if (Number.isFinite(lat) && Number.isFinite(lng)) {
      out.push({ key: 'start', name: params.name || 'This place', lat, lng });
    }
    if (places.status === 'ready') {
      for (const d of places.destinations) {
        // The place you came from is often one of your saved places: list it once.
        if (
          out[0] &&
          Math.abs(d.location.lat - out[0].lat) < 1e-6 &&
          Math.abs(d.location.lng - out[0].lng) < 1e-6
        )
          continue;
        out.push({ key: d.id, name: d.name, ...d.location });
      }
    }
    return out;
  }, [params.lat, params.lng, params.name, places]);

  const [chosen, setChosen] = useState<readonly string[] | null>(null);
  const picked = chosen ?? candidates.slice(0, 1).map((c) => c.key);
  const toggle = (key: string) =>
    setChosen(() => {
      const now = picked.includes(key) ? picked.filter((k) => k !== key) : [...picked, key];
      return now.slice(0, MAX);
    });

  const comparison = useMemo(() => {
    if (birth.status !== 'ready') return [];
    const chosenPlaces = picked
      .map((k) => candidates.find((c) => c.key === k))
      .filter((c): c is Candidate => c !== undefined);
    return comparePlaces(birth.chart, chosenPlaces);
  }, [birth, picked, candidates]);

  const close = () => (router.canGoBack() ? router.back() : router.replace('/atlas'));
  if (!celestialEnabled()) return <Redirect href="/atlas" />;

  return (
    <Screen
      eyebrow="Celestial Atlas"
      title="Compare places"
      subtitle="What each place may bring, side by side. No scores."
      accessory={<Button label={t('Done')} variant="ghost" onPress={close} />}
    >
      {birth.status === 'loading' || places.status === 'loading' ? (
        <Skeleton height={200} />
      ) : birth.status !== 'ready' ? (
        <Card>
          <View style={styles.section}>
            <Text variant="body">Add your birth details, with a time, to compare places.</Text>
            <Button
              label="Birth details"
              variant="secondary"
              onPress={() => router.push('/celestial/birth')}
            />
          </View>
        </Card>
      ) : (
        <>
          {comparison.map((c) => (
            <Card key={c.place.key}>
              <View style={styles.section}>
                <Text variant="h3">{c.place.name}</Text>
                <Text variant="body">
                  {c.themes.length > 0
                    ? `Leans towards ${themeList(c.themes)}.`
                    : 'Open ground: none of your lines pass within 500 km.'}
                </Text>
                {c.lines.slice(0, 4).map((l) => (
                  <View key={`${l.body}-${l.angle}`} style={styles.line}>
                    <View style={[styles.swatch, { backgroundColor: theme.planet[l.body] }]} />
                    <Text variant="caption" color={theme.color.textSecondary}>
                      {BODY_NAMES[l.body]} {l.angle} · {bandLabel(l.band)}
                    </Text>
                  </View>
                ))}
              </View>
            </Card>
          ))}

          <Card tone="parchment">
            <View style={styles.section}>
              <Text variant="label">
                Choose up to {MAX} places ({picked.length} chosen)
              </Text>
              {candidates.length === 0 ? (
                <Text variant="bodySm" color={theme.color.textSecondary}>
                  Save places to your atlas to compare them here.
                </Text>
              ) : null}
              {candidates.map((c) => {
                const on = picked.includes(c.key);
                const full = !on && picked.length >= MAX;
                return (
                  <Pressable
                    key={c.key}
                    accessibilityRole="checkbox"
                    accessibilityState={{ checked: on, disabled: full }}
                    accessibilityLabel={c.name}
                    disabled={full}
                    onPress={() => toggle(c.key)}
                    style={[styles.choice, full && styles.faded]}
                  >
                    <View style={[styles.box, on && styles.boxOn]}>
                      {on ? (
                        <Text variant="caption" color={theme.palette.parchment[50]}>
                          ✓
                        </Text>
                      ) : null}
                    </View>
                    <Text variant="bodySm" style={styles.grow} numberOfLines={1}>
                      {c.name}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </Card>
          <Disclaimer />
        </>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  section: { gap: theme.space.sm },
  line: { flexDirection: 'row', alignItems: 'center', gap: theme.space.sm },
  swatch: { width: 14, height: 4, borderRadius: 2 },
  choice: { flexDirection: 'row', alignItems: 'center', gap: theme.space.sm, minHeight: 44 },
  grow: { flex: 1 },
  faded: { opacity: 0.4 },
  box: {
    width: 22,
    height: 22,
    borderRadius: 4,
    borderWidth: 1.5,
    borderColor: theme.color.brand,
    alignItems: 'center',
    justifyContent: 'center',
  },
  boxOn: { backgroundColor: theme.color.brand },
});

export default function CelestialCompareScreen() {
  return (
    <MembersOnly>
      <CelestialCompareScreenInner />
    </MembersOnly>
  );
}
