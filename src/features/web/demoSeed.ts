
import * as Crypto from 'expo-crypto';

import { addDays, dateKey } from '../../shared/dates/dates';
import { normalizeActivity } from '../../shared/models/activity';

import type { DemoRow, DemoWorkspace } from './demoStore';


export function seed(now: Date): DemoWorkspace {

    const day = dateKey(now);
    const stamp = now.toISOString();


    // Create a demo activity with common default fields.
    const make = (value: object): DemoRow => {

        const id = Crypto.randomUUID();

        return {
            kind: 'activity',
            id,
            data: normalizeActivity({
                id,
                version: 1,
                createdAt: stamp,
                updatedAt: stamp,
                status: 'Open',
                bufferMinutes: 15,
                reminderEnabled: false,
                ...value
            }, null, stamp)
        };
    };


    // Calculate the meeting start time.
    const start = new Date(now);

    start.setMinutes(0, 0, 0);
    start.setHours(start.getHours() + 2);

    if (start.getHours() >= 23 || dateKey(start) !== day) {
        start.setTime(now.getTime());
        start.setHours(16, 0, 0, 0);
    }

    const end = new Date(
        start.getTime() + 60 * 60_000
    );


    // Create a fixed activity.
    const meeting = make({
        mode: 'fixed',
        text: 'Project meeting\nExample of a fixed activity.',
        allDay: false,

        startDate: dateKey(start),
        endDateExclusive: addDays(dateKey(end), 1),

        startUtc: start.toISOString(),
        endUtc: end.toISOString(),

        timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
        repeatRule: null
    });


    // Helper for creating flexible activities.
    const flexible = (
        text: string,
        days: number,
        estimatedMinutes: number
    ) => make({
        mode: 'flexible',
        text,
        deadlineDate: addDays(day, days),
        deadlineTime: '23:00',
        estimatedMinutes,
        autoPlan: true
    });


    // Return the complete demo workspace.
    return {
        version: 1,
        id: Crypto.randomUUID(),

        rows: [
            meeting,

            flexible('Prepare presentation', 0, 60),

            flexible('Review course materials', 4, 45),

            make({
                mode: 'flexible',
                text: 'Review today\'s priorities',
                deadlineDate: day,
                deadlineTime: '23:59',
                estimatedMinutes: 15,
                status: 'Done'
            })
        ]
    };
}