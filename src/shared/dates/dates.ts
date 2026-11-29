export const dateKey = (date: Date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
export const validDate = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s)) && new Date(`${s}T12:00:00Z`).toISOString().slice(0, 10) === s;
export const validTime = (s: string) => /^([01]\d|2[0-3]):[0-5]\d$/.test(s);
export const addDays = (day: string, n: number) => {
  const d = new Date(`${day}T12:00:00`);
  d.setDate(d.getDate() + n);
  return dateKey(d);
};
export const monthCells = (anchor: Date): string[] => {
  const start = new Date(anchor.getFullYear(), anchor.getMonth(), 1);
  const pad = (start.getDay() + 6) % 7;
  start.setDate(start.getDate() - pad);
  return Array.from({ length: 42 }, (_, i) => dateKey(new Date(start.getFullYear(), start.getMonth(), start.getDate() + i)));
};
export const eventIncludes = (event: {
  startDate: string;
  endDateExclusive: string;
  occurrenceDate?: string
}, day: string) => {
  const start = event.occurrenceDate ?? event.startDate;
  const length = Math.round((Date.parse(event.endDateExclusive) - Date.parse(event.startDate)) / 86400000);
  return start <= day && day < addDays(start, length);
};
export const localTime = (iso: string | null) => iso ? new Date(iso).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', hour12: false }) : '';

// Share recurrence calculations across calendars and reminders, including month ends and leap years.
export function repeatDate(anchor: string, rule: string | null | undefined, index: number): string | null {
  if (!rule) return index === 0 ? anchor : null;
  if (rule === 'Daily') return addDays(anchor, index);
  if (rule === 'Weekly') return addDays(anchor, index * 7);
  if (rule !== 'Monthly') return null;
  const [year, month, day] = anchor.split('-').map(Number);
  const first = new Date(year, month - 1 + index, 1);
  const last = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate();
  return dateKey(new Date(first.getFullYear(), first.getMonth(), Math.min(day, last)));
}

// Skip old occurrences when calculating upcoming reminders.
export function repeatStartIndex(anchor: string, rule: string | null | undefined, from: string): number {
  if (rule === 'Daily' || rule === 'Weekly') {
    const days = Math.floor((Date.parse(from) - Date.parse(anchor)) / 86400000);
    return Math.max(0, Math.floor(days / (rule === 'Daily' ? 1 : 7)) - 2);
  }
  if (rule === 'Monthly') {
    const [y, m] = anchor.split('-').map(Number);
    const [fy, fm] = from.split('-').map(Number);
    return Math.max(0, (fy - y) * 12 + fm - m - 2);
  }
  return 0;
}

// Keep recurring Schedule wall-clock times in their configured IANA timezone across DST.
export function occurrenceUtc(iso: string | null, timeZone: string, originalDate: string, occurrenceDate: string): string | null {
  if (!iso) return null;
  try {
    const formatter = new Intl.DateTimeFormat('en-GB', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hourCycle: 'h23'
    });
    const fields = (date: Date) => Object.fromEntries(formatter.formatToParts(date).map(x => [x.type, Number(x.value)]));
    const original = fields(new Date(iso));
    const base = new Date(`${originalDate}T12:00:00Z`);
    const occ = new Date(`${occurrenceDate}T12:00:00Z`);
    const desiredDate = new Date(Date.UTC(original.year, original.month - 1, original.day + Math.round((occ.getTime() - base.getTime()) / 86400000)));
    const wanted = Date.UTC(desiredDate.getUTCFullYear(), desiredDate.getUTCMonth(), desiredDate.getUTCDate(), original.hour, original.minute, original.second);
    let candidate = wanted;
    for (let i = 0; i < 3; i++) {
      const parts = fields(new Date(candidate));
      const represented = Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour, parts.minute, parts.second);
      candidate += wanted - represented;
    }
    return new Date(candidate).toISOString();
  } catch {
    return null;
  }
}
