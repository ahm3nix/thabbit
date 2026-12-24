import { useEffect, useRef } from 'react';
import { AppState, Linking, View } from 'react-native';

import { hasPermission } from '@/lib/reminders';
import { useT } from '@/state/langPrefs';
import { space } from '@/theme';
import { Body, Button } from '@/ui/kit';

/**
 * What a reminder switch shows when Android has said no.
 *
 * Telling someone to "enable them in Android settings" and leaving them to find
 * the page was the whole of it before, and it read as the switch being broken.
 * The button goes straight to this app's page in Android's settings; coming
 * back to the app checks again, and `onGranted` lets the caller finish turning
 * on the reminder that was asked for, so there is no second tap.
 */
export function NotificationsBlocked({ onGranted }: { onGranted: () => void }) {
  const tr = useT();
  // Held in a ref so a caller's inline callback does not resubscribe on every render.
  const granted = useRef(onGranted);
  granted.current = onGranted;

  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      if (state !== 'active') return;
      void hasPermission().then((ok) => {
        if (ok) granted.current();
      });
    });
    return () => sub.remove();
  }, []);

  return (
    <View style={{ gap: space.sm }}>
      <Body dim>{tr('reminder.deniedBody')}</Body>
      <Button
        variant="ghost"
        icon="settings-outline"
        label={tr('reminder.openSettings')}
        onPress={() => void Linking.openSettings()}
      />
    </View>
  );
}
