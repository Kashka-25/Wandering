import { useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Alert, Platform, StyleSheet, View } from 'react-native';
import { useSignedIn } from '@/features/auth/AuthProvider';
import {
  block,
  person,
  removeFriend,
  report,
  REPORT_REASONS,
  respond,
  sendRequest,
  type Person,
  type ReportReason,
} from '@/features/social/friendsApi';
import { PersonAvatar } from '@/features/social/PersonAvatar';
import { Button } from '@/ui/Button';
import { Card } from '@/ui/Card';
import { ChoiceGroup } from '@/ui/ChoiceGroup';
import { Screen } from '@/ui/Screen';
import { Skeleton } from '@/ui/Skeleton';
import { ErrorState } from '@/ui/StateViews';
import { Text } from '@/ui/Text';
import { TextField } from '@/ui/TextField';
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

/** Someone's card: who they are, how you're connected, and the controls that keep you safe. */
export default function PersonScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { client, userId } = useSignedIn();
  const [p, setP] = useState<Person | null | undefined>(undefined);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<{ text: string; tone: 'ok' | 'error' } | null>(null);
  const [busy, setBusy] = useState(false);
  const [reporting, setReporting] = useState(false);
  const [reason, setReason] = useState<ReportReason>('spam');
  const [details, setDetails] = useState('');

  const close = () => (router.canGoBack() ? router.back() : router.replace('/friends'));
  const load = useCallback(async () => {
    setError(null);
    try {
      setP(await person(client, String(id)));
    } catch (e) {
      setError((e as Error).message);
    }
  }, [client, id]);
  useEffect(() => {
    void load();
  }, [load]);

  const act = async (fn: () => Promise<unknown>, ok?: string) => {
    setBusy(true);
    setNote(null);
    try {
      await fn();
      await load();
      if (ok) setNote({ text: ok, tone: 'ok' });
    } catch (e) {
      setNote({ text: (e as Error).message, tone: 'error' });
    } finally {
      setBusy(false);
    }
  };

  if (error)
    return (
      <Screen
        title={t('Profile')}
        accessory={<Button label={t('Close')} variant="ghost" onPress={close} />}
      >
        <Card>
          <ErrorState message={error} onRetry={() => void load()} />
        </Card>
      </Screen>
    );
  if (p === undefined)
    return (
      <Screen
        title={t('Profile')}
        accessory={<Button label={t('Close')} variant="ghost" onPress={close} />}
      >
        <Card>
          <Skeleton height={120} />
        </Card>
      </Screen>
    );
  if (p === null)
    return (
      <Screen
        title={t('Profile')}
        accessory={<Button label={t('Close')} variant="ghost" onPress={close} />}
      >
        <Card>
          <ErrorState
            title={t('This profile isn’t available')}
            message={t('It may have been removed.')}
          />
        </Card>
      </Screen>
    );

  const askBlock = async () => {
    const ok = await confirm(
      t('Block {display_name}?', { display_name: p.display_name }),
      t(
        'You stop being friends, they’re removed from your groups, and neither of you can find or see the other. They aren’t told.',
      ),
      t('Block'),
    );
    if (!ok) return;
    setBusy(true);
    try {
      await block(client, userId, p.id);
      close();
    } catch (e) {
      setNote({ text: (e as Error).message, tone: 'error' });
      setBusy(false);
    }
  };
  const askUnfriend = async () => {
    const ok = await confirm(
      t('Remove {display_name} as a friend?', { display_name: p.display_name }),
      t('They stop seeing anything you share with friends. They aren’t told.'),
      t('Remove'),
    );
    if (ok) await act(() => removeFriend(client, p.id), t('You’re no longer friends.'));
  };
  const sendReport = () =>
    act(async () => {
      await report(client, p.id, reason, details.trim() || undefined);
      setReporting(false);
      setDetails('');
    }, t('Thanks. Your report was sent privately. They aren’t told who sent it.'));

  return (
    <Screen
      title={p.display_name}
      subtitle={`@${p.handle}`}
      accessory={<Button label={t('Close')} variant="ghost" onPress={close} />}
    >
      <Card tone="parchment">
        <View style={styles.header}>
          <PersonAvatar id={p.id} name={p.display_name} photoAt={p.avatar_updated_at} size={88} />
          <Text variant="bodySm" color={theme.color.textSecondary} style={styles.center}>
            {p.relation === 'friends'
              ? t('You’re friends. They see only what you choose to share with them.')
              : p.relation === 'requested'
                ? t('You sent a friend request.')
                : p.relation === 'incoming'
                  ? t('{display_name} would like to be friends.', { display_name: p.display_name })
                  : t('You’re not friends.')}
          </Text>
          {p.relation === 'none' ? (
            <Button
              label={t('Add friend')}
              onPress={() => void act(() => sendRequest(client, p.id), t('Request sent.'))}
              loading={busy}
            />
          ) : p.relation === 'incoming' ? (
            <View style={styles.row}>
              <View style={styles.grow}>
                <Button
                  label={t('Accept')}
                  onPress={() =>
                    void act(() => respond(client, p.id, true), t('You’re now friends.'))
                  }
                  loading={busy}
                />
              </View>
              <View style={styles.grow}>
                <Button
                  label={t('Decline')}
                  variant="secondary"
                  onPress={() => void act(() => respond(client, p.id, false))}
                />
              </View>
            </View>
          ) : p.relation === 'requested' ? (
            <Button
              label={t('Cancel request')}
              variant="secondary"
              onPress={() => void act(() => removeFriend(client, p.id), t('Request cancelled.'))}
              loading={busy}
            />
          ) : (
            <Button
              label={t('Remove friend')}
              variant="secondary"
              onPress={() => void askUnfriend()}
              loading={busy}
            />
          )}
          {note ? (
            <Text
              variant="bodySm"
              color={note.tone === 'ok' ? theme.palette.olive[600] : theme.color.danger}
              accessibilityRole="alert"
            >
              {note.text}
            </Text>
          ) : null}
        </View>
      </Card>

      <Card>
        <View style={styles.section}>
          <Text variant="h3">{t('Safety')}</Text>
          {reporting ? (
            <>
              <ChoiceGroup
                label={t('What’s wrong?')}
                value={reason}
                options={REPORT_REASONS.map((r) => ({ value: r.value, label: r.label }))}
                onChange={setReason}
              />
              <TextField
                label={t('Anything else (optional)')}
                value={details}
                onChangeText={setDetails}
                maxLength={1000}
                multiline
              />
              <Button
                label={t('Send report')}
                variant="destructive"
                onPress={() => void sendReport()}
                loading={busy}
              />
              <Button label={t('Cancel')} variant="ghost" onPress={() => setReporting(false)} />
            </>
          ) : (
            <>
              <Button
                label={t('Report {display_name}', { display_name: p.display_name })}
                variant="secondary"
                onPress={() => setReporting(true)}
              />
              <Button
                label={t('Block {display_name}', { display_name: p.display_name })}
                variant="destructive"
                onPress={() => void askBlock()}
              />
            </>
          )}
        </View>
      </Card>
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: { alignItems: 'center', gap: theme.space.md },
  center: { textAlign: 'center' },
  section: { gap: theme.space.md },
  row: { flexDirection: 'row', gap: theme.space.sm, alignSelf: 'stretch' },
  grow: { flex: 1 },
});
