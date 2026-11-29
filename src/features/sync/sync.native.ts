// Sync a captured account and database. Keep rejected operations until the user resolves them.
import { cloudRecord, cloudRows, cloudSave, validCloudRecord } from '../../shared/api/cloud';
import { db, databaseFor, activeAccount, LOCAL_ID, registerSwitchBarrier } from './store.native';
import type { Kind, OutboxRow } from './model.native';
import { refreshPresentation } from './presentation.native';

export type SyncStatus = {
  pending: number;
  conflicts: number;
  skipped: number;
  paused: boolean;
};
type Store = Awaited<ReturnType<typeof db>>;
type RemoteRow = Awaited<ReturnType<typeof cloudRows>>[number];
export type SyncIssue = { kind: Kind; id: string; text: string; reason: string; version: number };

let running: Promise<void> | null = null;
registerSwitchBarrier(async () => {
  if (running) await running.catch(() => {});
});

async function paused(store: Store): Promise<boolean> {
  const row = await store.getFirstAsync<{ value: string }>("SELECT value FROM syncmeta WHERE key='paused'");
  return row?.value === '1';
}
export async function status(): Promise<SyncStatus> {
  const store = await db();
  const queue = await store.getFirstAsync<{ pending: number; blocked: number }>(`
    SELECT count(*) FILTER (WHERE state='pending') AS pending,
           count(*) FILTER (WHERE state='blocked') AS blocked
    FROM outbox`);
  const skipped = await store.getFirstAsync<{ value: string }>("SELECT value FROM syncmeta WHERE key='skipped'");
  return { pending: queue?.pending ?? 0, conflicts: queue?.blocked ?? 0,
    skipped: Number(skipped?.value ?? 0), paused: await paused(store) };
}

async function upload(account: string, store: Store) {
  for (let round = 0; round < 100; round++) {
    if (await paused(store)) return;
    const ops = await store.getAllAsync<OutboxRow>(`
      SELECT q.* FROM outbox q WHERE q.state='pending' AND NOT EXISTS (
        SELECT 1 FROM outbox b WHERE b.entity_type=q.entity_type AND b.entity_id=q.entity_id AND b.state='blocked'
      ) ORDER BY q.rowid LIMIT 100`);
    if (!ops.length) return;
    const blocked = new Set<string>();
    for (const op of ops) {
      const entity = `${op.entity_type}:${op.entity_id}`;
      if (await paused(store)) return;
      if (blocked.has(entity)) continue;
      try {
        const value = JSON.parse(op.data);
        await cloudSave(account, op.entity_type, op.entity_id, value, op.base_version, op.operation_id);
      } catch (error: any) {
        const reason = error?.status === 409 ? 'The cloud record changed.'
          : error instanceof SyntaxError || [400, 413, 422].includes(error?.status)
            ? 'The record was rejected.' : null;
        if (!reason) throw error;
        await store.runAsync("UPDATE outbox SET state='blocked',last_error=? WHERE operation_id=?", reason, op.operation_id);
        blocked.add(entity);
        continue;
      }
      await store.withExclusiveTransactionAsync(async tx => {
        await tx.runAsync('DELETE FROM outbox WHERE operation_id=?', op.operation_id);
        await tx.runAsync(`UPDATE records SET pending=0 WHERE type=? AND id=? AND NOT EXISTS (
          SELECT 1 FROM outbox WHERE entity_type=records.type AND entity_id=records.id)`, op.entity_type, op.entity_id);
      });
    }
  }
}

async function writeRemote(tx: Pick<Store, 'runAsync'>, row: RemoteRow) {
  await tx.runAsync('INSERT OR REPLACE INTO records(type,id,data,version,pending,deleted) VALUES (?,?,?,?,0,?)',
    row.kind, row.id, JSON.stringify(row.data), row.data.version, row.deleted ? 1 : 0);
}

async function download(account: string, store: Store) {
  const rows = await cloudRows(account);
  if (await paused(store)) return;
  let skipped = 0;
  await store.withExclusiveTransactionAsync(async tx => {
    for (const row of rows) {
      if (!validCloudRecord(row)) {
        skipped++;
        continue;
      }
      const pending = await tx.getFirstAsync('SELECT 1 FROM outbox WHERE entity_type=? AND entity_id=? LIMIT 1', row.kind, row.id);
      const local = await tx.getFirstAsync<{ version: number }>('SELECT version FROM records WHERE type=? AND id=?', row.kind, row.id);
      if (!pending && (local?.version ?? 0) <= row.data.version) await writeRemote(tx, row);
    }
    await tx.runAsync("INSERT OR REPLACE INTO syncmeta(key,value) VALUES('skipped',?)", String(skipped));
  });
}

async function execute(account: string) {
  const store = await databaseFor(account);
  if (await paused(store)) return;
  let uploadError: unknown;
  try {
    await upload(account, store);
  } catch (error) {
    uploadError = error;
  }
  await download(account, store);
  if (activeAccount() === account) await refreshPresentation().catch(() => {});
  if (uploadError) throw uploadError;
}
export function sync(): Promise<void> {
  const account = activeAccount();
  if (!account || account === LOCAL_ID) return Promise.resolve();
  if (running) return running;
  running = execute(account).finally(() => { running = null; });
  return running;
}

export async function syncIssues(): Promise<SyncIssue[]> {
  const rows = await (await db()).getAllAsync<{ kind: Kind; id: string; data: string; reason: string; version: number }>(`
    SELECT r.type AS kind,r.id,r.data,r.version,b.last_error AS reason FROM records r
    JOIN outbox b ON b.entity_type=r.type AND b.entity_id=r.id WHERE b.state='blocked'
    ORDER BY b.rowid`);
  return rows.map(({ kind, id, data, reason, version }) => {
    let text = id;
    try {
      const value = JSON.parse(data);
      if (typeof value.text === 'string') text = value.text;
    } catch { /* Show the record ID if the local payload is damaged. */ }
    return { kind, id, text, reason, version };
  });
}
export async function useCloudVersion(kind: Kind, id: string, version: number): Promise<void> {
  const account = activeAccount();
  if (!account || account === LOCAL_ID) throw new Error('Sign in to resolve a sync issue.');
  const store = await databaseFor(account);
  const remote = await cloudRecord(account, kind, id);
  if (remote && !validCloudRecord(remote)) throw new Error('The cloud record is invalid. Local changes were kept.');
  if (activeAccount() !== account) throw new Error('Account changed. Try again.');
  await store.withExclusiveTransactionAsync(async tx => {
    const blocked = await tx.getFirstAsync("SELECT 1 FROM outbox WHERE entity_type=? AND entity_id=? AND state='blocked'", kind, id);
    if (!blocked) return;
    const latest = await tx.getFirstAsync<{ version: number }>('SELECT version FROM records WHERE type=? AND id=?', kind, id);
    if (latest?.version !== version) throw new Error('The local record changed. Review it again.');
    await tx.runAsync('DELETE FROM outbox WHERE entity_type=? AND entity_id=?', kind, id);
    if (remote) await writeRemote(tx, remote);
    else await tx.runAsync('DELETE FROM records WHERE type=? AND id=?', kind, id);
  });
  if (activeAccount() === account) void refreshPresentation().catch(() => {});
}

export async function isSyncPaused(): Promise<boolean> {
  return activeAccount() === LOCAL_ID || await paused(await db());
}
export async function setSyncPaused(value: boolean): Promise<void> {
  if (activeAccount() === LOCAL_ID) return;
  await (await db()).runAsync("INSERT OR REPLACE INTO syncmeta(key,value) VALUES('paused',?)", value ? '1' : '0');
  if (!value) void sync().catch(() => {});
}
