export type AppLifecycleListener = (isActive: boolean) => void;

interface CapacitorAppPluginLike {
  addListener?: (
    eventName: 'appStateChange',
    listenerFunc: (state: { isActive: boolean }) => void,
  ) => Promise<{ remove: () => Promise<void> }> | { remove: () => void };
}

/**
 * Cross-platform foreground/background observer compatible with Browser and Capacitor Android.
 * Deduplicates duplicate active/inactive transitions across DOM visibilitychange, pagehide/pageshow,
 * Cordova/Capacitor pause/resume document events, and Capacitor App.appStateChange.
 */
export function subscribeAppLifecycle(onStateChange: AppLifecycleListener): () => void {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return () => {};
  }

  let lastActive = document.visibilityState !== 'hidden';
  let disposed = false;

  const emit = (nextActive: boolean) => {
    if (disposed || nextActive === lastActive) return;
    lastActive = nextActive;
    onStateChange(nextActive);
  };

  const handleVisibilityChange = () => {
    emit(document.visibilityState !== 'hidden');
  };

  const handlePageHide = () => emit(false);
  const handlePageShow = () => emit(document.visibilityState !== 'hidden');
  const handleCapacitorPause = () => emit(false);
  const handleCapacitorResume = () => emit(true);

  document.addEventListener('visibilitychange', handleVisibilityChange);
  window.addEventListener('pagehide', handlePageHide);
  window.addEventListener('pageshow', handlePageShow);
  document.addEventListener('pause', handleCapacitorPause);
  document.addEventListener('resume', handleCapacitorResume);

  let capHandle: { remove: () => Promise<void> | void } | null = null;
  const winCap = (
    window as unknown as {
      Capacitor?: { Plugins?: { App?: CapacitorAppPluginLike } };
    }
  ).Capacitor;

  const appPlugin = winCap?.Plugins?.App;
  if (appPlugin?.addListener) {
    try {
      const maybePromise = appPlugin.addListener('appStateChange', (state) => {
        emit(Boolean(state?.isActive));
      });
      if (maybePromise && typeof (maybePromise as Promise<{ remove: () => Promise<void> }>).then === 'function') {
        void (maybePromise as Promise<{ remove: () => Promise<void> }>)
          .then((handle) => {
            if (disposed) {
              void handle.remove();
            } else {
              capHandle = handle;
            }
          })
          .catch(() => {});
      } else if (maybePromise && typeof (maybePromise as { remove: () => void }).remove === 'function') {
        capHandle = maybePromise as { remove: () => void };
      }
    } catch {
      // Fallback to DOM events
    }
  }

  return () => {
    disposed = true;
    document.removeEventListener('visibilitychange', handleVisibilityChange);
    window.removeEventListener('pagehide', handlePageHide);
    window.removeEventListener('pageshow', handlePageShow);
    document.removeEventListener('pause', handleCapacitorPause);
    document.removeEventListener('resume', handleCapacitorResume);
    if (capHandle) {
      try {
        void capHandle.remove();
      } catch {
        // Ignore cleanup errors
      }
      capHandle = null;
    }
  };
}
