import { useWindowDimensions } from 'react-native';
import { initialWindowMetrics } from 'react-native-safe-area-context';

/** Sizes shared by every page of the book, so a short phone and a tall phone both fit. */
export function usePageMetrics() {
  const { width, height } = useWindowDimensions();
  const s = Math.min(width / 390, height / 820, 1.4);

  // Read once, not live: the layout must not jump when a touch brings the phone's bars back.
  const top = Math.max(initialWindowMetrics?.insets.top ?? 0, 24);
  const bottom = Math.max(initialWindowMetrics?.insets.bottom ?? 0, 24);
  const ringHeight = Math.max(top - 4, 24);

  return { width, height, s, bottom, ringHeight };
}
