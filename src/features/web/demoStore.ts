
import { seed } from './demoSeed';


// ==========================================
// 1. Storage key and data types
// ==========================================

export const DEMO_KEY = 'lightmanager.demo.v2';


export type DemoRow = {
    kind: 'activity' | 'exclusion';
    id: string;
    data: any;
};


export type DemoWorkspace = {
    version: 1;
    id: string;
    rows: DemoRow[];
};


export type Storage = {
    getItem(key: string): string | null;
    setItem(key: string, value: string): void;
};


// ==========================================
// 2. Runtime validation
// ==========================================

function isValidDemoRow(row: any): boolean {

    if (!row) {
        return false;
    }

    if (!['activity', 'exclusion'].includes(row.kind)) {
        return false;
    }

    if (typeof row.id !== 'string') {
        return false;
    }

    if (row.data?.id !== row.id) {
        return false;
    }

    if (row.kind === 'exclusion') {
        return true;
    }

    return ['fixed', 'flexible'].includes(row.data.mode);
}


function decode(raw: string): DemoWorkspace {

    try {
        const value = JSON.parse(raw);

        if (value?.version !== 1) {
            throw new Error();
        }

        if (typeof value.id !== 'string') {
            throw new Error();
        }

        if (!Array.isArray(value.rows)) {
            throw new Error();
        }

        if (!value.rows.every(isValidDemoRow)) {
            throw new Error();
        }

        return value;

    } catch {
        throw new Error(
            'Demo data could not be read. Reset demo only if you want to discard it.'
        );
    }
}


// ==========================================
// 3. Storage operations
// ==========================================

export function write(
    storage: Storage,
    value: DemoWorkspace
): void {

    try {
        storage.setItem(
            DEMO_KEY,
            JSON.stringify(value)
        );

    } catch {
        throw new Error(
            'Browser storage is unavailable or full. Your change was not saved.'
        );
    }
}


export function read(
    storage: Storage
): DemoWorkspace | null {

    let raw: string | null;

    try {
        raw = storage.getItem(DEMO_KEY);

    } catch {
        throw new Error(
            'Browser storage is unavailable.'
        );
    }

    return raw === null
        ? null
        : decode(raw);
}


// ==========================================
// 4. Demo lifecycle
// ==========================================

export function openDemo(
    storage: Storage,
    now = new Date()
): string {

    const existing = read(storage);

    if (existing) {
        return existing.id;
    }

    return resetDemo(storage, now);
}


export function resetDemo(
    storage: Storage,
    now = new Date()
): string {

    const workspace = seed(now);

    write(storage, workspace);

    return workspace.id;
}
