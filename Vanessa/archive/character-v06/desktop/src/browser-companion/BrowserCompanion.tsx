import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { ReactNode } from 'react';
import { applyAppearance, useAppearance } from '../appearance';
import type { Approval, Message } from '../types';
import { documentPip, preparePipDocument } from './pictureInPicture';
import { CompanionPanel } from './CompanionPanel';
import './browser-companion.css';
export interface CompanionChat {
  connected: boolean;
  conversationId: string | null;
  active: boolean;
  sending: boolean;
  disabled: boolean;
  messages: Message[];
  partial: string;
  draftMessage: string;
  status?: string;
  error: string;
  streamError: string;
  completionKey?: string;
  completionStatus?: string;
  completionText?: string;
  approval: Approval | null;
  decisionBusy: boolean;
  onSend: (text: string) => Promise<void>;
  onCancel: () => void;
  onDecide: (approve: boolean) => void;
  onReconnect: () => void;
  onReturn: () => void;
  onSettings: () => void;
}
interface CompanionWindowState {
  open: () => void;
  openInPage: () => void;
  close: () => void;
  isOpen: boolean;
  pending: boolean;
  supported: boolean;
  mode: 'pip' | 'in-page' | null;
  error: string;
  notice: string;
}
const Context = createContext<CompanionWindowState>({
  open: () => {},
  openInPage: () => {},
  close: () => {},
  isOpen: false,
  pending: false,
  supported: false,
  mode: null,
  error: '',
  notice: '',
});
export const useBrowserCompanion = () => useContext(Context);
export function BrowserCompanionProvider({
  children,
  chat,
}: {
  children: ReactNode;
  chat: CompanionChat;
}) {
  const appearance = useAppearance();
  const [target, setTarget] = useState<HTMLElement | null>(null);
  const [inline, setInline] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const current = useRef<Window | null>(null);
  const busy = useRef(false);
  const generation = useRef(0);
  const previousMode = useRef(appearance.companion.windowMode);
  const stop = useRef<(() => void) | null>(null);
  const close = useCallback(() => {
    generation.current++;
    busy.current = false;
    setPending(false);
    stop.current?.();
    stop.current = null;
    const old = current.current;
    current.current = null;
    setTarget(null);
    setInline(false);
    if (old && !old.closed) old.close();
  }, []);
  useEffect(() => {
    if (!appearance.companion.enabled) close();
  }, [appearance.companion.enabled, close]);
  useEffect(
    () => () => {
      generation.current++;
      stop.current?.();
      if (current.current && !current.current.closed) current.current.close();
      current.current = null;
    },
    [],
  );
  useEffect(() => {
    if (previousMode.current !== appearance.companion.windowMode) close();
    previousMode.current = appearance.companion.windowMode;
  }, [appearance.companion.windowMode, close]);
  useEffect(() => {
    if (target) applyAppearance(appearance, target.ownerDocument);
  }, [target, appearance]);
  function open() {
    if (!appearance.companion.enabled || busy.current) return;
    if (current.current && !current.current.closed) {
      current.current.focus();
      return;
    }
    if (inline) return;
    setError('');
    setNotice('');
    const api = documentPip();
    if (appearance.companion.windowMode === 'in-page' || !api) {
      setInline(true);
      if (!api && appearance.companion.windowMode === 'pip')
        setNotice(
          'Document Picture-in-Picture is unavailable in this browser. Vanessa is open inside this page.',
        );
      return;
    }
    busy.current = true;
    setPending(true);
    const epoch = ++generation.current;
    // No await precedes requestWindow: preserve the click's transient activation.
    let request: Promise<Window>;
    try {
      request = api.requestWindow({ width: 320, height: 440 });
    } catch (cause) {
      busy.current = false;
      setPending(false);
      setError(
        cause instanceof Error ? cause.message : 'The browser could not open Picture-in-Picture.',
      );
      return;
    }
    void request
      .then((win) => {
        if (epoch !== generation.current) {
          win.close();
          return;
        }
        current.current = win;
        const mount = preparePipDocument(win.document);
        const closed = () => {
          if (current.current !== win) return;
          win.removeEventListener('pagehide', closed);
          current.current = null;
          stop.current = null;
          setTarget(null);
        };
        win.addEventListener('pagehide', closed);
        stop.current = () => win.removeEventListener('pagehide', closed);
        setTarget(mount);
        setInline(false);
      })
      .catch((cause) => {
        if (epoch !== generation.current) return;
        if (current.current) {
          const win = current.current;
          current.current = null;
          win.close();
        }
        setError(
          `${cause && typeof cause === 'object' && 'message' in cause ? String(cause.message) : 'Picture-in-Picture was denied.'} Choose In-page in companion settings to continue.`,
        );
      })
      .finally(() => {
        if (epoch === generation.current) {
          busy.current = false;
          setPending(false);
        }
      });
  }
  const value: CompanionWindowState = {
    open,
    openInPage: () => {
      if (!appearance.companion.enabled) return;
      close();
      setError('');
      setNotice('');
      setInline(true);
    },
    close,
    isOpen: !!target || inline,
    pending,
    supported: !!documentPip(),
    mode: target ? 'pip' : inline ? 'in-page' : null,
    error,
    notice,
  };
  return (
    <Context.Provider value={value}>
      {children}
      {inline && (
        <aside className="bc-inline-host" aria-label="In-page Vanessa companion">
          <CompanionPanel chat={chat} owner={document} onClose={close} mode="in-page" />
        </aside>
      )}
      {target &&
        createPortal(
          <CompanionPanel chat={chat} owner={target.ownerDocument} onClose={close} mode="pip" />,
          target,
        )}
    </Context.Provider>
  );
}
export function CompanionLauncher() {
  const companion = useBrowserCompanion();
  const { companion: preferences } = useAppearance();
  return (
    <div className="bc-launcher">
      <button
        type="button"
        className="secondary"
        disabled={!preferences.enabled || companion.pending}
        onClick={companion.open}
      >
        {companion.pending
          ? 'Opening Vanessa…'
          : companion.isOpen
            ? 'Focus floating Vanessa'
            : 'Open floating Vanessa'}
      </button>
      {companion.error && (
        <p className="bc-launch-error" role="alert">
          {companion.error}
          <button type="button" className="text-button" onClick={companion.openInPage}>
            Open in this page instead
          </button>
        </p>
      )}
      {companion.notice && <p className="field-help">{companion.notice}</p>}
    </div>
  );
}
