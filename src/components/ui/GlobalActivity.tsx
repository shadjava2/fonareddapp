import { useRouter } from 'next/router';
import React, { useEffect, useRef, useState } from 'react';

/**
 * Indicateur d'activité global (toute l'application) :
 *  - fine barre de progression en haut pour toute navigation / lecture API ;
 *  - au-delà de 400 ms d'une action (enregistrer, valider, supprimer…), un voile
 *    léger + « Veuillez patienter… » qui bloque aussi les doubles clics.
 * Aucune page n'a besoin d'être modifiée : fetch et XMLHttpRequest (axios) sont observés.
 */

type Kind = 'read' | 'write';
let reads = 0;
let writes = 0;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

function track(kind: Kind): () => void {
  if (kind === 'write') writes++;
  else reads++;
  emit();
  let done = false;
  return () => {
    if (done) return;
    done = true;
    if (kind === 'write') writes = Math.max(0, writes - 1);
    else reads = Math.max(0, reads - 1);
    emit();
  };
}

const IGNORED = /\/api\/(notifications\/stream|notifications(\?|$)|conge\/traitements-list\/count|dashboard\/)/;

function kindFor(method: string | undefined, url: string): Kind | null {
  if (!url.includes('/api/') || IGNORED.test(url)) return null;
  const m = (method || 'GET').toUpperCase();
  // Imports longs avec leur propre panneau de progression : barre seulement
  if (/\/api\/hikvision\/(ingest|import|sync|users-sync|normalize)/.test(url)) return 'read';
  return m === 'GET' || m === 'HEAD' ? 'read' : 'write';
}

let patched = false;
function patchNetwork() {
  if (patched || typeof window === 'undefined') return;
  patched = true;

  const origFetch = window.fetch.bind(window);
  window.fetch = (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    const method = init?.method || (input instanceof Request ? input.method : 'GET');
    const kind = kindFor(method, url);
    if (!kind) return origFetch(input, init);
    const end = track(kind);
    return origFetch(input, init).finally(end);
  };

  const origOpen = XMLHttpRequest.prototype.open;
  const origSend = XMLHttpRequest.prototype.send;
  XMLHttpRequest.prototype.open = function (this: XMLHttpRequest & { __act?: Kind | null }, method: string, url: string | URL, ...rest: any[]) {
    this.__act = kindFor(method, String(url));
    return (origOpen as any).call(this, method, url, ...rest);
  };
  XMLHttpRequest.prototype.send = function (this: XMLHttpRequest & { __act?: Kind | null }, body?: any) {
    if (this.__act) {
      const end = track(this.__act);
      this.addEventListener('loadend', end, { once: true });
    }
    return origSend.call(this, body);
  };
}

const GlobalActivity: React.FC = () => {
  const router = useRouter();
  const [, force] = useState(0);
  const [routing, setRouting] = useState(false);
  const [showBar, setShowBar] = useState(false);
  const [showVeil, setShowVeil] = useState(false);
  const barTimer = useRef<ReturnType<typeof setTimeout>>();
  const veilTimer = useRef<ReturnType<typeof setTimeout>>();

  useEffect(() => {
    patchNetwork();
    const l = () => force((n) => n + 1);
    listeners.add(l);
    return () => {
      listeners.delete(l);
    };
  }, []);

  useEffect(() => {
    const start = () => setRouting(true);
    const stop = () => setRouting(false);
    router.events.on('routeChangeStart', start);
    router.events.on('routeChangeComplete', stop);
    router.events.on('routeChangeError', stop);
    return () => {
      router.events.off('routeChangeStart', start);
      router.events.off('routeChangeComplete', stop);
      router.events.off('routeChangeError', stop);
    };
  }, [router.events]);

  const busy = routing || reads > 0 || writes > 0;
  const writing = writes > 0 || routing;

  // Barre : après 150 ms (évite le clignotement des réponses rapides)
  useEffect(() => {
    clearTimeout(barTimer.current);
    if (busy) barTimer.current = setTimeout(() => setShowBar(true), 150);
    else setShowBar(false);
    return () => clearTimeout(barTimer.current);
  }, [busy]);

  // Voile « Veuillez patienter » : action ou changement de page de plus de 400 ms
  useEffect(() => {
    clearTimeout(veilTimer.current);
    if (writing) veilTimer.current = setTimeout(() => setShowVeil(true), 400);
    else setShowVeil(false);
    return () => clearTimeout(veilTimer.current);
  }, [writing]);

  return (
    <>
      <div
        aria-hidden
        className={`pointer-events-none fixed inset-x-0 top-0 z-[10000] h-0.5 overflow-hidden transition-opacity duration-200 ${showBar ? 'opacity-100' : 'opacity-0'}`}
      >
        <div className="h-full w-1/3 animate-[fonaredd-bar_1.1s_ease-in-out_infinite] rounded-full bg-emerald-600" />
      </div>
      {showVeil && (
        <div
          role="status"
          aria-live="polite"
          className="fixed inset-0 z-[9998] flex cursor-wait items-end justify-center bg-white/30 pb-10 backdrop-blur-[1px]"
        >
          <div className="flex items-center gap-3 rounded-full border border-stone-200 bg-white px-4 py-2 text-sm text-stone-700 shadow-lg">
            <span className="h-4 w-4 animate-spin rounded-full border-2 border-emerald-600 border-t-transparent" />
            Veuillez patienter…
          </div>
        </div>
      )}
      <style jsx global>{`
        @keyframes fonaredd-bar {
          0% { transform: translateX(-100%); }
          100% { transform: translateX(300%); }
        }
      `}</style>
    </>
  );
};

export default GlobalActivity;
