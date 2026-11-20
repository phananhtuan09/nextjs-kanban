'use client';

import { useEffect, useRef } from 'react';

interface ShortcutOptions {
  key: string;
  ctrlOrMeta?: boolean;
  ignoreInputs?: boolean;
  enabled?: boolean;
}

export function useKeyboardShortcut(
  options: ShortcutOptions,
  callback: (event: KeyboardEvent) => void
): void {
  const { key, ctrlOrMeta = false, ignoreInputs = false, enabled = true } =
    options;
  const callbackRef = useRef(callback);

  useEffect(() => {
    callbackRef.current = callback;
  }, [callback]);

  useEffect(() => {
    if (!enabled) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (ignoreInputs) {
        const target = event.target as HTMLElement | null;
        if (
          target &&
          (target.tagName === 'INPUT' ||
            target.tagName === 'TEXTAREA' ||
            target.tagName === 'SELECT' ||
            target.isContentEditable)
        ) {
          return;
        }
      }

      if (ctrlOrMeta && !(event.metaKey || event.ctrlKey)) {
        return;
      }

      if (event.key.toLowerCase() === key.toLowerCase()) {
        callbackRef.current(event);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [key, ctrlOrMeta, ignoreInputs, enabled]);
}
