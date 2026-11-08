import type { ReactNode } from 'react';
import { View } from 'react-native';
import Svg from 'react-native-svg';

/**
 * An SVG hidden from screen readers. The meaning is always carried by a text
 * label next to it. `aria-hidden` on a wrapping View is the cross-platform
 * prop: React Native maps it to accessibilityElementsHidden on iOS and
 * importantForAccessibility on Android. React Native Web supports neither
 * native prop.
 */
export function DecorativeSvg({ size, children }: { size: number; children: ReactNode }) {
  return (
    <View aria-hidden>
      <Svg width={size} height={size} viewBox="0 0 24 24">
        {children}
      </Svg>
    </View>
  );
}
