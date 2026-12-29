import { useLocalSearchParams, useRouter } from 'expo-router';
import { useData } from '@/data/DataProvider';
import { MomentEditor } from '@/features/journal/MomentEditor';
import { Button } from '@/ui/Button';
import { Card } from '@/ui/Card';
import { Screen } from '@/ui/Screen';
import { Text } from '@/ui/Text';
import { theme } from '@/ui/theme';
import { t } from '@/i18n';

export default function NewMomentScreen() {
  const params = useLocalSearchParams<{
    destinationId?: string;
    title?: string;
    body?: string;
    tags?: string;
    date?: string;
  }>();
  const text = (v: unknown) => (typeof v === 'string' ? v : undefined);
  const router = useRouter();
  const { state } = useData();
  const close = () => (router.canGoBack() ? router.back() : router.replace('/journal'));
  return (
    <Screen
      title={t('New Moment')}
      subtitle={t('Private to you.')}
      accessory={<Button label={t('Cancel')} variant="ghost" onPress={close} />}
    >
      <Card tone="parchment">
        {state.status === 'ready' ? (
          <MomentEditor
            start={{
              destinationId: typeof params.destinationId === 'string' ? params.destinationId : null,
              title: text(params.title),
              body: text(params.body),
              tags: text(params.tags)?.split(',').filter(Boolean),
              date: text(params.date),
            }}
            onSaved={() => close()}
          />
        ) : (
          <Text variant="body" color={theme.color.textSecondary}>
            {state.status === 'unavailable' || state.status === 'error'
              ? state.message
              : t('Opening your saved data…')}
          </Text>
        )}
      </Card>
    </Screen>
  );
}
