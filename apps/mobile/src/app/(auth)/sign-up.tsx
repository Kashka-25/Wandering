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
      <Screen title="Check your email">
        <EmptyState
          title="One more step"
          message={`We sent a confirmation link to ${form.email.trim()}. Open it, then sign in.`}
          action={{ label: 'Back to sign in', onPress: () => router.replace('/sign-in') }}
        />
      </Screen>
    );
  }

  return (
    <Screen
      hero={<BrandLogo />}
      eyebrow="Wandering"
      title="Create your account"
      subtitle="Your atlas is private to you."
    >
      <Card tone="parchment">
        <View style={styles.form}>
          <TextField
            label="Your name"
            value={form.displayName}
            onChangeText={set('displayName')}
            error={errors.displayName}
            autoComplete="name"
            textContentType="name"
          />
          <TextField
            label="Handle (optional)"
            value={form.handle}
            onChangeText={set('handle')}
            error={errors.handle}
            hint="How friends find you, e.g. amelia_e. You can change it later."
            autoCapitalize="none"
            autoComplete="username"
          />
          <TextField
            label="Email"
            value={form.email}
            onChangeText={set('email')}
            error={errors.email}
            autoCapitalize="none"
            autoComplete="email"
            keyboardType="email-address"
            textContentType="emailAddress"
          />
          <TextField
            label="Password"
            value={form.password}
            onChangeText={set('password')}
            error={errors.password}
            hint={`At least ${MIN_PASSWORD_LENGTH} characters.`}
            secureTextEntry
            autoComplete="new-password"
            textContentType="newPassword"
          />
          <TextField
            label="Confirm password"
            value={form.confirmPassword}
            onChangeText={set('confirmPassword')}
            error={errors.confirmPassword}
            secureTextEntry
            autoComplete="new-password"
            textContentType="newPassword"
          />
          <Text variant="caption" color={theme.color.textSecondary}>
            Location sharing and journey tracking stay off until you turn them on.
          </Text>
          <Button label="Create account" onPress={() => void submit()} loading={busy} />
          {message ? (
            <Text variant="bodySm" color={theme.color.danger} accessibilityRole="alert">
              {message}
            </Text>
          ) : null}
        </View>
      </Card>
      <View style={styles.footer}>
        <Button
          label="I already have an account"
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
