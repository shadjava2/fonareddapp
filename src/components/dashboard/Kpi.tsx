import { apiGet } from '@/lib/fetcher';
import { cn } from '@/lib/utils';
import Link from 'next/link';
import React, { useCallback, useEffect, useState } from 'react';

/** Charge les indicateurs d'un module (/api/dashboard/<module>). */
export function useDashboard<T>(module: 'conge' | 'personnel' | 'admin') {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiGet<{ success: boolean; data?: T; message?: string }>(
        `/api/dashboard/${module}`
      );
      if (res.success && res.data) {
        setData(res.data);
        setError(null);
      } else setError(res.message || 'Indicateurs indisponibles.');
    } catch {
      setError('Indicateurs indisponibles. Vérifiez la connexion au serveur.');
    } finally {
      setLoading(false);
    }
  }, [module]);

  useEffect(() => {
    void load();
  }, [load]);

  return { data, error, loading, reload: load };
}

interface KpiTileProps {
  label: string;
  value: React.ReactNode;
  hint?: React.ReactNode;
  href?: string;
  /** Met en avant une valeur qui demande une action */
  attention?: boolean;
  loading?: boolean;
}

export const KpiTile: React.FC<KpiTileProps> = ({
  label,
  value,
  hint,
  href,
  attention,
  loading,
}) => {
  const body = (
    <>
      <p className="text-sm text-stone-600">{label}</p>
      <p
        className={cn(
          'tabular mt-2 text-3xl font-semibold tracking-tight',
          attention ? 'text-amber-700' : 'text-ink'
        )}
      >
        {loading ? (
          <span className="inline-block h-8 w-16 animate-pulse rounded bg-stone-100" />
        ) : (
          value
        )}
      </p>
      {hint && <p className="mt-1 text-xs text-stone-500">{hint}</p>}
    </>
  );
  const cls = cn(
    'block rounded-xl border bg-white p-4 sm:p-5',
    attention ? 'border-amber-300' : 'border-stone-200'
  );
  return href ? (
    <Link href={href} className={cn(cls, 'hover:border-canopy-700')}>
      {body}
    </Link>
  ) : (
    <div className={cls}>{body}</div>
  );
};

export const Panel: React.FC<{
  title: string;
  action?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}> = ({ title, action, children, className }) => (
  <section
    className={cn('min-w-0 overflow-hidden rounded-xl border border-stone-200 bg-white', className)}
  >
    <header className="flex items-center justify-between gap-3 border-b border-stone-100 px-4 py-3 sm:px-5">
      <h2 className="text-sm font-semibold text-ink">{title}</h2>
      {action}
    </header>
    <div className="p-4 sm:p-5">{children}</div>
  </section>
);

export interface BarDatum {
  label: string;
  /** Segments empilés, du bas vers le haut */
  parts: { value: number; key: string }[];
}

/**
 * Histogramme simple (une échelle, segments empilés optionnels).
 * Survol : infobulle native avec les valeurs.
 */
export const BarChart: React.FC<{
  data: BarDatum[];
  series: { key: string; label: string; className: string }[];
  unit?: string;
  height?: number;
}> = ({ data, series, unit = '', height = 160 }) => {
  const totals = data.map((d) => d.parts.reduce((s, p) => s + p.value, 0));
  const max = Math.max(1, ...totals);
  const label = (k: string) => series.find((s) => s.key === k)?.label ?? k;
  return (
    <figure>
      {series.length > 1 && (
        <figcaption className="mb-3 flex flex-wrap gap-4 text-xs text-stone-600">
          {series.map((s) => (
            <span key={s.key} className="flex items-center gap-1.5">
              <span className={cn('h-2.5 w-2.5 rounded-sm', s.className)} />
              {s.label}
            </span>
          ))}
        </figcaption>
      )}
      <div
        className="flex items-end gap-1 border-b border-stone-200 sm:gap-2"
        style={{ height }}
        role="img"
        aria-label={data
          .map((d, i) => `${d.label} : ${totals[i]}${unit}`)
          .join(', ')}
      >
        {data.map((d, i) => (
          <div
            key={d.label + i}
            className="group relative flex h-full min-w-0 flex-1 flex-col justify-end"
            title={`${d.label} — ${d.parts
              .map((p) => `${label(p.key)} : ${p.value}${unit}`)
              .join(', ')}`}
          >
            <div className="flex flex-col-reverse gap-[2px]">
              {d.parts.map((p, pi) =>
                p.value > 0 ? (
                  <div
                    key={p.key}
                    className={cn(
                      series.find((s) => s.key === p.key)?.className,
                      pi === d.parts.length - 1 ||
                        d.parts.slice(pi + 1).every((x) => x.value === 0)
                        ? 'rounded-t-[4px]'
                        : '',
                      'group-hover:opacity-80'
                    )}
                    style={{ height: `${(p.value / max) * (height - 4)}px` }}
                  />
                ) : null
              )}
            </div>
          </div>
        ))}
      </div>
      <div className="mt-1.5 flex gap-1 sm:gap-2">
        {data.map((d, i) => (
          <span
            key={d.label + i}
            className="min-w-0 flex-1 truncate text-center text-[11px] text-stone-500"
          >
            {d.label}
          </span>
        ))}
      </div>
    </figure>
  );
};

export const EmptyNote: React.FC<{ children: React.ReactNode }> = ({
  children,
}) => <p className="py-4 text-center text-sm text-stone-500">{children}</p>;

export const fmtDate = (d: string | Date | null | undefined) =>
  d
    ? new Date(d).toLocaleDateString('fr-FR', {
        day: 'numeric',
        month: 'short',
      })
    : '—';
