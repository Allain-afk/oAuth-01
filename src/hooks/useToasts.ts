import { useCallback, useEffect, useRef, useState } from 'react';

export type ToastTone = 'success' | 'info' | 'error';

export interface ToastItem {
  id: string;
  message: string;
  tone: ToastTone;
}

const TOAST_DURATION_MS = 4000;
const MAX_TOASTS = 3;

function announceForScreenReader(message: string): void {
  if (typeof document === 'undefined') return;
  const docWithNotify = document as unknown as {
    ariaNotify?: (text: string, options?: { interrupt?: string }) => void;
  };
  if (typeof docWithNotify.ariaNotify === 'function') {
    try {
      docWithNotify.ariaNotify(message);
    } catch {
      // Fall back to live region when ariaNotify throws or is restricted.
    }
  }
}

export function useToasts() {
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [liveMessage, setLiveMessage] = useState('');
  const timersRef = useRef<Map<string, number>>(new Map());
  const counterRef = useRef(0);

  const clearTimer = useCallback((id: string): void => {
    const existing = timersRef.current.get(id);
    if (existing !== undefined) {
      window.clearTimeout(existing);
      timersRef.current.delete(id);
    }
  }, []);

  const dismiss = useCallback(
    (id: string): void => {
      clearTimer(id);
      setToasts((prev) => prev.filter((item) => item.id !== id));
    },
    [clearTimer],
  );

  const scheduleAutoDismiss = useCallback(
    (id: string): void => {
      clearTimer(id);
      const timer = window.setTimeout(() => {
        timersRef.current.delete(id);
        setToasts((prev) => prev.filter((item) => item.id !== id));
      }, TOAST_DURATION_MS);
      timersRef.current.set(id, timer);
    },
    [clearTimer],
  );

  const pauseAutoDismiss = useCallback(
    (id: string): void => {
      clearTimer(id);
    },
    [clearTimer],
  );

  const resumeAutoDismiss = useCallback(
    (id: string): void => {
      scheduleAutoDismiss(id);
    },
    [scheduleAutoDismiss],
  );

  const notify = useCallback(
    (message: string, tone: ToastTone = 'success'): void => {
      counterRef.current += 1;
      const id = `toast-${counterRef.current}`;

      setToasts((prev) => {
        const next = [...prev, { id, message, tone }];
        if (next.length > MAX_TOASTS) {
          const removed = next.slice(0, next.length - MAX_TOASTS);
          for (const item of removed) {
            clearTimer(item.id);
          }
          return next.slice(-MAX_TOASTS);
        }
        return next;
      });

      setLiveMessage(message);
      announceForScreenReader(message);
      scheduleAutoDismiss(id);
    },
    [clearTimer, scheduleAutoDismiss],
  );

  useEffect(() => {
    const timers = timersRef.current;
    return () => {
      for (const timer of timers.values()) {
        window.clearTimeout(timer);
      }
      timers.clear();
    };
  }, []);

  return {
    toasts,
    liveMessage,
    notify,
    dismiss,
    pauseAutoDismiss,
    resumeAutoDismiss,
  };
}
