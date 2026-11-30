import { ShieldCheck } from 'lucide-react';
import type { Approval } from '../types';

export function ApprovalCard({
  approval,
  busy,
  onDecide,
}: {
  approval: Approval;
  busy: boolean;
  onDecide: (approve: boolean) => void;
}) {
  return (
    <section className="approval-card" aria-label="Action approval" aria-live="polite">
      <div className="section-label">
        <ShieldCheck size={16} /> Your permission, first{' '}
        <span className="badge warning">{approval.permission}</span>
      </div>
      <h3>{approval.description}</h3>
      <p className="mono">{approval.tool}</p>
      <dl>
        <dt>Target</dt>
        <dd>{approval.target}</dd>
        <dt>Validated arguments</dt>
        <dd>
          <code>{JSON.stringify(approval.arguments)}</code>
        </dd>
      </dl>
      <p className="muted">
        One action only. Expires in at most {approval.expires_in_seconds}s. Denying does not run it.
      </p>
      <div className="button-row">
        <button className="secondary" disabled={busy} onClick={() => onDecide(false)}>
          Deny action
        </button>
        <button className="primary" disabled={busy} onClick={() => onDecide(true)}>
          Approve once
        </button>
      </div>
    </section>
  );
}
