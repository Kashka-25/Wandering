import { useState } from 'react';
import { Pressable, StyleSheet, TextInput, View } from 'react-native';
import { Text } from '@/ui/Text';
import { theme } from '@/ui/theme';

/**
 * The "Ask your map" bar on the Atlas while celestial lines are drawn (Cassidy, 29 Nov 2026): type a
 * question about what you see and it opens Ask your map with the answer on its way.
 */
export function AskBar({ onAsk }: { onAsk: (question: string) => void }) {
  const [q, setQ] = useState('');
  const send = () => {
    const text = q.trim();
    if (!text) return;
    setQ('');
    onAsk(text);
  };
  return (
    <View style={styles.bar} testID="ask-bar">
      <Text variant="label" color={theme.palette.gold[500]} style={styles.star} accessible={false}>
        ✦
      </Text>
      <TextInput
        value={q}
        onChangeText={setQ}
        onSubmitEditing={send}
        placeholder="Ask about your lines and places…"
        placeholderTextColor={theme.color.textSecondary}
        accessibilityLabel="Ask your map"
        accessibilityHint="Ask the atlas about your lines and your places"
        returnKeyType="send"
        maxLength={500}
        style={styles.input}
      />
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Ask"
        disabled={!q.trim()}
        onPress={send}
        style={({ pressed }) => [styles.send, !q.trim() && styles.off, pressed && styles.pressed]}
      >
        <Text variant="label" color={theme.palette.parchment[50]}>
          Ask
        </Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.space.sm,
    minHeight: 52,
    paddingLeft: theme.space.lg,
    paddingRight: theme.space.xs,
    borderRadius: theme.radius.pill,
    borderWidth: 1,
    borderColor: theme.palette.gold[500],
    backgroundColor: theme.palette.parchment[50],
    ...theme.shadow,
  },
  star: { fontSize: 18 },
  input: {
    flex: 1,
    minHeight: 44,
    fontFamily: theme.fonts.body,
    fontSize: 16,
    color: theme.color.textPrimary,
  },
  send: {
    minHeight: 40,
    paddingHorizontal: theme.space.lg,
    borderRadius: theme.radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: theme.color.brand,
  },
  off: { opacity: 0.4 },
  pressed: { opacity: 0.8 },
});
