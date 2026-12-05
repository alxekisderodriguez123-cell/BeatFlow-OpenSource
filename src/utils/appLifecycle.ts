import { App } from '@capacitor/app';
import { Capacitor, type PluginListenerHandle } from '@capacitor/core';

export type AppLifecycleListener = (isActive: boolean) => void;

const listeners = new Set<AppLifecycleListener>();
let lastActive = typeof document !== 'undefined' ? document.visibilityState !== 'hidden' : true;
let hubAttached = false;
let hubGeneration = 0;

let domCleanup: (() => void) | null = null;
let capHandles: PluginListenerHandle[] = [];

function emitLifecycleState(nextActive: boolean): void {
  if (nextActive === lastActive) return;
  lastActive = nextActive;
  for (const listener of Array.from(listeners)) {
    try {
      listener(nextActive);
    } catch {
      // Never break sibling lifecycle observers
    }
  }
}

function detachUnderlyingListeners(): void {
  if (!hubAttached) return;
  hubAttached = false;
  hubGeneration += 1;

  if (domCleanup) {
    domCleanup();
    domCleanup = null;
  }

  const toRemove = capHandles;
  capHandles = [];
  for (const handle of toRemove) {
    try {
      void handle.remove();
    } catch {
      // Ignore cleanup errors during teardown
    }
  }
}

function attachUnderlyingListeners(): void {
  if (hubAttached || typeof window === 'undefined' || typeof document === 'undefined') {
    return;
  }
  hubAttached = true;
  const gen = ++hubGeneration;
  lastActive = document.visibilityState !== 'hidden';

  const handleVisibilityChange = () => emitLifecycleState(document.visibilityState !== 'hidden');
  const handlePageHide = () => emitLifecycleState(false);
  const handlePageShow = () => emitLifecycleState(document.visibilityState !== 'hidden');
  const handleDocPause = () => emitLifecycleState(false);
  const handleDocResume = () => emitLifecycleState(true);

  document.addEventListener('visibilitychange', handleVisibilityChange);
  window.addEventListener('pagehide', handlePageHide);
  window.addEventListener('pageshow', handlePageShow);
  document.addEventListener('pause', handleDocPause);
  document.addEventListener('resume', handleDocResume);

  domCleanup = () => {
    document.removeEventListener('visibilitychange', handleVisibilityChange);
    window.removeEventListener('pagehide', handlePageHide);
    window.removeEventListener('pageshow', handlePageShow);
    document.removeEventListener('pause', handleDocPause);
    document.removeEventListener('resume', handleDocResume);
  };

  if (Capacitor.isPluginAvailable('App')) {
    const registerNativeListener = async () => {
      try {
        const statePromise = App.getState()
          .then((state) => {
            if (hubAttached && hubGeneration === gen) {
              emitLifecycleState(Boolean(state?.isActive));
            }
          })
          .catch(() => {});

        const handles = await Promise.all([
          App.addListener('appStateChange', (state) => {
            if (hubAttached && hubGeneration === gen) {
              emitLifecycleState(Boolean(state?.isActive));
            }
          }),
          App.addListener('pause', () => {
            if (hubAttached && hubGeneration === gen) {
              emitLifecycleState(false);
            }
          }),
          App.addListener('resume', () => {
            if (hubAttached && hubGeneration === gen) {
              emitLifecycleState(true);
            }
          }),
        ]);

        void statePromise;

        if (!hubAttached || hubGeneration !== gen) {
          for (const h of handles) {
            void h.remove();
          }
          return;
        }
        capHandles.push(...handles);
      } catch {
        // Browser fallback listeners remain active
      }
    };

    void registerNativeListener();
  }
}

/**
 * Cross-platform foreground/background observer compatible with Browser and Capacitor Android (@capacitor/app).
 * Shares a single centralized set of native App plugin + DOM listeners so React remounts never duplicate handlers.
 */
export function subscribeAppLifecycle(onStateChange: AppLifecycleListener): () => void {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return () => {};
  }

  listeners.add(onStateChange);
  if (listeners.size === 1) {
    attachUnderlyingListeners();
  }

  return () => {
    listeners.delete(onStateChange);
    if (listeners.size === 0) {
      detachUnderlyingListeners();
    }
  };
}
