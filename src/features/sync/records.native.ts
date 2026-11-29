// Save local records and outbox entries in one transaction to prevent lost writes.
import { normalizeActivity } from '../../shared/models/activity';
import { remoteApi } from '../../shared/api/api';
import { databaseFor, activeAccount, LOCAL_ID, registerWriteBarrier } from './store.native';
import { uuid } from './model.native';
import type { Kind, Row, Operation } from './model.native';
import { kind, parse, readLocal } from './query.native';
import { refreshPresentation } from './presentation.native';
import { sync } from './sync.native';

// Serialize writes to prevent duplicate todos from rapid taps.
let writeQueue: Promise<unknown> = Promise.resolve();
registerWriteBarrier(async () => {
  await writeQueue;
});
function sequential<T>(action: () => Promise<T>): Promise<T> {
  const task = writeQueue.then(action);
  writeQueue = task.then(() => undefined, () => undefined);
  return task;
}

export async function localApi<T>(path: string, method: string, body?: unknown): Promise<T> {
  const type = kind(path);
  if (!type) return remoteApi<T>(path, method, body);
  if (method === 'GET') return readLocal<T>(path, type);
  const account = activeAccount();
  return sequential(() => {
    if (!account || account !== activeAccount()) throw new Error('Account changed. Try again.');
    return writeLocal<T>(account, path, method, type, body);
  });
}

async function writeLocal<T>(account: string, path: string, method: string, type: Kind, body?: unknown): Promise<T> {
  const store = await databaseFor(account);
  const isGuest = account === LOCAL_ID;
  const [route, query = ''] = path.split('?');
  const id = route.split('/')[2];
  let saved: T;
  await store.withExclusiveTransactionAsync(async tx => {
    const oldRow = id ? await tx.getFirstAsync<Row>(
      'SELECT * FROM records WHERE type=? AND id=?', type, id) : null;

    if (oldRow?.deleted || (method !== 'POST' && !oldRow)) throw new Error('not_found');
    if (method === 'DELETE' && Number(new URLSearchParams(query).get('version')) !== oldRow?.version)
      throw new Error('version_conflict');
    if (oldRow && body && typeof body === 'object' && 'version' in body &&
      (body as any).version !== oldRow.version) throw new Error('version_conflict');

    const previous = oldRow ? parse(oldRow) : null;
    const now = new Date().toISOString();
    const entityId = id || uuid();
    const action: Operation['action'] = method === 'POST' ? 'create' :
      method === 'DELETE' ? 'delete' : 'update';
    let next: any = action === 'delete'
      ? {
        id: entityId,
        version: oldRow!.version + 1,
        updatedAt: now,
        deletedAt: now
      } : {
        ...(previous || {}),
        ...(body as object),
        id: entityId,
        version: oldRow ? oldRow.version + 1 : 1,
        createdAt: previous?.createdAt ?? now,
        updatedAt: now,
        deletedAt: null,
      };

    // Fill record defaults to match the cloud contract.
    if (type === 'exclusion' && action !== 'delete') {
      next.originalOccurrenceUtc ??= new Date(`${next.occurrenceDate}T00:00:00Z`).toISOString();
    }
    if (type === 'activity' && action !== 'delete') {
      next = normalizeActivity(next, previous, now);
    }

    await tx.runAsync(
      'INSERT OR REPLACE INTO records(type,id,data,version,pending,deleted) VALUES (?,?,?,?,?,?)',
      type, entityId, JSON.stringify(next), next.version, isGuest ? 0 : 1,
      action === 'delete' ? 1 : 0);
    if (!isGuest) {
      await tx.runAsync(
        'INSERT INTO outbox(operation_id,entity_type,entity_id,action,base_version,data) VALUES (?,?,?,?,?,?)',
        uuid(), type, entityId, action, previous?.version ?? 0,
        JSON.stringify(next));
    }
    saved = (action === 'delete' ? undefined : next) as T;
  });

  // Notification failures and background sync must not block local writes.
  void refreshPresentation().catch(error => console.warn('Reminder refresh failed', error));
  if (!isGuest && activeAccount() === account) void sync().catch(() => {});
  return saved!;
}
