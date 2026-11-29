// Shared record and sync operation types for offline storage.
import * as Crypto from 'expo-crypto';
import { dateKey } from '../../shared/dates/dates';
export type Kind = 'activity' | 'exclusion';
export type Row = {
  id: string;
  data: string;
  pending: number;
  deleted: number;
  version: number
};
export type Operation = {
  operationId: string;
  entityType: Kind;
  entityId: string;
  action: 'create' | 'update' | 'delete';
  baseVersion: number;
  data: any;
  nextId?: string;
};
export type OutboxRow = {
  operation_id: string;
  entity_type: Kind;
  entity_id: string;
  action: Operation['action'];
  base_version: number;
  data: string;
};
export const uuid = () => Crypto.randomUUID();
export const today = () => dateKey(new Date());
