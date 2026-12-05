import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Alert, Platform, Pressable, StyleSheet, View } from 'react-native';
import { useData } from '@/data/DataProvider';
import { useSignedIn } from '@/features/auth/AuthProvider';
import {
  cancelDeletion,
  exportFileName,
  fetchExport,
  formatDay,
  loadDeletionRequest,
  loadSettings,
  readCachedSettings,
  requestDeletion,
  saveSettings,
  type DeletionRequest,
  type EditableSettings,
  type UserSettings,
} from '@/features/privacy/privacyApi';
import { saveExport } from '@/features/privacy/saveExport';
import { useIsOffline } from '@/lib/useIsOffline';
import { isAutomaticOn, stopAutomatic } from '@/location/automaticMode';
import { IS_WEB } from '@/lib/platformSupport';
import { AndroidOnlyNote } from '@/ui/AndroidOnlyNote';
import { Button } from '@/ui/Button';
import { Card } from '@/ui/Card';
import { ChoiceGroup } from '@/ui/ChoiceGroup';
import { Screen } from '@/ui/Screen';
import { Skeleton } from '@/ui/Skeleton';
import { ErrorState } from '@/ui/StateViews';
import { Text } from '@/ui/Text';
import { theme } from '@/ui/theme';

function confirm(title: string, message: string, action: string): Promise<boolean> {
  if (Platform.OS === 'web')
    return Promise.resolve(globalThis.confirm?.(`${title}\n\n${message}`) ?? false);
  return new Promise((resolve) =>
    Alert.alert(title, message, [
      { text: 'Cancel', style: 'cancel', onPress: () => resolve(false) },
      { text: action, style: 'destructive', onPress: () => resolve(true) },
    ]),
  );
}

type Note = { text: string; tone: 'ok' | 'error' } | null;

function NoteText({ note }: { note: Note }) {
  if (!note) return null;
  return (
    <Text
      variant="bodySm"
      color={note.tone === 'ok' ? theme.palette.olive[600] : theme.color.danger}
      accessibilityRole="alert"
    >
      {note.text}
    </Text>
  );
}

/** A setting that exists but cannot change until its feature (and its disclosure) ships. */
function FixedSetting({ label, value, note }: { label: string; value: string; note: string }) {
  return (
    <View style={styles.fixed} accessible accessibilityLabel={`${label}: ${value}. ${note}`}>
      <View style={styles.fixedRow}>
        <Text variant="label">{label}</Text>
        <Text variant="bodySm" color={theme.color.brand}>
          {value}
        </Text>
      </View>
      <Text variant="caption" color={theme.color.textSecondary}>
        {note}
      </Text>
    </View>
  );
}

export default function PrivacyScreen() {
  const { userId, client } = useSignedIn();
  const { state: data, syncStatus, refreshStatus } = useData();
  const db = data.status === 'ready' ? data.db : null;
  const offline = useIsOffline();
  const router = useRouter();

  const [settings, setSettings] = useState<UserSettings | null>(null);
  const [fromCache, setFromCache] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [settingsNote, setSettingsNote] = useState<Note>(null);
  const [saving, setSaving] = useState(false);

  const [deletion, setDeletion] = useState<DeletionRequest | null | undefined>(undefined);
  const [deletionNote, setDeletionNote] = useState<Note>(null);
  const [deleting, setDeleting] = useState(false);

  const [exportNote, setExportNote] = useState<Note>(null);
  const [exporting, setExporting] = useState(false);

  const load = useCallback(async () => {
    setLoadError(null);
    try {
      setSettings(await loadSettings(client, userId, db));
      setFromCache(false);
    } catch (e) {
      const cached = await readCachedSettings(db);
      if (cached) {
        setSettings(cached);
        setFromCache(true);
      } else {
        setLoadError((e as Error).message);
      }
    }
    try {
      setDeletion(await loadDeletionRequest(client));
    } catch {
      setDeletion(undefined);
    }
  }, [client, userId, db]);

  useEffect(() => {
    void load();
  }, [load]);

  const change = async (patch: Partial<EditableSettings>) => {
    if (!settings) return;
    const before = settings;
    setSettings({ ...settings, ...patch });
    setSaving(true);
    setSettingsNote(null);
    const r = await saveSettings(client, userId, db, patch);
    setSaving(false);
    if (r.ok) {
      setSettings(r.settings);
      setFromCache(false);
      setSettingsNote({ text: 'Saved.', tone: 'ok' });
    } else {
      setSettings(before);
      setSettingsNote({ text: r.message, tone: 'error' });
    }
  };

  const doExport = async () => {
    setExporting(true);
    setExportNote(null);
    try {
      // Send this device's changes first, so the export is as complete as possible.
      if (data.status === 'ready') {
        await data.sync.sync().catch(() => undefined);
        await refreshStatus();
      }
      const pending = data.status === 'ready' ? (await data.sync.status()).pending : 0;
      const doc = await fetchExport(client);
      await saveExport(exportFileName(new Date()), JSON.stringify(doc, null, 2));
      setExportNote({
        text:
          pending > 0
            ? `Export ready. ${pending} ${pending === 1 ? 'change' : 'changes'} on this phone had not reached the server and ${pending === 1 ? 'is' : 'are'} not included.`
            : `Export ready: ${doc.destinations.length} ${doc.destinations.length === 1 ? 'place' : 'places'}, your profile, settings and activity log.`,
        tone: 'ok',
      });
    } catch (e) {
      setExportNote({ text: (e as Error).message, tone: 'error' });
    } finally {
      setExporting(false);
    }
  };

  const askDeletion = async () => {
    const ok = await confirm(
      'Delete your Wandering account?',
      'In 7 days your account and everything in it are permanently deleted: your profile, atlas, places, settings and friend connections. Your profile is hidden from everyone straight away. You can cancel any time before then by signing in. Consider exporting your data first.',
      'Schedule deletion',
    );
    if (!ok) return;
    setDeleting(true);
    setDeletionNote(null);
    try {
      setDeletion(await requestDeletion(client));
    } catch (e) {
      setDeletionNote({ text: (e as Error).message, tone: 'error' });
    } finally {
      setDeleting(false);
    }
  };

  const undoDeletion = async () => {
    setDeleting(true);
    setDeletionNote(null);
    try {
      await cancelDeletion(client);
      setDeletion(null);
      setDeletionNote({ text: 'Deletion cancelled. Your account is staying.', tone: 'ok' });
    } catch (e) {
      setDeletionNote({ text: (e as Error).message, tone: 'error' });
    } finally {
      setDeleting(false);
    }
  };

  // Automatic journeys are switched on this phone (ADR 0017); the account keeps a record.
  const [automatic, setAutomatic] = useState(false);
  useFocusEffect(
    useCallback(() => {
      void isAutomaticOn(userId).then(setAutomatic);
    }, [userId]),
  );
  const toggleAutomatic = async () => {
    if (!automatic) return router.push('/journey/automatic');
    await stopAutomatic();
    if (data.status === 'ready') await data.journeys.stopDetecting();
    setAutomatic(false);
    if (settings?.tracking_mode === 'automatic') await change({ tracking_mode: 'active_journey' });
  };

  const editingBlocked = offline || fromCache;

  return (
    <Screen
      title="Privacy & data"
      subtitle="Private by default. You choose what is shared."
      accessory={
        <Button
          label="Done"
          variant="ghost"
          onPress={() => (router.canGoBack() ? router.back() : router.replace('/profile'))}
        />
      }
    >
      <Card tone="parchment">
        {loadError ? (
          <ErrorState message={loadError} onRetry={() => void load()} />
        ) : !settings ? (
          <View style={styles.section} accessibilityLabel="Loading your settings">
            <Skeleton height={56} />
            <Skeleton height={56} />
            <Skeleton height={56} />
          </View>
        ) : (
          <View style={styles.section}>
            <Text variant="h3">Location</Text>
            {!IS_WEB ? (
              <Pressable
                accessibilityRole="switch"
                accessibilityState={{ checked: automatic }}
                accessibilityLabel="Notice my journeys automatically"
                accessibilityHint="Uses your location in the background, with a notification. Noticed journeys wait for your review."
                onPress={() => void toggleAutomatic()}
                style={styles.switchRow}
              >
                <View style={styles.grow}>
                  <Text variant="label">Notice my journeys automatically</Text>
                  <Text variant="caption" color={theme.color.textSecondary}>
                    {automatic
                      ? 'On, with a notification. Noticed journeys wait in your Journal for review.'
                      : 'Off. Journeys are recorded only when you start one.'}
                  </Text>
                </View>
                <View style={[styles.track, automatic && styles.trackOn]}>
                  <View style={[styles.knob, automatic && styles.knobOn]} />
                </View>
              </Pressable>
            ) : (
              <AndroidOnlyNote feature="automaticJourneys" />
            )}
            {/* Nearby friends (S-5): both people must turn it on; only rough distances are shown. */}
            <ChoiceGroup
              label="Let friends see I’m nearby"
              hint="Only friends you share your location with, who have this on too, see roughly how far away you are (e.g. under 1 km). Never where."
              value={settings.nearby_discovery_enabled ? 'on' : 'off'}
              options={[
                { value: 'off', label: 'Off' },
                { value: 'on', label: 'On' },
              ]}
              onChange={(v) => void change({ nearby_discovery_enabled: v === 'on' })}
              disabled={editingBlocked || saving}
            />
            {settings.nearby_discovery_enabled ? (
              <ChoiceGroup
                label="Nearby means within"
                value={
                  String(settings.nearby_radius_m) as '1000' | '2000' | '5000' | '10000' | '20000'
                }
                options={[
                  { value: '1000', label: '1 km' },
                  { value: '2000', label: '2 km' },
                  { value: '5000', label: '5 km' },
                  { value: '10000', label: '10 km' },
                  { value: '20000', label: '20 km' },
                ]}
                onChange={(v) => void change({ nearby_radius_m: Number(v) })}
                disabled={editingBlocked || saving}
              />
            ) : null}
            <ChoiceGroup
              label="Keep raw journey tracks"
              hint="The full GPS detail of saved journeys is backed up privately and kept this long. Journeys always keep their simplified path."
              value={settings.raw_track_retention}
              options={[
                { value: '30d', label: '30 days' },
                { value: '365d', label: '1 year' },
                { value: 'forever', label: 'Forever' },
              ]}
              onChange={(v) => void change({ raw_track_retention: v })}
              disabled={editingBlocked || saving}
            />

            <View style={styles.rule} />
            <Text variant="h3">Sharing</Text>
            <ChoiceGroup
              label="Default length for live sharing"
              hint="Used when you start sharing your location (Phase 4). Sharing always ends on its own unless you pick “Until I stop”."
              value={settings.default_share_duration}
              options={[
                { value: '15m', label: '15 min' },
                { value: '1h', label: '1 hour' },
                { value: '8h', label: '8 hours' },
                { value: 'until_stopped', label: 'Until I stop' },
              ]}
              onChange={(v) => void change({ default_share_duration: v })}
              disabled={editingBlocked || saving}
            />
            <FixedSetting
              label="Default Story audience"
              value="All friends"
              note="Groups and chosen friends arrive with Stories in Phase 4."
            />
            <ChoiceGroup
              label="Who can send you friend requests"
              value={settings.friend_requests_from}
              options={[
                { value: 'everyone', label: 'Anyone' },
                { value: 'nobody', label: 'Nobody' },
              ]}
              onChange={(v) => void change({ friend_requests_from: v })}
              disabled={editingBlocked || saving}
            />
            {editingBlocked ? (
              <Text variant="caption" color={theme.color.textSecondary}>
                {offline
                  ? 'Offline · showing your last saved settings. Connect to change them.'
                  : 'Showing your last saved settings, because the server couldn’t be reached.'}
              </Text>
            ) : null}
            {fromCache && !offline ? (
              <Button label="Try again" variant="ghost" onPress={() => void load()} />
            ) : null}
            <NoteText note={settingsNote} />
          </View>
        )}
      </Card>

      <Card>
        <View style={styles.section}>
          <Text variant="h3">Your data</Text>
          <Text variant="bodySm" color={theme.color.textSecondary}>
            Download everything your account holds as a JSON file: profile, settings, places, friend
            list and activity log. It’s made on request and never stored on our server.
          </Text>
          {syncStatus && syncStatus.pending > 0 ? (
            <Text variant="caption" color={theme.color.textSecondary}>
              This phone has {syncStatus.pending} unsynced{' '}
              {syncStatus.pending === 1 ? 'change' : 'changes'}. They’ll be sent first if you’re
              online.
            </Text>
          ) : null}
          <Button
            label={offline ? 'Connect to export' : 'Export my data'}
            variant="secondary"
            onPress={() => void doExport()}
            loading={exporting}
            disabled={offline}
          />
          <NoteText note={exportNote} />
        </View>
      </Card>

      <Card>
        <View style={styles.section}>
          <Text variant="h3">Delete account</Text>
          {deletion === undefined && !offline ? (
            <Skeleton height={48} />
          ) : deletion ? (
            <>
              <Text variant="body" color={theme.color.danger} accessibilityRole="alert">
                Your account will be deleted on {formatDay(deletion.scheduled_for)}.
              </Text>
              <Text variant="bodySm" color={theme.color.textSecondary}>
                Your profile is already hidden from other people. Cancel before then to keep
                everything.
              </Text>
              <Button
                label="Cancel deletion"
                onPress={() => void undoDeletion()}
                loading={deleting}
                disabled={offline}
              />
            </>
          ) : (
            <>
              <Text variant="bodySm" color={theme.color.textSecondary}>
                Deletion happens 7 days after you ask, so you can change your mind. After that,
                everything is gone for good.
              </Text>
              <Button
                label={offline ? 'Connect to delete your account' : 'Delete my account'}
                variant="destructive"
                onPress={() => void askDeletion()}
                loading={deleting}
                disabled={offline}
              />
            </>
          )}
          <NoteText note={deletionNote} />
        </View>
      </Card>
    </Screen>
  );
}

const styles = StyleSheet.create({
  section: { gap: theme.space.lg },
  fixed: { gap: theme.space.xs },
  fixedRow: { flexDirection: 'row', justifyContent: 'space-between', gap: theme.space.md },
  rule: { height: 1, backgroundColor: theme.hairline },
  grow: { flex: 1, gap: 2 },
  switchRow: { flexDirection: 'row', alignItems: 'center', gap: theme.space.md, minHeight: 44 },
  track: {
    width: 44,
    height: 26,
    borderRadius: 13,
    backgroundColor: theme.hairline,
    padding: 3,
    justifyContent: 'center',
  },
  trackOn: { backgroundColor: theme.color.brand },
  knob: { width: 20, height: 20, borderRadius: 10, backgroundColor: theme.palette.parchment[50] },
  knobOn: { alignSelf: 'flex-end' },
});
