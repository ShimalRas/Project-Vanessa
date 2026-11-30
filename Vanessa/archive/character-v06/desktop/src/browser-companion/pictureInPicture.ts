export interface DocumentPip {
  requestWindow: (options: { width: number; height: number }) => Promise<Window>;
  window?: Window | null;
}
export function documentPip(owner: Window = window): DocumentPip | null {
  const api = (owner as Window & { documentPictureInPicture?: DocumentPip })
    .documentPictureInPicture;
  return typeof api?.requestWindow === 'function' ? api : null;
}
/** Copies only trusted same-origin app styles; no scripts, credentials, or chat persistence. */
export function preparePipDocument(target: Document, source: Document = document): HTMLElement {
  target.title = 'Vanessa · A little closer';
  const policy = source.querySelector('meta[http-equiv="Content-Security-Policy"]');
  if (policy) target.head.appendChild(policy.cloneNode(true));
  const base = target.createElement('base');
  base.href = source.baseURI;
  target.head.appendChild(base);
  for (const node of source.querySelectorAll('style, link[rel="stylesheet"]')) {
    if (node instanceof HTMLLinkElement) {
      const url = new URL(node.href, source.baseURI);
      if (url.origin !== new URL(source.baseURI).origin) continue;
    }
    target.head.appendChild(node.cloneNode(true));
  }
  target.documentElement.lang = 'en';
  target.documentElement.classList.add('bc-pip-document');
  const mount = target.createElement('div');
  mount.className = 'bc-pip-root';
  target.body.appendChild(mount);
  return mount;
}
