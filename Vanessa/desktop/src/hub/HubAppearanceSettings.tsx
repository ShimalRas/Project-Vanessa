import { useState } from 'react';
import { defaultAppearance, saveAppearance, useAppearance } from '../appearance';
import type { Appearance } from '../appearance';
import { NeuralCore } from './NeuralCore';
export function HubAppearanceSettings() {
  const value = useAppearance();
  const [error, setError] = useState('');
  function change(patch: Partial<Appearance>) {
    try {
      saveAppearance({ ...value, ...patch });
      setError('');
    } catch {
      setError('Preferences apply in this window; browser storage is unavailable.');
    }
  }
  return (
    <section className="panel" aria-label="Hub appearance settings">
      <div className="panel-heading">
        <h2>Holographic appearance</h2>
        <span className="badge">LOCAL PREFERENCES</span>
      </div>
      <div className="hub-core-preview">
        <NeuralCore decorative size="small" />
      </div>
      <div className="button-row">
        <button
          className="secondary"
          aria-pressed={value.theme === 'lavender'}
          onClick={() => change({ theme: 'lavender' })}
        >
          Soft lavender
        </button>
        <button
          className="secondary"
          aria-pressed={value.theme === 'rose'}
          onClick={() => change({ theme: 'rose' })}
        >
          Quiet rose
        </button>
      </div>
      <label className="select-row">
        Rendering quality
        <select
          value={value.quality}
          onChange={(e) => change({ quality: e.target.value as Appearance['quality'] })}
        >
          <option value="high">High</option>
          <option value="balanced">Balanced</option>
          <option value="low">Low-resource mode</option>
        </select>
      </label>
      <label className="select-row">
        Particle density
        <select
          value={value.particleDensity}
          disabled={!value.particles || value.quality === 'low'}
          onChange={(e) =>
            change({ particleDensity: e.target.value as Appearance['particleDensity'] })
          }
        >
          <option value="low">Low</option>
          <option value="balanced">Balanced</option>
          <option value="high">High</option>
        </select>
      </label>
      <label className="select-row">
        Animation intensity
        <select
          value={value.animationIntensity}
          onChange={(e) =>
            change({ animationIntensity: e.target.value as Appearance['animationIntensity'] })
          }
        >
          <option value="subtle">Subtle</option>
          <option value="normal">Normal</option>
          <option value="high">High</option>
        </select>
      </label>
      <label className="preference-control">
        <span>
          <strong>Holographic intensity</strong>
          <small>{Math.round(value.holographicIntensity * 100)}%</small>
        </span>
        <input
          aria-label="Holographic intensity"
          type="range"
          min={30}
          max={120}
          step={5}
          value={Math.round(value.holographicIntensity * 100)}
          onChange={(e) => change({ holographicIntensity: Number(e.target.value) / 100 })}
        />
      </label>
      <label className="toggle-row">
        <span>Show Vanessa’s hologram</span>
        <input
          aria-label="Show Vanessa's hologram"
          type="checkbox"
          checked={value.avatarVisible}
          onChange={(e) => change({ avatarVisible: e.target.checked })}
        />
      </label>
      <label className="toggle-row">
        <span>Reduced motion</span>
        <input
          aria-label="Reduced motion"
          type="checkbox"
          checked={value.reducedMotion}
          onChange={(e) => change({ reducedMotion: e.target.checked })}
        />
      </label>
      <label className="toggle-row">
        <span>HUD scanning effects</span>
        <input
          aria-label="HUD scanning effects"
          type="checkbox"
          checked={value.hudEffects}
          onChange={(e) => change({ hudEffects: e.target.checked })}
        />
      </label>
      <label className="toggle-row">
        <span>
          Holographic particles<small>Particle count follows rendering quality.</small>
        </span>
        <input
          aria-label="Holographic particles"
          type="checkbox"
          checked={value.particles}
          disabled={value.quality === 'low'}
          onChange={(e) => change({ particles: e.target.checked })}
        />
      </label>
      <label className="toggle-row">
        <span>
          <strong>Performance diagnostics</strong>
          <small>Show WebGL status, FPS, and approximate frame time.</small>
        </span>
        <input
          aria-label="Performance diagnostics"
          type="checkbox"
          checked={value.performanceDiagnostics}
          onChange={(e) => change({ performanceDiagnostics: e.target.checked })}
        />
      </label>
      <label className="select-row">
        Telemetry refresh interval
        <select
          value={value.telemetryInterval}
          onChange={(e) =>
            change({ telemetryInterval: Number(e.target.value) as Appearance['telemetryInterval'] })
          }
        >
          {[5, 10, 30, 60].map((n) => (
            <option value={n} key={n}>
              {n} seconds
            </option>
          ))}
        </select>
      </label>
      <label className="select-row">
        Conversation text size
        <select
          aria-label="Conversation text size"
          value={value.textSize}
          onChange={(e) => change({ textSize: e.target.value as Appearance['textSize'] })}
        >
          <option value="comfortable">Comfortable</option>
          <option value="large">Larger</option>
        </select>
      </label>
      <button
        className="text-button"
        onClick={() => {
          try {
            saveAppearance(defaultAppearance);
          } catch {
            setError('Defaults apply for this window; storage unavailable.');
          }
        }}
      >
        Reset Hub preferences
      </button>
      {error && (
        <p role="alert" className="error-banner">
          {error}
        </p>
      )}
      <p className="field-help">
        Rendering stays local. Low-resource mode reduces frame rate and particles and uses at least
        30-second telemetry polling. System reduced-motion settings are always respected. Visual
        activity never invokes the model.
      </p>
    </section>
  );
}
