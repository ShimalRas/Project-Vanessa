import type { StreamEvent } from './types';

const configuredApi = import.meta.env.VITE_VANESSA_API_URL || 'http://127.0.0.1:8765';
const parsedApi = new URL(configuredApi);
if (
  parsedApi.protocol !== 'http:' ||
  parsedApi.hostname !== '127.0.0.1' ||
  parsedApi.username ||
  parsedApi.password ||
  parsedApi.pathname !== '/' ||
  parsedApi.search ||
  parsedApi.hash
)
  throw new Error('Vanessa API must use an HTTP loopback address without credentials.');
export const API_URL = parsedApi.origin;

export class ApiError extends Error {
  constructor(
    message: string,
    public status = 0,
  ) {
    super(message);
  }
}

export function parseEvent(block: string): StreamEvent | null {
  let id = 0;
  let event = 'message';
  const data: string[] = [];
  for (const line of block.split('\n')) {
    if (line.startsWith('id:')) id = Number(line.slice(3).trim());
    if (line.startsWith('event:')) event = line.slice(6).trim();
    if (line.startsWith('data:')) data.push(line.slice(5).trimStart());
  }
  if (!data.length) return null;
  return { id, event, data: JSON.parse(data.join('\n')) as Record<string, unknown> };
}

export class Api {
  private readonly statusReads = new Map<string, { until: number; promise: Promise<unknown> }>();
  constructor(private readonly token: string) {}

  private async response(path: string, options: RequestInit = {}): Promise<Response> {
    if (!path.startsWith('/') || path.startsWith('//'))
      throw new ApiError('Invalid local API path.');
    let response: Response;
    try {
      response = await fetch(API_URL + path, {
        ...options,
        credentials: 'omit',
        redirect: 'error',
        cache: 'no-store',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${this.token}` },
      });
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') throw error;
      throw new ApiError('Local backend is unavailable. Check its terminal, then reconnect.');
    }
    if (!response.ok) {
      const body = (await response.json().catch(() => ({}))) as {
        error?: { message: string };
        detail?: string;
      };
      throw new ApiError(
        body.error?.message ??
          (typeof body.detail === 'string' ? body.detail : 'Local request failed.'),
        response.status,
      );
    }
    return response;
  }

  async download(path: string): Promise<Blob> {
    return (await this.response(path, { signal: AbortSignal.timeout(15000) })).blob();
  }

  async get<T>(path: string, signal?: AbortSignal): Promise<T> {
    const coalesce = ['/health', '/model-status', '/hub/telemetry', '/hub/performance'].includes(
      path,
    );
    if (!coalesce) {
      const response = await this.response(path, { signal: signal ?? AbortSignal.timeout(15000) });
      return response.json() as Promise<T>;
    }
    let entry = this.statusReads.get(path);
    if (!entry || entry.until < performance.now()) {
      const promise = this.response(path, { signal: AbortSignal.timeout(15000) }).then((r) =>
        r.json(),
      );
      entry = { until: performance.now() + 15000, promise };
      this.statusReads.set(path, entry);
      const own = entry;
      void promise.then(
        () => {
          if (this.statusReads.get(path) === own) own.until = performance.now() + 500;
        },
        () => {
          if (this.statusReads.get(path) === own) this.statusReads.delete(path);
        },
      );
    }
    if (!signal) return entry.promise as Promise<T>;
    if (signal.aborted) throw new DOMException('Aborted', 'AbortError');
    return new Promise<T>((resolve, reject) => {
      const abort = () => reject(new DOMException('Aborted', 'AbortError'));
      signal.addEventListener('abort', abort, { once: true });
      entry!.promise.then(
        (v) => {
          signal.removeEventListener('abort', abort);
          if (!signal.aborted) resolve(v as T);
        },
        (e) => {
          signal.removeEventListener('abort', abort);
          reject(e);
        },
      );
    });
  }

  async send<T>(
    path: string,
    method: 'POST' | 'PUT' | 'DELETE',
    body?: unknown,
    timeoutMs = 30000,
  ): Promise<T> {
    this.statusReads.clear();
    const response = await this.response(path, {
      method,
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(timeoutMs),
    });
    this.statusReads.clear();
    return response.status === 204 ? (undefined as T) : (response.json() as Promise<T>);
  }

  async events(
    runId: string,
    after: number,
    onEvent: (event: StreamEvent) => void,
    signal: AbortSignal,
  ): Promise<void> {
    const response = await this.response(
      `/runs/${encodeURIComponent(runId)}/events?after=${after}`,
      { signal },
    );
    const reader = response.body?.getReader();
    if (!reader) throw new ApiError('Response streaming is unavailable in this webview.');
    const decoder = new TextDecoder();
    let pending = '';
    try {
      for (;;) {
        const { value, done } = await reader.read();
        pending += decoder.decode(value, { stream: !done }).replace(/\r\n/g, '\n');
        let boundary: number;
        while ((boundary = pending.indexOf('\n\n')) >= 0) {
          const event = parseEvent(pending.slice(0, boundary));
          pending = pending.slice(boundary + 2);
          if (event) onEvent(event);
        }
        if (pending.length > 1048576) throw new ApiError('Local event exceeded the display limit.');
        if (done) break;
      }
    } finally {
      reader.releaseLock();
    }
  }
}
