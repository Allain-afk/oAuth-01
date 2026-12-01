import { useCallback, useEffect, useRef, type ReactNode } from 'react';

interface MobileDrawerProps {
  id: string;
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
  children: ReactNode;
}

export function MobileDrawer({ id, isOpen, onOpenChange, children }: MobileDrawerProps) {
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const scrollerRef = useRef<HTMLDivElement | null>(null);
  const sheetRef = useRef<HTMLElement | null>(null);

  const onOpenChangeRef = useRef(onOpenChange);
  onOpenChangeRef.current = onOpenChange;

  const closeDrawer = useCallback((): void => {
    const dialog = dialogRef.current;
    const scroller = scrollerRef.current;
    if (!dialog || !dialog.open || !scroller) return;

    // Scroll back to the closed spacer so the slide-out animation completes
    // before IntersectionObserver calls dialog.close().
    scroller.scrollTo({ left: scroller.offsetWidth, behavior: 'auto' });
  }, []);

  // Wire up IntersectionObserver + backdrop fallback + desktop resize close.
  useEffect(() => {
    const dialog = dialogRef.current;
    const scroller = scrollerRef.current;
    const sheet = sheetRef.current;
    if (!dialog || !scroller || !sheet) return;

    const visibleThreshold = 1 / Math.max(1, window.innerWidth);

    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries.at(-1);
        if (!entry) return;

        if (entry.intersectionRatio < visibleThreshold && dialog.open) {
          dialog.close();
          onOpenChangeRef.current(false);
        } else if (entry.intersectionRatio >= 0.99 && dialog.open) {
          onOpenChangeRef.current(true);
        }
      },
      { root: dialog, threshold: [visibleThreshold, 1] },
    );

    observer.observe(sheet);

    const supportsScrollTimeline =
      typeof CSS !== 'undefined' && CSS.supports('animation-timeline: scroll()');

    const handleScroll = (): void => {
      if (supportsScrollTimeline || sheet.offsetWidth === 0) return;
      const ratio = Math.max(0, Math.min(1, 1 - scroller.scrollLeft / sheet.offsetWidth));
      dialog.style.setProperty('--drawer-backdrop', String(ratio));
    };

    if (!supportsScrollTimeline) {
      scroller.addEventListener('scroll', handleScroll, { passive: true });
    }

    const desktopMq = window.matchMedia('(min-width: 1024px)');
    const handleViewportChange = (event: MediaQueryListEvent): void => {
      if (event.matches && dialog.open) {
        dialog.close();
        onOpenChangeRef.current(false);
      }
    };
    desktopMq.addEventListener('change', handleViewportChange);

    return () => {
      observer.disconnect();
      if (!supportsScrollTimeline) {
        scroller.removeEventListener('scroll', handleScroll);
      }
      desktopMq.removeEventListener('change', handleViewportChange);
    };
  }, []);

  // Sync controlled `isOpen` prop with showModal() / smooth scroll close.
  useEffect(() => {
    const dialog = dialogRef.current;
    const scroller = scrollerRef.current;
    if (!dialog || !scroller) return;

    let cancelled = false;

    if (isOpen && !dialog.open) {
      void (async () => {
        dialog.showModal();

        const supportsInitialTarget =
          typeof CSS !== 'undefined' && CSS.supports('scroll-initial-target', 'nearest');

        if (!supportsInitialTarget) {
          scroller.scrollTo({ left: scroller.offsetWidth, behavior: 'instant' });
          await new Promise<void>((resolve) =>
            requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
          );
        }

        if (!cancelled && dialog.open) {
          scroller.scrollTo({ left: 0, behavior: 'auto' });
        }
      })();
    } else if (!isOpen && dialog.open) {
      closeDrawer();
    }

    return () => {
      cancelled = true;
    };
  }, [isOpen, closeDrawer]);

  return (
    <dialog
      ref={dialogRef}
      id={id}
      aria-label="Navigation drawer"
      className="Drawer"
      onClick={(event) => {
        const sheet = sheetRef.current;
        if (sheet && event.target instanceof Node && !sheet.contains(event.target)) {
          closeDrawer();
        }
      }}
      onCancel={(event) => {
        if (event.cancelable) {
          event.preventDefault();
          closeDrawer();
        }
      }}
    >
      <div ref={scrollerRef} className="Drawer-scroller">
        <aside ref={sheetRef} className="Drawer-sheet">
          {children}
        </aside>
      </div>
    </dialog>
  );
}
