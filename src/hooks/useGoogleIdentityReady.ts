import { useEffect, useState } from 'react';

export type GoogleIdentityStatus = 'loading' | 'ready' | 'unavailable';

interface GoogleIdentityApi {
  accounts?: {
    id?: {
      renderButton?: unknown;
    };
  };
}

function isGoogleIdentityReady(): boolean {
  const api = (window as Window & { google?: GoogleIdentityApi }).google;
  return typeof api?.accounts?.id?.renderButton === 'function';
}

/**
 * Track whether Google Identity Services has finished loading.
 *
 * `@react-oauth/google` injects the GIS script asynchronously, so the sign-in
 * button cannot render until `window.google.accounts.id` exists. Polling keeps
 * the login screen honest: it shows a loading placeholder, then a recoverable
 * error if the script is blocked or the network fails.
 */
export function useGoogleIdentityReady(enabled: boolean, timeoutMs = 8000): GoogleIdentityStatus {
  const [status, setStatus] = useState<GoogleIdentityStatus>(
    enabled ? 'loading' : 'unavailable',
  );

  useEffect(() => {
    if (!enabled) {
      setStatus('unavailable');
      return;
    }

    setStatus('loading');
    const deadline = Date.now() + timeoutMs;
    let timer: number | undefined;

    const poll = (): void => {
      if (isGoogleIdentityReady()) {
        setStatus('ready');
        return;
      }
      if (Date.now() >= deadline) {
        setStatus('unavailable');
        return;
      }
      timer = window.setTimeout(poll, 100);
    };

    poll();

    return () => {
      if (timer !== undefined) window.clearTimeout(timer);
    };
  }, [enabled, timeoutMs]);

  return status;
}
