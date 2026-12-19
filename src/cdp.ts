export type CdpTarget = {
  id: string;
  type: string;
  url: string;
  title?: string;
  webSocketDebuggerUrl?: string;
};

type Pending = {
  resolve: (value: unknown) => void;
  reject: (error: Error) => void;
  timer: ReturnType<typeof setTimeout>;
};

type CdpMessage = {
  id?: number;
  error?: { message?: string; code?: number };
  result?: unknown;
};

const MAIN_URL = /^https?:\/\/tauri\.localhost(?::\d+)?(?:\/|$)/;

export async function fetchTargets(port: number): Promise<CdpTarget[]> {
  const response = await fetch(`http://127.0.0.1:${port}/json`, {
    signal: AbortSignal.timeout(2000),
  });
  if (!response.ok) throw new Error(`CDP /json returned ${response.status}`);
  return (await response.json()) as CdpTarget[];
}

export async function findMainTarget(port: number): Promise<CdpTarget | null> {
  const targets = await fetchTargets(port);
  return (
    targets.find(
      (target) =>
        target.type === 'page' &&
        MAIN_URL.test(target.url) &&
        typeof target.webSocketDebuggerUrl === 'string' &&
        target.webSocketDebuggerUrl.length > 0,
    ) ?? null
  );
}

export class CdpConnection {
  #ws: WebSocket;
  #nextId = 1;
  #pending = new Map<number, Pending>();

  private constructor(ws: WebSocket) {
    this.#ws = ws;
    ws.onmessage = (event: MessageEvent) => {
      let message: CdpMessage;
      try {
        message = JSON.parse(String(event.data)) as CdpMessage;
      } catch {
        return;
      }
      if (typeof message.id !== 'number') return;
      const pending = this.#pending.get(message.id);
      if (!pending) return;
      this.#pending.delete(message.id);
      clearTimeout(pending.timer);
      if (message.error) {
        pending.reject(
          new Error(`${message.error.message ?? 'CDP error'} (${message.error.code ?? '?'})`),
        );
      } else {
        pending.resolve(message.result);
      }
    };
    ws.onclose = () => {
      for (const pending of this.#pending.values()) {
        clearTimeout(pending.timer);
        pending.reject(new Error('CDP connection closed'));
      }
      this.#pending.clear();
    };
  }

  static async connect(url: string): Promise<CdpConnection> {
    const WebSocketCtor = (globalThis as typeof globalThis & { WebSocket?: typeof WebSocket })
      .WebSocket;
    if (!WebSocketCtor) throw new Error('global WebSocket is unavailable; Node 24+ is required');

    const ws = new WebSocketCtor(url);
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('CDP connect timeout')), 5000);
      ws.onopen = () => {
        clearTimeout(timer);
        resolve();
      };
      ws.onerror = () => {
        clearTimeout(timer);
        reject(new Error('CDP connect failed'));
      };
    });
    return new CdpConnection(ws);
  }

  send<T = unknown>(method: string, params: Record<string, unknown> = {}): Promise<T> {
    if (this.#ws.readyState !== 1) {
      return Promise.reject(new Error('CDP socket is not open'));
    }
    const id = this.#nextId++;
    return new Promise<T>((resolve, reject) => {
      const timer = setTimeout(() => {
        this.#pending.delete(id);
        reject(new Error(`CDP ${method} timeout`));
      }, 10000);
      this.#pending.set(id, {
        resolve: (value) => resolve(value as T),
        reject,
        timer,
      });
      this.#ws.send(JSON.stringify({ id, method, params }));
    });
  }

  close(): void {
    try {
      this.#ws.close();
    } catch {
      // ignore
    }
  }
}
