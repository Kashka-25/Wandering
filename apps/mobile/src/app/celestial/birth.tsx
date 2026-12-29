import type { BirthChart, BirthChartInput } from '@wandering/local-data';
import { Redirect, useRouter } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { Alert, Platform, Pressable, StyleSheet, View } from 'react-native';
import { useData } from '@/data/DataProvider';
import { MembersOnly } from '@/features/celestial/MembersOnly';
import { useSignedIn } from '@/features/auth/AuthProvider';
import {
  backUp,
  backupEnabled,
  findBackup,
  markRestored,
  turnBackupOff,
  turnBackupOn,
} from '@/features/celestial/backupApi';
import {
  celestialEnabled,
  checkBirth,
  emptyForm,
  formFromChart,
  type BirthForm,
} from '@/features/celestial/birthDetails';
import { PlaceSearch } from '@/features/search/PlaceSearch';
import { Button } from '@/ui/Button';
import { Card } from '@/ui/Card';
import { ChoiceGroup } from '@/ui/ChoiceGroup';
import { DateField, TimeField } from '@/ui/DateField';
import { formatDay, today } from '@/ui/calendar';
import { Fold } from '@/ui/Fold';
import { Screen } from '@/ui/Screen';
import { Skeleton } from '@/ui/Skeleton';
import { Text } from '@/ui/Text';
import { TextField } from '@/ui/TextField';
import { theme } from '@/ui/theme';
import { t } from '@/i18n';

const ACCURACY = [
  { value: 'exact', label: 'I know the exact time' },
  { value: 'window', label: 'Roughly, within a few hours' },
  { value: 'unknown', label: 'I don’t know it yet' },
] as const;

function confirm(title: string, message: string, action: string): Promise<boolean> {
  if (Platform.OS === 'web')
    return Promise.resolve(globalThis.confirm?.(`${title}\n\n${message}`) ?? false);
  return new Promise((resolve) =>
    Alert.alert(title, message, [
      { text: t('Cancel'), style: 'cancel', onPress: () => resolve(false) },
      { text: action, style: 'destructive', onPress: () => resolve(true) },
    ]),
  );
}

/**
 * Celestial Atlas: the moment and place of birth. Kept on this phone, with an optional private
 * backup (owner-only on the server) that the person switches on. The time zone history
 * of the birthplace turns the local time into UTC, and the screen shows that working so people can
 * check it against what they know.
 */
function BirthDetailsScreenInner() {
  const router = useRouter();
  const { state, notifyLocalChange } = useData();
  const [saved, setSaved] = useState<BirthChart | null | undefined>(undefined);
  const [form, setForm] = useState<BirthForm>(emptyForm);
  const [searching, setSearching] = useState(false);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ text: string; tone: 'ok' | 'error' } | null>(null);
  const repo = state.status === 'ready' ? state.birthCharts : null;
  const { client } = useSignedIn();
  const [backup, setBackup] = useState<boolean | null>(null);
  const [restorable, setRestorable] = useState<BirthChartInput | null>(null);

  useEffect(() => {
    let live = true;
    void backupEnabled().then((on) => live && setBackup(on));
    return () => {
      live = false;
    };
  }, []);

  // A new phone with nothing saved yet: offer the private backup, if there is one.
  useEffect(() => {
    if (saved !== null) return;
    let live = true;
    void findBackup(client).then((b) => live && setRestorable(b));
    return () => {
      live = false;
    };
  }, [saved, client]);

  useEffect(() => {
    if (!repo) return;
    let live = true;
    void repo.mine().then((c) => {
      if (!live) return;
      setSaved(c);
      if (c) setForm(formFromChart(c));
    });
    return () => {
      live = false;
    };
  }, [repo]);

  const check = useMemo(() => checkBirth(form), [form]);
  const change = (patch: Partial<BirthForm>) => {
    setNote(null);
    setForm((f) => ({ ...f, ...patch }));
  };
  const close = () => (router.canGoBack() ? router.back() : router.replace('/profile'));

  if (!celestialEnabled()) return <Redirect href="/profile" />;

  const save = async () => {
    if (!repo || check.status !== 'ready') return;
    setBusy(true);
    try {
      const chart = await repo.save(check.input);
      setSaved(chart);
      notifyLocalChange();
      if (backup) {
        try {
          await backUp(client, chart);
          setNote({ text: 'Saved on this phone and in your private backup.', tone: 'ok' });
        } catch (e) {
          setNote({ text: `Saved on this phone. ${(e as Error).message}`, tone: 'error' });
        }
      } else {
        setNote({ text: 'Saved on this phone.', tone: 'ok' });
      }
    } catch (e) {
      setNote({ text: (e as Error).message, tone: 'error' });
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    if (!repo) return;
    const ok = await confirm(
      'Delete your birth details?',
      backup
        ? 'They are removed from this phone and from your private backup, for good. Your Celestial Atlas lines go with them.'
        : 'They are removed from this phone for good. Your Celestial Atlas lines go with them.',
      t('Delete'),
    );
    if (!ok) return;
    if (backup) {
      try {
        await turnBackupOff(client);
        setBackup(false);
      } catch (e) {
        setNote({ text: (e as Error).message, tone: 'error' });
        return;
      }
    }
    await repo.remove();
    notifyLocalChange();
    setSaved(null);
    setForm(emptyForm);
    setNote({ text: 'Your birth details were deleted.', tone: 'ok' });
  };

  const toggleBackup = async () => {
    setBusy(true);
    setNote(null);
    try {
      if (backup) {
        await turnBackupOff(client);
        setBackup(false);
        setNote({
          text: 'Your private backup was deleted. Your details stay on this phone.',
          tone: 'ok',
        });
      } else {
        await turnBackupOn(client, saved ?? null);
        setBackup(true);
        setNote({ text: 'Backed up privately. Only you can read it.', tone: 'ok' });
      }
    } catch (e) {
      setNote({ text: (e as Error).message, tone: 'error' });
    } finally {
      setBusy(false);
    }
  };

  const restore = async () => {
    if (!repo || !restorable) return;
    const chart = await repo.save(restorable);
    await markRestored();
    setBackup(true);
    setRestorable(null);
    setSaved(chart);
    setForm(formFromChart(chart));
    notifyLocalChange();
    setNote({ text: 'Restored from your private backup.', tone: 'ok' });
  };

  return (
    <Screen
      eyebrow="Celestial Atlas"
      title="Your birth details"
      subtitle={
        backup
          ? 'On this phone, with a private backup. Never shared with friends.'
          : 'Kept on this phone only. Never shared with friends.'
      }
      accessory={<Button label={t('Done')} variant="ghost" onPress={close} />}
    >
      <Fold title="Why the exact time matters">
        <Text variant="bodySm" color={theme.color.textSecondary}>
          Your lines depend on the exact moment and place you were born. Four minutes changes them
          by about 110 km, so a time from a birth certificate is best.
        </Text>
      </Fold>

      {restorable && !saved ? (
        <Card>
          <View style={styles.section}>
            <Text variant="body">A private backup of your birth details was found.</Text>
            <Button label="Restore my birth details" onPress={() => void restore()} />
          </View>
        </Card>
      ) : null}

      {saved === undefined ? (
        <Skeleton height={240} />
      ) : (
        <Card>
          <View style={styles.section}>
            <Text variant="label">Where you were born</Text>
            {form.place && !searching ? (
              <View style={styles.placeRow}>
                <Text variant="body" style={styles.placeName}>
                  {form.place.name}
                </Text>
                <Button label="Change place" variant="ghost" onPress={() => setSearching(true)} />
              </View>
            ) : (
              <PlaceSearch
                autoFocus={searching}
                onChoose={(r) => {
                  setSearching(false);
                  change({
                    place: { name: [r.name, r.context].filter(Boolean).join(', '), ...r.location },
                    fold: null,
                  });
                }}
              />
            )}

            <DateField
              label="Date of birth"
              value={form.date}
              onChange={(date) => change({ date, fold: null })}
              min="1800-01-01"
              max={formatDay(today())}
              openAt={formatDay(today())}
              placeholder="Choose the date"
              hint="Tap the month to jump to a year."
            />

            <ChoiceGroup
              label="Time of birth"
              options={ACCURACY}
              value={form.accuracy}
              onChange={(accuracy) => change({ accuracy, fold: null })}
            />

            {form.accuracy === 'exact' ? (
              <TimeField
                label={t('Time')}
                value={form.time}
                onChange={(time) => change({ time, fold: null })}
                precise
                hint="Local time where you were born, to the minute if you know it."
              />
            ) : form.accuracy === 'window' ? (
              <View style={styles.row}>
                <View style={styles.half}>
                  <TimeField
                    label="Earliest"
                    value={form.windowStart}
                    onChange={(windowStart) => change({ windowStart })}
                  />
                </View>
                <View style={styles.half}>
                  <TimeField
                    label="Latest"
                    value={form.windowEnd}
                    onChange={(windowEnd) => change({ windowEnd })}
                  />
                </View>
              </View>
            ) : (
              <Text variant="bodySm" color={theme.color.textSecondary}>
                Without a time, the lines could be anywhere on Earth, so none are drawn. You can
                save your date and place now, and add a time when you find it (a birth certificate,
                a hospital record, or family).
              </Text>
            )}

            {form.accuracy === 'window' ? (
              <Text variant="caption" color={theme.color.textSecondary}>
                Your lines will be drawn as soft bands covering the whole window.
              </Text>
            ) : null}

            {form.accuracy !== 'unknown' ? (
              <Pressable
                accessibilityRole="checkbox"
                accessibilityState={{ checked: form.overriding }}
                accessibilityLabel="The offset was different"
                accessibilityHint="Type the offset from UTC yourself, e.g. from a wartime or family record"
                onPress={() => change({ overriding: !form.overriding, fold: null })}
                style={styles.check}
              >
                <View style={[styles.box, form.overriding && styles.boxOn]}>
                  {form.overriding ? (
                    <Text variant="caption" color={theme.palette.parchment[50]}>
                      ✓
                    </Text>
                  ) : null}
                </View>
                <Text variant="bodySm">The offset was different</Text>
              </Pressable>
            ) : null}
            {form.overriding && form.accuracy !== 'unknown' ? (
              <TextField
                label="Offset from UTC"
                value={form.overrideText}
                onChangeText={(overrideText) => change({ overrideText })}
                placeholder="+10:00"
                autoCapitalize="none"
                hint="Only if you know the clocks were set differently from the usual history."
              />
            ) : null}
          </View>
        </Card>
      )}

      {saved !== undefined ? (
        <Card tone={check.status === 'problem' ? 'plain' : 'parchment'}>
          <View style={styles.section}>
            {check.status === 'ready' ? (
              <>
                <Text variant="label">How Wandering reads it</Text>
                <Text variant="body" accessibilityLabel="Birth time explanation">
                  {check.explanation}
                </Text>
              </>
            ) : check.status === 'ambiguous' ? (
              <ChoiceGroup
                label="Which one?"
                hint={check.message}
                options={check.options.map((o) => ({ value: o.fold, label: o.label }))}
                value={form.fold ?? ('' as 'earlier')}
                onChange={(fold) => change({ fold })}
              />
            ) : (
              <Text
                variant="bodySm"
                color={check.status === 'problem' ? theme.color.danger : theme.color.textSecondary}
                accessibilityRole={check.status === 'problem' ? 'alert' : undefined}
              >
                {check.message}
              </Text>
            )}
            <Button
              label="Save birth details"
              onPress={() => void save()}
              loading={busy}
              disabled={check.status !== 'ready'}
            />
            {note ? (
              <Text
                variant="bodySm"
                color={note.tone === 'ok' ? theme.palette.olive[600] : theme.color.danger}
                accessibilityRole="alert"
              >
                {note.text}
              </Text>
            ) : null}
            {saved ? (
              <Pressable
                accessibilityRole="switch"
                accessibilityState={{ checked: !!backup, disabled: busy }}
                accessibilityLabel="Back up privately"
                accessibilityHint="Keeps a copy only you can read, so a new phone can restore it"
                disabled={busy || backup === null}
                onPress={() => void toggleBackup()}
                style={styles.check}
              >
                <View style={[styles.box, backup && styles.boxOn]}>
                  {backup ? (
                    <Text variant="caption" color={theme.palette.parchment[50]}>
                      ✓
                    </Text>
                  ) : null}
                </View>
                <View style={styles.grow}>
                  <Text variant="bodySm">Back up privately</Text>
                  <Text variant="caption" color={theme.color.textSecondary}>
                    Keeps a copy on Wandering’s server so a new phone can restore it. Only you can
                    read it; friends never see it. Switch off to delete the copy.
                  </Text>
                </View>
              </Pressable>
            ) : null}
            {saved ? (
              <Button
                label="Delete my birth details"
                variant="destructive"
                onPress={() => void remove()}
              />
            ) : null}
          </View>
        </Card>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  section: { gap: theme.space.md },
  placeRow: { flexDirection: 'row', alignItems: 'center', gap: theme.space.sm },
  placeName: { flex: 1 },
  row: { flexDirection: 'row', gap: theme.space.sm },
  half: { flex: 1 },
  check: { flexDirection: 'row', alignItems: 'center', gap: theme.space.sm, minHeight: 44 },
  box: {
    width: 22,
    height: 22,
    borderRadius: 4,
    borderWidth: 1.5,
    borderColor: theme.color.brand,
    alignItems: 'center',
    justifyContent: 'center',
  },
  boxOn: { backgroundColor: theme.color.brand },
  grow: { flex: 1 },
});

export default function BirthDetailsScreen() {
  return (
    <MembersOnly>
      <BirthDetailsScreenInner />
    </MembersOnly>
  );
}
