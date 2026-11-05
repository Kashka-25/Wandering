import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Text } from './Text';
import { theme } from './theme';

export interface MapScreenProps {
  eyebrow: string;
  title: string;
  expression: 'atlas' | 'social';
  /** Header-right content, e.g. the profile button. */
  accessory?: ReactNode;
  /** The full-bleed map. */
  map: ReactNode;
  /** Small controls under the header (legend, status). They never cover the middle of the map. */
  overlay?: ReactNode;
  /** A card pinned to the bottom of the map. */
  footer?: ReactNode;
}

/** A map that fills the screen, with a compact floating header (DESIGN_SYSTEM: the map is the hero). */
export function MapScreen({
  eyebrow,
  title,
  expression,
  accessory,
  map,
  overlay,
  footer,
}: MapScreenProps) {
  const insets = useSafeAreaInsets();
  const atlas = expression === 'atlas';
  return (
    <View style={styles.root}>
      <View style={StyleSheet.absoluteFill}>{map}</View>
      <View
        style={[styles.top, { paddingTop: insets.top + theme.space.sm }]}
        pointerEvents="box-none"
      >
        <View style={[styles.header, atlas ? styles.headerAtlas : styles.headerSocial]}>
          <View style={styles.headerText}>
            <Text
              variant="caption"
              color={atlas ? theme.palette.olive[600] : theme.social.accent}
              style={styles.eyebrow}
            >
              {eyebrow.toUpperCase()}
            </Text>
            <Text variant="h2" color={theme.color.brand}>
              {title}
            </Text>
          </View>
          {accessory}
        </View>
        {overlay ? (
          <View style={styles.overlay} pointerEvents="box-none">
            {overlay}
          </View>
        ) : null}
      </View>
      {footer ? (
        <View style={styles.footer} pointerEvents="box-none">
          {footer}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: theme.palette.parchment[100] },
  top: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: 0,
    paddingHorizontal: theme.space.md,
    gap: theme.space.sm,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.space.md,
    paddingHorizontal: theme.space.lg,
    paddingVertical: theme.space.sm,
    borderRadius: theme.radius.lg,
    borderWidth: 1,
    ...theme.shadow,
  },
  headerAtlas: { backgroundColor: theme.palette.parchment[50], borderColor: theme.hairline },
  headerSocial: { backgroundColor: '#FFFFFF', borderColor: '#D4D4CD' },
  headerText: { flex: 1 },
  eyebrow: { letterSpacing: 1.5 },
  overlay: { gap: theme.space.sm, alignItems: 'flex-start' },
  footer: {
    position: 'absolute',
    left: theme.space.md,
    right: theme.space.md,
    bottom: theme.space.xl,
  },
});
