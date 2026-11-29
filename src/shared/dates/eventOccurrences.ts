// Pure recurring-event expansion without database access.
import { addDays, occurrenceUtc, repeatDate, repeatStartIndex } from './dates';
import type { Schedule } from '../models/types';
export function expandEvents(events: Schedule[], from: string, to: string, exclusions: any[] = []): Schedule[] {
  const out: Schedule[] = [];
  const excluded = new Set(exclusions.filter(x => !x.deletedAt && x.originalOccurrenceUtc).map(x => `${x.eventId}:${x.recurrenceId ?? ""}:${new Date(x.originalOccurrenceUtc).getTime()}`));
  const localExcluded = new Set(exclusions.filter(x => !x.deletedAt && x.occurrenceDate).map(x => `${x.eventId}:${x.recurrenceId ?? ""}:${x.occurrenceDate}`));
  for (const e of events) {
    const span = Math.max(1, Math.round((Date.parse(e.endDateExclusive) - Date.parse(e.startDate)) / 86400000));
    const firstIndex = repeatStartIndex(e.startDate, e.repeatRule, addDays(from, -span));
    for (let n = firstIndex; n < firstIndex + 4000; n++) {
      const occurrence = repeatDate(e.startDate, e.repeatRule, n);
      if (!occurrence) break;
      if (occurrence > to) break;
      const key = e.startUtc ? occurrenceUtc(e.startUtc, e.timeZone, e.startDate, occurrence) : `${occurrence}T00:00:00.000Z`;
      if (addDays(occurrence, span) > from && !localExcluded.has(`${e.id}:${e.recurrenceId ?? ""}:${occurrence}`) && !excluded.has(`${e.id}:${e.recurrenceId ?? ""}:${new Date(key || '').getTime()}`) && out.length < 2000) out.push({
        ...e,
        status: e.repeatRule ? (e.occurrenceCompletions?.[occurrence] ? 'Done' : 'Open') : e.status ?? 'Open',
        completedAt: e.repeatRule ? e.occurrenceCompletions?.[occurrence] ?? null : e.completedAt ?? null,
        occurrenceDate: occurrence,
        occurrenceStartUtc: occurrenceUtc(e.startUtc, e.timeZone, e.startDate, occurrence),
        occurrenceEndUtc: occurrenceUtc(e.endUtc, e.timeZone, e.startDate, occurrence)
      });
    }
  }
  return out;
}
