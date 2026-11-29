import { onCleanup, Show } from 'solid-js';
import { useRegisterSW } from 'virtual:pwa-register/solid';
import styles from './UpdateBanner.module.css';

/** How often an open app asks the server for a new version, besides each time it comes back to the foreground. */
const CHECK_EVERY_MS = 30 * 60_000;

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

  const {
    needRefresh: [needRefresh],
    updateServiceWorker,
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
        <button type="button" class={styles.action} onClick={() => void updateServiceWorker(true)}>
          Update
        </button>
      </div>
    </Show>
  );
}

export default UpdateBanner;
