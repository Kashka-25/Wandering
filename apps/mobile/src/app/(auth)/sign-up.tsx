import { useRouter } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useAuth } from '@/features/auth/AuthProvider';
import { signUp } from '@/features/auth/authActions';
import {
  MIN_PASSWORD_LENGTH,
  validateSignUp,
  type FieldErrors,
  type SignUpInput,
} from '@/features/auth/validation';
import { Button } from '@/ui/Button';
import { Card } from '@/ui/Card';
import { BrandLogo } from '@/ui/BrandLogo';
import { Screen } from '@/ui/Screen';
import { EmptyState } from '@/ui/StateViews';
import { Text } from '@/ui/Text';
import { TextField } from '@/ui/TextField';
import { theme } from '@/ui/theme';
import { t } from '@/i18n';

const empty: SignUpInput = {
  displayName: '',
  handle: '',
  email: '',
  password: '',
  confirmPassword: '',
};

export default function SignUpScreen() {
  const { client } = useAuth();
  const router = useRouter();
  const [form, setForm] = useState<SignUpInput>(empty);
  const [errors, setErrors] = useState<FieldErrors<keyof SignUpInput>>({});
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirmSent, setConfirmSent] = useState(false);

  const set = (k: keyof SignUpInput) => (v: string) => setForm((f) => ({ ...f, [k]: v }));

  const submit = async () => {
    const e = validateSignUp(form);
    setErrors(e);
    if (Object.keys(e).length > 0 || !client) return;
    setBusy(true);
    setMessage(null);
    const r = await signUp(client, form);
    setBusy(false);
    if (!r.ok) setMessage(r.message);
    else if (r.needsConfirmation) setConfirmSent(true);
    // Otherwise the new session arrives through AuthProvider and the router opens the Atlas.
  };

  if (confirmSent) {
    return (
      <Screen title={t('Check your email')}>
        <EmptyState
          title={t('One more step')}
          message={t('We sent a confirmation link to {email}. Open it, then sign in.', {
            email: form.email.trim(),
          })}
          action={{ label: t('Back to sign in'), onPress: () => router.replace('/sign-in') }}
        />
      </Screen>
    );
  }

  return (
    <Screen
      hero={<BrandLogo />}
      eyebrow={t('Wandering')}
      title={t('Create your account')}
      subtitle={t('Your atlas is private to you.')}
    >
      <Card tone="parchment">
        <View style={styles.form}>
          <TextField
            label={t('Your name')}
            value={form.displayName}
            onChangeText={set('displayName')}
            error={errors.displayName}
            autoComplete="name"
            textContentType="name"
          />
          <TextField
            label={t('Handle (optional)')}
            value={form.handle}
            onChangeText={set('handle')}
            error={errors.handle}
            hint={t('How friends find you, e.g. amelia_e. You can change it later.')}
            autoCapitalize="none"
            autoComplete="username"
          />
          <TextField
            label={t('Email')}
            value={form.email}
            onChangeText={set('email')}
            error={errors.email}
            autoCapitalize="none"
            autoComplete="email"
            keyboardType="email-address"
            textContentType="emailAddress"
          />
          <TextField
            label={t('Password')}
            value={form.password}
            onChangeText={set('password')}
            error={errors.password}
            hint={t('At least {min} characters.', { min: MIN_PASSWORD_LENGTH })}
            secureTextEntry
            autoComplete="new-password"
            textContentType="newPassword"
          />
          <TextField
            label={t('Confirm password')}
            value={form.confirmPassword}
            onChangeText={set('confirmPassword')}
            error={errors.confirmPassword}
            secureTextEntry
            autoComplete="new-password"
            textContentType="newPassword"
          />
          <Text variant="caption" color={theme.color.textSecondary}>
            {t('Location sharing and journey tracking stay off until you turn them on.')}
          </Text>
          <Button label={t('Create account')} onPress={() => void submit()} loading={busy} />
          {message ? (
            <Text variant="bodySm" color={theme.color.danger} accessibilityRole="alert">
              {message}
            </Text>
          ) : null}
        </View>
      </Card>
      <View style={styles.footer}>
        <Button
          label={t('I already have an account')}
          variant="ghost"
          onPress={() => router.replace('/sign-in')}
        />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  form: { gap: theme.space.lg },
  footer: { alignItems: 'center' },
});
