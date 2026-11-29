import * as Crypto from 'expo-crypto';

import { expandEvents } from '../../shared/dates/eventOccurrences';

import {
    isFixed,
    isFlexible,
    normalizeActivity
} from '../../shared/models/activity';

import type {
    Activity,
    Schedule,
    Task
} from '../../shared/models/types';

import {
    read,
    write,
    type Storage,
    type DemoWorkspace,
    type DemoRow
} from './demoStore';


// ==========================================
// 1. Pagination
// ==========================================

function paged<T>(
    items: T[],
    params: URLSearchParams
) {

    const page = Math.max(
        1,
        Number(params.get('page') || 1)
    );

    const pageSize = Math.max(
        1,
        Math.min(
            100,
            Number(params.get('pageSize') || 50)
        )
    );

    return {
        items: params.get('all') === 'true'
            ? items
            : items.slice(
                (page - 1) * pageSize,
                page * pageSize
            ),

        total: items.length,
        page,
        pageSize
    };
}


// ==========================================
// 2. Request parsing
// ==========================================

function parseRequest(path: string, method: string) {

    const [route, search = ''] = path.split('?');

    const [, resource, id] = route.split('/');

    const kind: DemoRow['kind'] | null =
        resource === 'activities'
            ? 'activity'
            : resource === 'exclusions'
                ? 'exclusion'
                : null;

    if (
        !kind ||
        !['GET', 'POST', 'PATCH', 'DELETE'].includes(method)
    ) {
        throw new Error('Unsupported demo operation.');
    }

    return {
        kind,
        id,
        params: new URLSearchParams(search)
    };
}


// ==========================================
// 3. Fixed activity query
// ==========================================

function getFixedActivities(
    records: any[],
    workspace: DemoWorkspace,
    params: URLSearchParams
) {

    const schedules = records.filter(isFixed) as Schedule[];

    const exclusions = workspace.rows
        .filter(row => row.kind === 'exclusion')
        .map(row => row.data);

    const from = params.get('from') || '0001-01-01';

    const to = params.get('to') || '9999-12-31';

    return {
        items: expandEvents(
            schedules,
            from,
            to,
            exclusions
        )
    };
}


// ==========================================
// 4. Flexible activity query
// ==========================================

function getFlexibleActivities(
    records: any[],
    params: URLSearchParams
) {

    const tasks = records.filter(isFlexible) as Task[];

    const includeDone =
        params.get('includeDone') === 'true';

    const dueOnOrBefore =
        params.get('dueOnOrBefore');

    const from = params.get('from');

    const to = params.get('to') || '9999-12-31';


    // Filter tasks according to query parameters.
    const filtered = tasks.filter(task => {

        if (!includeDone && task.status !== 'Open') {
            return false;
        }

        if (
            dueOnOrBefore &&
            task.deadlineDate > dueOnOrBefore
        ) {
            return false;
        }

        if (
            from &&
            (
                task.deadlineDate < from ||
                task.deadlineDate > to
            )
        ) {
            return false;
        }

        return true;
    });


    // Sort by deadline, then ID.
    filtered.sort((a, b) =>

        a.deadlineDate.localeCompare(b.deadlineDate) ||

        a.deadlineTime.localeCompare(b.deadlineTime) ||

        a.id.localeCompare(b.id)
    );


    return paged(filtered, params);
}


// ==========================================
// 5. Version conflict check
// ==========================================

function checkVersion(
    previous: any,
    params: URLSearchParams,
    body: unknown
): void {

    if (!previous) {
        return;
    }

    const queryVersionConflict =
        params.has('version') &&
        Number(params.get('version')) !== previous.version;

    const bodyVersionConflict =
        body &&
        typeof body === 'object' &&
        'version' in body &&
        body.version !== previous.version;

    if (
        queryVersionConflict ||
        bodyVersionConflict
    ) {
        throw new Error('version_conflict');
    }
}


// ==========================================
// 6. Delete record
// ==========================================

function deleteRecord(
    workspace: DemoWorkspace,
    kind: DemoRow['kind'],
    id: string
): void {

    workspace.rows = workspace.rows.filter(row => {

        const isTarget =
            row.kind === kind &&
            row.id === id;

        const isRelatedExclusion =
            kind === 'activity' &&
            row.kind === 'exclusion' &&
            row.data.eventId === id;

        return !isTarget && !isRelatedExclusion;
    });
}


// ==========================================
// 7. Create or update record
// ==========================================

function buildRecord(
    workspace: DemoWorkspace,
    kind: DemoRow['kind'],
    id: string | undefined,
    previous: any,
    body: unknown
) {

    const now = new Date().toISOString();

    let next = {
        ...previous,
        ...(body as object),

        id: id || Crypto.randomUUID(),

        version: previous
            ? previous.version + 1
            : 1,

        createdAt: previous?.createdAt || now,

        updatedAt: now,

        deletedAt: null
    };


    // Normalize ordinary activities.
    if (kind === 'activity') {

        next = normalizeActivity(
            next,
            previous as Activity | null,
            now
        ) as typeof next;

    } else {

        // Validate occurrence exclusions.
        const exclusion = next as any;

        const parent = workspace.rows.find(row =>
            row.kind === 'activity' &&
            row.id === exclusion.eventId
        );

        if (
            !parent ||
            parent.data.repeatRule == null ||
            parent.data.recurrenceId !== exclusion.recurrenceId
        ) {
            throw new Error('Invalid occurrence.');
        }

        exclusion.originalOccurrenceUtc ??=
            `${exclusion.occurrenceDate}T00:00:00.000Z`;
    }

    return next;
}


// ==========================================
// 8. Replace or insert record
// ==========================================

function saveRecord(
    workspace: DemoWorkspace,
    kind: DemoRow['kind'],
    record: any
): void {

    workspace.rows = workspace.rows.filter(row =>
        !(row.kind === kind && row.id === record.id)
    );

    workspace.rows.push({
        kind,
        id: record.id,
        data: record
    });
}


// ==========================================
// 9. Demo API client
// ==========================================

export function demoClient(
    storage: Storage,
    workspaceId: string
) {

    return async function demoApi<T>(
        path: string,
        method = 'GET',
        body?: unknown
    ): Promise<T> {


        // Step 1: Load the current workspace.
        const workspace = read(storage);

        if (
            !workspace ||
            workspace.id !== workspaceId
        ) {
            throw new Error(
                'Demo was reset. Reopen the demo.'
            );
        }


        // Step 2: Parse the API request.
        const { kind, id, params } =
            parseRequest(path, method);


        // Step 3: Find matching records.
        const records = workspace.rows
            .filter(row => row.kind === kind)
            .map(row => row.data);

        const previous = id
            ? records.find(record => record.id === id)
            : null;

        if (id && !previous) {
            throw new Error('not_found');
        }


        // Step 4: Handle GET requests.
        if (method === 'GET') {

            if (id) {
                return previous as T;
            }

            if (
                kind === 'activity' &&
                params.get('mode') === 'fixed'
            ) {
                return getFixedActivities(
                    records,
                    workspace,
                    params
                ) as T;
            }

            if (
                kind === 'activity' &&
                params.get('mode') === 'flexible'
            ) {
                return getFlexibleActivities(
                    records,
                    params
                ) as T;
            }

            return paged(records, params) as T;
        }


        // Step 5: Validate write requests.
        if (method !== 'POST' && !previous) {
            throw new Error('not_found');
        }

        checkVersion(previous, params, body);


        // Step 6: Handle DELETE requests.
        if (method === 'DELETE') {

            deleteRecord(workspace, kind, id);

            write(storage, workspace);

            return undefined as T;
        }


        // Step 7: Handle POST and PATCH requests.
        const next = buildRecord(
            workspace,
            kind,
            id,
            previous,
            body
        );


        // Step 8: Save the updated workspace.
        saveRecord(workspace, kind, next);

        write(storage, workspace);


        // Step 9: Return the result.
        return next as T;
    };
}
