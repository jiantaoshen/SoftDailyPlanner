import React, { useEffect, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { login, type Session } from '../../shared/api/api';
import { Offline } from '../../shared/api/api';
import { Button, Input, Message } from '../../shared/ui/ui';

// Local mode never sends data to a server until the user chooses Merge.
export function LocalAccountView({ onSignIn }: { onSignIn: (s: Session) => void }) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [keepLocal, setKeepLocal] = useState(true);
  const [counts, setCounts] = useState({ todos: 0, events: 0 });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    void Offline.guestCounts().then(setCounts).catch(() => { });
  }, []);
  const total = counts.todos + counts.events;
  async function submit() {
    setError('');
    setBusy(true);
    try {
      const session = await login(email.trim(), password, keepLocal ? 'merge' : 'discard');
      onSignIn(session);
    }
    catch (e) {
      setError(e instanceof Error ? e.message : 'Could not sign in. Your local data was kept.');
    }
    finally {
      setBusy(false);
    }
  }
  return <View className="gap-3">
    <Text className="text-[17px] font-bold text-ink">Local mode · Sign in (optional)</Text>

    <Input
      label="Email"
      value={email}
      onChangeText={setEmail}
      autoCapitalize="none"
      keyboardType="email-address"
    />
    <Input
      label="Password"
      value={password}
      onChangeText={setPassword}
      secureTextEntry
      autoCapitalize="none"
    />
    <Pressable
      accessibilityRole="checkbox"
      accessibilityState={{ checked: keepLocal }}
      onPress={() => setKeepLocal(value => !value)}
      className="flex-row gap-3 items-center"
    >
      <View className={`w-[24px] h-[24px] border-[2px] border-accent rounded-[5px] items-center justify-center ${keepLocal ? "bg-accent-fill" : "bg-white"}`}>
        {keepLocal ? <Text className="text-accent-foreground font-extrabold">✓</Text> : null}
      </View>
      <Text className="text-[15px] text-ink">Keep local data after sign in</Text>
    </Pressable>
    <Message text={keepLocal
      ? `Checked: copy ${total} local items into your Supabase account; keep the original local copy.`
      : 'Unchecked: start with your cloud account data and delete guest-only local records after sign in. This cannot be undone.'} />
    {error ? <Message danger text={error} /> : null}
    <Button
      label={busy ? 'Signing in…' : 'Sign in and continue'}
      variant="primary"
      disabled={busy || !email.trim() || !password}
      onPress={() => void submit()}
    />
  </View>;
}
