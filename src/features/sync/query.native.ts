// Local reads, searches and pagination without database writes.
import { isFixed, isFlexible } from '../../shared/models/activity';
import type { Schedule, Task } from '../../shared/models/types';
import { db } from './store.native';
import { expandEvents } from '../../shared/dates/eventOccurrences';
import type { Kind, Row } from './model.native';

export function kind(path: string): Kind | null {
  if (/^\/(activities)(\/|\?|$)/.test(path)) return 'activity';
  if (path.startsWith('/exclusions')) return 'exclusion';
  return null;
}

export const parse = (row: Row): any => JSON.parse(row.data);

export async function list(type: Kind): Promise<any[]> {
  const store = await db();
  const rows = await store.getAllAsync<Row>(
    'SELECT * FROM records WHERE type=? AND deleted=0', type);
  return rows.map(parse);
}

export async function readLocal<T>(path: string, type: Kind): Promise<T> {
  const store = await db();
  const [route, query = ''] = path.split('?');
  const id = route.split('/')[2];

  if (id) {
    const row = await store.getFirstAsync<Row>(
      'SELECT * FROM records WHERE type=? AND id=? AND deleted=0', type, id);
    if (!row) throw new Error('not_found');
    return { ...parse(row), pendingSync: row.pending === 1 } as T;
  }

  const params = new URLSearchParams(query);
  const page = Math.max(1, Number(params.get('page') || 1));
  const size = Math.max(1, Math.min(100, Number(params.get('pageSize') || 50)));
  let items = await list(type);

  if (type === 'activity' && params.get('mode') === 'flexible') {
    items = items.filter(isFlexible);
    const from = params.get('from');
    const to = params.get('to');
    const deadline = params.get('dueOnOrBefore');
    items = (items as Task[]).filter(todo =>
      (params.get('includeDone') === 'true' || todo.status === 'Open') &&
      (!deadline || (!!todo.deadlineDate && todo.deadlineDate <= deadline)) &&
      (!from || (!!todo.deadlineDate && todo.deadlineDate >= from && todo.deadlineDate <= (to || '9999-12-31'))));
    items.sort((a: Task, b: Task) =>
      (a.deadlineDate ?? '9999').localeCompare(b.deadlineDate ?? '9999') ||
      (a.deadlineTime ?? '').localeCompare(b.deadlineTime ?? '') || a.id.localeCompare(b.id));
  } else if (type === 'activity' && params.get('mode') === 'fixed') {
    items = items.filter(isFixed);
    // Expand calendar events in the requested range and keep exclusions separate.
    const from = params.get('from') || '0001-01-01';
    const to = params.get('to') || '9999-12-31';
    return { items: expandEvents(items as Schedule[], from, to, await list('exclusion')) } as T;
  }

  return {
    items: params.get('all') === 'true' ? items : items.slice((page - 1) * size, page * size),
    total: items.length,
    page,
    pageSize: size
  } as T;
}
