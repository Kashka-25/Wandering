import { usePathname, useRouter } from 'expo-router';
import { StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ActivityPill } from '@/ui/ActivityPill';
import { useJourneyRecorder } from './JourneyRecorder';

/**
 * "Recording journey", shown on every screen while a journey records (or is paused), so recording
 * is never invisible (PRODUCT_SPEC principle 7, DESIGN_SYSTEM §8). Tapping it opens the journey.
 * It hides on the journey's own screen, where the controls already are.
 */
export function RecordingPill() {
  const { active } = useJourneyRecorder();
  const router = useRouter();
  const path = usePathname();
  const insets = useSafeAreaInsets();
  if (!active || path === `/journey/${active.id}`) return null;
  return (
    <View
      pointerEvents="box-none"
      style={[styles.wrap, { bottom: insets.bottom + 92 }]}
      accessibilityLiveRegion="polite"
    >
      <ActivityPill
        kind="recording"
        onPress={() => router.push({ pathname: '/journey/[id]', params: { id: active.id } })}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { position: 'absolute', left: 0, right: 0, alignItems: 'center' },
});
