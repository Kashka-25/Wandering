import { BODY_NAMES, locationReport, themeList } from '@wandering/celestial';
import { Redirect, useLocalSearchParams, useRouter } from 'expo-router';
import { useMemo } from 'react';
import { StyleSheet, View } from 'react-native';
import { MembersOnly } from '@/features/celestial/MembersOnly';
import { celestialEnabled } from '@/features/celestial/birthDetails';
import { aboutKm, Disclaimer, ReportLineCard } from '@/features/celestial/ReportParts';
import { useBirthChart } from '@/features/celestial/useBirthChart';
import { Button } from '@/ui/Button';
import { Card } from '@/ui/Card';
import { Screen } from '@/ui/Screen';
import { Skeleton } from '@/ui/Skeleton';
import { Text } from '@/ui/Text';
import { theme } from '@/ui/theme';
import { t } from '@/i18n';

/**
 * A Celestial Atlas reading for one place: the lines within 500 km (nearest first, with their
 * interpretations), lines crossing nearby, and the themes the place leans towards. Worked out on the
 * phone; nothing is sent anywhere.
 */
function CelestialReportScreenInner() {
  const router = useRouter();
  const params = useLocalSearchParams<{
    lat?: string;
    lng?: string;
    name?: string;
    /** The saved place this reading is for, if it is one. */
    placeId?: string;
  }>();
  const placeId = typeof params.placeId === 'string' ? params.placeId : null;
  const lat = Number(params.lat);
  const lng = Number(params.lng);
  const valid = Number.isFinite(lat) && Number.isFinite(lng);
  const name = params.name || 'This place';
  const birth = useBirthChart();
  const report = useMemo(
    () => (birth.status === 'ready' && valid ? locationReport(birth.chart, { lat, lng }) : null),
    [birth, valid, lat, lng],
  );
  const close = () => (router.canGoBack() ? router.back() : router.replace('/atlas'));

  if (!celestialEnabled()) return <Redirect href="/atlas" />;

  return (
    <Screen
      eyebrow="Celestial Atlas"
      title={name}
      subtitle="What this place may bring up for you"
      accessory={<Button label={t('Done')} variant="ghost" onPress={close} />}
    >
      {birth.status === 'loading' ? (
        <Skeleton height={200} />
      ) : birth.status === 'unavailable' ? (
        <Text variant="body">{birth.message}</Text>
      ) : birth.status !== 'ready' || !report ? (
        <Card>
          <View style={styles.section}>
            <Text variant="body">
              {birth.status === 'none'
                ? 'Add your birth details to read what places may hold for you.'
                : !valid
                  ? 'This place has no position on the map.'
                  : 'Add a birth time, even a rough one, to read your lines here.'}
            </Text>
            {valid ? (
              <Button
                label={birth.status === 'none' ? 'Add birth details' : 'Add a birth time'}
                variant="secondary"
                onPress={() => router.push('/celestial/birth')}
              />
            ) : null}
          </View>
        </Card>
      ) : (
        <>
          <Card tone="parchment">
            <View style={styles.section}>
              {report.themes.length > 0 ? (
                <>
                  <Text variant="label">Leans towards</Text>
                  <Text variant="lead">{themeList(report.themes)}</Text>
                </>
              ) : (
                <Text variant="body">
                  None of your lines pass within 500 km. Places away from your lines are often seen
                  as open ground: what you bring here matters most.
                </Text>
              )}
              {birth.birth.timeAccuracy === 'window' ? (
                <Text variant="caption" color={theme.color.textSecondary}>
                  Your birth time is a window, so read these distances loosely.
                </Text>
              ) : null}
            </View>
          </Card>

          {report.lines.map((l) => (
            <ReportLineCard key={`${l.body}-${l.angle}`} line={l} />
          ))}

          {report.crossings.length > 0 ? (
            <Card>
              <View style={styles.section}>
                <Text variant="h3">Where lines meet</Text>
                {report.crossings.slice(0, 5).map((c) => (
                  <Text
                    key={`${c.a.body}${c.a.angle}${c.b.body}${c.b.angle}${c.lat}`}
                    variant="bodySm"
                  >
                    {BODY_NAMES[c.a.body]} {c.a.angle} meets {BODY_NAMES[c.b.body]} {c.b.angle},{' '}
                    {aboutKm(c.km)}
                  </Text>
                ))}
                <Text variant="caption" color={theme.color.textSecondary}>
                  Where two lines cross, both qualities may be felt together.
                </Text>
              </View>
            </Card>
          ) : null}

          <Button
            label="Ask the atlas"
            onPress={() =>
              router.push({
                pathname: '/celestial/ask',
                params: {
                  lat: String(lat),
                  lng: String(lng),
                  name,
                  ...(placeId ? { placeId } : {}),
                },
              })
            }
          />
          <Button
            variant="secondary"
            label="Write a reflection"
            onPress={() =>
              router.push({
                pathname: '/moment/new',
                params: {
                  ...(placeId ? { destinationId: placeId } : {}),
                  title: `${name}: a celestial reflection`,
                  body: `${report.lines[0]?.interpretation.invitation ?? 'What do you hope this place holds for you?'}

`,
                  tags: 'celestial',
                },
              })
            }
          />
          {!placeId ? (
            <Button
              label="Save to my places"
              variant="secondary"
              onPress={() =>
                router.push({
                  pathname: '/place/new',
                  params: {
                    lat: String(lat),
                    lng: String(lng),
                    name: params.name ?? '',
                    intention: report.themes.length
                      ? `Celestial Atlas: leans towards ${themeList(report.themes)}`
                      : 'Celestial Atlas',
                    tags: 'celestial',
                  },
                })
              }
            />
          ) : null}
          <Button
            label="Compare with other places"
            variant="secondary"
            onPress={() =>
              router.push({
                pathname: '/celestial/compare',
                params: { lat: String(lat), lng: String(lng), name },
              })
            }
          />
          <Disclaimer />
        </>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({ section: { gap: theme.space.sm } });

export default function CelestialReportScreen() {
  return (
    <MembersOnly>
      <CelestialReportScreenInner />
    </MembersOnly>
  );
}
