import { useRouter } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Alert, Platform, StyleSheet, View } from 'react-native';
import { useData } from '@/data/DataProvider';
import { removeLocalData } from '@/data/openLocalDatabase';
import { useSignedIn } from '@/features/auth/AuthProvider';
import {
  loadProfile,
  saveProfile,
  validateProfileEdit,
  type Profile,
  type ProfileEdit,
} from '@/features/profile/profileApi';
import { useIsOffline } from '@/lib/useIsOffline';
import { Button } from '@/ui/Button';
import { Card } from '@/ui/Card';
import { Screen } from '@/ui/Screen';
import { Skeleton } from '@/ui/Skeleton';
import { ErrorState } from '@/ui/StateViews';
import { SyncBadge } from '@/ui/SyncBadge';
import { Text } from '@/ui/Text';
import { TextField } from '@/ui/TextField';
import { theme } from '@/ui/theme';

function confirm(title: string, message: string, action: string): Promise<boolean> {
  if (Platform.OS === 'web')
    return Promise.resolve(globalThis.confirm?.(`${title}\n\n${message}`) ?? false);
  return new Promise((resolve) =>
    Alert.alert(title, message, [
      { text: 'Cancel', style: 'cancel', onPress: () => resolve(false) },
      { text: action, style: 'destructive', onPress: () => resolve(true) },
    ]),
  );
}

export default function ProfileScreen() {
  const { userId, client, session } = useSignedIn();
  const { state: data, syncStatus } = useData();
  const offline = useIsOffline();
  const router = useRouter();

  const [profile, setProfile] = useState<Profile | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [edit, setEdit] = useState<ProfileEdit>({ handle: '', display_name: '', bio: '' });
  const [errors, setErrors] = useState<Partial<Record<keyof ProfileEdit, string>>>({});
  const [message, setMessage] = useState<{ text: string; tone: 'ok' | 'error' } | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setLoadError(null);
    try {
      const p = await loadProfile(client, userId);
      setProfile(p);
      setEdit({ handle: p.handle, display_name: p.display_name, bio: p.bio ?? '' });
    } catch (e) {
      setLoadError((e as Error).message);
    }
  }, [client, userId]);

  useEffect(() => {
    void load();
  }, [load]);

  const save = async () => {
    const e = validateProfileEdit(edit);
    setErrors(e);
    if (Object.keys(e).length > 0) return;
    setBusy(true);
    setMessage(null);
    const r = await saveProfile(client, userId, edit);
    setBusy(false);
    if (r.ok) {
      setProfile(r.profile);
      setMessage({ text: 'Profile saved.', tone: 'ok' });
    } else {
      if (r.field) setErrors({ [r.field]: r.message });
      setMessage({ text: r.message, tone: 'error' });
    }
  };

  const signOut = async () => {
    await client.auth.signOut({ scope: 'local' });
  };

  const signOutAndRemove = async () => {
    const pending = syncStatus?.pending ?? 0;
    const warning =
      pending > 0
        ? `${pending} ${pending === 1 ? 'change has' : 'changes have'} not synced yet and will be lost. `
        : '';
    const ok = await confirm(
      'Remove your data from this phone?',
      `${warning}Your account and everything already synced stay safe on the server. You can sign in again to download it.`,
      'Sign out and remove',
    );
    if (!ok) return;
    await client.auth.signOut({ scope: 'local' }); // closes the database via DataProvider
    await removeLocalData(userId);
  };

  return (
    <Screen
      title="Profile"
      subtitle={session.user.email ?? undefined}
      accessory={
        <Button
          label="Done"
          variant="ghost"
          onPress={() => (router.canGoBack() ? router.back() : router.replace('/atlas'))}
        />
      }
    >
      <Card tone="parchment">
        {loadError ? (
          <ErrorState message={loadError} onRetry={() => void load()} />
        ) : !profile ? (
          <View style={styles.form} accessibilityLabel="Loading your profile">
            <Skeleton height={48} />
            <Skeleton height={48} />
            <Skeleton height={96} />
          </View>
        ) : (
          <View style={styles.form}>
            <TextField
              label="Name"
              value={edit.display_name}
              onChangeText={(v) => setEdit((s) => ({ ...s, display_name: v }))}
              error={errors.display_name}
            />
            <TextField
              label="Handle"
              value={edit.handle}
              onChangeText={(v) => setEdit((s) => ({ ...s, handle: v }))}
              error={errors.handle}
              autoCapitalize="none"
              hint="Friends find you by this."
            />
            <TextField
              label="Bio"
              value={edit.bio}
              onChangeText={(v) => setEdit((s) => ({ ...s, bio: v }))}
              error={errors.bio}
              multiline
              maxLength={500}
            />
            <Text variant="caption" color={theme.color.textSecondary}>
              Your name, handle and bio are visible to other Wandering users, except anyone you
              block. Everything in your atlas and journal stays private.
            </Text>
            <Button
              label={offline ? 'Connect to save changes' : 'Save profile'}
              onPress={() => void save()}
              loading={busy}
              disabled={offline}
            />
            {message ? (
              <Text
                variant="bodySm"
                color={message.tone === 'ok' ? theme.palette.olive[600] : theme.color.danger}
                accessibilityRole="alert"
              >
                {message.text}
              </Text>
            ) : null}
          </View>
        )}
      </Card>

      <Card>
        <View style={styles.section}>
          <Text variant="h3">Privacy & data</Text>
          <Text variant="bodySm" color={theme.color.textSecondary}>
            Sharing defaults, data export and account deletion.
          </Text>
          <Button
            label="Open privacy & data"
            variant="secondary"
            onPress={() => router.push('/privacy')}
          />
        </View>
      </Card>

      <Card>
        <View style={styles.section}>
          <Text variant="h3">This device</Text>
          {data.status === 'ready' && syncStatus ? (
            <SyncBadge status={syncStatus} offline={offline} />
          ) : data.status === 'unavailable' || data.status === 'error' ? (
            <Text variant="bodySm" color={theme.color.textSecondary}>
              {data.message}
            </Text>
          ) : (
            <Text variant="bodySm" color={theme.color.textSecondary}>
              Opening your saved data…
            </Text>
          )}
          <Button label="Sign out" variant="secondary" onPress={() => void signOut()} />
          <Button
            label="Sign out and remove my data from this phone"
            variant="destructive"
            onPress={() => void signOutAndRemove()}
          />
        </View>
      </Card>
    </Screen>
  );
}

const styles = StyleSheet.create({
  form: { gap: theme.space.lg },
  section: { gap: theme.space.md },
});
