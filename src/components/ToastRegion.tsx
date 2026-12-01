import { useEffect, useRef } from 'react';
import type { ToastItem, ToastTone } from '../hooks/useToasts';

interface ToastRegionProps {
  toasts: ToastItem[];
  liveMessage: string;
  onDismiss: (id: string) => void;
  onPause: (id: string) => void;
  onResume: (id: string) => void;
}

const TONE_STYLES: Record<ToastTone, { container: string; icon: string }> = {
  success: {
    container: 'border-emerald-200 bg-white text-slate-900',
    icon: 'bg-emerald-50 text-emerald-600',
  },
  info: {
    container: 'border-slate-200 bg-white text-slate-900',
    icon: 'bg-slate-100 text-slate-700',
  },
  error: {
    container: 'border-red-200 bg-white text-slate-900',
    icon: 'bg-red-50 text-red-600',
  },
};

function ToastIcon({ tone }: { tone: ToastTone }) {
  if (tone === 'success') {
    return (
      <svg className="size-4" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
        <path
          fillRule="evenodd"
          d="M10 18a8 8 0 1 0 0-16 8 8 0 0 0 0 16Zm3.857-9.809a.75.75 0 0 0-1.214-.882l-3.483 4.79-1.88-1.88a.75.75 0 1 0-1.06 1.061l2.5 2.5a.75.75 0 0 0 1.137-.089l4-5.5Z"
          clipRule="evenodd"
        />
      </svg>
    );
  }
  if (tone === 'error') {
    return (
      <svg className="size-4" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
        <path
          fillRule="evenodd"
          d="M10 18a8 8 0 1 0 0-16 8 8 0 0 0 0 16ZM8.28 7.22a.75.75 0 0 0-1.06 1.06L8.94 10l-1.72 1.72a.75.75 0 1 0 1.06 1.06L10 11.06l1.72 1.72a.75.75 0 1 0 1.06-1.06L11.06 10l1.72-1.72a.75.75 0 0 0-1.06-1.06L10 8.94 8.28 7.22Z"
          clipRule="evenodd"
        />
      </svg>
    );
  }
  return (
    <svg className="size-4" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
      <path
        fillRule="evenodd"
        d="M18 10a8 8 0 1 1-16 0 8 8 0 0 1 16 0Zm-7-4a1 1 0 1 1-2 0 1 1 0 0 1 2 0ZM9 9a.75.75 0 0 0 0 1.5h.253a.25.25 0 0 1 .244.304l-.459 2.066A1.75 1.75 0 0 0 10.747 15H11a.75.75 0 0 0 0-1.5h-.253a.25.25 0 0 1-.244-.304l.459-2.066A1.75 1.75 0 0 0 9.253 9H9Z"
        clipRule="evenodd"
      />
    </svg>
  );
}

export function ToastRegion({
  toasts,
  liveMessage,
  onDismiss,
  onPause,
  onResume,
}: ToastRegionProps) {
  const stackRef = useRef<HTMLDivElement | null>(null);
  const supportsPopover =
    typeof HTMLElement !== 'undefined' && Object.hasOwn(HTMLElement.prototype, 'popover');

  useEffect(() => {
    const stack = stackRef.current;
    if (!stack || !supportsPopover) return;

    try {
      if (toasts.length > 0 && !stack.matches(':popover-open')) {
        stack.showPopover();
      } else if (toasts.length === 0 && stack.matches(':popover-open')) {
        stack.hidePopover();
      }
    } catch {
      // Ignore if popover API throws in restricted environments; CSS fallback handles visibility.
    }
  }, [toasts.length, supportsPopover]);

  return (
    <div role="region" aria-label="Notifications">
      <div aria-live="polite" className="sr-only">
        {liveMessage}
      </div>

      <div
        ref={stackRef}
        {...(supportsPopover ? { popover: 'manual' as const } : {})}
        className={`ToastStack ${!supportsPopover && toasts.length > 0 ? 'ToastStack--open' : ''}`}
      >
        {toasts.map((toast) => {
          const styles = TONE_STYLES[toast.tone];
          return (
            <div
              key={toast.id}
              onMouseEnter={() => onPause(toast.id)}
              onMouseLeave={() => onResume(toast.id)}
              onFocusCapture={() => onPause(toast.id)}
              onBlurCapture={() => onResume(toast.id)}
              className={`flex items-start gap-3 rounded-2xl border p-3.5 shadow-lg shadow-slate-900/10 ${styles.container}`}
            >
              <span
                className={`flex size-7 shrink-0 items-center justify-center rounded-lg ${styles.icon}`}
              >
                <ToastIcon tone={toast.tone} />
              </span>

              <p className="min-w-0 flex-1 pt-0.5 text-sm leading-5 font-medium text-slate-800">
                {toast.message}
              </p>

              <button
                type="button"
                onClick={() => onDismiss(toast.id)}
                aria-label="Dismiss notification"
                className="inline-flex size-7 shrink-0 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900"
              >
                <svg className="size-4" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
                  <path d="M6.28 5.22a.75.75 0 0 0-1.06 1.06L8.94 10l-3.72 3.72a.75.75 0 1 0 1.06 1.06L10 11.06l3.72 3.72a.75.75 0 1 0 1.06-1.06L11.06 10l3.72-3.72a.75.75 0 0 0-1.06-1.06L10 8.94 6.28 5.22Z" />
                </svg>
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );
}
