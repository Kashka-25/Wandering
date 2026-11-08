import { useRouter } from 'expo-router';
import { Screen } from '@/ui/Screen';
import { EmptyState } from '@/ui/StateViews';

export default function NotFound() {
  const router = useRouter();
  return (
    <Screen title="Off the map">
      <EmptyState
        title="This page doesn’t exist"
        message="Even the best explorers take a wrong turn."
        action={{ label: 'Back to your atlas', onPress: () => router.replace('/atlas') }}
      />
    </Screen>
  );
}
