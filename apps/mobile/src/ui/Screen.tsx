import {
  createContext,
  useCallback,
  useContext,
  useRef,
  type ComponentRef,
  type ReactNode,
  type RefObject,
} from 'react';
import { KeyboardAvoidingView, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Text } from './Text';
import { theme } from './theme';

type Reveal = (target: RefObject<ComponentRef<typeof View> | null>) => void;
const RevealContext = createContext<Reveal>(() => undefined);

/**
 * Scrolls a part of the screen (e.g. search results that appeared under the keyboard) up into view.
 * Does nothing outside a Screen.
 */
export function useReveal(): Reveal {
  return useContext(RevealContext);
}

export interface ScreenProps {
  /** Small caps-style overline, e.g. "My Wandering". */
  eyebrow?: string;
  title: string;
  subtitle?: string;
  /** Header-right content, e.g. activity pills. */
  accessory?: ReactNode;
  /** Shown above the title, e.g. the logo on the welcome screens. */
  hero?: ReactNode;
  /** `atlas` = atmospheric parchment; `social` = clean and contemporary (DESIGN_SYSTEM §6). */
  expression?: 'atlas' | 'social';
  children: ReactNode;
}

export function Screen({
  eyebrow,
  title,
  subtitle,
  accessory,
  hero,
  expression = 'atlas',
  children,
}: ScreenProps) {
  const insets = useSafeAreaInsets();
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  const reveal = useCallback<Reveal>((target) => {
    // Wait a frame so the new content has been laid out before measuring it.
    requestAnimationFrame(() => {
      const inner = scroll.current?.getInnerViewRef?.();
      const node = target.current;
      if (!inner || !node?.measureLayout) return;
      try {
        node.measureLayout(inner, (_x: number, y: number) =>
          scroll.current?.scrollTo({ y: Math.max(0, y - theme.space.lg), animated: true }),
        );
      } catch {
        // Not measurable (e.g. not on screen yet): leave the scroll where it is.
      }
    });
  }, []);
  const bg = expression === 'atlas' ? theme.color.background : theme.palette.parchment[50];
  return (
    // Android draws edge to edge, so the window no longer shrinks for the keyboard. Padding the
    // screen by the keyboard's height keeps the scroll area above it, and the field being typed in
    // (and its cursor, as a long note grows) stays in view.
    <KeyboardAvoidingView behavior="padding" style={[styles.root, { backgroundColor: bg }]}>
      <ScrollView
        ref={scroll}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        contentContainerStyle={[
          styles.content,
          {
            paddingTop: insets.top + theme.space.lg,
            // Room to scroll the last card clear of Android's navigation bar.
            paddingBottom: insets.bottom + theme.space['3xl'],
          },
        ]}
        contentInsetAdjustmentBehavior="never"
      >
        {hero}
        <View style={styles.header}>
          <View style={styles.headerText}>
            {eyebrow ? (
              <Text
                variant="caption"
                color={expression === 'atlas' ? theme.palette.olive[600] : theme.social.accent}
                style={styles.eyebrow}
              >
                {eyebrow.toUpperCase()}
              </Text>
            ) : null}
            <Text variant="h1" color={theme.color.brand}>
              {title}
            </Text>
            {subtitle ? (
              <Text variant="bodySm" color={theme.color.textSecondary}>
                {subtitle}
              </Text>
            ) : null}
          </View>
          {accessory}
        </View>
        {expression === 'atlas' ? <View style={styles.rule} /> : null}
        <RevealContext.Provider value={reveal}>{children}</RevealContext.Provider>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  content: {
    // A comfortable reading column on wide screens (the laptop version); phones are narrower.
    width: '100%',
    maxWidth: 760,
    alignSelf: 'center',
    paddingHorizontal: theme.space.lg,
    paddingBottom: theme.space['3xl'],
    gap: theme.space.lg,
  },
  header: { flexDirection: 'row', alignItems: 'flex-start', gap: theme.space.md },
  headerText: { flex: 1, gap: theme.space.xs },
  eyebrow: { letterSpacing: 1.5 },
  // A double hairline, like the plate border on an antique atlas.
  rule: { height: 4, borderTopWidth: 1, borderBottomWidth: 1, borderColor: theme.hairline },
});
