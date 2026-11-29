
import { Pressable, Text } from 'react-native';

import { Button } from '../../shared/ui/ui';
import { DownloadApk } from './DownloadTemp';
import type { Navigate } from './route';

type HeaderMode = 'public' | 'demo' | 'account';

type HeaderProps = {
    go: Navigate;
    mode?: HeaderMode;
};

export function Header({ go, mode = 'public' }: HeaderProps) {
    return (
        <div className="border-b border-line bg-white p-4">
            <div className="container mx-auto flex flex-wrap items-center justify-between gap-3">
              <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="SoftDailyPlanner home"
                  onPress={() => go('/')}
              >
                  <Text className="text-[17px] font-bold text-accent">
                      SoftDailyPlanner
                  </Text>
              </Pressable>

              <div className="flex flex-wrap items-center gap-3">
                  {mode === 'public' && (
                      <Button
                          label="Try live demo"
                          onPress={() => go('/demo')}
                          compact
                      />
                  )}

                  {mode !== 'account' && (
                      <Button
                          label="Sign in"
                          onPress={() => go('/login')}
                          compact
                      />
                  )}

                  <DownloadApk primary compact />
              </div>
            </div>
        </div>
    );
}
