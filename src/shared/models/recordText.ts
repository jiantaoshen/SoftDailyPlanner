// The first non-empty line is the label for compact lists and reminders.
export function recordTitle(text: string): string {
  return text.trim().split(/\r?\n/)[0]?.trim() || '';
}
