import * as Haptics from 'expo-haptics';

// The small buzzes of the app. A phone with vibration off just stays still.

/** A light tap: a button, or the board landing. */
export const tap = () => {
  Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
};

/** Something did not work. */
export const nudge = () => {
  Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => {});
};
