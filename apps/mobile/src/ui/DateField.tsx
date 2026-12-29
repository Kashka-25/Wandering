import { useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import {
  addMonths,
  compareDays,
  dayName,
  formatDay,
  formatTime,
  monthTitle,
  monthGrid,
  parseDay,
  parseTime,
  shortDayName,
  today,
  weekdayHeadings,
  type Day,
} from './calendar';
import { Text } from './Text';
import { theme } from './theme';
import { t } from '@/i18n';

/** The field itself: looks like a text field, opens a picker when tapped. */
function FieldButton({
  label,
  shown,
  placeholder,
  hint,
  error,
  onPress,
}: {
  label: string;
  shown: string | null;
  placeholder: string;
  hint?: string;
  error?: string;
  onPress: () => void;
}) {
  return (
    <View style={styles.container}>
      <Text variant="label" color={theme.color.textPrimary}>
        {label}
      </Text>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${label}: ${shown ?? t('not set')}`}
        accessibilityHint={error ?? hint ?? t('Opens a calendar')}
        onPress={onPress}
        style={[styles.field, { borderColor: error ? theme.color.danger : theme.hairline }]}
      >
        <Text variant="body" color={shown ? theme.color.textPrimary : theme.color.textSecondary}>
          {shown ?? placeholder}
        </Text>
      </Pressable>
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

/**
 * A date chosen on a calendar: tap the field, tap a day. The value is 'YYYY-MM-DD' (or '' when
 * not set), so screens keep storing exactly what they stored before.
 */
export function DateField({
  label,
  value,
  onChange,
  optional = false,
  min,
  max,
  openAt,
  hint,
  error,
  placeholder = t('Choose a date'),
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  /** Offers "Clear" to leave it empty. */
  optional?: boolean;
  /** Days before this can't be chosen (e.g. an end before its start). */
  min?: string;
  /** Days after this can't be chosen (e.g. a birth date after today). */
  max?: string;
  /** Which month to show when nothing is chosen yet, if not the earliest allowed one. */
  openAt?: string;
  hint?: string;
  error?: string;
  placeholder?: string;
}) {
  const chosen = parseDay(value);
  const earliest = parseDay(min);
  const latest = parseDay(max);
  const [open, setOpen] = useState(false);
  // Tapping the month's title shows years, so a date decades ago is a few taps away.
  const [pickingYear, setPickingYear] = useState(false);
  const start = chosen ?? parseDay(openAt) ?? earliest ?? today();
  const [view, setView] = useState({ year: start.year, month: start.month });
  const now = today();

  const show = () => {
    const s = parseDay(value) ?? parseDay(openAt) ?? parseDay(min) ?? today();
    setView({ year: s.year, month: s.month });
    setPickingYear(false);
    setOpen(true);
  };
  const pick = (d: Day) => {
    onChange(formatDay(d));
    setOpen(false);
  };
  const move = (by: number) => setView((v) => addMonths(v.year, v.month, by));

  return (
    <>
      <FieldButton
        label={label}
        shown={chosen ? shortDayName(chosen) : null}
        placeholder={placeholder}
        hint={hint}
        error={error}
        onPress={show}
      />
      <Modal visible={open} transparent animationType="fade" onRequestClose={() => setOpen(false)}>
        <Pressable
          style={styles.backdrop}
          onPress={() => setOpen(false)}
          accessibilityLabel={t('Close the calendar')}
        >
          <Pressable style={styles.sheet} onPress={() => undefined} accessibilityViewIsModal>
            <Text variant="label" color={theme.color.textSecondary}>
              {label}
            </Text>
            <View style={styles.header}>
              <Arrow label={t('Previous year')} text="«" onPress={() => move(-12)} />
              <Arrow label={t('Previous month')} text="‹" onPress={() => move(-1)} />
              <Pressable
                style={styles.titleButton}
                accessibilityRole="button"
                accessibilityLabel={t('{month}, choose a year', {
                  month: monthTitle(view.year, view.month),
                })}
                onPress={() => setPickingYear((v) => !v)}
              >
                <View style={styles.titleRow}>
                  <Text variant="h3">{monthTitle(view.year, view.month)}</Text>
                  <Text variant="bodySm" color={theme.color.brand}>
                    ▾
                  </Text>
                </View>
              </Pressable>
              <Arrow label={t('Next month')} text="›" onPress={() => move(1)} />
              <Arrow label={t('Next year')} text="»" onPress={() => move(12)} />
            </View>
            {pickingYear ? (
              <YearGrid
                year={view.year}
                min={earliest?.year}
                max={latest?.year}
                onPick={(year) => {
                  setView((v) => ({ year, month: v.month }));
                  setPickingYear(false);
                }}
              />
            ) : null}
            <View style={[styles.week, pickingYear && styles.hidden]}>
              {weekdayHeadings().map((w) => (
                <Text
                  key={w}
                  variant="caption"
                  color={theme.color.textSecondary}
                  style={styles.weekday}
                >
                  {w}
                </Text>
              ))}
            </View>
            <View style={[styles.grid, pickingYear && styles.hidden]}>
              {monthGrid(view.year, view.month).map((n, i) => {
                if (n === null) return <View key={`b${i}`} style={styles.cell} />;
                const d = { year: view.year, month: view.month, day: n };
                const selected = chosen !== null && compareDays(d, chosen) === 0;
                const isToday = compareDays(d, now) === 0;
                const disabled =
                  (earliest !== null && compareDays(d, earliest) < 0) ||
                  (latest !== null && compareDays(d, latest) > 0);
                return (
                  <Pressable
                    key={n}
                    accessibilityRole="button"
                    accessibilityLabel={dayName(d)}
                    accessibilityState={{ selected, disabled }}
                    disabled={disabled}
                    onPress={() => pick(d)}
                    style={[
                      styles.cell,
                      styles.day,
                      isToday && styles.today,
                      selected && styles.selected,
                    ]}
                  >
                    <Text
                      variant="body"
                      style={styles.cellText}
                      color={
                        selected
                          ? theme.palette.parchment[50]
                          : disabled
                            ? theme.hairline
                            : theme.color.textPrimary
                      }
                    >
                      {n}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
            <View style={styles.actions}>
              <ActionText
                label={t('Today')}
                onPress={() =>
                  earliest && compareDays(now, earliest) < 0
                    ? setView({ year: now.year, month: now.month })
                    : pick(now)
                }
              />
              {optional && value ? (
                <ActionText
                  label={t('Clear')}
                  onPress={() => {
                    onChange('');
                    setOpen(false);
                  }}
                />
              ) : null}
              <View style={styles.spacer} />
              <ActionText label={t('Cancel')} onPress={() => setOpen(false)} />
            </View>
          </Pressable>
        </Pressable>
      </Modal>
    </>
  );
}

const HOURS = Array.from({ length: 24 }, (_, i) => i);
const MINUTES = Array.from({ length: 12 }, (_, i) => i * 5);
const EVERY_MINUTE = Array.from({ length: 60 }, (_, i) => i);

/** A time of day chosen by tapping an hour, then the minutes. The value is 'HH:MM'. */
export function TimeField({
  label,
  value,
  onChange,
  hint,
  error,
  precise = false,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  hint?: string;
  error?: string;
  /** Offer every minute (e.g. a time from a birth certificate), not 5-minute steps. */
  precise?: boolean;
}) {
  const tmp = parseTime(value);
  const [open, setOpen] = useState(false);
  const [hour, setHour] = useState(tmp?.hour ?? 12);
  const [minute, setMinute] = useState(tmp?.minute ?? 0);

  const show = () => {
    const cur = parseTime(value);
    setHour(cur?.hour ?? new Date().getHours());
    setMinute(cur ? cur.minute : Math.floor(new Date().getMinutes() / 5) * 5);
    setOpen(true);
  };
  const done = () => {
    onChange(formatTime(hour, minute));
    setOpen(false);
  };
  // Keep a precise minute (e.g. 07:42 from the clock) choosable alongside the 5-minute steps.
  const steps = precise ? EVERY_MINUTE : MINUTES;
  const minutes = steps.includes(minute) ? steps : [...steps, minute].sort((a, b) => a - b);

  return (
    <>
      <FieldButton
        label={label}
        shown={tmp ? formatTime(tmp.hour, tmp.minute) : null}
        placeholder={t('Choose a time')}
        hint={hint}
        error={error}
        onPress={show}
      />
      <Modal visible={open} transparent animationType="fade" onRequestClose={() => setOpen(false)}>
        <Pressable style={styles.backdrop} onPress={() => setOpen(false)}>
          <Pressable style={styles.sheet} onPress={() => undefined} accessibilityViewIsModal>
            <Text variant="h3" accessibilityRole="header" style={styles.title}>
              {formatTime(hour, minute)}
            </Text>
            <Text variant="label" color={theme.color.textSecondary}>
              {t('Hour')}
            </Text>
            <View style={styles.chips}>
              {HOURS.map((h) => (
                <Chip
                  key={h}
                  label={String(h).padStart(2, '0')}
                  a11y={`${h} hours`}
                  on={h === hour}
                  onPress={() => setHour(h)}
                />
              ))}
            </View>
            <Text variant="label" color={theme.color.textSecondary}>
              {t('Minutes')}
            </Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false}>
              <View style={styles.chipsRow}>
                {minutes.map((m) => (
                  <Chip
                    key={m}
                    label={`:${String(m).padStart(2, '0')}`}
                    a11y={`${m} minutes`}
                    on={m === minute}
                    onPress={() => setMinute(m)}
                  />
                ))}
              </View>
            </ScrollView>
            <View style={styles.actions}>
              <ActionText label={t('Cancel')} onPress={() => setOpen(false)} />
              <View style={styles.spacer} />
              <ActionText label={t('Done')} strong onPress={done} />
            </View>
          </Pressable>
        </Pressable>
      </Modal>
    </>
  );
}

const YEARS_PER_PAGE = 20;

/** Twenty years at a time, with earlier and later pages. */
function YearGrid({
  year,
  min,
  max,
  onPick,
}: {
  year: number;
  min?: number;
  max?: number;
  onPick: (year: number) => void;
}) {
  const [first, setFirst] = useState(year - (year % YEARS_PER_PAGE));
  const years = Array.from({ length: YEARS_PER_PAGE }, (_, i) => first + i);
  return (
    <View style={styles.years}>
      <View style={styles.header}>
        <Arrow label="Earlier years" text="‹" onPress={() => setFirst((f) => f - YEARS_PER_PAGE)} />
        <Text variant="label" style={styles.title}>
          {first}–{first + YEARS_PER_PAGE - 1}
        </Text>
        <Arrow label="Later years" text="›" onPress={() => setFirst((f) => f + YEARS_PER_PAGE)} />
      </View>
      <View style={styles.chips}>
        {years.map((y) => {
          const off = (min !== undefined && y < min) || (max !== undefined && y > max);
          return (
            <Pressable
              key={y}
              accessibilityRole="button"
              accessibilityLabel={String(y)}
              accessibilityState={{ selected: y === year, disabled: off }}
              disabled={off}
              onPress={() => onPick(y)}
              style={[styles.yearChip, y === year && styles.selected]}
            >
              <Text
                variant="bodySm"
                color={
                  y === year
                    ? theme.palette.parchment[50]
                    : off
                      ? theme.hairline
                      : theme.color.textPrimary
                }
              >
                {y}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

function Arrow({ label, text, onPress }: { label: string; text: string; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={styles.arrow}
    >
      <Text variant="h3" color={theme.color.brand}>
        {text}
      </Text>
    </Pressable>
  );
}

function ActionText({
  label,
  onPress,
  strong,
}: {
  label: string;
  onPress: () => void;
  strong?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={styles.action}
    >
      <Text variant="label" color={strong ? theme.color.brand : theme.color.textPrimary}>
        {label}
      </Text>
    </Pressable>
  );
}

function Chip({
  label,
  a11y,
  on,
  onPress,
}: {
  label: string;
  a11y: string;
  on: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityLabel={a11y}
      accessibilityState={{ checked: on }}
      onPress={onPress}
      style={[styles.chip, on && styles.selected]}
    >
      <Text variant="bodySm" color={on ? theme.palette.parchment[50] : theme.color.textPrimary}>
        {label}
      </Text>
    </Pressable>
  );
}

const CELL = 44;
const styles = StyleSheet.create({
  container: { gap: theme.space.xs },
  field: {
    minHeight: 48,
    borderWidth: 1.5,
    borderRadius: theme.radius.md,
    paddingHorizontal: theme.space.md,
    justifyContent: 'center',
    backgroundColor: theme.palette.parchment[50],
  },
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(20, 30, 24, 0.45)',
    justifyContent: 'center',
    padding: theme.space.lg,
  },
  sheet: {
    alignSelf: 'center',
    width: '100%',
    maxWidth: CELL * 7 + theme.space.lg * 2,
    backgroundColor: theme.palette.parchment[50],
    borderRadius: theme.radius.lg,
    padding: theme.space.lg,
    gap: theme.space.sm,
  },
  header: { flexDirection: 'row', alignItems: 'center' },
  title: { flex: 1, textAlign: 'center' },
  titleButton: { flex: 1, minHeight: 44, justifyContent: 'center' },
  titleRow: { flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 4 },
  hidden: { display: 'none' },
  years: { gap: theme.space.xs },
  yearChip: {
    width: '23%',
    minHeight: 40,
    borderRadius: theme.radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  arrow: { width: 36, height: 44, alignItems: 'center', justifyContent: 'center' },
  week: { flexDirection: 'row' },
  grid: { flexDirection: 'row', flexWrap: 'wrap' },
  cell: { width: `${100 / 7}%`, height: CELL, alignItems: 'center', justifyContent: 'center' },
  cellText: { textAlign: 'center' },
  weekday: { width: `${100 / 7}%`, textAlign: 'center' },
  day: { borderRadius: CELL / 2 },
  today: { borderWidth: 1.5, borderColor: theme.palette.gold[300] },
  selected: { backgroundColor: theme.color.brand, borderColor: theme.color.brand },
  actions: { flexDirection: 'row', alignItems: 'center', marginTop: theme.space.xs },
  action: { minHeight: 44, paddingHorizontal: theme.space.sm, justifyContent: 'center' },
  spacer: { flex: 1 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: theme.space.xs },
  chipsRow: { flexDirection: 'row', gap: theme.space.xs },
  chip: {
    minWidth: 44,
    minHeight: 40,
    paddingHorizontal: theme.space.sm,
    borderRadius: theme.radius.pill,
    borderWidth: 1,
    borderColor: theme.hairline,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
