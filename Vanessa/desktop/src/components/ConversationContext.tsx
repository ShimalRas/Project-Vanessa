import { useEffect, useState } from 'react';
import type { Api } from '../api';
import { ProjectFocus } from '../hub/ProjectFocus';
interface Context {
  working: {
    project_name?: string;
    project_id?: string;
    edit_id?: string;
    show_progress?: boolean;
    referent?: { tool: string };
  } | null;
  workflow: { status: string; data: { project_name?: string; title?: string } } | null;
  summary: {
    method: string;
    verified_facts: boolean;
    sources: { message_id: number; excerpt: string; truncated: boolean }[];
  } | null;
}
export function ConversationContext({
  api,
  conversationId,
  refreshKey,
  active,
}: {
  api: Api | null;
  conversationId: string | null;
  refreshKey?: string;
  active: boolean;
}) {
  const [context, setContext] = useState<Context | null>(null);
  const [reviewing, setReviewing] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    setContext(null);
    if (!api || !conversationId) return;
    const controller = new AbortController();
    void api
      .get<Context>(`/conversations/${conversationId}/context`, controller.signal)
      .then(setContext)
      .catch((e: Error) => {
        if (!controller.signal.aborted) setError(e.message);
      });
    return () => controller.abort();
  }, [api, conversationId, refreshKey]);
  if (!conversationId || !context) return null;
  const flow = context.workflow;
  return (
    <>
      {(context.working?.edit_id || context.working?.show_progress) &&
        context.working.project_id &&
        api && (
          <>
            <button className="secondary" disabled={active} onClick={() => setReviewing(true)}>
              {context.working.show_progress ? 'View progress sources' : 'Review file edit'}
            </button>
            {reviewing && (
              <ProjectFocus
                key={context.working.edit_id}
                api={api}
                projectId={context.working.project_id}
                editId={context.working.edit_id}
                showProgress={context.working.show_progress}
                onClose={() => setReviewing(false)}
              />
            )}
          </>
        )}
      <details className="conversation-context">
        <summary>
          Conversation context
          {context.working?.project_name ? ` · ${context.working.project_name}` : ''}
          {flow?.status === 'collecting' ? ' · waiting for task details' : ''}
        </summary>
        {context.working?.referent && (
          <p>
            Last requested resource: {context.working.referent.tool.replaceAll('_', ' ')}. A
            follow-up still needs current permission.
          </p>
        )}
        {flow && (
          <p>
            Task workflow: {flow.status.replaceAll('_', ' ')}
            {flow.data.project_name ? ` · ${flow.data.project_name}` : ''}
            {flow.data.title ? ` · ${flow.data.title}` : ''}
          </p>
        )}
        {flow?.status === 'collecting' && (
          <button
            type="button"
            className="text-button"
            disabled={active}
            onClick={() => {
              void api!
                .send(`/conversations/${conversationId}/workflow`, 'DELETE')
                .then(() => setContext({ ...context, workflow: { ...flow, status: 'cancelled' } }))
                .catch((e: Error) => setError(e.message));
            }}
          >
            Cancel pending task
          </button>
        )}
        {!!context.summary?.sources.length && (
          <>
            <p>
              Earlier conversation excerpts · unverified history, separate from saved memories. Full
              messages remain in history.
            </p>
            <ul>
              {context.summary.sources.map((source) => (
                <li key={source.message_id}>
                  <a href={`#message-${source.message_id}`}>Message {source.message_id}</a>:{' '}
                  {source.excerpt}
                  {source.truncated ? '…' : ''}
                </li>
              ))}
            </ul>
          </>
        )}
        {!context.summary?.sources.length && <p>No older conversation excerpts needed yet.</p>}
        {error && <p role="alert">{error}</p>}
      </details>
    </>
  );
}
