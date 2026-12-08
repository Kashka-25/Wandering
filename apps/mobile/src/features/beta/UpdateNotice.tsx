import type { SupabaseClient } from '@supabase/supabase-js';
import Constants from 'expo-constants';
import * as SecureStore from 'expo-secure-store';
import { useCallback, useEffect, useState } from 'react';
import { AppState, Linking, Modal, Platform, StyleSheet, View } from 'react-native';
import { Button } from '@/ui/Button';
import { Text } from '@/ui/Text';
import { theme } from '@/ui/theme';
import { t } from '@/i18n';

/**
 * "A new version of Wandering is ready" (friends beta, 11 Nov 2026). The test app isn't from a
 * store, so it checks the server's newest build when it opens (and on coming back, at most every
 * few hours) and offers to download it. Installing over the old version keeps everything.
 */
export interface Release {
  version_code: number;
  version: string;
  url: string;
  notes: string | null;
}

const DISMISSED = 'wandering.update.dismissed';
const CHECK_EVERY_MS = 6 * 3_600_000;

/** This build's own version code (android.versionCode in app.json). */
export const currentVersionCode = () => Constants.expoConfig?.android?.versionCode ?? 0;

export async function newerRelease(
  client: SupabaseClient,
  current = currentVersionCode(),
): Promise<Release | null> {
  const { data, error } = await client
    .from('app_releases')
    .select('version_code, version, url, notes')
    .eq('platform', 'android')
    .maybeSingle();
  if (error || !data) return null;
  const r = data as Release;
  return r.version_code > current && /^https:\/\//.test(r.url) ? r : null;
}

export function UpdateNotice({ client }: { client: SupabaseClient | null }) {
  const [release, setRelease] = useState<Release | null>(null);

  const check = useCallback(async () => {
    if (!client || Platform.OS !== 'android') return;
    const r = await newerRelease(client).catch(() => null);
    if (!r) return setRelease(null);
    // "Later" hides this version until the next one.
    const dismissed = await SecureStore.getItemAsync(DISMISSED).catch(() => null);
    setRelease(dismissed === String(r.version_code) ? null : r);
  }, [client]);

  useEffect(() => {
    void check();
    let last = Date.now();
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'active' && Date.now() - last > CHECK_EVERY_MS) {
        last = Date.now();
        void check();
      }
    });
    return () => sub.remove();
  }, [check]);

  if (!release) return null;
  const later = () => {
    void SecureStore.setItemAsync(DISMISSED, String(release.version_code)).catch(() => undefined);
    setRelease(null);
  };
  return (
    <Modal visible transparent animationType="fade" onRequestClose={later}>
      <View style={styles.backdrop}>
        <View style={styles.card} accessibilityViewIsModal>
          <Text variant="h3" accessibilityRole="header">
            {t('A new version of Wandering is ready')}
          </Text>
          <Text variant="bodySm" color={theme.color.textSecondary}>
            {release.notes
              ? t('Version {version}: {notes}', { version: release.version, notes: release.notes })
              : t('Version {version}', { version: release.version })}
          </Text>
          <Text variant="bodySm">
            {t(
              'Tap Update to download it, then open the download and choose Update. You stay signed in and keep everything.',
            )}
          </Text>
          <Button
            label={t('Update')}
            onPress={() => {
              void Linking.openURL(release.url);
              setRelease(null);
            }}
          />
          <Button label={t('Later')} variant="ghost" onPress={later} />
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    justifyContent: 'center',
    padding: theme.space.xl,
    backgroundColor: 'rgba(20, 30, 24, 0.45)',
  },
  card: {
    backgroundColor: theme.palette.parchment[50],
    borderRadius: theme.radius.lg,
    padding: theme.space.xl,
    gap: theme.space.md,
  },
});
