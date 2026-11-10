import { useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Alert, Image, Platform, Pressable, StyleSheet, View } from 'react-native';
import { useSignedIn } from '@/features/auth/AuthProvider';
import { PersonAvatar } from '@/features/social/PersonAvatar';
import {
  deleteStory,
  endsLabel,
  reactToStory,
  replyToStory,
  storyActivity,
  storyFeed,
  storyPhotoUrl,
  STORY_REACTIONS,
  type Story,
  type StoryActivity,
  type StoryReaction,
} from '@/features/social/storiesApi';
import { Button } from '@/ui/Button';
import { Card } from '@/ui/Card';
import { Screen } from '@/ui/Screen';
import { Skeleton } from '@/ui/Skeleton';
import { ErrorState } from '@/ui/StateViews';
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

/** One Story: read it, react or reply privately; or, for your own, see who reacted and replied. */
export default function StoryScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { client } = useSignedIn();
  const [story, setStory] = useState<Story | null | undefined>(undefined);
  const [photo, setPhoto] = useState<string | null>(null);
  const [activity, setActivity] = useState<StoryActivity | null>(null);
  const [reply, setReply] = useState('');
  const [note, setNote] = useState<{ text: string; tone: 'ok' | 'error' } | null>(null);
  const [busy, setBusy] = useState(false);

  const close = () => (router.canGoBack() ? router.back() : router.replace('/social'));
  const load = useCallback(async () => {
    try {
      const s = (await storyFeed(client)).find((x) => x.id === String(id)) ?? null;
      setStory(s);
      if (s?.photo_path) setPhoto(await storyPhotoUrl(client, s.photo_path));
      if (s) setActivity(await storyActivity(client, s.id));
    } catch (e) {
      setNote({ text: (e as Error).message, tone: 'error' });
      setStory(null);
    }
  }, [client, id]);
  useEffect(() => {
    void load();
  }, [load]);

  if (story === undefined)
    return (
      <Screen title="Story" accessory={<Button label="Close" variant="ghost" onPress={close} />}>
        <Card>
          <Skeleton height={240} />
        </Card>
      </Screen>
    );
  if (story === null)
    return (
      <Screen title="Story" accessory={<Button label="Close" variant="ghost" onPress={close} />}>
        <Card>
          <ErrorState
            title="This Story has ended"
            message={
              note?.text ?? 'It may have been deleted, or it isn’t shared with you any more.'
            }
          />
        </Card>
      </Screen>
    );

  const react = async (emoji: StoryReaction) => {
    const next = story.my_reaction === emoji ? null : emoji;
    setStory({ ...story, my_reaction: next });
    try {
      await reactToStory(client, story.id, next);
    } catch (e) {
      setNote({ text: (e as Error).message, tone: 'error' });
    }
  };
  const send = async () => {
    setBusy(true);
    setNote(null);
    try {
      await replyToStory(client, story.id, reply);
      setReply('');
      setNote({ text: `Sent privately to ${story.author.display_name}.`, tone: 'ok' });
      setActivity(await storyActivity(client, story.id));
    } catch (e) {
      setNote({ text: (e as Error).message, tone: 'error' });
    } finally {
      setBusy(false);
    }
  };
  const remove = async () => {
    const ok = await confirm('Delete this Story?', 'Friends stop seeing it at once.', 'Delete');
    if (!ok) return;
    await deleteStory(client, story.id).then(close, (e: Error) =>
      setNote({ text: e.message, tone: 'error' }),
    );
  };

  return (
    <Screen
      eyebrow={story.mine ? 'Your Story' : 'Story'}
      title={story.author.display_name}
      subtitle={[story.place_label, endsLabel(story.expires_at)].filter(Boolean).join(' · ')}
      accessory={<Button label="Close" variant="ghost" onPress={close} />}
    >
      <Card>
        <View style={styles.section}>
          <View style={styles.row}>
            <PersonAvatar
              id={story.author.id}
              name={story.author.display_name}
              photoAt={story.author.avatar_updated_at}
            />
            <Text variant="caption" color={theme.color.textSecondary}>
              @{story.author.handle}
            </Text>
          </View>
          {story.photo_path ? (
            photo ? (
              <Image
                source={{ uri: photo }}
                style={styles.photo}
                resizeMode="cover"
                accessibilityLabel={`Photo shared by ${story.author.display_name}`}
              />
            ) : (
              <Skeleton height={240} />
            )
          ) : null}
          {story.body ? <Text variant="body">{story.body}</Text> : null}
        </View>
      </Card>

      {story.mine ? (
        <Card>
          <View style={styles.section}>
            <Text variant="h3">Reactions and replies</Text>
            {activity && (activity.reactions.length || activity.replies.length) ? (
              <>
                {activity.reactions.map((r) => (
                  <Text key={`r-${r.who.id}`} variant="bodySm">
                    {r.emoji} {r.who.display_name}
                  </Text>
                ))}
                {activity.replies.map((r) => (
                  <View key={r.id} style={styles.reply}>
                    <Text variant="label">{r.who.display_name}</Text>
                    <Text variant="bodySm">{r.body}</Text>
                  </View>
                ))}
              </>
            ) : (
              <Text variant="bodySm" color={theme.color.textSecondary}>
                Nothing yet. Replies come only to you.
              </Text>
            )}
            <Button label="Delete Story" variant="destructive" onPress={() => void remove()} />
          </View>
        </Card>
      ) : (
        <Card>
          <View style={styles.section}>
            <View
              style={styles.reactions}
              accessibilityRole="radiogroup"
              accessibilityLabel="React"
            >
              {STORY_REACTIONS.map((e) => (
                <Pressable
                  key={e}
                  accessibilityRole="radio"
                  accessibilityState={{ checked: story.my_reaction === e }}
                  accessibilityLabel={`React ${e}`}
                  onPress={() => void react(e)}
                  style={[styles.emoji, story.my_reaction === e && styles.emojiOn]}
                >
                  <Text variant="h3">{e}</Text>
                </Pressable>
              ))}
            </View>
            {activity?.replies.map((r) => (
              <View key={r.id} style={styles.reply}>
                <Text variant="label">You</Text>
                <Text variant="bodySm">{r.body}</Text>
              </View>
            ))}
            <TextField
              label={`Reply to ${story.author.display_name}`}
              value={reply}
              onChangeText={setReply}
              maxLength={1000}
              hint="Only they see your reply."
            />
            <Button
              label="Send reply"
              onPress={() => void send()}
              loading={busy}
              disabled={!reply.trim()}
            />
          </View>
        </Card>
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
    </Screen>
  );
}

const styles = StyleSheet.create({
  section: { gap: theme.space.md },
  row: { flexDirection: 'row', alignItems: 'center', gap: theme.space.md },
  photo: { width: '100%', height: 320, borderRadius: theme.radius.md },
  reactions: { flexDirection: 'row', flexWrap: 'wrap', gap: theme.space.sm },
  emoji: {
    minWidth: 48,
    minHeight: 48,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: theme.hairline,
  },
  emojiOn: { borderColor: theme.social.accent, backgroundColor: theme.palette.parchment[50] },
  reply: { gap: 2, paddingVertical: theme.space.xs },
});
