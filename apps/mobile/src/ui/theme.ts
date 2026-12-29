import {
  destinationStatus,
  lightTheme,
  motion,
  planet,
  palette,
  radius,
  route,
  social,
  space,
  typography,
} from '@wandering/design-tokens';

/**
 * Font family keys registered with useFonts in the root layout. useFonts
 * registers each font under its key on every platform, so no per-platform
 * PostScript names are needed.
 */
export const fonts = {
  display: 'Fraunces_600SemiBold',
  displayItalic: 'Fraunces_400Regular_Italic',
  body: 'Inter_400Regular',
  bodyMedium: 'Inter_500Medium',
  bodySemiBold: 'Inter_600SemiBold',
} as const;

export const theme = {
  color: lightTheme,
  palette,
  social,
  route,
  /** Celestial Atlas planet line colours. */
  planet,
  status: destinationStatus,
  space,
  radius,
  motion,
  type: typography.scale,
  lineHeight: typography.lineHeight,
  fonts,
  /** Warm shadow from DESIGN_SYSTEM §4. Never pure black. */
  shadow: {
    shadowColor: palette.earth[700],
    shadowOpacity: 0.12,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
    elevation: 3,
  },
  hairline: 'rgba(91, 67, 50, 0.2)',
} as const;

export type Theme = typeof theme;
