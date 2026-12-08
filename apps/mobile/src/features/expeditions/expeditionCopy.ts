import type { Expedition, ExpeditionStatus } from '@wandering/local-data';
import { tk, translated, t, intlLocale } from '@/i18n';

export const STATUS_LABEL: Record<ExpeditionStatus, string> = translated({
  planning: tk('Planning'),
  active: tk('Under way'),
  completed: tk('Completed'),
  abandoned: tk('Set aside'),
});

/** "1–14 May 2027", "From 1 May 2027", or null when there are no dates. */
export function dateRange(x: Pick<Expedition, 'startDate' | 'endDate'>): string | null {
  const fmt = (d: string, opts: Intl.DateTimeFormatOptions) =>
    new Date(`${d}T12:00:00`).toLocaleDateString(intlLocale(), opts);
  const full: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'short', year: 'numeric' };
  if (x.startDate && x.endDate) return `${fmt(x.startDate, full)} – ${fmt(x.endDate, full)}`;
  if (x.startDate) return `From ${fmt(x.startDate, full)}`;
  if (x.endDate) return `Until ${fmt(x.endDate, full)}`;
  return null;
}

/** "1,200.50 EUR" in the reader's number format. */
export function formatBudget(b: NonNullable<Expedition['budget']>): string {
  return `${b.amount.toLocaleString(intlLocale(), { minimumFractionDigits: 0, maximumFractionDigits: 2 })} ${b.currency}`;
}

/** Reads a budget typed by a person: "1,200.50" and "1200,50" both mean 1200.5. Null when empty. */
export function parseAmount(text: string): number | null | 'invalid' {
  const t = text.trim().replace(/\s/g, '');
  if (!t) return null;
  // A comma followed by exactly two digits at the end is a decimal comma; other commas group thousands.
  const normalised =
    /,\d{1,2}$/.test(t) && !t.includes('.')
      ? t.replace(/\./g, '').replace(',', '.')
      : t.replace(/,/g, '');
  if (!/^\d+(\.\d{1,2})?$/.test(normalised)) return 'invalid';
  return Number(normalised);
}

/** "3 of 5 done" */
export const checklistProgress = (x: Pick<Expedition, 'checklist'>) =>
  x.checklist.length
    ? t('{done} of {total} done', {
        done: x.checklist.filter((c) => c.done).length,
        total: x.checklist.length,
      })
    : null;
