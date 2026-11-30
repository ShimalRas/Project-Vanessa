import { useEffect, useState } from 'react';
import { DesktopCompanionAvatar } from './DesktopCompanionAvatar';
import {
  dragCompanion,
  hideCompanion,
  nativeCompanionAvailable,
  openMainWindow,
  trackCompanionPosition,
} from './native';

export function CompanionWindow() {
  const [error, setError] = useState('');
  const [visible, setVisible] = useState(document.visibilityState !== 'hidden');
  const native = nativeCompanionAvailable();
  function perform(action: () => Promise<unknown>) {
    setError('');
    void action().catch((cause) =>
      setError(cause instanceof Error ? cause.message : 'Native action failed.'),
    );
  }
  useEffect(() => {
    const changed = () => setVisible(document.visibilityState !== 'hidden');
    document.addEventListener('visibilitychange', changed);
    return () => document.removeEventListener('visibilitychange', changed);
  }, []);
  useEffect(() => {
    if (!native || !visible) return;
    let disposed = false;
    let stop = () => {};
    void trackCompanionPosition(setError)
      .then((cleanup) => {
        if (disposed) cleanup();
        else stop = cleanup;
      })
      .catch(() => {
        if (!disposed) setError('Native position tracking is unavailable.');
      });
    return () => {
      disposed = true;
      stop();
    };
  }, [native, visible]);
  return (
    <main className="desktop-companion" aria-label="Vanessa desktop companion">
      <button
        className="desktop-dismiss"
        aria-label="Hide companion"
        disabled={!native}
        onClick={() => perform(hideCompanion)}
      >
        ×
      </button>
      <button
        className="desktop-drag"
        aria-label="Drag Vanessa"
        disabled={!native}
        onPointerDown={(event) => {
          if (event.button === 0) perform(dragCompanion);
        }}
      >
        <DesktopCompanionAvatar />
      </button>
      <div className="desktop-actions">
        <button disabled={!native} onClick={() => perform(openMainWindow)}>
          Open Vanessa
        </button>
        <button disabled={!native} onClick={() => perform(hideCompanion)}>
          Hide
        </button>
      </div>
      {!native && (
        <p className="desktop-status">
          Native checkpoint preview. Launch Tauri to test the desktop window.
        </p>
      )}
      {error && (
        <p className="desktop-status" role="alert">
          {error}
        </p>
      )}
    </main>
  );
}
