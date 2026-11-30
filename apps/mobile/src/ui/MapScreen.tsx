import { useFocusEffect } from 'expo-router';
import { useCallback, type ReactNode } from 'react';
import { Animated, Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useImmersive } from '@/features/map/immersive';
import { EyeIcon, EyeOffIcon } from './icons';
import { useLaptopLayout } from './laptop';
import { Text } from './Text';
import { theme } from './theme';

/** The tab bar's height above the system navigation bar. Map tabs draw under it. */
export const TAB_BAR_HEIGHT = 72;

export interface MapScreenProps {
  /** Spoken as the screen's heading. There is no visible title: the map is the screen. */
  title: string;
  expression: 'atlas' | 'social';
  /** The full-bleed map. */
  map: ReactNode;
  /**
   * The profile photo (top right on a tab, with the show/hide-menus button under it), or a back
   * button (top left elsewhere).
   */
  corner?: ReactNode;
  /** Top middle: an open search box, a trip name, a row of Stories. */
  top?: ReactNode;
  /** A column of round map buttons: top left on a tab, top right elsewhere. Hidden with the menus. */
  actions?: ReactNode;
  /** Small notes under the top row, such as "Offline". */
  notice?: ReactNode;
  /** A card pinned to the bottom of the map: a peek at a place, the layers, a hint. */
  footer?: ReactNode;
  /** True on a tab: the tab bar floats over the map, so the footer sits above it. */
  inTabs?: boolean;
}

/**
 * A map that fills the screen with as little on top as possible (ADR 0019, DESIGN_SYSTEM §6:
 * the map is the hero). Round buttons replace panels; cards appear only when you ask for them.
 */
export function MapScreen({
  title,
  expression,
  map,
  corner,
  top,
  actions,
  notice,
  footer,
  inTabs = false,
}: MapScreenProps) {
  const insets = useSafeAreaInsets();
  const { chrome, hidden, toggle, reset } = useImmersive();
  // Leaving the screen brings everything back.
  useFocusEffect(useCallback(() => () => reset(), [reset]));
  const laptop = useLaptopLayout();
  // The tab bar floats over the map on a phone; on a laptop it is a sidebar beside it.
  const bottom = (inTabs && !laptop ? TAB_BAR_HEIGHT : 0) + insets.bottom + theme.space.md;
  return (
    <View style={[styles.root, expression === 'atlas' ? styles.rootAtlas : styles.rootSocial]}>
      <View style={StyleSheet.absoluteFill}>{map}</View>
      <Text accessibilityRole="header" style={styles.srOnly}>
        {title}
      </Text>
      <View
        style={[styles.top, { paddingTop: insets.top + theme.space.sm }]}
        pointerEvents="box-none"
      >
        {inTabs ? (
          // On a tab: map buttons on the left, the profile photo on the right with the button that
          // hides or shows the menus under it (Cassidy's feedback, 27 Nov 2026).
          <View style={styles.row} pointerEvents="box-none">
            {actions ? (
              <Animated.View
                style={[styles.actions, { opacity: chrome }]}
                pointerEvents={hidden ? 'none' : 'box-none'}
              >
                {actions}
              </Animated.View>
            ) : null}
            <View style={styles.middle} pointerEvents="box-none">
              {top}
            </View>
            <View style={styles.actions} pointerEvents="box-none">
              {corner}
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={hidden ? 'Show menus' : 'Hide menus'}
                accessibilityHint={
                  hidden
                    ? 'Brings back the map buttons and tabs'
                    : 'Clears the map buttons and tabs'
                }
                onPress={toggle}
                hitSlop={4}
                style={({ pressed }) => [styles.menus, pressed && styles.pressed]}
                testID="menus-toggle"
              >
                {hidden ? (
                  <EyeIcon color={theme.color.brand} size={20} />
                ) : (
                  <EyeOffIcon color={theme.color.brand} size={20} />
                )}
              </Pressable>
            </View>
          </View>
        ) : (
          <View style={styles.row} pointerEvents="box-none">
            <View pointerEvents="box-none">{corner}</View>
            <View style={styles.middle} pointerEvents="box-none">
              {top}
            </View>
            {actions ? (
              <View style={styles.actions} pointerEvents="box-none">
                {actions}
              </View>
            ) : null}
          </View>
        )}
        {notice ? (
          <View style={styles.notice} pointerEvents="box-none">
            {notice}
          </View>
        ) : null}
      </View>
      {footer ? (
        <View style={[styles.footer, { bottom }]} pointerEvents="box-none">
          {footer}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  rootAtlas: { backgroundColor: theme.palette.parchment[100] },
  rootSocial: { backgroundColor: '#F2F2EE' },
  srOnly: { position: 'absolute', width: 1, height: 1, opacity: 0 },
  top: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: 0,
    paddingHorizontal: theme.space.md,
    gap: theme.space.sm,
  },
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: theme.space.sm },
  middle: { flex: 1, minHeight: 44, justifyContent: 'center' },
  actions: { gap: theme.space.sm, alignItems: 'center' },
  menus: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: theme.palette.parchment[50],
    borderWidth: 1,
    borderColor: theme.hairline,
    ...theme.shadow,
  },
  pressed: { opacity: 0.7 },
  notice: { alignItems: 'flex-start', gap: theme.space.sm },
  footer: {
    position: 'absolute',
    left: theme.space.md,
    right: theme.space.md,
    maxWidth: 560,
    alignSelf: 'center',
    marginHorizontal: 'auto',
  },
});
