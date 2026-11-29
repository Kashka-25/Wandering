import { Platform, useWindowDimensions } from 'react-native';

/** Wider than this, the web version is laid out for a laptop: a sidebar instead of bottom tabs. */
export const LAPTOP_MIN_WIDTH = 900;

/** True in the web version on a laptop-sized window. Phones and narrow windows keep the phone layout. */
export function useLaptopLayout(): boolean {
  const { width } = useWindowDimensions();
  return Platform.OS === 'web' && width >= LAPTOP_MIN_WIDTH;
}

/** The sidebar's width in the laptop layout. */
export const SIDEBAR_WIDTH = 216;
