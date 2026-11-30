import { useEffect, useRef, useState } from 'react';
import { MessageCircle, Settings2, ExternalLink, Maximize2, X } from 'lucide-react';
import { useAppearance } from '../appearance';
import { Markdown } from '../components/Markdown';
import { ApprovalCard } from '../components/ApprovalCard';
import { CharacterAvatar } from './CharacterAvatar';
import { useAnimation } from './useAnimation';
import type { CompanionChat } from './BrowserCompanion';
import './character.css';
export function CompanionPanel({
  chat,
  owner,
  onClose,
  mode,
}: {
  chat: CompanionChat;
  owner: Document;
  onClose: () => void;
  mode: 'pip' | 'in-page';
}) {
  const { companion: preferences } = useAppearance();
  const { controller, animation } = useAnimation(preferences, owner);
  const [chatOpen, setChatOpen] = useState(false);
  const [draft, setDraft] = useState('');
  const [localError, setLocalError] = useState('');
  const [bubble, setBubble] = useState('');
  const bubbleTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const cooldown = useRef(-Infinity);
  const lastBubble = useRef(-Infinity);
  const lastCompletion = useRef(chat.completionKey);
  const input = useRef<HTMLTextAreaElement>(null);
  const scroll = useRef<HTMLDivElement>(null);
  const nearBottom = useRef(true);
  const sendLock = useRef(false);
  const [submitting, setSubmitting] = useState(false);
  const busy = chat.active || chat.sending || submitting;
  useEffect(
    () => controller?.setContext(chat.active ? 'thinking' : chatOpen ? 'chat_open' : 'idle'),
    [controller, chat.active, chatOpen],
  );
  useEffect(() => {
    if (!preferences.enabled || preferences.bubbles === 'off') {
      setBubble('');
      clearTimeout(bubbleTimer.current);
    }
  }, [preferences.enabled, preferences.bubbles]);
  useEffect(() => () => clearTimeout(bubbleTimer.current), []);
  function speak(text: string, important = false) {
    if (preferences.bubbles === 'off') return;
    const interval = preferences.bubbles === 'quiet' ? 30000 : 8000;
    if (!important && Date.now() - lastBubble.current < interval) return;
    lastBubble.current = Date.now();
    clearTimeout(bubbleTimer.current);
    setBubble(text.slice(0, 180));
    bubbleTimer.current = setTimeout(() => setBubble(''), important ? 10000 : 5500);
  }
  useEffect(() => {
    if (!chat.completionKey || chat.completionKey === lastCompletion.current) return;
    lastCompletion.current = chat.completionKey;
    if (chat.completionStatus === 'completed') {
      controller?.request('happy', 'conversation', 1600);
      if (chat.completionText) speak(chat.completionText, true);
    } else if (chat.completionStatus === 'failed') {
      controller?.request('concerned', 'conversation', 2200);
      speak('The local request failed. We can try again when you’re ready.', true);
    }
  }, [chat.completionKey, chat.completionStatus, chat.completionText, controller]);
  useEffect(() => {
    if (chatOpen) input.current?.focus();
  }, [chatOpen]);
  useEffect(() => {
    if (scroll.current && nearBottom.current)
      scroll.current.scrollTop = scroll.current.scrollHeight;
  }, [chat.messages, chat.partial, chat.draftMessage, chatOpen]);
  function react() {
    if (!preferences.clickReactions || Date.now() - cooldown.current < 2500) return;
    cooldown.current = Date.now();
    controller?.request('happy', 'interaction', 1800);
    const words = [
      'There you are, darling. ♡',
      'Ready when you are, love.',
      'Let’s figure this out together.',
    ];
    speak(words[Math.floor(Math.random() * words.length)]);
  }
  async function send() {
    const text = draft.trim();
    if (!text || busy || sendLock.current || !chat.connected || chat.disabled) return;
    sendLock.current = true;
    setSubmitting(true);
    setLocalError('');
    try {
      await chat.onSend(text);
      setDraft('');
    } catch (cause) {
      setLocalError(
        cause instanceof Error ? cause.message : 'Local message failed. Your draft is saved here.',
      );
    } finally {
      sendLock.current = false;
      setSubmitting(false);
      input.current?.focus();
    }
  }
  const status = !chat.connected
    ? 'Connect in the full app to chat.'
    : chat.active
      ? chat.status === 'awaiting_approval'
        ? 'An action needs your approval.'
        : 'Thinking with the local model…'
      : 'Ready when you are';
  return (
    <section
      className={`bc-panel ${chatOpen ? 'bc-with-chat' : ''}`}
      aria-label="Floating Vanessa"
      data-window-mode={mode}
    >
      <header className="bc-heading">
        <div>
          <span className="bc-eyebrow">A LITTLE CLOSER</span>
          <strong>
            Vanessa<span>✦</span>
          </strong>
        </div>
        <button type="button" className="bc-icon" aria-label="Close companion" onClick={onClose}>
          <X size={16} />
        </button>
      </header>
      <div className="bc-scene">
        {bubble && (
          <div className="bc-bubble">
            <span>{bubble}</span>
            <button
              type="button"
              aria-label="Dismiss companion bubble"
              onClick={() => {
                clearTimeout(bubbleTimer.current);
                setBubble('');
              }}
            >
              <X size={12} />
            </button>
          </div>
        )}
        <CharacterAvatar
          animation={animation}
          size={preferences.size}
          intensity={preferences.intensity}
          onReact={react}
          onReturn={chat.onReturn}
        />
        <div className="bc-ground" aria-hidden="true" />
      </div>
      <p className="bc-status" role="status">
        <span aria-hidden="true" className={chat.connected ? 'bc-dot' : 'bc-dot bc-offline'} />
        {status}
      </p>
      <nav className="bc-controls" aria-label="Companion controls">
        <button
          type="button"
          aria-label={chatOpen ? 'Close mini chat' : 'Open mini chat'}
          aria-expanded={chatOpen}
          onClick={() => setChatOpen((v) => !v)}
        >
          <MessageCircle size={16} />
          <span>Chat</span>
        </button>
        <button type="button" aria-label="Continue in full Vanessa" onClick={chat.onReturn}>
          <ExternalLink size={16} />
          <span>Full app</span>
        </button>
        <button type="button" aria-label="Companion appearance settings" onClick={chat.onSettings}>
          <Settings2 size={16} />
          <span>Appearance</span>
        </button>
        {mode === 'pip' && (
          <button
            type="button"
            aria-label="Resize companion"
            title="Resize companion"
            onClick={() => {
              try {
                const win = owner.defaultView;
                if (win)
                  win.resizeTo(
                    win.innerWidth >= 360 ? 320 : 380,
                    win.innerWidth >= 360 ? 440 : 560,
                  );
              } catch {
                setLocalError('Use the browser window border to resize the companion.');
              }
            }}
          >
            <Maximize2 size={15} />
          </button>
        )}
      </nav>
      {chatOpen && (
        <section className="bc-mini" aria-label="Mini chat">
          <div
            className="bc-transcript"
            aria-label="Mini chat messages"
            ref={scroll}
            onScroll={() => {
              const e = scroll.current!;
              nearBottom.current = e.scrollHeight - e.scrollTop - e.clientHeight < 70;
            }}
          >
            {!chat.messages.length && !chat.draftMessage && (
              <p className="bc-empty">One conversation, here or in the full app.</p>
            )}
            {chat.messages.slice(-8).map((message) => (
              <article key={message.id} className={`bc-message bc-${message.role}`}>
                <strong>{message.role === 'assistant' ? 'Vanessa' : 'You'}</strong>
                <Markdown content={message.content.slice(0, 4000)} />
                {message.content.length > 4000 && (
                  <small>Continue in the full app to read more.</small>
                )}
              </article>
            ))}
            {chat.draftMessage && busy && (
              <article className="bc-message bc-user">
                <strong>You · pending</strong>
                <p>{chat.draftMessage}</p>
              </article>
            )}
            {busy && (
              <article className="bc-message bc-assistant">
                <strong>Vanessa · provisional</strong>
                <Markdown content={chat.partial.slice(-4000) || 'Thinking…'} />
              </article>
            )}
          </div>
          {(localError || chat.error) && (
            <p className="bc-error" role="alert">
              {localError || chat.error}
            </p>
          )}
          {chat.streamError && (
            <p className="bc-error" role="alert">
              {chat.streamError}
              <button type="button" onClick={chat.onReconnect}>
                Reconnect response
              </button>
            </p>
          )}
          {chat.approval && (
            <div className="bc-approval">
              <ApprovalCard
                approval={chat.approval}
                busy={chat.decisionBusy}
                onDecide={chat.onDecide}
              />
            </div>
          )}
          <form
            className="bc-compose"
            onSubmit={(e) => {
              e.preventDefault();
              void send();
            }}
          >
            <label className="bc-sr-only" htmlFor={`bc-message-${mode}`}>
              Mini chat message
            </label>
            <textarea
              id={`bc-message-${mode}`}
              ref={input}
              placeholder={chat.connected ? 'A small thought…' : 'Connect in the full app first'}
              value={draft}
              disabled={!chat.connected || chat.disabled}
              maxLength={12000}
              rows={2}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                  e.preventDefault();
                  void send();
                }
              }}
            />
            {chat.active ? (
              <button type="button" onClick={chat.onCancel}>
                Stop response
              </button>
            ) : (
              <button
                type="submit"
                disabled={!chat.connected || chat.disabled || busy || !draft.trim()}
              >
                Send to Vanessa
              </button>
            )}
          </form>
        </section>
      )}
      <footer className="bc-footer">LOCAL ONLY · NO CLOUD FALLBACK</footer>
    </section>
  );
}
