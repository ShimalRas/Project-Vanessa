import { useEffect, useState } from 'react';
interface InstallEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: string }>;
}
export function InstallApp() {
  const [event, setEvent] = useState<InstallEvent | null>(null),
    [open, setOpen] = useState(false),
    [installed, setInstalled] = useState(false);
  useEffect(() => {
    const ready = (e: Event) => {
      e.preventDefault();
      setEvent(e as InstallEvent);
    };
    const done = () => {
      setInstalled(true);
      setEvent(null);
    };
    window.addEventListener('beforeinstallprompt', ready);
    window.addEventListener('appinstalled', done);
    setInstalled(window.matchMedia?.('(display-mode: standalone)').matches ?? false);
    return () => {
      window.removeEventListener('beforeinstallprompt', ready);
      window.removeEventListener('appinstalled', done);
    };
  }, []);
  async function install() {
    if (event) {
      try {
        await event.prompt();
        const result = await event.userChoice;
        if (result.outcome === 'accepted') setInstalled(true);
      } catch {
        setOpen(true);
      } finally {
        setEvent(null);
      }
    } else setOpen((v) => !v);
  }
  return (
    <div className="hub-install">
      <button className="text-button" onClick={() => void install()}>
        {installed ? 'App mode' : 'Install Hub'}
      </button>
      {open && (
        <div className="hub-install-help" role="status">
          <strong>Install with Microsoft Edge</strong>
          <p>
            Open Edge’s menu → Apps → Install this site as an app, or use the install icon in the
            address bar.
          </p>
          <p>
            Use http://127.0.0.1:1420 consistently. Installing the frontend does not start Python or
            Ollama. Start the local services first.
          </p>
          <button className="text-button" onClick={() => setOpen(false)}>
            Close installation help
          </button>
        </div>
      )}
    </div>
  );
}
