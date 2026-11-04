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
import { useIsOffline } from '@/lib/useIsOffline';
import { OfflineBanner } from '@/ui/OfflineBanner';
import { ErrorState } from '@/ui/StateViews';
import { theme } from '@/ui/theme';

SplashScreen.preventAutoHideAsync().catch(() => undefined);

// No `anchor` here on purpose. Combined with the `/` → `/atlas` redirect it
// pushed a second copy of the tabs onto the stack. Screens opened directly
// by deep link (e.g. /capture) handle having nothing beneath them.

export default function RootLayout() {
  const [loaded, error] = useFonts({
    Fraunces_600SemiBold,
    Fraunces_400Regular_Italic,
    Inter_400Regular,
    Inter_500Medium,
    Inter_600SemiBold,
  });
  const offline = useIsOffline();

  useEffect(() => {
    if (loaded || error) SplashScreen.hideAsync().catch(() => undefined);
  }, [loaded, error]);

  // If fonts fail to load we continue with system fonts rather than blocking the app.
  if (!loaded && !error) return null;

  return (
    <SafeAreaProvider>
      <StatusBar style="dark" />
      <View style={{ flex: 1, backgroundColor: theme.color.background }}>
        <Stack
          screenOptions={{
            headerShown: false,
            contentStyle: { backgroundColor: theme.color.background },
          }}
        >
          <Stack.Screen name="(tabs)" />
          <Stack.Screen name="capture" options={{ presentation: 'modal' }} />
          <Stack.Screen name="+not-found" />
        </Stack>
        <SafeAreaView
          edges={['bottom']}
          style={{ position: 'absolute', left: 0, right: 0, bottom: 72 }}
          pointerEvents="none"
        >
          <OfflineBanner visible={offline} />
        </SafeAreaView>
      </View>
    </SafeAreaProvider>
  );
}

/** Route-level error boundary: a crash in one screen shows a recoverable error state, not a blank app. */
export function ErrorBoundary({ error, retry }: ErrorBoundaryProps) {
  return (
    <View style={{ flex: 1, justifyContent: 'center', backgroundColor: theme.color.background }}>
      <ErrorState
        message={
          __DEV__ ? error.message : 'This screen could not be shown. Your saved data is safe.'
        }
        onRetry={retry}
      />
    </View>
  );
}
