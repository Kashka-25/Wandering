import { ValidationError } from '@wandering/local-data';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useData } from '@/data/DataProvider';
import { PLAN_STEPS, STEP_COPY } from '@/features/expeditions/planningTrail';
import { Button } from '@/ui/Button';
import { Card } from '@/ui/Card';
import { Screen } from '@/ui/Screen';
import { Text } from '@/ui/Text';
import { TextField } from '@/ui/TextField';
import { theme } from '@/ui/theme';
import { t } from '@/i18n';

/**
 * Start an expedition (ADR 0024): just a name, then the five planning steps one at a time. Each
 * can be skipped, and the trail on the expedition shows what's left.
 */
export default function NewExpeditionScreen() {
  const router = useRouter();
  const { state, notifyLocalChange } = useData();
  const [title, setTitle] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const close = () => (router.canGoBack() ? router.back() : router.replace('/plan'));

  const start = async () => {
    if (state.status !== 'ready') return;
    setBusy(true);
    setError(null);
    try {
      const x = await state.expeditions.create({ title });
      notifyLocalChange();
      router.replace({
        pathname: '/expedition/step',
        params: { id: x.id, step: 'dream', guided: '1' },
      });
    } catch (e) {
      setError(
        e instanceof ValidationError
          ? e.message
          : t('The expedition could not be saved on this phone.'),
      );
      setBusy(false);
    }
  };

  return (
    <Screen
      eyebrow={t('New expedition')}
      title={t('Where to next?')}
      subtitle={t(
        'Give it a name. Five short steps will chart it, and earn it a stamp in your passport.',
      )}
      accessory={<Button label={t('Cancel')} variant="ghost" onPress={close} />}
    >
      <Card tone="parchment">
        <View style={styles.section}>
          <TextField
            label={t('Title')}
            value={title}
            onChangeText={setTitle}
            maxLength={200}
            placeholder={t('India, Bali, home')}
            error={error ?? undefined}
          />
          <View style={styles.steps}>
            {PLAN_STEPS.map((s, i) => (
              <Text key={s} variant="bodySm" color={theme.color.textSecondary}>
                {i + 1}. {t(STEP_COPY[s].title)}
              </Text>
            ))}
          </View>
          <Button label={t('Start planning')} onPress={() => void start()} loading={busy} />
        </View>
      </Card>
    </Screen>
  );
}

const styles = StyleSheet.create({
  section: { gap: theme.space.md },
  steps: { gap: 2 },
});
