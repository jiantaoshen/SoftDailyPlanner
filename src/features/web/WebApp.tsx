
import { useCallback, useEffect, useState } from 'react';
import { ScrollView, Text, View } from 'react-native';

import { restore, type Session } from '../../shared/api/api';
import { Button, Loading, Message } from '../../shared/ui/ui';

import { AuthView } from '../auth/AuthView';
import { ProfileView } from '../settings/ProfileView';

import { WebFrame } from './WebFrame';
import { Header } from './Header';
import { Workspace } from './Workspace';
import { Landing } from './LandingPage';
import { Demo } from './Demo';

import { readRoute, type Navigate, type Route } from './route';

// Account workspace
type AccountProps = {
    session: Session;
    go: Navigate;
    signedOut: () => void;
    onLogin: (session: Session) => void;
};

function Account({
    session,
    go,
    signedOut,
    onLogin
}: AccountProps) {
    return (
        <WebFrame chrome={<Header go={go} mode="account" />}>
            <Workspace
                account={session.user.id}
                settings={
                    <View className="flex-1 min-h-0">
                        <ProfileView
                            user={session.user}
                            onSignOut={signedOut}
                            onSignIn={onLogin}
                        />
                    </View>
                }
            />
        </WebFrame>
    );
}

// Web application
export function WebApp() {

    // Application state
    const [route, setRoute] = useState<Route>(readRoute);
    const [session, setSession] = useState<Session | null>(null);
    const [sessionChecked, setSessionChecked] = useState(false);
    const [error, setError] = useState('');


    // Navigation
    const go: Navigate = useCallback((next, replace = false) => {

        if (window.location.pathname !== next) {

            if (replace) {
                window.history.replaceState({}, '', next);
            } else {
                window.history.pushState({}, '', next);
            }
        }

        setRoute(next);

    }, []);


    // Effect 1: Initialize browser navigation.

    useEffect(() => {

        // Remove authentication tokens from the URL.
        const tokenPattern = /(?:^#|&)(?:access_token|refresh_token|error_description)=/;

        if (tokenPattern.test(window.location.hash)) {

            const cleanUrl =
                window.location.pathname +
                window.location.search;

            window.history.replaceState({}, '', cleanUrl);
        }

        // Handle browser back and forward navigation.
        function handlePopState() {
            setRoute(readRoute());
        }

        window.addEventListener('popstate', handlePopState);

        return () => {
            window.removeEventListener('popstate', handlePopState);
        };

    }, []);


    // Effect 2: Restore the existing session.

    useEffect(() => {

        const requiresSessionCheck =
            route === '/app' || route === '/login';

        if (!requiresSessionCheck || sessionChecked) {
            return;
        }

        let cancelled = false;

        async function restoreSession() {

            try {
                const found = await restore();

                if (!cancelled) {
                    setSession(found);
                }

            } catch {
                if (!cancelled) {
                    setError(
                        'Could not restore your session. Sign in again.'
                    );
                }

            } finally {
                if (!cancelled) {
                    setSessionChecked(true);
                }
            }
        }

        void restoreSession();

        return () => {
            cancelled = true;
        };

    }, [route, sessionChecked]);


    // Effect 3: Redirect based on authentication state.

    useEffect(() => {

        if (!sessionChecked) {
            return;
        }

        // Unauthenticated users cannot access the account.
        if (route === '/app' && !session) {
            go('/login', true);
            return;
        }

        // Authenticated users do not need the login page.
        if (route === '/login' && session) {
            go('/app', true);
        }

    }, [route, sessionChecked, session, go]);


    // Authentication handlers

    function signedIn(next: Session) {

        setSession(next);
        setSessionChecked(true);
        setError('');

        go('/app', true);
    }

    function signedOut() {

        setSession(null);
        setSessionChecked(true);

        go('/login', true);
    }


    // Page rendering

    // Landing page.
    if (route === '/') {
        return <Landing go={go} />;
    }

    // Public demo workspace.
    if (route === '/demo') {
        return <Demo go={go} />;
    }

    // Page not found.
    if (route === 'not-found') {
        return (
            <WebFrame chrome={<Header go={go} />}>
                <ScrollView contentContainerClassName="p-6 gap-3">

                    <Text className="text-[24px] font-bold text-ink">
                        Page not found
                    </Text>

                    <Button
                        label="Back to home"
                        onPress={() => go('/')}
                    />

                </ScrollView>
            </WebFrame>
        );
    }

    // Wait for session restoration.
    if (!sessionChecked) {
        return <Loading />;
    }

    // Authenticated account workspace.
    if (route === '/app') {

        // Wait for the route guard to redirect to login.
        if (!session) {
            return <Loading />;
        }

        return (
            <Account
                key={session.user.id}
                session={session}
                go={go}
                signedOut={signedOut}
                onLogin={signedIn}
            />
        );
    }


    // Wait for the route guard to redirect to the account.
    if (session) {
        return <Loading />;
    }


    // Login page.
    return (
        <WebFrame
            chrome={
                <>
                    <Header go={go} />

                    {error ? (
                        <Message text={error} danger />
                    ) : null}
                </>
            }
        >
            <ScrollView contentContainerClassName="grow justify-center px-6">

                <div className="container mx-auto w-full">

                    <Text className="text-[13px] text-muted leading-4.75">
                        Sign-in for existing accounts. Public registration is closed.
                    </Text>

                    <AuthView onLogin={signedIn} />

                </div>

            </ScrollView>
        </WebFrame>
    );
}
