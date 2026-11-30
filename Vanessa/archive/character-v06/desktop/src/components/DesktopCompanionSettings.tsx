import { useEffect, useState } from 'react';
import {
  companionIsVisible,
  hideCompanion,
  nativeCompanionAvailable,
  showCompanion,
} from '../companion/native';

export function DesktopCompanionSettings() {
  const [native] = useState(nativeCompanionAvailable);
  const [visible, setVisible] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    if (!native) return;
    let disposed = false;
    const refresh = () =>
      void companionIsVisible()
        .then((value) => {
          if (!disposed) setVisible(value);
        })
        .catch(() => {
          if (!disposed) setError('Could not read desktop companion status.');
        });
    refresh();
    window.addEventListener('focus', refresh);
    return () => {
      disposed = true;
      window.removeEventListener('focus', refresh);
    };
  }, [native]);
  async function perform(action: () => Promise<void>) {
    setBusy(true);
    setError('');
    try {
      await action();
      setVisible(await companionIsVisible());
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Native action failed.');
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="panel" aria-label="Desktop companion settings">
      <div className="panel-heading">
        <h2>Desktop companion</h2>
        <span className="badge">Native checkpoint</span>
      </div>
      <p>
        A separate, small Vanessa window. Original static placeholder; animation and mini chat await
        native verification.
      </p>
      <p>
        {native
          ? visible
            ? 'Companion is visible.'
            : 'Companion is hidden.'
          : 'Requires the native Tauri application. Browser mode cannot create a desktop window.'}
      </p>
      <div className="button-row">
        <button
          className="secondary"
          disabled={!native || busy}
          onClick={() => void perform(() => showCompanion())}
        >
          Show companion
        </button>
        <button
          className="secondary"
          disabled={!native || busy}
          onClick={() => void perform(hideCompanion)}
        >
          Hide companion
        </button>
        <button
          className="text-button"
          disabled={!native || busy}
          onClick={() => void perform(() => showCompanion(true))}
        >
          Reset desktop position
        </button>
      </div>
      {error && (
        <p className="error-banner" role="alert">
          {error}
        </p>
      )}
      <p className="field-help">
        The companion starts hidden and does not take focus when shown. Positions are saved locally.
        Close the main native window to exit the desktop shell; the separately started backend
        remains running.
      </p>
    </section>
  );
}
