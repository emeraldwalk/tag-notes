import { createSignal, onCleanup, Show } from 'solid-js';
import { useRegisterSW } from 'virtual:pwa-register/solid';
import styles from './UpdateBanner.module.css';

/** How often an open app asks the server for a new version, besides each time it comes back to the foreground. */
const CHECK_EVERY_MS = 30 * 60_000;
/** After asking the new version to take over, reload anyway if the switch hasn't been seen by then. */
const RELOAD_FALLBACK_MS = 3000;

/**
 * Activates the waiting service worker and reloads once it controls the page. Done here rather than with
 * `updateServiceWorker` from `virtual:pwa-register`, which on iOS did nothing when tapped: it only messages
 * `registration.waiting` if that is already set, and only reloads on its own `controlling` event. Every path here
 * ends in a reload (if nothing is waiting, the reload picks up whatever is active).
 */
async function activateUpdate(): Promise<void> {
  let reloaded = false;
  const reload = () => {
    if (reloaded) return;
    reloaded = true;
    window.location.reload();
  };
  const registration = await navigator.serviceWorker?.getRegistration().catch(() => undefined);
  const waiting = registration?.waiting ?? (registration?.installing?.state === 'installed' ? registration.installing : null);
  if (!waiting) {
    reload();
    return;
  }
  navigator.serviceWorker.addEventListener('controllerchange', reload, { once: true });
  setTimeout(reload, RELOAD_FALLBACK_MS);
  waiting.postMessage({ type: 'SKIP_WAITING' });
}

/**
 * Registers the service worker and shows "Update" above the tab bar once a new version is downloaded and waiting.
 * Tapping it activates the new version and reloads. The app never reloads by itself (it might be mid-entry).
 */
function UpdateBanner() {
  let registration: ServiceWorkerRegistration | undefined;
  const check = () => {
    if (registration && navigator.onLine && !registration.installing) void registration.update().catch(() => {});
  };
  const onVisible = () => {
    if (document.visibilityState === 'visible') check();
  };

  const [updating, setUpdating] = createSignal(false);
  const {
    needRefresh: [needRefresh],
  } = useRegisterSW({
    onRegisteredSW(_url, r) {
      registration = r;
    },
  });

  const timer = setInterval(check, CHECK_EVERY_MS);
  document.addEventListener('visibilitychange', onVisible);
  onCleanup(() => {
    clearInterval(timer);
    document.removeEventListener('visibilitychange', onVisible);
  });

  return (
    <Show when={needRefresh()}>
      <div class={styles.banner} role="status">
        <span>A new version of Tracker is ready.</span>
        <button
          type="button"
          class={styles.action}
          disabled={updating()}
          onClick={() => {
            setUpdating(true);
            void activateUpdate();
          }}
        >
          {updating() ? 'Updating…' : 'Update'}
        </button>
      </div>
    </Show>
  );
}

export default UpdateBanner;
