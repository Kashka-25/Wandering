import { useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { ChevronIcon } from './icons';
import { Text } from './Text';
import { theme } from './theme';

/**
 * A drop-down section: a one-line heading that opens to show what's inside. Keeps screens short and
 * calm, so people read only what they ask for (Cassidy's feedback, 27 Nov 2026).
 */
export function Fold({
  title,
  summary,
  initiallyOpen = false,
  children,
  testID,
}: {
  title: string;
  /** A few words shown beside the heading while it is closed, e.g. a status or a version. */
  summary?: string;
  initiallyOpen?: boolean;
  children: ReactNode;
  testID?: string;
}) {
  const [open, setOpen] = useState(initiallyOpen);
  return (
    <View style={styles.fold} testID={testID}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={title}
        accessibilityHint={summary}
        accessibilityState={{ expanded: open }}
        onPress={() => setOpen((o) => !o)}
        style={({ pressed }) => [styles.head, pressed && styles.pressed]}
      >
        <View style={styles.titles}>
          <Text variant="label" color={theme.color.brand}>
            {title}
          </Text>
          {summary && !open ? (
            <Text variant="caption" color={theme.color.textSecondary} numberOfLines={1}>
              {summary}
            </Text>
          ) : null}
        </View>
        <ChevronIcon color={theme.color.brand} open={open} />
      </Pressable>
      {open ? <View style={styles.body}>{children}</View> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  fold: {
    borderRadius: theme.radius.md,
    borderWidth: 1,
    borderColor: theme.hairline,
    backgroundColor: theme.palette.parchment[50],
    overflow: 'hidden',
  },
  head: {
    minHeight: 52,
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.space.md,
    paddingHorizontal: theme.space.lg,
  },
  pressed: { opacity: 0.7 },
  titles: { flex: 1, gap: 2, paddingVertical: theme.space.sm },
  body: { gap: theme.space.md, paddingHorizontal: theme.space.lg, paddingBottom: theme.space.lg },
});
