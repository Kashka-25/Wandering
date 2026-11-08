import { useState } from 'react';
import { StyleSheet, TextInput, View, type TextInputProps } from 'react-native';
import { Text } from './Text';
import { theme } from './theme';

export interface TextFieldProps extends Omit<TextInputProps, 'style'> {
  label: string;
  error?: string | undefined;
  hint?: string;
}

/** Labelled input with inline error. The label is the accessible name, and the error is announced. */
export function TextField({ label, error, hint, multiline, ...rest }: TextFieldProps) {
  const [focused, setFocused] = useState(false);
  const border = error ? theme.color.danger : focused ? theme.color.brand : theme.hairline;
  return (
    <View style={styles.container}>
      <Text variant="label" color={theme.color.textPrimary}>
        {label}
      </Text>
      <TextInput
        accessibilityLabel={label}
        accessibilityHint={error ?? hint}
        aria-invalid={!!error}
        placeholderTextColor={theme.color.textSecondary}
        maxFontSizeMultiplier={2}
        multiline={multiline}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        style={[styles.input, multiline && styles.multiline, { borderColor: border }]}
        {...rest}
      />
      {error ? (
        <Text variant="caption" color={theme.color.danger} accessibilityLiveRegion="polite">
          {error}
        </Text>
      ) : hint ? (
        <Text variant="caption" color={theme.color.textSecondary}>
          {hint}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { gap: theme.space.xs },
  input: {
    minHeight: 48,
    borderWidth: 1.5,
    borderRadius: theme.radius.md,
    paddingHorizontal: theme.space.md,
    paddingVertical: theme.space.sm,
    backgroundColor: theme.palette.parchment[50],
    color: theme.color.textPrimary,
    fontFamily: theme.fonts.body,
    fontSize: theme.type.body,
  },
  multiline: { minHeight: 96, textAlignVertical: 'top' },
});
