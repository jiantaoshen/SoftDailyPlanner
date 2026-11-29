//Demo layout for workspace, with a header and settings panel. 
//The demo is a special case of the workspace that does not require authentication and uses a demo client.
import { useEffect, useMemo, useState } from 'react';
import { ScrollView, Text, View } from 'react-native';


import { PlanningSettingsView } from '../planning/PlanningSettingsView';
import { Button, Loading} from '../../shared/ui/ui';

import { openDemo, resetDemo } from './demoStore';
import { demoClient } from './demoClient';
import { WebFrame } from './WebFrame';
import { Header } from './Header';
import { Workspace } from './Workspace';
import type { Navigate } from './route';

type DemoProps = {
    go: Navigate;
};

export function Demo({ go }: DemoProps) {
    const [id, setId] = useState('');
    const [error, setError] = useState('');

    useEffect(() => {
        try {
            setId(openDemo(window.localStorage));
        } catch (e) {
            setError(
                e instanceof Error
                    ? e.message
                    : 'Could not open demo.'
            );
        }
    }, []);

    const client = useMemo(() => id ? demoClient(window.localStorage, id): null, [id]);

    function reset() {
        try {
            setId(resetDemo(window.localStorage));
            setError('');
        } catch (e) {
            setError(
                e instanceof Error
                    ? e.message
                    : 'Could not reset demo.'
            );
        }
    }

    return (
        <WebFrame chrome={
            <>
                <Header go={go} mode="demo" />

                {/* Demo information bar */}
                <div className="border-b border-line bg-canvas px-4 py-2">
                    <div className="container mx-auto flex flex-wrap items-center justify-between">
                        <Text className={`text-sm leading-4.75 ${error ? 'text-danger' : 'text-muted'}`}>
                            {error ? error : (
                                <>
                                    <Text className="font-bold text-ink">
                                        Demo mode
                                    </Text>
                                    {' - Changes are saved in this browser only.'}
                                </>
                            )}
                        </Text>

                        <Button
                            label="Reset demo"
                            onPress={reset}
                            compact
                        />
                    </div>
                </div>
            </>
            }
        >

            {client ? (
                <Workspace
                    key={id}
                    account={`demo_${id}`}
                    client={client}
                    scope={`demo_${id}`}
                    settings={
                        <ScrollView contentContainerClassName="p-6 gap-4">
                            <PlanningSettingsView
                                scope={`demo_${id}`}
                            />
                        </ScrollView>
                    }
                />
            ) : !error ? (
                <Loading />
            ) : null}
        </WebFrame>
    );
}