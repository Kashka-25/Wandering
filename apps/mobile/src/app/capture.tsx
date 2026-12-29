import { useRouter } from 'expo-router';
import { CaptureSheet } from '@/features/capture/CaptureSheet';
import { Button } from '@/ui/Button';
import { Screen } from '@/ui/Screen';
import { t } from '@/i18n';

export default function CaptureRoute() {
  const router = useRouter();
  const close = () => (router.canGoBack() ? router.back() : router.replace('/atlas'));
  return (
    <Screen
      title={t('Capture')}
      subtitle={t('What would you like to keep or share?')}
      accessory={<Button label={t('Close')} variant="ghost" onPress={close} />}
    >
      <CaptureSheet />
    </Screen>
  );
}
