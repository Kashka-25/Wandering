import { useRouter } from 'expo-router';
import { useState } from 'react';
import { Linking, StyleSheet, View } from 'react-native';
import { useData } from '@/data/DataProvider';
import { useSignedIn } from '@/features/auth/AuthProvider';
import { saveSettings } from '@/features/privacy/privacyApi';
import { startAutomatic } from '@/location/automaticMode';
import { requestBackgroundLocation } from '@/location/backgroundTracker';
import { IS_WEB } from '@/lib/platformSupport';
import { AndroidOnlyScreen } from '@/ui/AndroidOnlyScreen';
import { Button } from '@/ui/Button';
import { Card } from '@/ui/Card';
import { Screen } from '@/ui/Screen';
import { Text } from '@/ui/Text';
import { theme } from '@/ui/theme';
import { t } from '@/i18n';

function Point({ title, children }: { title: string; children: string }) {
  return (
    <View style={styles.point}>
      <Text variant="label">{title}</Text>
      <Text variant="bodySm">{children}</Text>
    </View>
  );
}

export default function AutomaticJourneysScreen() {
  if (IS_WEB)
    return (
      <AndroidOnlyScreen
        eyebrow={t('Journeys')}
        title={t('Notice my journeys automatically')}
        feature="automaticJourneys"
        fallback="/privacy"
      />
    );
  return <AutomaticJourneys />;
}

/**
 * The explanation shown before automatic journeys are turned on (PRODUCT_SPEC J-2, J-5; ADR 0017;
 * Google Play's prominent-disclosure rule). Nothing is asked until the person chooses to continue.
 */
function AutomaticJourneys() {
  const router = useRouter();
  const { userId, client } = useSignedIn();
  const { state } = useData();
  const db = state.status === 'ready' ? state.db : null;
  const [step, setStep] = useState<'ask' | 'busy' | 'denied' | 'blocked' | 'failed'>('ask');

  const back = () => (router.canGoBack() ? router.back() : router.replace('/privacy'));

  const turnOn = async () => {
    setStep('busy');
    const r = await requestBackgroundLocation();
    if (r !== 'granted') return setStep(r);
    if (!(await startAutomatic(userId))) return setStep('failed');
    // A record of the choice on the account; the switch itself lives on this phone.
    await saveSettings(client, userId, db, { tracking_mode: 'automatic' }).catch(() => undefined);
    back();
  };

  return (
    <Screen
      eyebrow={t('Journeys')}
      title={t('Notice my journeys automatically')}
      accessory={<Button label={t('Not now')} variant="ghost" onPress={back} />}
    >
      <Card tone="parchment">
        <View style={styles.section}>
          <Text variant="body">
            {t(
              'Wandering can notice when you set off and arrive, and draw the journey for you to look over later. Here is exactly what that means.',
            )}
          </Text>
          <Point title={t('What')}>
            {t(
              'Your approximate location, about once a minute, and your precise path while you’re moving.',
            )}
          </Point>
          <Point title={t('When')}>
            {t(
              'All the time while this is on, including when Wandering is closed, until you turn it off.',
            )}
          </Point>
          <Point title={t('Why')}>
            {t('To notice journeys you didn’t start by hand, so your atlas fills in by itself.')}
          </Point>
          <Point title={t('Who sees it')}>
            {t(
              'Only you, on this phone. A noticed journey waits for you to review it. Nothing leaves your phone until you keep it, and it is never shared or shown to friends.',
            )}
          </Point>
          <Point title={t('How you know, and how it stops')}>
            {t(
              'A notification shows the whole time it’s on. Turn it off in Privacy & data and it stops at once. It uses some battery.',
            )}
          </Point>
        </View>
      </Card>

      <Card>
        <View style={styles.section}>
          {step === 'denied' ? (
            <Text variant="bodySm" color={theme.color.danger} accessibilityRole="alert">
              {t(
                'Background location wasn’t allowed, so automatic journeys stay off. You can still record journeys yourself.',
              )}
            </Text>
          ) : step === 'blocked' ? (
            <>
              <Text variant="bodySm" color={theme.color.danger} accessibilityRole="alert">
                {t(
                  'Location is set to not ask again. In your phone’s settings, choose Location → “Allow all the time” for Wandering, then come back.',
                )}
              </Text>
              <Button
                label={t('Open settings')}
                variant="secondary"
                onPress={() => void Linking.openSettings()}
              />
            </>
          ) : step === 'failed' ? (
            <Text variant="bodySm" color={theme.color.danger} accessibilityRole="alert">
              {t('Automatic journeys couldn’t start on this phone. Nothing was turned on.')}
            </Text>
          ) : (
            <Text variant="bodySm" color={theme.color.textSecondary}>
              {t(
                'Next, Android asks for your location. On the second screen choose “Allow all the time”.',
              )}
            </Text>
          )}
          <Button
            label={step === 'denied' || step === 'failed' ? t('Try again') : t('Turn on')}
            onPress={() => void turnOn()}
            loading={step === 'busy'}
          />
          <Button label={t('Keep it off')} variant="ghost" onPress={back} />
        </View>
      </Card>
    </Screen>
  );
}

const styles = StyleSheet.create({
  section: { gap: theme.space.md },
  point: { gap: 2 },
});
