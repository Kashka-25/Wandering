import { useRouter } from 'expo-router';
import { Screen } from '@/ui/Screen';
import { EmptyState } from '@/ui/StateViews';
import { t } from '@/i18n';

export default function NotFound() {
  const router = useRouter();
  return (
    <Screen title={t('Off the map')}>
      <EmptyState
        title={t('This page doesn’t exist')}
        message={t('Even the best explorers take a wrong turn.')}
        action={{ label: t('Back to your atlas'), onPress: () => router.replace('/atlas') }}
      />
    </Screen>
  );
}
