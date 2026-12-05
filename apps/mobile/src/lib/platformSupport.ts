import { Platform } from 'react-native';

/**
 * What the web build (Safari on iPhone, any desktop browser) can and cannot do. Features that need
 * the phone app say so plainly instead of disappearing or failing (ADR 0019).
 */
export const IS_WEB = Platform.OS === 'web';

export type AndroidOnlyFeature =
  | 'backgroundJourneys'
  | 'automaticJourneys'
  | 'liveShareScreenOff'
  | 'compassSensor'
  | 'attachTickets';

/** One plain sentence per feature: why it needs the Android app. */
export const ANDROID_ONLY: Record<AndroidOnlyFeature, string> = {
  backgroundJourneys:
    'Recording with the screen off needs the Android app. In a browser, a journey records only while this page stays open and the screen is on.',
  automaticJourneys:
    'Noticing journeys automatically needs the Android app: browsers cannot use your location in the background.',
  liveShareScreenOff:
    'Sharing with the screen off needs the Android app. In a browser, sharing updates only while this page stays open.',
  compassSensor:
    'The living compass follows your phone’s heading only in the Android app. Browsers here show it gently drifting.',
  attachTickets:
    'Attaching ticket files needs the Android app. Tickets added there open here through a private link.',
};
