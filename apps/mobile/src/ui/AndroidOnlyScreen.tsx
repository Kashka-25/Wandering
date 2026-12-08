import { useRouter, type Href } from 'expo-router';
import type { AndroidOnlyFeature } from '@/lib/platformSupport';
import { AndroidOnlyNote } from './AndroidOnlyNote';
import { Button } from './Button';
import { Screen } from './Screen';
import { t } from '@/i18n';

/** Shown on the web instead of a screen that only the Android app can offer (ADR 0019). */
export function AndroidOnlyScreen({
  eyebrow,
  title,
  feature,
  fallback,
}: {
  eyebrow: string;
  title: string;
  feature: AndroidOnlyFeature;
  fallback: Href;
}) {
  const router = useRouter();
  const back = () => (router.canGoBack() ? router.back() : router.replace(fallback));
  return (
    <Screen
      eyebrow={eyebrow}
      title={title}
      accessory={<Button label={t('Back')} variant="ghost" onPress={back} />}
    >
      <AndroidOnlyNote feature={feature} />
    </Screen>
  );
}
