import { useSyncExternalStore } from 'react';

// Whether the cover is up. The tab bar reads it: the shut cover fills the whole screen.
let open = false;
const listeners = new Set<() => void>();

export function setBookOpen(next: boolean) {
  if (next === open) return;
  open = next;
  listeners.forEach((listener) => listener());
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};

export const useBookOpen = () => useSyncExternalStore(subscribe, () => open);
