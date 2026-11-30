import { useState } from 'react';
import { Palette } from 'lucide-react';
import { defaultAppearance, saveAppearance, useAppearance } from '../appearance';
import type { Appearance } from '../appearance';
import {
  expressionStates,
  themePresets,
  visualConfigWarnings,
  visualProfile,
} from '../visualIdentity';
import type { AvatarExpression, ThemeName } from '../visualIdentity';
import { Avatar } from './Avatar';

export function VisualSettings() {
  const appearance = useAppearance();
  const [expression, setExpression] = useState<AvatarExpression>('idle');
  const [error, setError] = useState('');
  function change(value: Appearance) {
    setError('');
    try {
      saveAppearance(value);
    } catch {
      setError('Appearance changed for this window; browser storage is unavailable.');
    }
  }
  return (
    <section className="panel visual-settings" aria-label="Visual identity settings">
      <div className="panel-heading">
        <Palette size={17} />
        <h2>Her presence, your atmosphere</h2>
      </div>
      <div className="visual-preview" aria-label="Visual profile preview">
        <Avatar size="portrait" state={expression} preview />
        <div>
          <span className="eyebrow">A FAMILIAR PRESENCE</span>
          <h3>{visualProfile.name}</h3>
          <p>
            {visualProfile.hair_color} hair. {visualProfile.eye_color} eyes. A little warmth, a
            quiet confidence.
          </p>
          <span className="badge">Original vector foundation</span>
        </div>
      </div>
      <label className="select-row">
        Expression preview
        <select
          value={expression}
          onChange={(event) => setExpression(event.target.value as AvatarExpression)}
        >
          {expressionStates.map((state) => (
            <option key={state} value={state}>
              {visualProfile.expression_variants[state].label}
            </option>
          ))}
        </select>
      </label>
      <p className="field-help">
        Preview is always visible here. Some expressions share artwork. Speaking-ready and
        listening-ready are visual poses; voice and microphone input are not enabled.
      </p>
      <label className="toggle-row">
        <span>
          <strong>Show {visualProfile.name}’s avatar</strong>
          <small>Portraits in your conversations, profile, and welcome screen.</small>
        </span>
        <input
          type="checkbox"
          checked={appearance.avatarVisible}
          onChange={(event) => change({ ...appearance, avatarVisible: event.target.checked })}
        />
      </label>
      <label className="select-row">
        Avatar size
        <select
          aria-label="Avatar size"
          value={appearance.avatarSize}
          onChange={(event) =>
            change({ ...appearance, avatarSize: event.target.value as Appearance['avatarSize'] })
          }
        >
          <option value="small">Small</option>
          <option value="medium">Medium</option>
          <option value="large">Large</option>
        </select>
      </label>
      <p className="field-help">
        Scales welcome and portrait views. Message avatars stay compact for readability.
      </p>
      <label className="toggle-row">
        <span>
          <strong>Show companion side panel</strong>
          <small>A portrait and a quiet note beside your conversation on wider screens.</small>
        </span>
        <input
          type="checkbox"
          checked={appearance.companionPanelVisible}
          onChange={(event) =>
            change({ ...appearance, companionPanelVisible: event.target.checked })
          }
        />
      </label>
      <div className="theme-options" aria-label="Theme preview">
        {(Object.keys(themePresets) as ThemeName[]).map((name) => (
          <button
            key={name}
            aria-pressed={appearance.theme === name}
            className={appearance.theme === name ? 'active' : ''}
            onClick={() => change({ ...appearance, theme: name })}
          >
            <span className={`theme-swatch ${name}`} />
            {themePresets[name].label}
          </button>
        ))}
      </div>
      <div
        className="identity-palette"
        aria-label={`${themePresets[appearance.theme].label} palette`}
      >
        {['silver', 'lavender', 'violet', 'deep-rose', 'crimson'].map((color) => (
          <span key={color} className={`identity-swatch identity-${color}`} title={color} />
        ))}
        <span>Silver, violet & a touch of crimson.</span>
      </div>
      <label className="select-row">
        Conversation text
        <select
          aria-label="Conversation text size"
          value={appearance.textSize}
          onChange={(event) =>
            change({ ...appearance, textSize: event.target.value as Appearance['textSize'] })
          }
        >
          <option value="comfortable">Comfortable</option>
          <option value="large">Larger</option>
        </select>
      </label>
      <button className="text-button" onClick={() => change(defaultAppearance)}>
        Reset visual preferences
      </button>
      {error && (
        <p className="error-banner" role="alert">
          {error}
        </p>
      )}
      {[...new Set(visualConfigWarnings)].map((warning) => (
        <p className="notice-banner" role="status" key={warning}>
          {warning}
        </p>
      ))}
      <p className="field-help">
        Theme, text size, avatar visibility/size, and side panel visibility are saved in this
        webview only. Your token, conversations, and memories are not stored here.
      </p>
    </section>
  );
}
