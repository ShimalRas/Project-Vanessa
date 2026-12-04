import { useState } from 'react';
import { ArrowRight, LockKeyhole, ShieldCheck } from 'lucide-react';
import type { FormEvent } from 'react';
import { Api, API_URL } from '../api';

export function Connection({ onConnect }: { onConnect: (api: Api) => Promise<void> }) {
  const [token, setToken] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function connect(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      await onConnect(new Api(token.trim()));
      setToken('');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Unable to connect.');
    } finally {
      setBusy(false);
    }
  }
  return (
    <main className="connection-screen">
      <div className="connection-art">
        <span className="eyebrow">VANESSA HUB · PERSONAL INTELLIGENCE</span>
        <div className="connection-core" role="img" aria-label="Vanessa local intelligence core">
          <span className="connection-core-ring core-ring-outer" aria-hidden="true" />
          <span className="connection-core-ring core-ring-inner" aria-hidden="true" />
          <span className="connection-core-glyph" aria-hidden="true">
            V
          </span>
          <span className="connection-core-name">VANESSA</span>
          <span className="connection-core-label">LOCAL INTELLIGENCE</span>
        </div>
        <h1>
          Your intelligence,
          <br />
          <em>together.</em>
        </h1>
        <p>
          For the little moments. The big ideas.
          <br />
          And everything you’re figuring out.
        </p>
        <span className="privacy-line">
          <ShieldCheck size={16} /> Local by design. Personal by nature.
        </span>
      </div>
      <form className="connection-form" onSubmit={connect}>
        <span className="eyebrow">WELCOME HOME</span>
        <h2>
          A connection
          <br />
          that stays close.
        </h2>
        <p>Connect to your local Vanessa backend to pick up where you left off.</p>
        <div className="endpoint">
          <span className="status-dot" /> {API_URL} <span className="badge">LOCAL ONLY</span>
        </div>
        <label htmlFor="app-token">Application token</label>
        <div className="token-field">
          <LockKeyhole size={17} />
          <input
            id="app-token"
            type="password"
            autoComplete="off"
            spellCheck={false}
            value={token}
            onChange={(event) => setToken(event.target.value)}
            placeholder="Paste the token from PowerShell or clipboard"
            required
            minLength={24}
          />
        </div>
        <p className="field-help">
          Kept in this window’s memory. Never saved to browser storage or sent to a cloud service.
        </p>
        {error && (
          <p role="alert" className="error-banner">
            {error}
          </p>
        )}
        <button className="primary connect-button" disabled={busy}>
          {busy ? 'Connecting locally…' : 'Come on in'}
          <ArrowRight size={17} />
        </button>
        <details className="setup-help">
          <summary>Starting Vanessa for the first time?</summary>
          <p>From the project folder, run:</p>
          <code>powershell -NoProfile -File .\scripts\start-hub.ps1</code>
          <p>
            Keep that terminal open and paste its application token above. The launcher checks your
            installed local Ollama model before opening the Hub.
          </p>
        </details>
        <footer>OLLAMA INFERENCE · LOCAL SQLITE MEMORY · NO PAID API</footer>
      </form>
    </main>
  );
}
