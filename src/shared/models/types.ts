export type Status = 'Open' | 'Done';
export type Identified = {
  id: string;
  version: number;
  createdAt: string;
  updatedAt: string;
  deletedAt: string | null
};
export type ActivityBase = Identified & {
  text: string;
  bufferMinutes: number;
  reminderEnabled: boolean;
  status: Status;
  completedAt: string | null;
};
export type FlexibleActivity = ActivityBase & {
  mode: 'flexible';
  deadlineDate: string;
  deadlineTime: string;
  estimatedMinutes: number;
  autoPlan?: boolean;
};
export type FixedActivity = ActivityBase & {
  mode: 'fixed';
  allDay: boolean;
  startDate: string;
  endDateExclusive: string;
  startUtc: string | null;
  endUtc: string | null;
  timeZone: string;
  repeatRule: string | null;
  recurrenceId?: string | null;
  occurrenceCompletions?: Record<string, string>;
  allDayReminderAtUtc: string | null;
  occurrenceDate?: string;
  occurrenceStartUtc?: string | null;
  occurrenceEndUtc?: string | null;
};
export type Activity = FixedActivity | FlexibleActivity;
// Narrowed views for the planner and recurring-date calculations.
export type Task = FlexibleActivity;
export type Schedule = FixedActivity;
export type User = {
  id: string;
  email: string
};
export type Page<T> = {
  items: T[];
  total: number;
  page: number;
  pageSize: number
};
