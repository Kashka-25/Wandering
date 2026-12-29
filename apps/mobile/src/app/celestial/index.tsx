import { computeChart, locationReport, themeList } from '@wandering/celestial';
import { Redirect, useRouter } from 'expo-router';
import { useMemo, useState } from 'react';
import { Linking, StyleSheet, View } from 'react-native';
import { rowanBirthInput } from '@/demo/rowanBirth';
import { useSignedIn } from '@/features/auth/AuthProvider';
import { celestialEnabled } from '@/features/celestial/birthDetails';
import {
  accessWords,
  claimKofiPayment,
  kofiUrl,
  redeemGiftCode,
  useMembership,
} from '@/features/celestial/membership';
import { Disclaimer, ReportLineCard } from '@/features/celestial/ReportParts';
import { useIsOffline } from '@/lib/useIsOffline';
import { Button } from '@/ui/Button';
import { Card } from '@/ui/Card';
import { Screen } from '@/ui/Screen';
import { Skeleton } from '@/ui/Skeleton';
import { Text } from '@/ui/Text';
import { TextField } from '@/ui/TextField';
import { theme } from '@/ui/theme';
import { t } from '@/i18n';

const INCLUDES = [
  'Your own planetary lines on the Atlas: Simple or all 40',
  'A reading for any place: what it may bring up for you',
  'Compare places by what they lean towards',
  'Your celestial connection on places and expeditions',
  'Ask the atlas questions about places',
];

/** A sample reading for the fictional traveller Rowan Avery, so people can see what they'd get. */
function useSample() {
  return useMemo(() => {
    const chart = computeChart(new Date(rowanBirthInput().utcInstant ?? ''));
    const lisbon = { lat: 38.7223, lng: -9.1393 };
    return locationReport(chart, lisbon);
  }, []);
}

/**
 * The Celestial Atlas home: for members, their membership and the way in; for everyone else, a
 * preview, the monthly Ko-fi membership, gift codes, and claiming a payment made with another email.
 */
export default function CelestialHomeScreen() {
  const router = useRouter();
  const { client, session } = useSignedIn();
  const offline = useIsOffline();
  const { access, refresh } = useMembership();
  const sample = useSample();
  const [code, setCode] = useState('');
  const [txn, setTxn] = useState('');
  const [showClaim, setShowClaim] = useState(false);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ text: string; tone: 'ok' | 'error' } | null>(null);
  const close = () => (router.canGoBack() ? router.back() : router.replace('/profile'));

  if (!celestialEnabled()) return <Redirect href="/profile" />;

  const run = async (fn: () => Promise<{ ok: boolean; message: string }>) => {
    setBusy(true);
    setNote(null);
    try {
      const r = await fn();
      setNote({ text: r.message, tone: r.ok ? 'ok' : 'error' });
      if (r.ok) await refresh();
    } finally {
      setBusy(false);
    }
  };

  const checkAgain = async () => {
    setBusy(true);
    setNote(null);
    const a = await refresh();
    setBusy(false);
    if (!a.member) {
      setNote({
        text: 'No membership yet. A Ko-fi payment can take a minute to arrive.',
        tone: 'error',
      });
    }
  };

  return (
    <Screen
      eyebrow={t('Wandering')}
      title="Celestial Atlas"
      subtitle="Where your planetary lines fall on Earth, and what places may bring up for you."
      accessory={<Button label={t('Done')} variant="ghost" onPress={close} />}
    >
      {!access ? (
        <Skeleton height={200} />
      ) : access.member ? (
        <Card tone="parchment">
          <View style={styles.section}>
            <Text variant="h3">{accessWords(access)}</Text>
            <Text variant="bodySm" color={theme.color.textSecondary}>
              Thank you for supporting Wandering. Ko-fi memberships renew each month; your access
              continues with each payment.
            </Text>
            <Button label="Ask your map" onPress={() => router.push('/celestial/ask-map')} />
            <Button
              label="Birth details"
              variant="secondary"
              onPress={() => router.push('/celestial/birth')}
            />
            <Button
              label="See my lines on the Atlas"
              variant="secondary"
              onPress={() => router.replace('/atlas')}
            />
            <Button
              label="What the lines mean"
              variant="ghost"
              onPress={() => router.push('/celestial/lines')}
            />
          </View>
        </Card>
      ) : (
        <>
          <Card>
            <View style={styles.section}>
              <Text variant="h3">Membership</Text>
              {INCLUDES.map((line) => (
                <Text key={line} variant="bodySm">
                  ✦ {line}
                </Text>
              ))}
              <Button
                label="What the lines mean"
                variant="ghost"
                size="compact"
                onPress={() => router.push('/celestial/lines')}
              />
              {kofiUrl() ? (
                <>
                  <Button
                    label="Join on Ko-fi"
                    onPress={() => void Linking.openURL(kofiUrl())}
                    disabled={offline}
                  />
                  <Text variant="caption" color={theme.color.textSecondary}>
                    A monthly Ko-fi membership. Use the email you use for Wandering
                    {session.user.email ? ` (${session.user.email})` : ''}, and your access starts
                    within a minute of paying.
                  </Text>
                  <Button
                    label="I’ve paid: check again"
                    variant="secondary"
                    onPress={() => void checkAgain()}
                    loading={busy}
                  />
                  {!showClaim ? (
                    <Button
                      label="Paid with a different email?"
                      variant="ghost"
                      size="compact"
                      onPress={() => setShowClaim(true)}
                    />
                  ) : (
                    <>
                      <TextField
                        label="Ko-fi transaction id"
                        value={txn}
                        onChangeText={setTxn}
                        autoCapitalize="none"
                        hint="It’s in your Ko-fi receipt email, and in the link on the receipt (txid=…)."
                      />
                      <Button
                        label="Claim my membership"
                        variant="secondary"
                        disabled={!txn.trim() || busy}
                        onPress={() => void run(() => claimKofiPayment(client, txn))}
                      />
                    </>
                  )}
                </>
              ) : (
                <Text variant="bodySm" color={theme.color.textSecondary}>
                  Memberships open soon.
                </Text>
              )}
            </View>
          </Card>

          <Card>
            <View style={styles.section}>
              <Text variant="label">Have a gift code?</Text>
              <TextField
                label="Gift code"
                value={code}
                onChangeText={setCode}
                autoCapitalize="characters"
                placeholder="e.g. MOON-HARBOUR-27"
              />
              <Button
                label="Redeem"
                variant="secondary"
                disabled={!code.trim() || busy}
                onPress={() => void run(() => redeemGiftCode(client, code))}
              />
            </View>
          </Card>

          <Card tone="parchment">
            <View style={styles.section}>
              <Text variant="label">A sample reading</Text>
              <Text variant="bodySm" color={theme.color.textSecondary}>
                For Rowan Avery, a fictional traveller, in Lisbon: it leans towards{' '}
                {themeList(sample.themes) || 'open ground'}.
              </Text>
            </View>
          </Card>
          {sample.lines.slice(0, 1).map((l) => (
            <ReportLineCard key={`${l.body}-${l.angle}`} line={l} />
          ))}
        </>
      )}

      {note ? (
        <Text
          variant="bodySm"
          color={note.tone === 'ok' ? theme.palette.olive[600] : theme.color.danger}
          accessibilityRole="alert"
        >
          {note.text}
        </Text>
      ) : null}
      <Disclaimer />
    </Screen>
  );
}

const styles = StyleSheet.create({ section: { gap: theme.space.sm } });
