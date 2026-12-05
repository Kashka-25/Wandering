import { useRouter } from 'expo-router';
import { useState } from 'react';
import { Linking, StyleSheet, View } from 'react-native';
import { requestBackgroundLocation } from '@/location/backgroundTracker';
import { IS_WEB } from '@/lib/platformSupport';
import { AndroidOnlyScreen } from '@/ui/AndroidOnlyScreen';
import { Button } from '@/ui/Button';
import { Card } from '@/ui/Card';
import { Screen } from '@/ui/Screen';
import { Text } from '@/ui/Text';
import { theme } from '@/ui/theme';

function Point({ title, children }: { title: string; children: string }) {
  return (
    <View style={styles.point}>
      <Text variant="label">{title}</Text>
      <Text variant="bodySm">{children}</Text>
    </View>
  );
}

export default function BackgroundDisclosureScreen() {
  if (IS_WEB)
    return (
      <AndroidOnlyScreen
        eyebrow="Journeys"
        title="Record with the screen off"
        feature="backgroundJourneys"
        fallback="/journey/new"
      />
    );
  return <BackgroundDisclosure />;
}

/**
 * The explanation shown before Android is asked for "Allow all the time" (PRODUCT_SPEC J-2,
 * PRIVACY_MODEL; Google Play's prominent-disclosure rule). It says what is collected, when, why,
 * who sees it and how it stops, and nothing is asked until the person chooses to continue.
 */
function BackgroundDisclosure() {
  const router = useRouter();
  const [state, setState] = useState<'ask' | 'busy' | 'denied' | 'blocked'>('ask');

  const back = (granted: boolean) =>
    router.canGoBack()
      ? router.back()
      : router.replace({ pathname: '/journey/new', params: granted ? { background: '1' } : {} });

  const allow = async () => {
    setState('busy');
    const r = await requestBackgroundLocation();
    if (r === 'granted') back(true);
    else setState(r);
  };

  return (
    <Screen
      eyebrow="Journeys"
      title="Recording with the screen off"
      accessory={<Button label="Not now" variant="ghost" onPress={() => back(false)} />}
    >
      <Card tone="parchment">
        <View style={styles.section}>
          <Text variant="body">
            To keep drawing your journey while your phone is in your pocket, Wandering needs to use
            your location in the background. Here is exactly what that means.
          </Text>
          <Point title="What">
            Your precise location: the path of the journey you’re recording.
          </Point>
          <Point title="When">
            Only while you’re recording a journey, including when the screen is off or Wandering is
            closed. Never at any other time.
          </Point>
          <Point title="Why">To draw your path, and work out its distance and time.</Point>
          <Point title="Who sees it">
            Only you. It’s kept privately on this phone, and synced to your private account when you
            save the journey. It is never shared, and never shown to friends.
          </Point>
          <Point title="How you know, and how it stops">
            A notification shows the whole time it’s recording. Pause or finish the journey in
            Wandering and recording stops at once.
          </Point>
        </View>
      </Card>

      <Card>
        <View style={styles.section}>
          {state === 'denied' ? (
            <Text variant="bodySm" color={theme.color.danger} accessibilityRole="alert">
              Background location wasn’t allowed. You can still record with Wandering open.
            </Text>
          ) : state === 'blocked' ? (
            <>
              <Text variant="bodySm" color={theme.color.danger} accessibilityRole="alert">
                Location is set to not ask again. In your phone’s settings, choose Location → “Allow
                all the time” for Wandering, then come back.
              </Text>
              <Button
                label="Open settings"
                variant="secondary"
                onPress={() => void Linking.openSettings()}
              />
            </>
          ) : (
            <Text variant="bodySm" color={theme.color.textSecondary}>
              Next, Android asks for your location. On the second screen choose “Allow all the
              time”.
            </Text>
          )}
          <Button
            label={state === 'denied' ? 'Ask again' : 'Continue'}
            onPress={() => void allow()}
            loading={state === 'busy'}
          />
          <Button
            label="Record only while Wandering is open"
            variant="ghost"
            onPress={() => back(false)}
          />
        </View>
      </Card>

      <Card>
        <View style={styles.section}>
          <Text variant="h3">On Samsung phones</Text>
          <Text variant="bodySm">
            If a recording stops when the screen is off, set Wandering’s battery use to
            “Unrestricted”: Settings → Apps → Wandering → Battery.
          </Text>
        </View>
      </Card>
    </Screen>
  );
}

const styles = StyleSheet.create({
  section: { gap: theme.space.md },
  point: { gap: 2 },
});
