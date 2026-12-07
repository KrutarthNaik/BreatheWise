export interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

export interface PwaState {
  canInstall: boolean;
  updateAvailable: boolean;
}

type PwaListener = (state: PwaState) => void;

let deferredPrompt: BeforeInstallPromptEvent | null = null;
let waitingWorker: ServiceWorker | null = null;
let updateAvailable = false;
let listenersInitialized = false;
let reloadApproved = false;
const listeners = new Set<PwaListener>();

function getState(): PwaState {
  return {
    canInstall: deferredPrompt !== null,
    updateAvailable,
  };
}

function notifyListeners(): void {
  const snapshot = getState();
  listeners.forEach((listener) => listener(snapshot));
}

export function subscribePwaState(listener: PwaListener): () => void {
  listeners.add(listener);
  listener(getState());
  return () => {
    listeners.delete(listener);
  };
}

export function initPwaListeners(): void {
  if (typeof window === 'undefined' || listenersInitialized) return;
  listenersInitialized = true;

  window.addEventListener('beforeinstallprompt', (event: Event) => {
    event.preventDefault();
    deferredPrompt = event as BeforeInstallPromptEvent;
    notifyListeners();
  });

  window.addEventListener('appinstalled', () => {
    deferredPrompt = null;
    notifyListeners();
  });

  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (reloadApproved) {
        reloadApproved = false;
        window.location.reload();
      }
    });
  }
}

export async function promptPwaInstall(): Promise<boolean> {
  if (!deferredPrompt) return false;
  try {
    await deferredPrompt.prompt();
    const choice = await deferredPrompt.userChoice;
    if (choice.outcome === 'accepted') {
      deferredPrompt = null;
      notifyListeners();
      return true;
    }
    return false;
  } catch (err) {
    console.warn('PWA install prompt failed:', err);
    return false;
  }
}

function markUpdateReady(worker: ServiceWorker | null): void {
  if (!worker) return;
  waitingWorker = worker;
  updateAvailable = true;
  notifyListeners();
}

export async function registerServiceWorker(options?: { force?: boolean }): Promise<ServiceWorkerRegistration | null> {
  if (typeof window === 'undefined' || !('serviceWorker' in navigator)) {
    return null;
  }
  const isProd = Boolean((import.meta as any).env?.PROD);
  if (!isProd && !options?.force) {
    return null;
  }

  try {
    const registration = await navigator.serviceWorker.register('/sw.js', {
      scope: '/',
      updateViaCache: 'none',
    });

    if (registration.waiting && navigator.serviceWorker.controller) {
      markUpdateReady(registration.waiting);
    }

    registration.addEventListener('updatefound', () => {
      const installing = registration.installing;
      if (!installing) return;
      installing.addEventListener('statechange', () => {
        if (installing.state === 'installed' && navigator.serviceWorker.controller) {
          markUpdateReady(registration.waiting || installing);
        }
      });
    });

    return registration;
  } catch (err) {
    console.warn('Service worker registration failed:', err);
    return null;
  }
}

export function applyServiceWorkerUpdate(): void {
  if (!waitingWorker) return;
  reloadApproved = true;
  waitingWorker.postMessage({ type: 'SKIP_WAITING' });
}
