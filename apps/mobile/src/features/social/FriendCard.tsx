import { useRouter } from 'expo-router';
import { useState } from 'react';
import { Linking, Modal, Platform, Pressable, StyleSheet, View } from 'react-native';
import { useSignedIn } from '@/features/auth/AuthProvider';
import { Button } from '@/ui/Button';
import { Text } from '@/ui/Text';
import { TextField } from '@/ui/TextField';
import { theme } from '@/ui/theme';
import { PersonAvatar } from './PersonAvatar';
import { askToMeet, directionsUrl, type FriendLocation } from './sharingApi';
import { t, tk } from '@/i18n';

/** Quick messages, sent in the sender's language. */
const QUICK = [tk('Want to meet up?'), tk('Coffee?'), tk('I’m nearby!')] as const;

/**
 * A friend on the social map (PRODUCT_SPEC S-2): who, how fresh, their status, and ways to meet:
 * "Ask to meet" sends a message and nothing more (S-8); Directions opens the phone's own maps app
 * at the position you can already see.
 */
export function FriendCard({
  friend,
  freshness,
  onClose,
}: {
  friend: FriendLocation | null;
  freshness: string;
  onClose: () => void;
}) {
  const router = useRouter();
  const { client } = useSignedIn();
  const [asking, setAsking] = useState(false);
  const [message, setMessage] = useState<string>(() => t(QUICK[0]));
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ text: string; tone: 'ok' | 'error' } | null>(null);

  const close = () => {
    setAsking(false);
    setNote(null);
    onClose();
  };
  if (!friend) return null;
  const first = friend.display_name.split(' ')[0] ?? friend.display_name;

  const send = async () => {
    setBusy(true);
    setNote(null);
    try {
      await askToMeet(client, friend.friend_id, message);
      setAsking(false);
      setNote({
        text: t('Sent to {first}. You’ll see their answer in Activity.', { first }),
        tone: 'ok',
      });
    } catch (e) {
      setNote({ text: (e as Error).message, tone: 'error' });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal visible transparent animationType="slide" onRequestClose={close}>
      <Pressable style={styles.backdrop} onPress={close} accessibilityLabel={t('Close')}>
        <Pressable style={styles.sheet} onPress={() => undefined} accessibilityViewIsModal>
          <View style={styles.row}>
            <PersonAvatar
              id={friend.friend_id}
              name={friend.display_name}
              photoAt={friend.avatar_updated_at}
              size={56}
            />
            <View style={styles.grow}>
              <Text variant="h3">{friend.display_name}</Text>
              <Text variant="caption" color={theme.color.textSecondary}>
                {freshness}
                {friend.precision === 'approximate' ? t(' · about 1 km') : ''}
              </Text>
            </View>
          </View>
          {friend.status_text ? (
            <Text variant="body" style={styles.status}>
              “{friend.status_text}”
            </Text>
          ) : null}

          {asking ? (
            <View style={styles.section}>
              <View style={styles.chips}>
                {QUICK.map((english) => t(english)).map((q) => (
                  <Pressable
                    key={q}
                    accessibilityRole="radio"
                    accessibilityState={{ checked: message === q }}
                    accessibilityLabel={q}
                    onPress={() => setMessage(q)}
                    style={[styles.chip, message === q && styles.chipOn]}
                  >
                    <Text
                      variant="bodySm"
                      color={message === q ? theme.palette.parchment[50] : theme.color.textPrimary}
                    >
                      {q}
                    </Text>
                  </Pressable>
                ))}
              </View>
              <TextField
                label={t('Message')}
                value={message}
                onChangeText={setMessage}
                maxLength={140}
                hint={t('Only the message is sent. Your position isn’t attached.')}
              />
              <Button
                label={t('Send to {first}', { first })}
                onPress={() => void send()}
                loading={busy}
                disabled={!message.trim()}
              />
              <Button label={t('Cancel')} variant="ghost" onPress={() => setAsking(false)} />
            </View>
          ) : (
            <View style={styles.section}>
              <Button label={t('Ask to meet')} onPress={() => setAsking(true)} />
              <View style={styles.row}>
                <View style={styles.grow}>
                  <Button
                    label={t('Directions')}
                    variant="secondary"
                    size="compact"
                    accessibilityHint={t('Opens your maps app')}
                    onPress={() =>
                      void Linking.openURL(
                        directionsUrl(friend.lat, friend.lng, friend.display_name, Platform.OS),
                      )
                    }
                  />
                </View>
                <View style={styles.grow}>
                  <Button
                    label={t('Profile')}
                    variant="secondary"
                    size="compact"
                    onPress={() => {
                      close();
                      router.push({ pathname: '/person/[id]', params: { id: friend.friend_id } });
                    }}
                  />
                </View>
              </View>
            </View>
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
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(20, 30, 24, 0.35)' },
  sheet: {
    backgroundColor: theme.palette.parchment[50],
    borderTopLeftRadius: theme.radius.lg,
    borderTopRightRadius: theme.radius.lg,
    padding: theme.space.lg,
    paddingBottom: theme.space['2xl'],
    gap: theme.space.md,
  },
  row: { flexDirection: 'row', alignItems: 'center', gap: theme.space.md },
  grow: { flex: 1 },
  section: { gap: theme.space.sm },
  status: { fontStyle: 'italic' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: theme.space.xs },
  chip: {
    minHeight: 40,
    paddingHorizontal: theme.space.md,
    borderRadius: theme.radius.pill,
    borderWidth: 1,
    borderColor: theme.social.accent,
    justifyContent: 'center',
  },
  chipOn: { backgroundColor: theme.social.accent },
});
