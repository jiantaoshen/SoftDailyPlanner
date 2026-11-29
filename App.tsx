import React, { useEffect, useState } from 'react';
import { AppState, Image, Platform, Pressable, StatusBar, Text, useWindowDimensions, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { SafeAreaView } from './src/shared/ui/SafeAreaView';
import { restore, Offline } from './src/shared/api/api';
import type { Session } from './src/shared/api/api';
import { registerBackground } from './src/features/sync/background';
import { AuthView } from './src/features/auth/AuthView';
import { CalendarView } from './src/features/calendar/CalendarView';
import { ProfileView } from './src/features/settings/ProfileView';
import { TodayView } from './src/features/todos/TodayView';
import { Loading } from './src/shared/ui/ui';
import { AppNavigation } from './src/shared/ui/AppNavigation';
import type { Tab } from './src/shared/ui/AppNavigation';
import { WebApp } from './src/features/web/WebApp';
import { StartupErrorBoundary } from './src/shared/ui/StartupErrorBoundary';

const guestSession: Session = { accessToken: '', user: { id: Offline.LOCAL_ID, email: '' } };
const guest = (s: Session | null) => s?.user.id === Offline.LOCAL_ID;


export default function App() {
  return (
    <StartupErrorBoundary>
      <SafeAreaProvider>
        <SafeAreaView
          className="flex-1 bg-canvas"
          edges={['top', 'bottom', 'left', 'right']}
        >
          <StatusBar barStyle="dark-content" />
          {Platform.OS === 'web' ? <WebApp /> : <AppContent />}
        </SafeAreaView>
      </SafeAreaProvider>
    </StartupErrorBoundary>
  );
}

function AppContent() {
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(true);
  const [startupError, setStartupError] = useState('');
  const [bootAttempt, setBootAttempt] = useState(0);
  const [syncEpoch, setSyncEpoch] = useState(0);
  const [tab, setTab] = useState<Tab>('Today');
  const { width } = useWindowDimensions();
  const sidebar = Platform.OS === 'web' && width >= 720;
  useEffect(() => {
    let alive = true;
    async function boot() {
      setLoading(true);
      setStartupError('');
      try {
        // Allow guest access after a network failure; show a retry option if SQLite fails.
        // Log startup stages only, never tokens, profiles or database contents.
        if (__DEV__) console.info('[SoftDailyPlanner] Restoring session');
        let found: Session | null = null;
        try {
          found = await restore();
        }
        catch (error) {
          console.warn('[SoftDailyPlanner] Session restore failed', error);
        }
        if (!alive) return;
        if (Platform.OS === 'android') {
          const next = found ?? guestSession;
          if (__DEV__) console.info('[SoftDailyPlanner] Opening local database');
          await Offline.setup(next.user.id);
          if (__DEV__) console.info('[SoftDailyPlanner] Local database ready');
          if (!alive) return;
          setSession(next);
          void Offline.refreshPresentation().catch(error =>
            console.warn('[SoftDailyPlanner] Reminder refresh failed', error));
          if (found) {
            void registerBackground();
            void Offline.sync().then(() => {
              if (alive) setSyncEpoch(n => n + 1);
            }).catch(() => { });
          }
        } else setSession(found);
      } catch (error) {
        // Report startup errors without deleting local data.
        console.error('[SoftDailyPlanner] Database startup failed', error);
        if (alive) {
          setSession(null);
          setStartupError(error instanceof Error ? error.message : String(error));
        }
      } finally {
        if (alive) setLoading(false);
      }
    }
    void boot();
    return () => {
      alive = false;
    };
  }, [bootAttempt]);
  useEffect(() => {
    if (Platform.OS !== 'android' || !session) return;
    let active = true;
    const update = () => {
      if (!active) return;
      // Local alarms must refresh even while cloud sync is paused or offline.
      void Offline.refreshPresentation().catch(() => { });
      if (!guest(session)) void Offline.sync().then(() => { if (active) setSyncEpoch(x => x + 1); }).catch(() => { });
    };
    const subscription = AppState.addEventListener('change', state => {
      if (state === 'active') update();
    });
    const interval = setInterval(() => {
      if (AppState.currentState === 'active') update();
    }, 60000);
    return () => {
      active = false;
      subscription.remove();
      clearInterval(interval);
    };
  }, [session?.user.id]);
  async function onSignedOut() {
    if (Platform.OS === 'android') {
      await Offline.setup(Offline.LOCAL_ID);
      void Offline.refreshPresentation().catch(() => { });
    }
    setSession(Platform.OS === 'android' ? guestSession : null);
    setSyncEpoch(x => x + 1);
    setTab('Today');
  }
  function onSignedIn(next: Session) {
    setSession(next);
    setSyncEpoch(x => x + 1);
    setTab('Today');
    if (Platform.OS === 'android') {
      void Offline.refreshPresentation().catch(() => { });
      void registerBackground();
      void Offline.sync().then(() => setSyncEpoch(x => x + 1)).catch(() => { });
    }
  }
  if (loading) return <View className="flex-1 bg-canvas justify-center items-center gap-3">
    <Loading />
    <Text className="text-[13px] text-muted leading-[19px]">Opening SoftDailyPlanner and local data…</Text>
  </View>;
  if (startupError) return <View className="flex-1 bg-canvas p-6 gap-3">
    <Text className="text-[17px] font-bold text-ink">Local database could not open</Text>
    <Text selectable>{startupError}</Text>
    <Text>Existing records were not deleted. Do not clear app data or uninstall the app.</Text>
    <Pressable
      onPress={() => setBootAttempt(n => n + 1)}
      className="p-3 bg-panel rounded-[5px]"
    >
      <Text className="text-accent font-bold">Retry opening database</Text>
    </Pressable>
  </View>;
  if (!session) return <AuthView onLogin={onSignedIn} />;
  return <View className="flex-1 bg-canvas">
    <View className="flex-1 flex-row">
      {sidebar ? <View className="w-[235px] bg-white border-r-line border-r p-4 gap-6">
        <Text className="text-[17px] font-bold text-accent">SoftDailyPlanner</Text>
        <AppNavigation
          active={tab}
          onSelect={setTab}
          vertical
        />
      </View> : null}
      <View className="flex-1 max-w-[1040px] self-center h-full">
        {!sidebar ? <View className="flex-row items-center gap-3 px-4 justify-between min-h-[52px]">
          <Text className="text-[17px] font-bold text-accent">SoftDailyPlanner</Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Settings"
            accessibilityState={{ selected: tab === 'Settings' }}
            onPress={() => setTab('Settings')}
            className="w-[48px] h-[48px] justify-center items-center"
          >
            <Image
              source={require('./src/shared/ui/settings.png')}
              className="w-[24px] h-[24px]"
              tintColorClassName={tab === 'Settings' ? 'accent-accent' : 'accent-muted'}
            />
          </Pressable>
        </View> : null}
        {tab === 'Today' ? <TodayView key={session.user.id} account={session.user.id} refreshEpoch={syncEpoch} /> : null}
        {tab === 'Calendar' ? <CalendarView key={session.user.id} account={session.user.id} refreshEpoch={syncEpoch} /> : null}
        {tab === 'Settings' ? <ProfileView
          user={session.user}
          onSignOut={() => void onSignedOut()}
          onSignIn={onSignedIn}
        /> : null}
        {!sidebar ? <View className="bg-white border-t border-t-line px-2">
          <AppNavigation
            active={tab}
            onSelect={setTab}
            vertical={false}
          />
        </View> : null}
      </View>
    </View>
  </View>;
}
