import * as Haptics from 'expo-haptics';

// The small buzzes of the app. A phone with vibration off just stays still.

/** A light tap: a button, or the board landing. */
export const tap = () => {
  Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
};

/** A tiny tick for each letter typed, like a keyboard key. */
export const key = () => {
  Haptics.performAndroidHapticsAsync(Haptics.AndroidHaptics.Keyboard_Tap).catch(() => {});
};

/** Something did not work. */
export const nudge = () => {
  Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => {});
};
