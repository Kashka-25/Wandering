import { ValidationError } from '@wandering/local-data';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useData } from '@/data/DataProvider';
import { PLAN_STEPS, STEP_COPY } from '@/features/expeditions/planningTrail';
import { Button } from '@/ui/Button';
import { formatDay, today } from '@/ui/calendar';
import { Card } from '@/ui/Card';
import { DateField } from '@/ui/DateField';
import { Screen } from '@/ui/Screen';
import { Text } from '@/ui/Text';
import { TextField } from '@/ui/TextField';
import { theme } from '@/ui/theme';
import { t } from '@/i18n';

/**
 * Start an expedition (ADR 0021): just a name, then the five planning steps one at a time. Each
 * can be skipped, and the trail on the expedition shows what's left.
 *
 * With `?past=1`, record a trip you've already taken (Cassidy, 30 Nov 2026): a name and its dates,
 * saved as completed (it earns its stamp), then straight to the trip to add places and photos.
 */
export default function NewExpeditionScreen() {
  const router = useRouter();
  const past = useLocalSearchParams<{ past?: string }>().past === '1';
  const { state, notifyLocalChange } = useData();
  const [title, setTitle] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const close = () => (router.canGoBack() ? router.back() : router.replace('/plan'));

  const start = async () => {
    if (state.status !== 'ready') return;
    setBusy(true);
    setError(null);
    try {
      if (past) {
        if (startDate && endDate && endDate < startDate) {
          setError('The trip ends before it starts. Check the dates.');
          setBusy(false);
          return;
        }
        const x = await state.expeditions.create({
          title,
          startDate: startDate || null,
          endDate: endDate || null,
          status: 'completed',
          completedOn: endDate || startDate || formatDay(today()),
        });
        notifyLocalChange();
        router.replace({ pathname: '/expedition/[id]', params: { id: x.id } });
        return;
      }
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

  if (past) {
    return (
      <Screen
        eyebrow="A past trip"
        title="Where have you been?"
        subtitle="Name the trip and when it was. Then add the places you went, with photos and memories."
        accessory={<Button label={t('Cancel')} variant="ghost" onPress={close} />}
      >
        <Card tone="parchment">
          <View style={styles.section}>
            <TextField
              label={t('Title')}
              value={title}
              onChangeText={setTitle}
              maxLength={200}
              placeholder="Northern Rivers, 2024"
              error={error ?? undefined}
            />
            <DateField
              label="Started"
              value={startDate}
              onChange={setStartDate}
              max={formatDay(today())}
              placeholder="Choose the date"
            />
            <DateField
              label={t('Ended')}
              value={endDate}
              onChange={setEndDate}
              max={formatDay(today())}
              placeholder="Choose the date"
            />
            <Button label="Save this trip" onPress={() => void start()} loading={busy} />
          </View>
        </Card>
      </Screen>
    );
  }

  return (
    <Screen
      eyebrow={t('New expedition')}
      title="Where to next?"
      subtitle="Give it a name. Five short steps will chart it, and earn it a stamp in your passport."
      accessory={<Button label={t('Cancel')} variant="ghost" onPress={close} />}
    >
      <Card tone="parchment">
        <View style={styles.section}>
          <TextField
            label={t('Title')}
            value={title}
            onChangeText={setTitle}
            maxLength={200}
            placeholder="India, Bali, home"
            error={error ?? undefined}
          />
          <View style={styles.steps}>
            {PLAN_STEPS.map((s, i) => (
              <Text key={s} variant="bodySm" color={theme.color.textSecondary}>
                {i + 1}. {STEP_COPY[s].title}
              </Text>
            ))}
          </View>
          <Button label="Start planning" onPress={() => void start()} loading={busy} />
        </View>
      </Card>
    </Screen>
  );
}

const styles = StyleSheet.create({
  section: { gap: theme.space.md },
  steps: { gap: 2 },
});
