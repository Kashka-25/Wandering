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
      <Screen title="Wandering">
        <ErrorState
          title="Not connected"
          message={state.status === 'unconfigured' ? state.message : 'Not configured.'}
        />
      </Screen>
    );
  }

  const run = async (fn: () => Promise<{ ok: boolean; message?: string }>, onOk?: () => void) => {
    setBusy(true);
    setMessage(null);
    const r = await fn();
    setBusy(false);
    if (!r.ok) setMessage(r.message ?? 'Something went wrong.');
    else onOk?.();
  };

  const submitPassword = () => {
    const e = { email: emailError(email), password: password ? undefined : 'Enter your password.' };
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
      eyebrow="Wandering"
      title="Welcome back"
      subtitle="The world is your story. Keep exploring."
    >
      <Card tone="parchment">
        <View style={styles.form}>
          <TextField
            label="Email"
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
                label="Password"
                value={password}
                onChangeText={setPassword}
                error={errors.password}
                secureTextEntry
                autoComplete="current-password"
                textContentType="password"
                onSubmitEditing={submitPassword}
              />
              <Button label="Sign in" onPress={submitPassword} loading={busy} />
              <Button
                label="Email me a sign-in code instead"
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
                We’ll email you a 6-digit code. No password needed.
              </Text>
              <Button label="Send code" onPress={requestCode} loading={busy} />
              <Button
                label="Use my password instead"
                variant="ghost"
                onPress={() => setMode('password')}
              />
            </>
          ) : null}

          {mode === 'code-verify' ? (
            <>
              <Text variant="bodySm" color={theme.color.textSecondary}>
                If an account exists for {email.trim()}, a code is on its way.
              </Text>
              <TextField
                label="Sign-in code"
                value={code}
                onChangeText={setCode}
                error={errors.code}
                keyboardType="number-pad"
                autoComplete="one-time-code"
                textContentType="oneTimeCode"
                maxLength={6}
                onSubmitEditing={submitCode}
              />
              <Button label="Sign in" onPress={submitCode} loading={busy} />
              <Button
                label="Use a different email"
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
          New to Wandering?
        </Text>
        <Button
          label="Create an account"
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
