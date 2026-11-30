import { useEffect, useState } from 'react';
import { Heart, Save, Settings2, ShieldCheck, SlidersHorizontal } from 'lucide-react';
import { Api } from '../api';
import { HubAppearanceSettings } from '../hub/HubAppearanceSettings';

import type {
  ConversationPreferences,
  ModelStatus,
  Personality,
  Preferences,
  Workspace,
} from '../types';

const controls: { key: Exclude<keyof Personality, 'affection'>; label: string; note: string }[] = [
  {
    key: 'affection_level',
    label: 'Affection',
    note: 'A little warmth or a close, familiar voice.',
  },
  {
    key: 'nurturing_intensity',
    label: 'Nurturing',
    note: 'Gentle reassurance and practical care.',
  },
  { key: 'playfulness', label: 'Playfulness', note: 'Fond teasing, lightness, and imagination.' },
  {
    key: 'assertiveness',
    label: 'Confidence & assertiveness',
    note: 'Clear guidance, with your choices respected.',
  },
  {
    key: 'romantic_expressiveness',
    label: 'Romantic expression',
    note: 'Affectionate fictional characterization, when welcomed.',
  },
  {
    key: 'technical_formality',
    label: 'Professional formality',
    note: 'How structured and formal technical responses feel.',
  },
];

export function Settings({
  api,
  model,
  active,
  onIntelligence,
}: {
  api: Api;
  model: ModelStatus | null;
  active: boolean;
  onIntelligence?: () => void;
}) {
  const [preferences, setPreferences] = useState<Preferences | null>(null);
  const [personality, setPersonality] = useState<Personality | null>(null);
  const [conversation, setConversation] = useState<ConversationPreferences | null>(null);
  const [roots, setRoots] = useState<Workspace[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  useEffect(() => {
    const controller = new AbortController();
    void Promise.all([
      api.get<Preferences>('/preferences', controller.signal),
      api.get<Workspace[]>('/workspaces', controller.signal),
    ])
      .then(([value, workspaces]) => {
        setPreferences(value);
        setPersonality(value.personality);
        setConversation(value.conversation);
        setRoots(workspaces);
      })
      .catch((cause) => {
        if (!controller.signal.aborted)
          setError(cause instanceof Error ? cause.message : 'Preferences unavailable.');
      });
    return () => controller.abort();
  }, [api]);
  async function save(section: 'personality' | 'conversation') {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const value = await api.send<Preferences>(
        `/preferences/${section}`,
        'PUT',
        section === 'personality' ? personality : conversation,
      );
      setPreferences(value);
      setPersonality(value.personality);
      setConversation(value.conversation);
      setNotice('Saved locally. Your next conversation turn uses these preferences.');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Unable to save preferences.');
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="settings-page">
      <div className="page-intro">
        <span className="eyebrow">FAMILIAR, IN YOUR OWN WAY</span>
        <h1>A little more like you.</h1>
        <p>Shape Vanessa’s voice and your shared space. Clear controls, thoughtful defaults.</p>
      </div>
      {error && (
        <p className="error-banner" role="alert">
          {error}
        </p>
      )}
      {notice && (
        <p className="success-banner" role="status">
          {notice}
        </p>
      )}
      {active && (
        <p className="notice-banner">
          Backend settings are locked while a request is active. Finish or cancel it first.
        </p>
      )}
      <div className="settings-grid">
        <section className="panel personality-panel">
          <div className="panel-heading">
            <Heart size={17} />
            <h2>Her familiar voice</h2>
            <span className="badge success">FUNCTIONAL</span>
          </div>
          <p>
            One Vanessa, across gentle catch-ups and focused work. Preferences guide the local
            model; they do not grant tool permissions.
          </p>
          {personality ? (
            <>
              <label className="toggle-row">
                <span>
                  <strong>Affectionate companionship</strong>
                  <small>Enable affectionate language and welcomed romantic framing.</small>
                </span>
                <input
                  aria-label="Affectionate companionship"
                  type="checkbox"
                  checked={personality.affection}
                  onChange={(event) =>
                    setPersonality({ ...personality, affection: event.target.checked })
                  }
                />
              </label>
              <div className="preference-sliders">
                {controls.map((control) => (
                  <label className="preference-control" key={control.key}>
                    <div>
                      <strong>{control.label}</strong>
                      <span>
                        {
                          (control.key === 'technical_formality'
                            ? ['Casual', 'Clear & practical', 'Structured', 'Formal']
                            : control.key === 'assertiveness'
                              ? ['Gentle', 'Suggestive', 'Confident', 'Decisive']
                              : ['Off', 'Subtle', 'Warm', 'Expressive'])[personality[control.key]]
                        }
                      </span>
                    </div>
                    <p>{control.note}</p>
                    <input
                      type="range"
                      aria-label={control.label}
                      min={0}
                      max={3}
                      step={1}
                      value={personality[control.key]}
                      onChange={(event) =>
                        setPersonality({
                          ...personality,
                          [control.key]: Number(event.target.value),
                        })
                      }
                    />
                  </label>
                ))}
              </div>
              <button
                className="primary"
                disabled={busy || active}
                onClick={() => void save('personality')}
              >
                <Save size={14} /> Save personality
              </button>
              <p className="field-help">
                Original identity/persona files stay intact. Supported preference overrides also
                apply after backend or CLI restart.
              </p>
            </>
          ) : (
            <p role="status">Loading preferences…</p>
          )}
        </section>
        <div className="settings-stack">
          <section className="panel">
            <div className="panel-heading">
              <ShieldCheck size={17} />
              <h2>Close to home</h2>
              <span className="badge success">LOCAL ONLY</span>
            </div>
            <dl className="setting-facts">
              <dt>Provider</dt>
              <dd>Ollama</dd>
              <dt>Model</dt>
              <dd>
                <code>{model?.model ?? 'qwen3:4b-instruct'}</code>
              </dd>
              <dt>Connection</dt>
              <dd>
                <span className={`status-dot ${model?.available ? '' : 'offline'}`} />{' '}
                {model?.available ? 'Available locally' : 'Offline / unavailable'}
              </dd>
              <dt>Cloud inference</dt>
              <dd>Disabled</dd>
              <dt>Paid API fallback</dt>
              <dd>Disabled</dd>
            </dl>
            <p className="field-help">
              Provider information is read-only. This release does not support cloud enablement or
              automatic model downloads.
            </p>
          </section>
          <HubAppearanceSettings />
          <section className="panel">
            <h2>Intelligence & application</h2>
            {onIntelligence && (
              <button className="secondary" onClick={onIntelligence}>
                Open Intelligence Center
              </button>
            )}
            <p>Install VANESSA HUB using Microsoft Edge’s Apps menu. Start local services first:</p>
            <code>powershell -NoProfile -File .\scripts\start-hub.ps1</code>
            <p className="field-help">
              The installed frontend does not start Python or Ollama. No service worker caches
              conversations, memories, or credentials.
            </p>
            <button
              className="secondary"
              disabled={busy}
              onClick={() => {
                setBusy(true);
                setError('');
                void api
                  .send<{ path: string }>('/hub/backup', 'POST')
                  .then((result) =>
                    setNotice(`Consistent SQLite backup created locally: ${result.path}`),
                  )
                  .catch((cause) =>
                    setError(cause instanceof Error ? cause.message : 'Backup failed.'),
                  )
                  .finally(() => setBusy(false));
              }}
            >
              Create local database backup
            </button>
          </section>
          <section className="panel">
            <div className="panel-heading">
              <SlidersHorizontal size={17} />
              <h2>Conversations & tools</h2>
            </div>
            {conversation && (
              <>
                <label className="select-row">
                  Recent turns in context
                  <input
                    aria-label="Recent turns in context"
                    type="number"
                    min={0}
                    max={100}
                    value={conversation.history_turns}
                    onChange={(event) =>
                      setConversation({
                        ...conversation,
                        history_turns: Number(event.target.value),
                      })
                    }
                  />
                </label>
                <label className="select-row">
                  Model temperature
                  <input
                    aria-label="Model temperature"
                    type="number"
                    min={0}
                    max={2}
                    step={0.1}
                    value={conversation.temperature}
                    onChange={(event) =>
                      setConversation({ ...conversation, temperature: Number(event.target.value) })
                    }
                  />
                </label>
                <label className="toggle-row">
                  <span>
                    <strong>Scoped local tools</strong>
                    <small>Approved roots and per-action confirmation still apply.</small>
                  </span>
                  <input
                    aria-label="Scoped local tools"
                    type="checkbox"
                    checked={conversation.tools_enabled}
                    onChange={(event) =>
                      setConversation({ ...conversation, tools_enabled: event.target.checked })
                    }
                  />
                </label>
                <button
                  className="secondary"
                  disabled={busy || active || !Number.isFinite(conversation.temperature)}
                  onClick={() => void save('conversation')}
                >
                  <Settings2 size={14} /> Save conversation settings
                </button>
              </>
            )}
          </section>
        </div>
      </div>
      <section className="panel privacy-panel">
        <div className="panel-heading">
          <ShieldCheck size={17} />
          <h2>Your data, your boundaries.</h2>
        </div>
        <div className="privacy-columns">
          <div>
            <h3>Local storage</h3>
            <p>
              Conversations, memories, and sanitized audits stay in your existing SQLite database.
              No external telemetry, paid inference, or remote fonts are used. Local system
              monitoring stays on this device.
            </p>
            <p>
              {String(preferences?.privacy.sync_notice ?? '')} A synced folder can be copied by
              Windows independently of Vanessa.
            </p>
          </div>
          <div>
            <h3>
              Approved workspaces <span className="badge">READ ONLY HERE</span>
            </h3>
            {roots.length ? (
              roots.map((root) => (
                <p key={root.id}>
                  <strong>{root.id}</strong>
                  <br />
                  <code>{root.path}</code>
                </p>
              ))
            ) : (
              <p>No workspace roots configured.</p>
            )}
            <p>
              To change roots or application allowlists, edit config/settings.yaml and restart the
              backend. This interface cannot expand access.
            </p>
          </div>
          <div>
            <h3>Looking ahead</h3>
            <p>
              The neural interface reflects real application events. Character animation is retired.
              Voice, microphone access, scheduled reminders, and unrestricted automation are
              unavailable.
            </p>
            <p>
              Vanessa’s affectionate characterization does not imply human feelings or independent
              background activity.
            </p>
          </div>
        </div>
      </section>
    </section>
  );
}
