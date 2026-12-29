import { useRouter } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Alert, Image, Platform, StyleSheet, View } from 'react-native';
import { useData } from '@/data/DataProvider';
import { removeLocalData } from '@/data/openLocalDatabase';
import { useSignedIn } from '@/features/auth/AuthProvider';
import { chooseAvatar, removeAvatar } from '@/features/profile/avatarApi';
import { useMyAvatar } from '@/features/profile/AvatarProvider';
import {
  initials,
  loadProfile,
  saveProfile,
  validateProfileEdit,
  type Profile,
  type ProfileEdit,
} from '@/features/profile/profileApi';
import { inviteFriend, versionLabel } from '@/features/beta/beta';
import { celestialEnabled } from '@/features/celestial/birthDetails';
import { useIsOffline } from '@/lib/useIsOffline';
import { Button } from '@/ui/Button';
import { Fold } from '@/ui/Fold';
import { Screen } from '@/ui/Screen';
import { Skeleton } from '@/ui/Skeleton';
import { ErrorState } from '@/ui/StateViews';
import { describeSync, SyncBadge } from '@/ui/SyncBadge';
import { Text } from '@/ui/Text';
import { TextField } from '@/ui/TextField';
import { theme } from '@/ui/theme';
import { deviceLanguage, LANGUAGE_NAMES, LANGUAGES, t, tn, type LanguageChoice } from '@/i18n';
import { useLanguage } from '@/i18n/LanguageProvider';
import { ChoiceGroup } from '@/ui/ChoiceGroup';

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
      setMessage({ text: t('Profile saved.'), tone: 'ok' });
    } else {
      if (r.field) setErrors({ [r.field]: r.message });
      setMessage({ text: r.message, tone: 'error' });
    }
  };

  const { url: avatar, refresh: refreshAvatar } = useMyAvatar();
  const [photoBusy, setPhotoBusy] = useState(false);
  const [photoNote, setPhotoNote] = useState<{ text: string; tone: 'ok' | 'error' } | null>(null);

  const changePhoto = async (action: 'choose' | 'remove') => {
    setPhotoBusy(true);
    setPhotoNote(null);
    const r =
      action === 'choose' ? await chooseAvatar(client, userId) : await removeAvatar(client, userId);
    setPhotoBusy(false);
    if (r.ok === 'cancelled') return;
    if (r.ok === false) {
      setPhotoNote({ text: r.message, tone: 'error' });
      return;
    }
    await refreshAvatar();
    setPhotoNote({
      text: action === 'choose' ? t('Photo updated.') : t('Photo removed.'),
      tone: 'ok',
    });
  };

  const signOut = async () => {
    await client.auth.signOut({ scope: 'local' });
  };

  const signOutAndRemove = async () => {
    const pending = syncStatus?.pending ?? 0;
    const warning =
      pending > 0
        ? tn(
            pending,
            '{count} change has not synced yet and will be lost.',
            '{count} changes have not synced yet and will be lost.',
          ) + ' '
        : '';
    const ok = await confirm(
      t('Remove your data from this phone?'),
      t(
        '{warning}Your account and everything already synced stay safe on the server. You can sign in again to download it.',
        { warning },
      ),
      t('Sign out and remove'),
    );
    if (!ok) return;
    await client.auth.signOut({ scope: 'local' }); // closes the database via DataProvider
    await removeLocalData(userId);
  };

  return (
    <Screen
      title={t('Profile')}
      subtitle={session.user.email ?? undefined}
      accessory={
        <Button
          label={t('Done')}
          variant="ghost"
          onPress={() => (router.canGoBack() ? router.back() : router.replace('/atlas'))}
        />
      }
    >
      {/* Everything sits in drop-downs: short, calm, and clear (Cassidy's feedback, 27 Nov 2026). */}
      <View style={styles.photoRow}>
        <View
          style={styles.avatar}
          accessibilityLabel={avatar ? t('Your profile photo') : t('No profile photo')}
        >
          {avatar ? (
            <Image
              source={{ uri: avatar }}
              style={styles.avatarImage}
              accessibilityIgnoresInvertColors
            />
          ) : (
            <Text variant="h2" color={theme.palette.parchment[50]}>
              {initials(edit.display_name || profile?.display_name || '')}
            </Text>
          )}
        </View>
        <View style={styles.grow}>
          <Text variant="h3">{profile?.display_name ?? ' '}</Text>
          {profile ? (
            <Text variant="bodySm" color={theme.color.textSecondary}>
              @{profile.handle}
            </Text>
          ) : null}
        </View>
      </View>

      <Fold title="Edit profile" summary={t('Photo, name, handle and bio')}>
        <View style={styles.photoActions}>
          <Button
            label={avatar ? t('Change photo') : t('Add a photo')}
            variant="secondary"
            onPress={() => void changePhoto('choose')}
            loading={photoBusy}
            disabled={offline}
          />
          {avatar ? (
            <Button
              label={t('Remove photo')}
              variant="ghost"
              onPress={() => void changePhoto('remove')}
              disabled={offline || photoBusy}
            />
          ) : null}
        </View>
        {photoNote ? (
          <Text
            variant="bodySm"
            color={photoNote.tone === 'ok' ? theme.palette.olive[600] : theme.color.danger}
            accessibilityRole="alert"
          >
            {photoNote.text}
          </Text>
        ) : null}
        {loadError ? (
          <ErrorState message={loadError} onRetry={() => void load()} />
        ) : !profile ? (
          <View style={styles.form} accessibilityLabel={t('Loading your profile')}>
            <Skeleton height={48} />
            <Skeleton height={48} />
            <Skeleton height={96} />
          </View>
        ) : (
          <View style={styles.form}>
            <TextField
              label={t('Name')}
              value={edit.display_name}
              onChangeText={(v) => setEdit((s) => ({ ...s, display_name: v }))}
              error={errors.display_name}
            />
            <TextField
              label={t('Handle')}
              value={edit.handle}
              onChangeText={(v) => setEdit((s) => ({ ...s, handle: v }))}
              error={errors.handle}
              autoCapitalize="none"
              hint={t('Friends find you by this.')}
            />
            <TextField
              label={t('Bio')}
              value={edit.bio}
              onChangeText={(v) => setEdit((s) => ({ ...s, bio: v }))}
              error={errors.bio}
              multiline
              maxLength={500}
            />
            <Text variant="caption" color={theme.color.textSecondary}>
              {t(
                'Other Wandering users see your photo, name, handle and bio. Your atlas and journal stay private.',
              )}
            </Text>
            <Button
              label={offline ? t('Connect to save changes') : t('Save profile')}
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
      </Fold>

      <LanguageCard />

      {celestialEnabled() ? (
        <Fold title="Celestial Atlas" summary="Your planetary lines on the map">
          <Button
            label="Open the Celestial Atlas"
            variant="secondary"
            onPress={() => router.push('/celestial')}
          />
        </Fold>
      ) : null}

      <Fold
        title={t('Privacy & data')}
        summary={t('Sharing defaults, export, deleting your account')}
      >
        <Button
          label={t('Open privacy & data')}
          variant="secondary"
          onPress={() => router.push('/privacy')}
        />
      </Fold>

      <Fold title={t('Testing Wandering')} summary={versionLabel()}>
        <Button
          label={t('Invite a friend')}
          variant="secondary"
          onPress={() => void inviteFriend(client, userId)}
        />
        <Button
          label={t('Send feedback')}
          variant="secondary"
          onPress={() => router.push('/feedback')}
        />
        <Text variant="caption" color={theme.color.textSecondary}>
          {versionLabel()}
        </Text>
      </Fold>

      <Fold
        title={t('This device')}
        summary={
          data.status === 'ready' && syncStatus
            ? describeSync(syncStatus, offline).label
            : data.status === 'unavailable' || data.status === 'error'
              ? data.message
              : t('Opening your saved data…')
        }
      >
        {data.status === 'ready' && syncStatus ? (
          <SyncBadge status={syncStatus} offline={offline} />
        ) : null}
        <Button label={t('Sign out')} variant="secondary" onPress={() => void signOut()} />
        <Button
          label={t('Sign out and remove my data from this phone')}
          variant="destructive"
          onPress={() => void signOutAndRemove()}
        />
      </Fold>
    </Screen>
  );
}

/** Language: follows the phone (or browser) unless one is chosen here (ADR 0025). */
function LanguageCard() {
  const { choice, choose } = useLanguage();
  const device = LANGUAGE_NAMES[deviceLanguage()];
  return (
    <Fold
      title={t('Language')}
      summary={choice === 'system' ? device : LANGUAGE_NAMES[choice]}
      testID="language"
    >
      <ChoiceGroup<LanguageChoice>
        label={t('Language')}
        hint={t('Translations are new. Tell us through Send feedback if something reads oddly.')}
        options={[
          {
            value: 'system',
            label:
              Platform.OS === 'web'
                ? t('Browser language ({language})', { language: device })
                : t('Phone language ({language})', { language: device }),
          },
          ...LANGUAGES.map((l) => ({ value: l, label: LANGUAGE_NAMES[l] })),
        ]}
        value={choice}
        onChange={choose}
      />
    </Fold>
  );
}

const styles = StyleSheet.create({
  form: { gap: theme.space.lg },
  photoRow: { flexDirection: 'row', alignItems: 'center', gap: theme.space.lg },
  avatar: {
    width: 88,
    height: 88,
    borderRadius: 44,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: theme.palette.olive[600],
    borderWidth: 2,
    borderColor: theme.palette.gold[300],
  },
  avatarImage: { width: 88, height: 88 },
  photoActions: { gap: theme.space.sm },
  grow: { flex: 1, gap: 2 },
});
