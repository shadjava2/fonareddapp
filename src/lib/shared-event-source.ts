/**
 * Une seule connexion SSE par onglet pour les notifications, partagée entre
 * la cloche, le compteur, l'alarme et la page de traitement.
 * Avant : 4 connexions ouvertes en parallèle par page (le navigateur en
 * autorise 6 par domaine en HTTP/1.1 → requêtes API bloquées = latence).
 * Interface compatible avec `EventSource` (onmessage / onerror / close / readyState).
 */
type Listener = SharedEventSource;

const pools = new Map<
  string,
  { es: EventSource; subs: Set<Listener>; replay: MessageEvent[] }
>();

export class SharedEventSource {
  static readonly CONNECTING = 0;
  static readonly OPEN = 1;
  static readonly CLOSED = 2;
  onmessage: ((ev: MessageEvent) => void) | null = null;
  onerror: ((ev: Event) => void) | null = null;
  onopen: ((ev: Event) => void) | null = null;
  private closed = false;

  constructor(private readonly url: string) {
    let pool = pools.get(url);
    if (!pool) {
      const es = new EventSource(url);
      const p = { es, subs: new Set<Listener>(), replay: [] as MessageEvent[] };
      es.onmessage = (ev) => {
        try {
          const type = JSON.parse(ev.data)?.type;
          if (type === 'INIT') p.replay = [];
          if (type !== 'PING') {
            p.replay.push(ev);
            if (p.replay.length > 200) p.replay.shift();
          }
        } catch {
          /* ignore */
        }
        p.subs.forEach((s) => s.onmessage?.(ev));
      };
      es.onerror = (ev) => p.subs.forEach((s) => s.onerror?.(ev));
      es.onopen = (ev) => p.subs.forEach((s) => s.onopen?.(ev));
      pools.set(url, p);
      pool = p;
    } else {
      // Rejouer l'état initial pour un abonné arrivé après la connexion
      const replay = [...pool.replay];
      setTimeout(() => replay.forEach((ev) => this.onmessage?.(ev)), 0);
    }
    pool.subs.add(this);
  }

  get readyState(): number {
    if (this.closed) return SharedEventSource.CLOSED;
    return pools.get(this.url)?.es.readyState ?? SharedEventSource.CLOSED;
  }

  close(): void {
    if (this.closed) return;
    this.closed = true;
    const pool = pools.get(this.url);
    if (!pool) return;
    pool.subs.delete(this);
    if (pool.subs.size === 0) {
      pool.es.close();
      pools.delete(this.url);
    }
  }
}

export function openNotificationStream(): SharedEventSource {
  return new SharedEventSource('/api/notifications/stream');
}
