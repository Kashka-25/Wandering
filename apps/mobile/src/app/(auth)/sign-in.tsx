import { useRouter } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useAuth } from '@/features/auth/AuthProvider';
import { sendSignInCode, signInWithPassword, verifySignInCode } from '@/features/auth/authActions';
import { codeError, emailError } from '@/features/auth/validation';
import { Button } from '@/ui/Button';
import { Card } from '@/ui/Card';
import { BrandLogo } from '@/ui/BrandLogo';
import { Screen } from '@/ui/Screen';
import { ErrorState } from '@/ui/StateViews';
import { Text } from '@/ui/Text';
import { TextField } from '@/ui/TextField';
import { theme } from '@/ui/theme';
import { t } from '@/i18n';

type Mode = 'password' | 'code-request' | 'code-verify';

export default function SignInScreen() {
  const { state, client } = useAuth();
  const router = useRouter();
  const [mode, setMode] = useState<Mode>('password');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [errors, setErrors] = useState<{ email?: string; password?: string; code?: string }>({});
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (state.status === 'unconfigured' || !client) {
    return (
      <Screen title={t('Wandering')}>
        <ErrorState
          title={t('Not connected')}
          message={state.status === 'unconfigured' ? state.message : t('Not configured.')}
        />
      </Screen>
    );
  }

  const run = async (fn: () => Promise<{ ok: boolean; message?: string }>, onOk?: () => void) => {
    setBusy(true);
    setMessage(null);
    const r = await fn();
    setBusy(false);
    if (!r.ok) setMessage(r.message ?? t('Something went wrong.'));
    else onOk?.();
  };

  const submitPassword = () => {
    const e = {
      email: emailError(email),
      password: password ? undefined : t('Enter your password.'),
    };
    setErrors(e);
    if (e.email || e.password) return;
    void run(() => signInWithPassword(client, email, password));
  };

  const requestCode = () => {
    const e = { email: emailError(email) };
    setErrors(e);
    if (e.email) return;
    void run(
      () => sendSignInCode(client, email),
      () => setMode('code-verify'),
    );
  };

  const submitCode = () => {
    const e = { code: codeError(code) };
    setErrors(e);
    if (e.code) return;
    void run(() => verifySignInCode(client, email, code));
  };

  return (
    <Screen
      hero={<BrandLogo />}
      eyebrow={t('Wandering')}
      title={t('Welcome back')}
      subtitle={t('The world is your story. Keep exploring.')}
    >
      <Card tone="parchment">
        <View style={styles.form}>
          <TextField
            label={t('Email')}
            value={email}
            onChangeText={setEmail}
            error={errors.email}
            autoCapitalize="none"
            autoComplete="email"
            keyboardType="email-address"
            textContentType="emailAddress"
            editable={mode !== 'code-verify'}
          />

          {mode === 'password' ? (
            <>
              <TextField
                label={t('Password')}
                value={password}
                onChangeText={setPassword}
                error={errors.password}
                secureTextEntry
                autoComplete="current-password"
                textContentType="password"
                onSubmitEditing={submitPassword}
              />
              <Button label={t('Sign in')} onPress={submitPassword} loading={busy} />
              <Button
                label={t('Email me a sign-in code instead')}
                variant="ghost"
                onPress={() => {
                  setMode('code-request');
                  setMessage(null);
                }}
              />
            </>
          ) : null}

          {mode === 'code-request' ? (
            <>
              <Text variant="bodySm" color={theme.color.textSecondary}>
                {t('We’ll email you a 6-digit code. No password needed.')}
              </Text>
              <Button label={t('Send code')} onPress={requestCode} loading={busy} />
              <Button
                label={t('Use my password instead')}
                variant="ghost"
                onPress={() => setMode('password')}
              />
            </>
          ) : null}

          {mode === 'code-verify' ? (
            <>
              <Text variant="bodySm" color={theme.color.textSecondary}>
                {t('If an account exists for {email}, a code is on its way.', {
                  email: email.trim(),
                })}
              </Text>
              <TextField
                label={t('Sign-in code')}
                value={code}
                onChangeText={setCode}
                error={errors.code}
                keyboardType="number-pad"
                autoComplete="one-time-code"
                textContentType="oneTimeCode"
                maxLength={6}
                onSubmitEditing={submitCode}
              />
              <Button label={t('Sign in')} onPress={submitCode} loading={busy} />
              <Button
                label={t('Use a different email')}
                variant="ghost"
                onPress={() => {
                  setCode('');
                  setMode('code-request');
                }}
              />
            </>
          ) : null}

          {message ? (
            <Text variant="bodySm" color={theme.color.danger} accessibilityRole="alert">
              {message}
            </Text>
          ) : null}
        </View>
      </Card>
      <View style={styles.footer}>
        <Text variant="bodySm" color={theme.color.textSecondary}>
          {t('New to Wandering?')}
        </Text>
        <Button
          label={t('Create an account')}
          variant="secondary"
          onPress={() => router.push('/sign-up')}
        />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  form: { gap: theme.space.lg },
  footer: { alignItems: 'center', gap: theme.space.sm },
});
