//Workspace that is used in the web app and demo. 
//It is a tabbed view that shows the Today view, Calendar view, and Settings view.
import { useState, type ReactNode } from 'react';
import { useWindowDimensions } from 'react-native';

import { api } from '../../shared/api/api';

import { TodayView } from '../todos/TodayView';
import { CalendarView } from '../calendar/CalendarView';

import { AppNavigation, type Tab } from '../../shared/ui/AppNavigation';

type WorkspaceProps = {
    account: string;
    client?: typeof api;
    scope?: string;
    settings: ReactNode;
    refreshEpoch?: number;
};

export function Workspace({
    account,
    client = api,
    scope,
    settings,
    refreshEpoch = 0
}: WorkspaceProps) {

    const [tab, setTab] = useState<Tab>('Today');
    const { width } = useWindowDimensions();
    const sidebar = width >= 720;
    const layout = sidebar ? 'grid-cols-[205px_minmax(0,1fr)] grid-rows-1' : 'grid-cols-1 grid-rows-[auto_minmax(0,1fr)]';

    return (
        <div className={`container mx-auto grid flex-1 min-h-0 min-w-0 ${layout}`}>
            <nav aria-label="Workspace"
                className={`border-line border-solid px-3 ${sidebar ? "border-r py-3 overflow-auto": "border-b"}`}
            >
                <AppNavigation
                    active={tab}
                    onSelect={setTab}
                    vertical={sidebar}
                    showSettings
                />
            </nav>

            <main className="container mx-auto w-full flex flex-col min-h-0 min-w-0 overflow-hidden">
                {tab === 'Today' ? (
                    <TodayView
                        account={account}
                        client={client}
                        planningScope={scope}
                        refreshEpoch={refreshEpoch}
                    />
                ) : null}

                {tab === 'Calendar' ? (
                    <CalendarView
                        account={account}
                        client={client}
                        planningScope={scope}
                        refreshEpoch={refreshEpoch}
                    />
                ) : null}

                {tab === 'Settings' ? settings : null}
            </main>
        </div>
    );
}
