// Import guest data with stable UUIDs so repeated imports do not duplicate records.
import { db, databaseFor, activeAccount, LOCAL_ID, deleteGuest } from './store.native';
import { uuid } from './model.native';
import type { Kind, Row } from './model.native';
import { status } from './sync.native';
export type GuestCounts = {
  todos: number;
  events: number;
};
type GuestRow = Row & { type: Kind };
export async function guestCounts(): Promise<GuestCounts> {
  const guest = await databaseFor(LOCAL_ID);
  const rows = await guest.getAllAsync<{ data: string }>(
    "SELECT data FROM records WHERE type='activity' AND deleted=0");
  const values = rows.map(row => JSON.parse(row.data));
  return { todos: values.filter(value => value.mode === 'flexible').length, events: values.filter(value => value.mode === 'fixed').length };
}
export async function guestHasData() {
  const { todos, events } = await guestCounts();
  return todos + events > 0;
}
export async function isGuest() {
  return activeAccount() === LOCAL_ID;
}
export async function mergeGuestIntoAccount(id: string): Promise<number> {
  if (activeAccount() !== id) throw new Error('Sign in before importing guest data');
  const target = await db();
  const guest = await databaseFor(LOCAL_ID);
  const rows = await guest.getAllAsync<GuestRow>('SELECT * FROM records WHERE deleted=0');
  await target.withExclusiveTransactionAsync(async tx => {
    for (const row of rows) {
      const value = JSON.parse(row.data);
      const saved = await tx.runAsync(
        'INSERT OR IGNORE INTO records(type,id,data,version,pending,deleted) VALUES (?,?,?,?,1,0)',
        row.type, row.id, row.data, value.version ?? 1);
      if (saved.changes) await tx.runAsync(
        'INSERT INTO outbox(operation_id,entity_type,entity_id,action,base_version,data) VALUES (?,?,?,?,0,?)',
        uuid(), row.type, row.id, 'create', row.data);
    }
  });
  return rows.length;
}
export async function discardGuestAfterCloudReady() {
  if (!activeAccount() || activeAccount() === LOCAL_ID) throw new Error('Sign in before discarding guest data');
  const state = await status();
  if (state.pending || state.paused) throw new Error('Cloud sync must finish before removing local-only records');
  await deleteGuest();
}
