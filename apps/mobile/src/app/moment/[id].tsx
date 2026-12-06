import { useLocalSearchParams, useRouter } from 'expo-router';
import { Alert, Platform, StyleSheet, View } from 'react-native';
import { useData } from '@/data/DataProvider';
import { useLocalQuery } from '@/data/useLocalQuery';
import { MomentEditor } from '@/features/journal/MomentEditor';
import { Button } from '@/ui/Button';
import { Card } from '@/ui/Card';
import { Screen } from '@/ui/Screen';
import { Skeleton } from '@/ui/Skeleton';
import { ErrorState } from '@/ui/StateViews';
import { theme } from '@/ui/theme';
import { t } from '@/i18n';

function confirm(title: string, message: string, action: string): Promise<boolean> {
  if (Platform.OS === 'web')
    return Promise.resolve(globalThis.confirm?.(`${title}\n\n${message}`) ?? false);
  return new Promise((resolve) =>
    Alert.alert(title, message, [
      { text: t('Cancel'), style: 'cancel', onPress: () => resolve(false) },
      { text: action, style: 'destructive', onPress: () => resolve(true) },
    ]),
  );
}

export default function MomentScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { state, notifyLocalChange } = useData();
  const moment = useLocalQuery((d) => d.moments.get(String(id)), [id]);
  const close = () => (router.canGoBack() ? router.back() : router.replace('/journal'));

  const remove = async () => {
    if (state.status !== 'ready' || moment.status !== 'ready' || !moment.data) return;
    if (
      !(await confirm(t('Delete this Moment?'), t('It is removed from every device.'), t('Delete')))
    )
      return;
    await state.moments.remove(moment.data.id);
    notifyLocalChange();
    close();
  };

  return (
    <Screen
      title={t('Moment')}
      accessory={<Button label={t('Close')} variant="ghost" onPress={close} />}
    >
      {moment.status === 'loading' ? (
        <Card>
          <View style={styles.gap} accessibilityLabel={t('Loading the Moment')}>
            <Skeleton height={48} />
            <Skeleton height={120} />
          </View>
        </Card>
      ) : moment.status === 'unavailable' ? (
        <Card>
          <ErrorState message={moment.message} />
        </Card>
      ) : !moment.data ? (
        <Card>
          <ErrorState
            title={t('This Moment isn’t here')}
            message={t('It may have been deleted on another device.')}
          />
        </Card>
      ) : (
        <>
          <Card tone="parchment">
            <MomentEditor key={moment.data.id} moment={moment.data} onSaved={() => close()} />
          </Card>
          <Card>
            <Button
              label={t('Delete this Moment')}
              variant="destructive"
              onPress={() => void remove()}
            />
          </Card>
        </>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({ gap: { gap: theme.space.md } });
