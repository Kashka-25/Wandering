const pad = (n: number) => String(n).padStart(2, '0');

/** A moment's time split into local date and time fields, e.g. { date: '2027-05-01', time: '07:30' }. */
export function toLocalParts(iso: string): { date: string; time: string } {
  const d = new Date(iso);
  return {
    date: `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`,
    time: `${pad(d.getHours())}:${pad(d.getMinutes())}`,
  };
}

/** Local date + time fields back to an ISO instant, or null when they are not a real date and time. */
export function fromLocalParts(date: string, time: string): string | null {
  const dm = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date.trim());
  const tm = /^(\d{1,2}):(\d{2})$/.exec(time.trim());
  if (!dm || !tm) return null;
  const [y, mo, d] = [Number(dm[1]), Number(dm[2]), Number(dm[3])];
  const [h, mi] = [Number(tm[1]), Number(tm[2])];
  if (h > 23 || mi > 59) return null;
  const value = new Date(y, mo - 1, d, h, mi);
  // Rejects dates that roll over, such as 2027-02-30.
  if (value.getFullYear() !== y || value.getMonth() !== mo - 1 || value.getDate() !== d)
    return null;
  return value.toISOString();
}

/** "Saturday 1 May 2027" in the reader's language. */
export function dayLabel(iso: string): string {
  return new Date(iso).toLocaleDateString(undefined, {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
}

/** "07:30" in the reader's language. */
export function timeLabel(iso: string): string {
  return new Date(iso).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });
}
