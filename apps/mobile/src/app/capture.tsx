import { useRouter } from 'expo-router';
import { CaptureSheet } from '@/features/capture/CaptureSheet';
import { Button } from '@/ui/Button';
import { Screen } from '@/ui/Screen';

export default function CaptureRoute() {
  const router = useRouter();
  const close = () => (router.canGoBack() ? router.back() : router.replace('/atlas'));
  return (
    <Screen
      title="Capture"
      subtitle="What would you like to keep or share?"
      accessory={<Button label="Close" variant="ghost" onPress={close} />}
    >
      <CaptureSheet />
    </Screen>
  );
}
