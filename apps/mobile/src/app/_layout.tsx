import { Fraunces_400Regular_Italic, Fraunces_600SemiBold } from '@expo-google-fonts/fraunces';
import {
  Inter_400Regular,
  Inter_500Medium,
  Inter_600SemiBold,
  useFonts,
} from '@expo-google-fonts/inter';
import { Stack, type ErrorBoundaryProps } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { View } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { DataProvider } from '@/data/DataProvider';
import { DemoBar } from '@/demo/DemoBar';
import { IS_DEMO } from '@/demo/demoMode';
import { AvatarProvider } from '@/features/profile/AvatarProvider';
import { JourneyRecorderProvider } from '@/features/journeys/JourneyRecorder';
import { LiveShareProvider } from '@/features/social/LiveShare';
import { RecordingPill } from '@/features/journeys/RecordingPill';
import { AuthProvider, useAuth } from '@/features/auth/AuthProvider';
import { LanguageProvider, useLanguage } from '@/i18n/LanguageProvider';
import { supabase, supabaseConfigError } from '@/lib/supabase';
import { useIsOffline } from '@/lib/useIsOffline';
import { OfflineBanner } from '@/ui/OfflineBanner';
import { LaunchCompass } from '@/ui/LaunchCompass';
import { UpdateNotice } from '@/features/beta/UpdateNotice';
import { ErrorState } from '@/ui/StateViews';
import { theme } from '@/ui/theme';
import { t } from '@/i18n';

SplashScreen.preventAutoHideAsync().catch(() => undefined);

// No `anchor` here on purpose. Combined with the `/` redirect it pushed a
// second copy of the tabs onto the stack. Screens opened directly by deep
// link (e.g. /capture) handle having nothing beneath them.

export default function RootLayout() {
  return (
    <LanguageProvider>
      <AuthProvider client={supabase} configError={supabaseConfigError}>
        <AppShell />
      </AuthProvider>
    </LanguageProvider>
  );
}

function AppShell() {
  const [loaded, error] = useFonts({
    Fraunces_600SemiBold,
    Fraunces_400Regular_Italic,
    Inter_400Regular,
    Inter_500Medium,
    Inter_600SemiBold,
  });
  const { state, client } = useAuth();
  const { language } = useLanguage();
  const offline = useIsOffline();
  const authKnown = state.status !== 'loading';

  useEffect(() => {
    if ((loaded || error) && authKnown) SplashScreen.hideAsync().catch(() => undefined);
  }, [loaded, error, authKnown]);

  // Keep the splash screen until fonts and the saved session are known, so a signed-in user
  // never sees the sign-in screen flash. Font failure falls back to system fonts.
  if ((!loaded && !error) || !authKnown) return null;

  const signedIn = state.status === 'signedIn';

  return (
    <SafeAreaProvider>
      <StatusBar style="dark" />
      <DataProvider userId={signedIn ? state.userId : null} client={client}>
        <AvatarProvider>
          <JourneyRecorderProvider>
            <LiveShareProvider>
              {/* Keyed by language: choosing another one in Profile redraws every screen in it. */}
              <View key={language} style={{ flex: 1, backgroundColor: theme.color.background }}>
                {/* The web demo says on every screen that it shows example data and isn't released. */}
                {IS_DEMO ? <DemoBar /> : null}
                <Stack
                  screenOptions={{
                    headerShown: false,
                    contentStyle: { backgroundColor: theme.color.background },
                  }}
                >
                  {/* Personal and social screens are unreachable without a session. Signing out returns to sign-in. */}
                  <Stack.Protected guard={signedIn} redirectTo="/sign-in">
                    <Stack.Screen name="(tabs)" />
                    <Stack.Screen name="capture" options={{ presentation: 'modal' }} />
                    <Stack.Screen name="profile" />
                    <Stack.Screen name="privacy" />
                    <Stack.Screen name="place/new" options={{ presentation: 'modal' }} />
                    <Stack.Screen name="place/[id]" />
                    <Stack.Screen name="moment/new" options={{ presentation: 'modal' }} />
                    <Stack.Screen name="moment/[id]" />
                    <Stack.Screen name="check-in" options={{ presentation: 'modal' }} />
                    <Stack.Screen name="expedition/new" options={{ presentation: 'modal' }} />
                    <Stack.Screen name="expedition/[id]" />
                    <Stack.Screen name="expedition/booking" />
                    <Stack.Screen name="expedition/step" />
                    <Stack.Screen name="expedition/map" />
                    <Stack.Screen
                      name="expedition/stamp"
                      options={{ presentation: 'fullScreenModal', animation: 'fade' }}
                    />
                    <Stack.Screen name="passport" />
                    <Stack.Screen name="route/new" options={{ presentation: 'modal' }} />
                    <Stack.Screen name="route/[id]" />
                    <Stack.Screen name="journey/new" options={{ presentation: 'modal' }} />
                    <Stack.Screen name="journey/[id]" />
                    <Stack.Screen name="journey/background" options={{ presentation: 'modal' }} />
                    <Stack.Screen name="journey/automatic" options={{ presentation: 'modal' }} />
                    <Stack.Screen name="share" options={{ presentation: 'modal' }} />
                    <Stack.Screen name="story/new" options={{ presentation: 'modal' }} />
                    <Stack.Screen name="story/[id]" />
                    <Stack.Screen name="activity" />
                    <Stack.Screen name="feedback" options={{ presentation: 'modal' }} />
                    <Stack.Screen name="celestial/index" />
                    <Stack.Screen name="celestial/birth" />
                    <Stack.Screen name="celestial/report" />
                    <Stack.Screen name="celestial/compare" />
                    <Stack.Screen name="celestial/ask" />
                    <Stack.Screen name="celestial/ask-map" />
                    <Stack.Screen name="celestial/lines" />
                    <Stack.Screen name="friends/index" />
                    <Stack.Screen name="friends/groups" />
                    <Stack.Screen name="friends/blocked" />
                    <Stack.Screen name="person/[id]" />
                    <Stack.Screen name="demo" />
                  </Stack.Protected>
                  <Stack.Protected guard={!signedIn} redirectTo="/atlas">
                    <Stack.Screen name="(auth)" />
                  </Stack.Protected>
                  <Stack.Screen name="index" />
                  <Stack.Screen name="+not-found" />
                </Stack>
                <SafeAreaView
                  edges={['bottom']}
                  style={{ position: 'absolute', left: 0, right: 0, bottom: 72 }}
                  pointerEvents="none"
                >
                  <OfflineBanner visible={offline} />
                </SafeAreaView>
                {/* While a journey records, every screen says so (DESIGN_SYSTEM §8). */}
                <RecordingPill />
                {/* Live sharing shows as a pill on the two maps and a green dot on the profile
                    photo elsewhere (Cassidy's decision, 27 Nov 2026). */}
                {/* The still splash comes alive: the rose finds north, then fades into the app. */}
                <LaunchCompass />
                {/* A newer test build? Offer it (the test app isn't from a store). */}
                <UpdateNotice client={supabase} />
              </View>
            </LiveShareProvider>
          </JourneyRecorderProvider>
        </AvatarProvider>
      </DataProvider>
    </SafeAreaProvider>
  );
}

/** Route-level error boundary: a crash in one screen shows a recoverable error state, not a blank app. */
export function ErrorBoundary({ error, retry }: ErrorBoundaryProps) {
  return (
    <View style={{ flex: 1, justifyContent: 'center', backgroundColor: theme.color.background }}>
      <ErrorState
        message={
          __DEV__ ? error.message : t('This screen could not be shown. Your saved data is safe.')
        }
        onRetry={retry}
      />
    </View>
  );
}
