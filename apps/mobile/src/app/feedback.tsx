import { useRouter } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useSignedIn } from '@/features/auth/AuthProvider';
import {
  FEEDBACK_KINDS,
  sendFeedback,
  versionLabel,
  type FeedbackKind,
} from '@/features/beta/beta';
import { ChoiceGroup } from '@/ui/ChoiceGroup';
import { Button } from '@/ui/Button';
import { Card } from '@/ui/Card';
import { Screen } from '@/ui/Screen';
import { Text } from '@/ui/Text';
import { TextField } from '@/ui/TextField';
import { theme } from '@/ui/theme';
import { t } from '@/i18n';

/** Send feedback while testing: what worked, what didn't, what you'd love. Private to the team. */
export default function FeedbackScreen() {
  const router = useRouter();
  const { client } = useSignedIn();
  const [body, setBody] = useState('');
  const [kind, setKind] = useState<FeedbackKind>('bug');
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ text: string; tone: 'ok' | 'error' } | null>(null);
  const close = () => (router.canGoBack() ? router.back() : router.replace('/profile'));

  const send = async () => {
    setBusy(true);
    setNote(null);
    try {
      await sendFeedback(client, body, kind);
      setBody('');
      setNote({ text: t('Thank you! Your feedback was sent.'), tone: 'ok' });
    } catch (e) {
      setNote({ text: (e as Error).message, tone: 'error' });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen
      eyebrow={t('Testing Wandering')}
      title={t('Send feedback')}
      subtitle={t('What worked, what didn’t, what you’d love.')}
      accessory={<Button label={t('Done')} variant="ghost" onPress={close} />}
    >
      <Card>
        <View style={styles.section}>
          <ChoiceGroup
            label={t('It’s about')}
            value={kind}
            options={FEEDBACK_KINDS}
            onChange={setKind}
          />
          <TextField
            label={t('Your feedback')}
            value={body}
            onChangeText={setBody}
            multiline
            maxLength={4000}
            hint={t(
              'It goes straight to the Wandering build notes, with your @handle, the app version and the kind of phone. Never your location.',
            )}
          />
          <Button
            label={t('Send feedback')}
            onPress={() => void send()}
            loading={busy}
            disabled={!body.trim()}
          />
          {note ? (
            <Text
              variant="bodySm"
              color={note.tone === 'ok' ? theme.palette.olive[600] : theme.color.danger}
              accessibilityRole="alert"
            >
              {note.text}
            </Text>
          ) : null}
          <Text variant="caption" color={theme.color.textSecondary}>
            {versionLabel()}
          </Text>
        </View>
      </Card>
    </Screen>
  );
}

const styles = StyleSheet.create({ section: { gap: theme.space.md } });
