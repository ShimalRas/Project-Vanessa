import type { ReactNode } from 'react';
import type { HubSource } from '../hub/models';
import { useEffect, useRef, useState } from 'react';
import { ArrowUp, Check, Code2, Coffee, Heart, Plus, Square, Sparkles } from 'lucide-react';
import type { Message, RunState, ToolResult } from '../types';
import { NeuralCore } from '../hub/NeuralCore';
import { coreLabels, coreStates } from '../hub/neuralState';
import type { CoreState } from '../hub/neuralState';

import { Markdown } from './Markdown';
import { ToolResultView } from './ToolResultView';

const starters = [
  { icon: Coffee, title: 'A little catch-up', text: 'Hey Vanessa. Let’s have a little catch-up.' },
  { icon: Code2, title: 'Make something good', text: 'Help me think through what to build next.' },
  {
    icon: Heart,
    title: 'Find a softer moment',
    text: 'It’s been a long day. Can we talk for a bit?',
  },
];

export function Chat({
  messages,
  active,
  partial,
  draftMessage,
  status,
  results,
  disabled,
  onSend,
  onCancel,
  onNew,
  onPresenceChange,
  compact = false,
  minimal = false,
  stage,
  prepared,
  sources,
  onSource,
  operation,
  contextPanel,
  workflow,
}: {
  compact?: boolean;
  minimal?: boolean;
  contextPanel?: ReactNode;
  workflow?: RunState['workflow'];
  stage?: string;
  operation?: { tool?: string; permission?: string; decision?: string };
  prepared?: { text: string; revision: number };
  sources?: Record<string, HubSource[]>;
  onSource?: (source: HubSource) => void;
  messages: Message[];
  active: boolean;
  partial: string;
  draftMessage: string;
  status?: string;
  results: ToolResult[];
  disabled: boolean;
  onSend: (text: string) => Promise<void>;
  onCancel: () => void;
  onNew: () => void;
  onPresenceChange?: (active: boolean) => void;
}) {
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const bottom = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  const nearBottom = useRef(true);
  const scroll = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (nearBottom.current) bottom.current?.scrollIntoView({ block: 'end', behavior: 'smooth' });
  }, [messages, partial, active, results]);
  useEffect(() => {
    if (input.current) {
      input.current.style.height = 'auto';
      input.current.style.height = `${Math.min(input.current.scrollHeight, 180)}px`;
    }
  }, [text]);
  async function send() {
    if (!text.trim() || active || sending || disabled) return;
    const value = text.trim();
    setSending(true);
    try {
      await onSend(value);
      setText('');
    } catch {
      /* The shell displays the error; preserve the user's draft. */
    } finally {
      setSending(false);
      input.current?.focus();
    }
  }
  useEffect(() => {
    if (prepared?.revision) {
      setText(prepared.text);
      input.current?.focus();
    }
  }, [prepared?.revision]);
  const empty = messages.length === 0 && !draftMessage && !active;
  return (
    <section
      className={`chat-pane ${compact ? 'chat-compact' : ''} ${minimal ? 'chat-minimal' : ''}`}
      aria-label="Companion conversation"
    >
      {!minimal && (
        <>
          <div className="chat-topline">
            <div className="conversation-heading">
              <NeuralCore
                decorative
                size="tiny"
                state={
                  active
                    ? stage && coreStates.includes(stage as CoreState)
                      ? (stage as CoreState)
                      : partial
                        ? 'responding'
                        : 'initializing'
                    : 'standby'
                }
              />
              <div>
                <span className="eyebrow">A SPACE FOR YOU</span>
                <h1>{empty ? 'A moment, together.' : 'Right here with you.'}</h1>
                <p>Little moments. Big ideas. Whatever’s on your mind.</p>
              </div>
            </div>
            <button
              className="icon-button"
              aria-label="New conversation"
              title="New conversation"
              onClick={onNew}
              disabled={active}
            >
              <Plus size={20} />
            </button>
          </div>
          {contextPanel}
          <div
            className="chat-scroll"
            ref={scroll}
            onScroll={() => {
              const node = scroll.current;
              nearBottom.current =
                !node || node.scrollHeight - node.scrollTop - node.clientHeight < 160;
            }}
          >
            {empty ? (
              <div className="welcome">
                <NeuralCore decorative size="small" />
                <span className="eyebrow">GOOD TO HAVE YOU HERE</span>
                <h2>
                  Hi, darling.
                  <br />
                  <em>Where shall we begin?</em>
                </h2>
                <p>
                  Bring your thoughts, your half-formed ideas,
                  <br />
                  or just yourself. We’ll take it from here.
                </p>
                <div className="starter-grid">
                  {starters.map(({ icon: Icon, title, text: value }) => (
                    <button
                      key={title}
                      className="starter"
                      onClick={() => {
                        setText(value);
                        input.current?.focus();
                      }}
                    >
                      <Icon size={18} />
                      <span>{title}</span>
                      <ArrowUp size={14} />
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              <div className="message-list">
                {messages.map((message, index) => (
                  <article
                    id={`message-${message.id}`}
                    className={`message ${message.role}`}
                    key={message.id}
                  >
                    <div className="message-identity">
                      {message.role === 'assistant' ? (
                        <NeuralCore decorative size="tiny" />
                      ) : (
                        <span className="user-avatar">Y</span>
                      )}
                      <span>{message.role === 'assistant' ? 'Vanessa' : 'You'}</span>
                      {message.created_at && (
                        <time>
                          {new Date(message.created_at).toLocaleTimeString([], {
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </time>
                      )}
                    </div>
                    <div className="message-body">
                      {message.role === 'assistant' ? (
                        <Markdown content={message.content} />
                      ) : (
                        <p>{message.content}</p>
                      )}
                    </div>
                    {message.role === 'assistant' && sources?.[String(messages[index - 1]?.id)] && (
                      <div className="hub-message-sources">
                        <small>Retrieved local sources</small>
                        {sources[String(messages[index - 1]?.id)].map((source) => (
                          <button
                            type="button"
                            className="text-button"
                            key={source.kind + source.id}
                            onClick={() => onSource?.(source)}
                          >
                            {source.title || source.kind}
                          </button>
                        ))}
                      </div>
                    )}
                    {message.role === 'assistant' && <CopyMessage content={message.content} />}
                  </article>
                ))}
                {!active && draftMessage && (
                  <button
                    type="button"
                    className="secondary"
                    onClick={() => {
                      setText(draftMessage);
                      input.current?.focus();
                    }}
                  >
                    Review request to retry
                  </button>
                )}
                {draftMessage && (
                  <article className="message user">
                    <div className="message-identity">
                      <span className="user-avatar">Y</span>
                      <span>You</span>
                      <span className="muted">{active ? 'Sending' : 'Not saved'}</span>
                    </div>
                    <div className="message-body">
                      <p>{draftMessage}</p>
                    </div>
                  </article>
                )}
                {(active || partial) && (
                  <article className="message assistant">
                    <div className="message-identity">
                      <NeuralCore
                        decorative
                        size="tiny"
                        state={
                          active
                            ? stage && coreStates.includes(stage as CoreState)
                              ? (stage as CoreState)
                              : partial
                                ? 'responding'
                                : 'initializing'
                            : 'standby'
                        }
                      />
                      <span>{'Vanessa'}</span>
                      <span className="muted">
                        {active
                          ? status === 'awaiting_approval'
                            ? 'Waiting for your permission'
                            : stage && coreStates.includes(stage as CoreState)
                              ? coreLabels[stage as CoreState]
                              : partial
                                ? 'Streaming local response'
                                : 'Preparing local request'
                          : 'Response'}
                      </span>
                    </div>
                    <div className="message-body">
                      {partial ? (
                        <Markdown content={partial} />
                      ) : (
                        <span
                          className="thinking-dots"
                          aria-label="Vanessa is preparing a response"
                        >
                          <i />
                          <i />
                          <i />
                        </span>
                      )}
                    </div>
                    {active && partial && (
                      <p className="provisional">
                        Live draft · final content is confirmed when saved
                      </p>
                    )}
                  </article>
                )}
              </div>
            )}
            {active && workflow && (
              <p role="status" className="tool-receipt">
                Task workflow: {workflow.status.replaceAll('_', ' ')} ·{' '}
                {workflow.project_name || 'Project needed'}
                {workflow.title ? ` · ${workflow.title}` : ''}
              </p>
            )}
            {active && operation?.tool && (
              <p role="status" className="tool-receipt">
                Selected: {operation.tool.replaceAll('_', ' ')} · Permission:{' '}
                {operation.permission || 'checking'} ·{' '}
                {operation.decision?.replaceAll('_', ' ') || 'pending decision'}
              </p>
            )}
            {results.length > 0 && (
              <div className="tool-receipts">
                {results.map((result, index) => (
                  <div className="tool-receipt" key={index}>
                    {result.status === 'success' && <Check size={14} />}
                    <strong>{result.tool.replaceAll('_', ' ')}</strong>
                    <span className={`badge ${result.status === 'success' ? 'success' : ''}`}>
                      {result.status}
                    </span>
                    <span>{result.message}</span>
                    <span>
                      {result.permission} / {result.decision?.replaceAll('_', ' ')} ·{' '}
                      {result.duration_ms} ms
                    </span>
                    {result.error_code && <code>{result.error_code}</code>}
                    <ToolResultView result={result} />
                  </div>
                ))}
              </div>
            )}
            <div ref={bottom} />
          </div>
        </>
      )}
      <form
        className="composer-wrap"
        onSubmit={(event) => {
          event.preventDefault();
          void send();
        }}
      >
        <div className="composer">
          <textarea
            ref={input}
            value={text}
            onChange={(event) => setText(event.target.value)}
            onFocus={() => onPresenceChange?.(true)}
            onBlur={() => onPresenceChange?.(false)}
            onKeyDown={(event) => {
              if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
                event.preventDefault();
                void send();
              }
            }}
            placeholder="Tell me what’s on your mind…"
            aria-label="Message Vanessa"
            rows={1}
            disabled={disabled}
            maxLength={12000}
          />
          <div className="composer-bottom">
            <span>
              <Sparkles size={13} /> Just us, on your device
            </span>
            {active ? (
              <button
                type="button"
                className="stop-button"
                onClick={onCancel}
                disabled={status === 'cancelling'}
              >
                <Square size={13} fill="currentColor" />{' '}
                {status === 'cancelling' ? 'Stopping…' : 'Stop'}
              </button>
            ) : (
              <button
                className="send-button"
                aria-label="Send message"
                disabled={!text.trim() || sending || disabled}
              >
                <ArrowUp size={19} />
              </button>
            )}
          </div>
        </div>
        <p className="composer-hint">
          Enter to send · Shift + Enter for a new line{' '}
          <span>Vanessa can make mistakes. Check important details.</span>
        </p>
      </form>
    </section>
  );
}

function CopyMessage({ content }: { content: string }) {
  const [notice, setNotice] = useState('');
  return (
    <button
      type="button"
      className="text-button hub-copy"
      aria-label="Copy Vanessa response"
      onClick={() => {
        if (!navigator.clipboard) {
          setNotice('Select text to copy');
          return;
        }
        void navigator.clipboard
          .writeText(content)
          .then(() => setNotice('Copied'))
          .catch(() => setNotice('Clipboard unavailable'));
      }}
    >
      {notice || 'Copy response'}
    </button>
  );
}
