// Cloud records use one table with ownership enforced by RLS.
// Writes are conditional on the version read by the caller.
import * as Crypto from 'expo-crypto';
import { isFixed, isFlexible, normalizeActivity } from '../models/activity';
import type { Schedule, Task } from '../models/types';
import { expandEvents } from '../dates/eventOccurrences';
import { request } from './supabase';
import { currentSession, refresh, changePassword, sessionGeneration } from './session';

type Kind = 'activity' | 'exclusion';
type CloudRow = {
  kind: Kind;
  id: string;
  data: any;
  deleted: boolean
};
const routeKind = (part: string): Kind | null =>
  ({
    activities: 'activity',
    exclusions: 'exclusion'
  } as Record<string, Kind>)[part] ?? null;
const owner = (): string => {
  const user = currentSession()?.user.id;
  if (!user) throw new Error('No cloud account');
  return user;
};
function accountRequest(account: string) {
  const generation = sessionGeneration();
  function session() {
    const current = currentSession();
    if (current?.user.id !== account || sessionGeneration() !== generation) throw new Error('Account changed. Try again.');
    return current;
  }
  return async <T>(path: string, method = 'GET', body?: unknown, headers: Record<string, string> = {}): Promise<T> => {
    if (!session().accessToken) await refresh();
    let token = session().accessToken;
    if (!token) throw new Error('Sign in or reconnect to use Supabase');
    let result: T;
    try {
      result = await request<T>(path, method, body, token, headers);
    } catch (error: any) {
      if (error?.status !== 401) throw error;
      session();
      await refresh();
      token = session().accessToken;
      if (!token) throw error;
      result = await request<T>(path, method, body, token, headers);
    }
    session();
    return result;
  };
}
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const select = 'select=kind,id,data,deleted';
type AccountRequest = ReturnType<typeof accountRequest>;

async function readRows(send: AccountRequest, account: string, kind: Kind, filter = ''): Promise<CloudRow[]> {
  const rows: CloudRow[] = [];
  let cursor = '';
  for (;;) {
    const after = cursor ? `&id=gt.${cursor}` : '';
    const part = await send<CloudRow[]>(
      `/rest/v1/activity_records?${select}&user_id=eq.${account}&kind=eq.${kind}&order=id.asc&limit=250${after}${filter}`);
    if (!part.length) return rows;
    const last = part[part.length - 1].id;
    if (!uuid.test(last) || last <= cursor) throw new Error('Invalid cloud pagination response.');
    rows.push(...part);
    cursor = last;
  }
}
export async function cloudRows(account: string): Promise<CloudRow[]> {
  const send = accountRequest(account);
  const pages = await Promise.all([readRows(send, account, 'activity'), readRows(send, account, 'exclusion')]);
  return pages.flat();
}
async function readOne(send: AccountRequest, account: string, kind: Kind, id: string) {
  if (!uuid.test(id)) throw new Error('Invalid record ID.');
  const rows = await send<CloudRow[]>(
    `/rest/v1/activity_records?${select}&user_id=eq.${account}&kind=eq.${kind}&id=eq.${id}`);
  return rows[0];
}
export function cloudRecord(account: string, kind: Kind, id: string) {
  return readOne(accountRequest(account), account, kind, id);
}
function save(send: AccountRequest, account: string, kind: Kind, id: string, data: unknown,
  baseVersion: number, operationId: string) {
  return send<void>('/rest/v1/rpc/save_activity_record', 'POST', {
    p_account: account, p_kind: kind, p_id: id, p_data: data,
    p_base_version: baseVersion, p_operation_id: operationId
  });
}
export function cloudSave(account: string, kind: Kind, id: string, data: unknown,
  baseVersion: number, operationId: string) {
  return save(accountRequest(account), account, kind, id, data, baseVersion, operationId);
}

function paged<T>(items: T[], params: URLSearchParams): {
  items: T[];
  total: number;
  page: number;
  pageSize: number
} {
  const page = Math.max(1, Number(params.get('page') || 1));
  const pageSize = Math.max(1, Math.min(100, Number(params.get('pageSize') || 50)));
  return {
    items: items.slice((page - 1) * pageSize, page * pageSize),
    total: items.length,
    page,
    pageSize
  };
}
async function readRoute<T>(send: AccountRequest, account: string, kind: Kind, id: string | undefined, params: URLSearchParams): Promise<T> {
  if (id) {
    const row = await readOne(send, account, kind, id);
    if (!row || row.deleted) throw new Error('not_found');
    if (!validCloudRecord(row)) throw new Error('Invalid cloud record.');
    return row.data as T;
  }
  const mode = params.get('mode');
  const filter = '&deleted=eq.false' + (kind === 'activity' && (mode === 'fixed' || mode === 'flexible') ? `&data->>mode=eq.${mode}` : '');
  let records = (await readRows(send, account, kind, filter)).filter(r => !r.deleted && validCloudRecord(r)).map(r => r.data);
  if (kind === 'activity' && params.get('mode') === 'fixed') {
    records = records.filter(isFixed);
    const exclusions = (await readRows(send, account, 'exclusion', '&deleted=eq.false')).filter(r => !r.deleted && validCloudRecord(r)).map(r => r.data);
    return {
      items: expandEvents(records as Schedule[], params.get('from') || '0001-01-01',
        params.get('to') || '9999-12-31', exclusions)
    } as T;
  }
  if (kind === 'activity' && params.get('mode') === 'flexible') {
    records = records.filter(isFlexible);
    const todos = (records as Task[]).filter(t =>
      (params.get('includeDone') === 'true' || t.status === 'Open') &&
      (!params.get('dueOnOrBefore') || (!!t.deadlineDate && t.deadlineDate <= params.get('dueOnOrBefore')!)) &&
      (!params.get('from') || (!!t.deadlineDate && t.deadlineDate >= params.get('from')! &&
        t.deadlineDate <= (params.get('to') || '9999-12-31'))))
      .sort((a, b) => (a.deadlineDate || '').localeCompare(b.deadlineDate || '') ||
        (a.deadlineTime || '').localeCompare(b.deadlineTime || '') || a.id.localeCompare(b.id));
    return (params.get('all') === 'true' ? { items: todos, total: todos.length } : paged(todos, params)) as T;
  }
  return paged(records, params) as T;
}
export async function cloudApi<T>(path: string, method = 'GET', body?: unknown): Promise<T> {
  const [route, search = ''] = path.split('?');
  const [, resource, id] = route.split('/');
  const params = new URLSearchParams(search);
  if (resource === 'profile') {
    if (id === 'password' && method === 'POST') {
      const value = body as {
        currentPassword: string;
        newPassword: string
      };
      await changePassword(value.currentPassword, value.newPassword);
      return undefined as T;
    }
  }
  const kind = routeKind(resource);
  if (!kind) throw new Error(`Unsupported cloud route: ${path}`);
  const account = owner();
  const send = accountRequest(account);
  if (method === 'GET') return readRoute<T>(send, account, kind, id, params);
  const previous = id ? await readRoute<any>(send, account, kind, id, new URLSearchParams()) : null;
  if (method !== 'POST' && !previous) throw new Error('not_found');
  if (previous && params.has('version') && Number(params.get('version')) !== previous.version) throw new Error('version_conflict');
  if (previous && body && typeof body === 'object' && 'version' in body && body.version !== previous.version) throw new Error('version_conflict');
  const now = new Date().toISOString();
  let next: any = method === 'DELETE'
    ? {
      id: previous.id,
      deletedAt: now,
      version: previous.version + 1,
      updatedAt: now
    }
    : {
      ...(previous || {}),
      ...((body as object) || {}),
      id: id || Crypto.randomUUID(),
      version: previous ? previous.version + 1 : 1,
      createdAt: previous?.createdAt || now,
      updatedAt: now,
      deletedAt: null
    };
  if (method === 'DELETE') {
    await save(send, account, kind, next.id, next, previous.version, Crypto.randomUUID());
    return undefined as T;
  }
  if (kind === 'activity') next = normalizeActivity(next, previous, now);
  if (kind === 'exclusion') next.originalOccurrenceUtc ??= `${next.occurrenceDate}T00:00:00.000Z`;
  await save(send, account, kind, next.id, next, previous?.version ?? 0, Crypto.randomUUID());
  return next as T;
}

export function validCloudRecord(row: CloudRow): boolean {
  const value = row.data;
  if (!uuid.test(row.id) || !['activity', 'exclusion'].includes(row.kind)
    || typeof row.deleted !== 'boolean' || !value || value.id !== row.id
    || !Number.isSafeInteger(value.version) || value.version < 1
    || Boolean(value.deletedAt) !== row.deleted) return false;
  if (row.deleted) return true;
  if (row.kind === 'exclusion') return uuid.test(value.eventId) && /^\d{4}-\d{2}-\d{2}$/.test(value.occurrenceDate);
  if (value.occurrenceCompletions != null && (typeof value.occurrenceCompletions !== 'object'
    || Array.isArray(value.occurrenceCompletions)
    || Object.values(value.occurrenceCompletions).some(x => typeof x !== 'string'))) return false;
  try {
    normalizeActivity(value, null, new Date().toISOString());
    return true;
  } catch {
    return false;
  }
}

// Import is deliberately insert-only. Existing account records (including deleted
// markers) are never overwritten by a later import of the same browser records.
export async function importDemoActivities(account: string, rows: { kind: Kind; id: string; data: any }[]): Promise<number> {
  if (currentSession()?.user.id !== account) throw new Error('Sign in to import into your account.');
  const scopedRequest = accountRequest(account);
  if (rows.some(r => !uuid.test(r.id) || r.data?.id !== r.id || r.data.deletedAt || !['activity', 'exclusion'].includes(r.kind)))
    throw new Error('Invalid demo record.');
  const activities = rows.filter(r => r.kind === 'activity');
  let inserted = 0;
  for (let offset = 0; offset < activities.length; offset += 30) {
    const batch = activities.slice(offset, offset + 30);
    const existing = await scopedRequest<{ id: string }[]>(`/rest/v1/activity_records?select=id&user_id=eq.${account}&kind=eq.activity&id=in.(${batch.map(r => r.id).join(',')})`);
    const known = new Set(existing.map(r => r.id));
    const fresh = batch.filter(r => !known.has(r.id));
    const parents = new Set(fresh.map(r => r.id));
    if (!fresh.length) continue;
    // Each parent and its exclusions are inserted in the same atomic request.
    const upload = [...fresh, ...rows.filter(r => r.kind === 'exclusion' && parents.has(r.data.eventId))].map(r => ({
      user_id: account, kind: r.kind, id: r.id, data: r.data, deleted: false, updated_at: new Date().toISOString(),
    }));
    const result = await scopedRequest<{ kind: Kind }[]>('/rest/v1/activity_records?on_conflict=user_id,kind,id&select=kind', 'POST', upload,
      { Prefer: 'resolution=ignore-duplicates,return=representation' });
    inserted += result.filter(r => r.kind === 'activity').length;
  }
  return inserted;
}
