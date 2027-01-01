import { requireOptionalNativeModule } from 'expo';
import { setStatusBarHidden } from 'expo-status-bar';
import { useCallback, useEffect, useRef } from 'react';
import { AppState } from 'react-native';

// Asked for softly: a development build made before expo-navigation-bar was added has no such module,
// and then only the status bar is hidden (no crash).
const navigationBar = requireOptionalNativeModule<{ setHidden(hidden: boolean): Promise<void> }>('ExpoNavigationBar');

const SHOW_FOR_MS = 3000;

function setBarsHidden(hidden: boolean) {
  setStatusBarHidden(hidden, 'fade');
  navigationBar?.setHidden(hidden).catch(() => {});
}

/** Full screen. A touch brings the phone's bars and buttons back for a few seconds. */
export function useImmersive() {
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const showForAMoment = useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
    setBarsHidden(false);
    timer.current = setTimeout(() => setBarsHidden(true), SHOW_FOR_MS);
  }, []);

  useEffect(() => {
    setBarsHidden(true);
    // Android brings the bars back when the student returns to the app.
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') setBarsHidden(true);
    });
    return () => {
      sub.remove();
      if (timer.current) clearTimeout(timer.current);
      setBarsHidden(false);
    };
  }, []);

  return showForAMoment;
}
