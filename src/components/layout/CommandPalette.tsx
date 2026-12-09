import { usePermissions } from '@/hooks/useAuth';
import { searchablePages } from '@/lib/navigation';
import { cn } from '@/lib/utils';
import { MagnifyingGlassIcon } from '@heroicons/react/24/outline';
import { useRouter } from 'next/router';
import React, { useEffect, useMemo, useRef, useState } from 'react';

interface CommandPaletteProps {
  open: boolean;
  onClose: () => void;
}

const normalize = (s: string) =>
  s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '');

/**
 * Recherche rapide de page (Ctrl+K / ⌘K) : tape quelques lettres, Entrée.
 * Ne liste que les pages autorisées pour l'utilisateur connecté.
 */
const CommandPalette: React.FC<CommandPaletteProps> = ({ open, onClose }) => {
  const router = useRouter();
  const { hasAnyPermission } = usePermissions();
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLUListElement>(null);

  const pages = useMemo(
    () => searchablePages(hasAnyPermission),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [open]
  );

  const results = useMemo(() => {
    const q = normalize(query.trim());
    if (!q) return pages;
    const words = q.split(/\s+/);
    return pages.filter((p) => {
      const hay = normalize(
        `${p.label} ${p.moduleLabel} ${p.keywords ?? ''} ${p.href}`
      );
      return words.every((w) => hay.includes(w));
    });
  }, [pages, query]);

  useEffect(() => {
    if (open) {
      setQuery('');
      setActive(0);
      const t = window.setTimeout(() => inputRef.current?.focus(), 10);
      return () => window.clearTimeout(t);
    }
  }, [open]);

  useEffect(() => setActive(0), [query]);

  useEffect(() => {
    const el = listRef.current?.querySelector<HTMLElement>(
      `[data-index="${active}"]`
    );
    el?.scrollIntoView({ block: 'nearest' });
  }, [active]);

  if (!open) return null;

  const go = (href: string) => {
    onClose();
    if (router.asPath.split('?')[0] !== href) void router.push(href);
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActive((i) => Math.min(i + 1, results.length - 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActive((i) => Math.max(i - 1, 0));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const r = results[active];
      if (r) go(r.href);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      onClose();
    }
  };

  return (
    <div
      className="fixed inset-0 z-[70] flex items-start justify-center px-3 pt-[12vh] print:hidden"
      role="dialog"
      aria-modal="true"
      aria-label="Aller à une page"
    >
      <button
        type="button"
        aria-label="Fermer la recherche"
        className="absolute inset-0 bg-canopy-950/50"
        onClick={onClose}
      />
      <div
        className="relative w-full max-w-lg overflow-hidden rounded-xl bg-white shadow-2xl ring-1 ring-black/10"
        onKeyDown={onKeyDown}
      >
        <div className="flex items-center gap-3 border-b border-stone-200 px-4">
          <MagnifyingGlassIcon className="h-5 w-5 shrink-0 text-stone-400" />
          <input
            ref={inputRef}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Aller à… (ex. traiter, import, solde)"
            className="h-14 w-full border-0 bg-transparent text-base text-ink placeholder:text-stone-400 focus:outline-none focus:ring-0"
            aria-controls="command-results"
            aria-activedescendant={
              results[active] ? `cmd-${active}` : undefined
            }
          />
          <kbd className="hidden rounded border border-stone-200 px-1.5 py-0.5 text-[11px] text-stone-500 sm:block">
            Échap
          </kbd>
        </div>
        <ul
          id="command-results"
          ref={listRef}
          role="listbox"
          className="max-h-[50vh] overflow-y-auto p-2"
        >
          {results.length === 0 ? (
            <li className="px-3 py-6 text-center text-sm text-stone-500">
              Aucune page ne correspond à « {query} ».
            </li>
          ) : (
            results.map((r, i) => {
              const Icon = r.icon;
              return (
                <li
                  key={`${r.href}-${i}`}
                  id={`cmd-${i}`}
                  data-index={i}
                  role="option"
                  aria-selected={i === active}
                  onMouseMove={() => setActive(i)}
                  onClick={() => go(r.href)}
                  className={cn(
                    'flex cursor-pointer items-center gap-3 rounded-lg px-3 py-2.5',
                    i === active ? 'bg-leaf-100 text-canopy-900' : 'text-ink'
                  )}
                >
                  <Icon
                    className={cn(
                      'h-5 w-5 shrink-0',
                      i === active ? 'text-canopy-700' : 'text-stone-400'
                    )}
                  />
                  <span className="min-w-0 flex-1 truncate text-sm font-medium">
                    {r.label}
                  </span>
                  <span className="shrink-0 text-xs text-stone-500">
                    {r.moduleLabel}
                  </span>
                </li>
              );
            })
          )}
        </ul>
      </div>
    </div>
  );
};

export default CommandPalette;
