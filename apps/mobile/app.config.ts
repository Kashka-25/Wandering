import type { ConfigContext, ExpoConfig } from 'expo/config';

// Extends app.json. The web demo is exported under a sub-path (e.g. /demos/wandering) by setting
// EXPO_PUBLIC_BASE_URL; Expo Router needs the same value as experiments.baseUrl.
export default ({ config }: ConfigContext): ExpoConfig => {
  const baseUrl = process.env.EXPO_PUBLIC_BASE_URL;
  const base = config as ExpoConfig;
  return baseUrl ? { ...base, experiments: { ...base.experiments, baseUrl } } : base;
};
