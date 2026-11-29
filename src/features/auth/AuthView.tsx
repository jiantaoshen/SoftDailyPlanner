import React, { useState } from 'react';
import { KeyboardAvoidingView, Platform, Text, View } from 'react-native';
import { login, Session } from '../../shared/api/api';
import { Button, Input, Message } from '../../shared/ui/ui';

export function AuthView({ onLogin }: { onLogin: (session: Session) => void }) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function submit() {
    setBusy(true);
    setError('');
    try {
      onLogin(await login(email.trim(), password));
    }
    catch (e) {
      setError(e instanceof Error ? e.message : 'Unable to log in');
    }
    finally {
      setBusy(false);
    }
  }
  return <KeyboardAvoidingView
    behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    className={`justify-center bg-canvas py-6 ${Platform.OS === 'web' ? "px-0" : "flex-1 px-6"}`}
  >
    <View className={`p-4 bg-white rounded-[5px] border border-line w-full self-center gap-4 ${Platform.OS === 'web' ? "" : "max-w-[420px]"}`}>
      <Text className="text-[24px] font-bold text-accent">SoftDailyPlanner</Text>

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
      {error ? <Message danger text={error} /> : null}
      <Button
        label={busy ? 'Signing in…' : 'Sign in'}
        onPress={submit}
        disabled={busy || !email || !password}
        variant="primary"
      />
    </View>
  </KeyboardAvoidingView>;
}
