import type { SupabaseClient } from '@supabase/supabase-js';
import Constants from 'expo-constants';
import * as SecureStore from 'expo-secure-store';
import { useCallback, useEffect, useState } from 'react';
import { AppState, Linking, Modal, Platform, StyleSheet, View } from 'react-native';
import { Button } from '@/ui/Button';
import { Text } from '@/ui/Text';
import { theme } from '@/ui/theme';
import { t } from '@/i18n';
import { newerWebBuild, reloadToNewest } from './webUpdate';

/**
 * "A new version of Wandering is ready" (friends beta, 11 Nov 2026). The test app isn't from a
 * store, so it checks the server's newest build when it opens (and on coming back, at most every
 * few hours) and offers to download it. Installing over the old version keeps everything.
 * The web app (iPhone) compares its build with the one on the site and offers to reload.
 */
export interface Release {
  version_code: number;
  version: string;
  url: string;
  notes: string | null;
}

const DISMISSED = 'wandering.update.dismissed';
const CHECK_EVERY_MS = 6 * 3_600_000;
/** The web check is one tiny file from the same site, so it runs on almost every return. */
const WEB_CHECK_EVERY_MS = 60_000;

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
  return Platform.OS === 'web' ? <WebUpdateNotice /> : <AndroidUpdateNotice client={client} />;
}

/** iPhone and computers: the newest version is one reload away. */
export function WebUpdateNotice({ reload = reloadToNewest }: { reload?: () => Promise<void> }) {
  const [found, setFound] = useState<{ build: string; version: string } | null>(null);
  const [later, setLater] = useState<string | null>(null);

  useEffect(() => {
    let last = 0;
    const check = () => {
      if (Date.now() - last < WEB_CHECK_EVERY_MS) return;
      last = Date.now();
      void newerWebBuild()
        .then(setFound)
        .catch(() => undefined); // offline: ask again next time
    };
    check();
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'active') check();
    });
    return () => sub.remove();
  }, []);

  if (!found || later === found.build) return null;
  return (
    <Notice
      detail={found.version ? t('Version {version}', { version: found.version }) : null}
      how={t('Tap Update to load it. You stay signed in and keep everything.')}
      onUpdate={() => void reload()}
      onLater={() => setLater(found.build)}
    />
  );
}

function AndroidUpdateNotice({ client }: { client: SupabaseClient | null }) {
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
    <Notice
      detail={
        release.notes
          ? t('Version {version}: {notes}', { version: release.version, notes: release.notes })
          : t('Version {version}', { version: release.version })
      }
      how={t(
        'Tap Update to download it, then open the download and choose Update. You stay signed in and keep everything.',
      )}
      onUpdate={() => {
        void Linking.openURL(release.url);
        setRelease(null);
      }}
      onLater={later}
    />
  );
}

function Notice({
  detail,
  how,
  onUpdate,
  onLater,
}: {
  detail: string | null;
  how: string;
  onUpdate: () => void;
  onLater: () => void;
}) {
  return (
    <Modal visible transparent animationType="fade" onRequestClose={onLater}>
      <View style={styles.backdrop}>
        <View style={styles.card} accessibilityViewIsModal>
          <Text variant="h3" accessibilityRole="header">
            {t('A new version of Wandering is ready')}
          </Text>
          {detail ? (
            <Text variant="bodySm" color={theme.color.textSecondary}>
              {detail}
            </Text>
          ) : null}
          <Text variant="bodySm">{how}</Text>
          <Button label={t('Update')} onPress={onUpdate} />
          <Button label={t('Later')} variant="ghost" onPress={onLater} />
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
