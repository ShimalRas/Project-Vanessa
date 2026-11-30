import { useState } from 'react';
import { saveAppearance, useAppearance } from '../appearance';
import { CharacterAvatar } from './CharacterAvatar';
import { useAnimation } from './useAnimation';
import { defaultCompanionPreferences } from './preferences';
import type { CompanionPreferences } from './preferences';
import { useBrowserCompanion, CompanionLauncher } from './BrowserCompanion';
export function BrowserCompanionSettings() {
  const appearance = useAppearance();
  const value = appearance.companion;
  const windowState = useBrowserCompanion();
  const [error, setError] = useState('');
  const { animation, controller } = useAnimation(value);
  function update(patch: Partial<CompanionPreferences>) {
    setError('');
    try {
      saveAppearance({ ...appearance, companion: { ...value, ...patch } });
    } catch {
      setError('Companion preferences apply for this window; browser storage is unavailable.');
    }
  }
  return (
    <section className="panel bc-settings" aria-label="Desktop companion settings">
      <div className="panel-heading">
        <h2>Desktop companion</h2>
        <span className="badge">BROWSER</span>
      </div>
      <p>One familiar Vanessa, in a browser-controlled floating window or inside this page.</p>
      <div className="bc-settings-preview">
        <CharacterAvatar
          animation={animation}
          size={value.size}
          intensity={value.intensity}
          onReact={() => {
            if (value.clickReactions) controller?.request('happy', 'interaction');
          }}
        />
      </div>
      <label className="toggle-row">
        <span>
          <strong>Enable floating companion</strong>
          <small>Opening always requires your click.</small>
        </span>
        <input
          aria-label="Enable floating companion"
          type="checkbox"
          checked={value.enabled}
          onChange={(e) => update({ enabled: e.target.checked })}
        />
      </label>
      <label className="select-row">
        Companion window
        <select
          value={value.windowMode}
          onChange={(e) =>
            update({ windowMode: e.target.value as CompanionPreferences['windowMode'] })
          }
        >
          <option value="pip">Browser Picture-in-Picture</option>
          <option value="in-page">In-page companion</option>
        </select>
      </label>
      <p className="field-help">
        {windowState.supported
          ? 'Document Picture-in-Picture is supported in this browser.'
          : 'Picture-in-Picture is unavailable here; the in-page companion remains available.'}{' '}
        The browser controls placement and sizing. Keep the originating tab open.
      </p>
      <label className="select-row">
        Companion appearance
        <select value="chibi" disabled>
          <option value="chibi">Canonical chibi · original SVG</option>
        </select>
      </label>
      <p className="field-help">
        Portrait/full-body animation, blinking, facial changes, eye tracking, and arm waving are
        unavailable in the current artwork. Reactions move the same complete illustration.
      </p>
      <label className="select-row">
        Companion avatar size
        <select
          value={value.size}
          onChange={(e) => update({ size: e.target.value as CompanionPreferences['size'] })}
        >
          <option value="small">Small</option>
          <option value="medium">Medium</option>
          <option value="large">Large</option>
        </select>
      </label>
      <label className="toggle-row">
        <span>Gentle idle animation</span>
        <input
          aria-label="Gentle idle animation"
          type="checkbox"
          checked={value.idleAnimation}
          onChange={(e) => update({ idleAnimation: e.target.checked })}
        />
      </label>
      <label className="select-row">
        Animation intensity
        <select
          value={value.intensity}
          onChange={(e) =>
            update({ intensity: e.target.value as CompanionPreferences['intensity'] })
          }
        >
          <option value="gentle">Gentle</option>
          <option value="normal">Normal</option>
        </select>
      </label>
      <label className="toggle-row">
        <span>Click reactions</span>
        <input
          aria-label="Click reactions"
          type="checkbox"
          checked={value.clickReactions}
          onChange={(e) => update({ clickReactions: e.target.checked })}
        />
      </label>
      <label className="select-row">
        Text bubble frequency
        <select
          value={value.bubbles}
          onChange={(e) => update({ bubbles: e.target.value as CompanionPreferences['bubbles'] })}
        >
          <option value="off">Off</option>
          <option value="quiet">Quiet · 30 second reaction cooldown</option>
          <option value="normal">Normal · 8 second reaction cooldown</option>
        </select>
      </label>
      <label className="toggle-row">
        <span>
          <strong>Reduce companion motion</strong>
          <small>System reduced-motion settings are always respected too.</small>
        </span>
        <input
          aria-label="Reduce companion motion"
          type="checkbox"
          checked={value.reducedMotion}
          onChange={(e) => update({ reducedMotion: e.target.checked })}
        />
      </label>
      <CompanionLauncher />
      <div className="button-row">
        <button
          type="button"
          className="secondary"
          disabled={!windowState.isOpen && !windowState.pending}
          onClick={windowState.close}
        >
          Close floating companion
        </button>
        <button
          type="button"
          className="text-button"
          onClick={() => update(defaultCompanionPreferences)}
        >
          Restore companion defaults
        </button>
      </div>
      {error && (
        <p role="alert" className="error-banner">
          {error}
        </p>
      )}
      <p className="field-help">
        Visual behavior never calls the model or watches your desktop. Companion preferences share
        this browser’s existing appearance storage; credentials and conversations are not stored
        there.
      </p>
    </section>
  );
}
