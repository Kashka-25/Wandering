import { Text as RNText, type TextProps as RNTextProps, type TextStyle } from 'react-native';
import { theme } from './theme';

export type TextVariant =
  'display' | 'h1' | 'h2' | 'h3' | 'lead' | 'body' | 'bodySm' | 'label' | 'caption' | 'fieldNote';

const variants: Record<TextVariant, TextStyle> = {
  display: {
    fontFamily: theme.fonts.display,
    fontSize: theme.type.display,
    lineHeight: theme.type.display * theme.lineHeight.display,
  },
  h1: {
    fontFamily: theme.fonts.display,
    fontSize: theme.type.h1,
    lineHeight: theme.type.h1 * theme.lineHeight.display,
  },
  h2: {
    fontFamily: theme.fonts.display,
    fontSize: theme.type.h2,
    lineHeight: theme.type.h2 * theme.lineHeight.display,
  },
  h3: {
    fontFamily: theme.fonts.display,
    fontSize: theme.type.h3,
    lineHeight: theme.type.h3 * 1.25,
  },
  lead: {
    fontFamily: theme.fonts.body,
    fontSize: theme.type.lead,
    lineHeight: theme.type.lead * theme.lineHeight.body,
  },
  body: {
    fontFamily: theme.fonts.body,
    fontSize: theme.type.body,
    lineHeight: theme.type.body * theme.lineHeight.body,
  },
  bodySm: {
    fontFamily: theme.fonts.body,
    fontSize: theme.type.bodySm,
    lineHeight: theme.type.bodySm * theme.lineHeight.body,
  },
  label: {
    fontFamily: theme.fonts.bodySemiBold,
    fontSize: theme.type.bodySm,
    lineHeight: theme.type.bodySm * 1.3,
  },
  caption: {
    fontFamily: theme.fonts.bodyMedium,
    fontSize: theme.type.caption,
    lineHeight: theme.type.caption * 1.35,
  },
  fieldNote: {
    fontFamily: theme.fonts.displayItalic,
    fontSize: theme.type.body,
    lineHeight: theme.type.body * theme.lineHeight.body,
  },
};

export interface TextProps extends RNTextProps {
  variant?: TextVariant;
  color?: string;
}

/** Typography primitive. Respects OS font scaling (DESIGN_SYSTEM §3). */
export function Text({
  variant = 'body',
  color = theme.color.textPrimary,
  style,
  ...rest
}: TextProps) {
  const isHeading =
    variant === 'display' || variant === 'h1' || variant === 'h2' || variant === 'h3';
  return (
    <RNText
      accessibilityRole={isHeading ? 'header' : undefined}
      maxFontSizeMultiplier={2}
      style={[variants[variant], { color }, style]}
      {...rest}
    />
  );
}
