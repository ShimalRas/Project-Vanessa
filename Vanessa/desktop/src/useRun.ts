import { useCallback, useEffect, useRef, useState } from 'react';
import { Api, ApiError } from './api';
import type { Approval, RunState, StreamEvent, ToolResult } from './types';

const terminal = new Set(['completed', 'cancelled', 'failed']);

export function useRun(api: Api | null, onFinish: (run: RunState) => void) {
  const [run, setRun] = useState<RunState | null>(null);
  const [partial, setPartial] = useState('');
  const [approval, setApproval] = useState<Approval | null>(null);
  const [results, setResults] = useState<ToolResult[]>([]);
  const [streamError, setStreamError] = useState('');
  const [generation, setGeneration] = useState(0);
  const [decisionBusy, setDecisionBusy] = useState(false);
  const finishRef = useRef(onFinish);
  finishRef.current = onFinish;
  const runId = run?.id;

  const attach = useCallback((value: RunState) => {
    setRun(value);
    setPartial(value.partial);
    setApproval(value.pending_approval);
    setResults(value.tool_results ?? []);
    setStreamError('');
    setGeneration((value) => value + 1);
  }, []);

  useEffect(() => {
    if (!api || !runId) return;
    const abort = new AbortController();
    let cursor = 0;
    let finished = false;
    function apply(snapshot: RunState) {
      if (abort.signal.aborted) return;
      setRun(snapshot);
      setPartial(snapshot.partial);
      setApproval(snapshot.pending_approval);
      setResults(snapshot.tool_results ?? []);
      if (terminal.has(snapshot.status) && !finished) {
        finished = true;
        setApproval(null);
        if (snapshot.result) setPartial(snapshot.result.content);
        if (snapshot.error) setStreamError(snapshot.error.message);
        finishRef.current(snapshot);
      }
    }
    function event(value: StreamEvent) {
      cursor = value.id;
      const stages: Record<string, string> = {
        started: 'initializing',
        memory_retrieval_started: 'memory_retrieval',
        memory_retrieval_completed: 'initializing',
        inference_started: 'thinking',
        delta: 'responding',
        tool_started: 'tool_running',
        tool_result: 'initializing',
        approval_required: 'awaiting_approval',
        approval_resolved: 'initializing',
      };
      if (stages[value.event])
        setRun((current) =>
          current
            ? {
                ...current,
                stage: stages[value.event],
                tool_name:
                  value.event === 'tool_started' ? String(value.data.tool) : current.tool_name,
              }
            : current,
        );

      if (['tool_selected', 'tool_permission', 'tool_started'].includes(value.event))
        setRun((current) =>
          current
            ? {
                ...current,
                tool_name: String(value.data.tool),
                tool_operation: { ...current.tool_operation, ...value.data },
              }
            : current,
        );
      if (value.event === 'workflow_state')
        setRun((current) =>
          current
            ? { ...current, workflow: value.data as unknown as RunState['workflow'] }
            : current,
        );
      if (value.event === 'delta') setPartial((text) => text + String(value.data.text));
      if (value.event === 'approval_required') {
        setApproval(value.data as unknown as Approval);
        setRun((current) => (current ? { ...current, status: 'awaiting_approval' } : current));
      }
      if (value.event === 'approval_resolved') {
        setApproval(null);
        setRun((current) => (current ? { ...current, status: 'running' } : current));
      }
      if (value.event === 'tool_result')
        setResults((items) => [...items, value.data as unknown as ToolResult].slice(-10));
      if (value.event === 'snapshot') apply(value.data as unknown as RunState);
      // On terminal events the SSE response closes; connect() then retrieves
      // the authoritative snapshot once, avoiding competing completion fetches.
    }
    async function connect() {
      for (let attempt = 0; attempt < 4 && !abort.signal.aborted && !finished; attempt++) {
        try {
          const snapshot = await api!.get<RunState>(`/runs/${runId}`, abort.signal);
          cursor = snapshot.last_event_id;
          apply(snapshot);
          if (finished) return;
          setStreamError(attempt ? 'Reconnected to your local response.' : '');
          await api!.events(runId!, cursor, event, abort.signal);
          if (!abort.signal.aborted)
            apply(await api!.get<RunState>(`/runs/${runId}`, abort.signal));
          if (finished) return;
        } catch (cause) {
          if (abort.signal.aborted) return;
          const error = cause instanceof Error ? cause.message : 'Stream disconnected.';
          if (cause instanceof ApiError && [401, 404].includes(cause.status)) {
            setStreamError(error);
            return;
          }
          setStreamError(
            attempt < 3
              ? 'Connection interrupted. Reconnecting to the same request…'
              : `${error} Use Reconnect response; your message will not be resent.`,
          );
        }
        await new Promise((resolve) => setTimeout(resolve, 500 * (attempt + 1)));
      }
    }
    void connect();
    return () => abort.abort();
  }, [api, runId, generation]);

  async function cancel() {
    if (!api || !run) return;
    try {
      setRun(await api.send<RunState>(`/runs/${run.id}`, 'DELETE'));
    } catch (cause) {
      setStreamError(cause instanceof Error ? cause.message : 'Unable to cancel.');
    }
  }
  async function decide(approve: boolean) {
    if (!api || !run || !approval) return;
    setDecisionBusy(true);
    try {
      await api.send(`/runs/${run.id}/approvals/${approval.id}`, 'POST', { approve });
      setApproval(null);
    } catch (cause) {
      setStreamError(cause instanceof Error ? cause.message : 'Approval could not be resolved.');
    } finally {
      setDecisionBusy(false);
    }
  }
  return {
    run,
    partial,
    approval,
    results,
    streamError,
    decisionBusy,
    attach,
    cancel,
    decide,
    reconnect: () => setGeneration((value) => value + 1),
    active: !!run && !terminal.has(run.status),
    clear: (preserveResults = false) => {
      setRun(null);
      setPartial('');
      setApproval(null);
      if (!preserveResults) setResults([]);
      setStreamError('');
    },
  };
}
