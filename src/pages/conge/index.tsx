import {
  BarChart,
  EmptyNote,
  fmtDate,
  KpiTile,
  Panel,
  useDashboard,
} from '@/components/dashboard/Kpi';
import CongeAppShell from '@/components/layout/CongeAppShell';
import { usePermissions } from '@/hooks/useAuth';
import { PERMISSIONS as P } from '@/lib/rbac';
import Link from 'next/link';
import React from 'react';

interface CongeKpis {
  pending: number;
  approvedMonth: number;
  refusedMonth: number;
  onLeaveCount: number;
  onLeave: { id: string; name: string; until: string }[];
  upcoming: { id: string; name: string; from: string; to: string; days: number }[];
  daysTakenYear: number;
  avgBalance: number | null;
  byMonth: { label: string; value: number }[];
}

const CongeDashboard: React.FC = () => {
  const { data, error, loading } = useDashboard<CongeKpis>('conge');
  const { hasAnyPermission } = usePermissions();
  const canTreat = hasAnyPermission([P.CONGE_TRAITEMENT, P.MODULE_ADMIN]);
  const canRequest = hasAnyPermission([P.CONGE_REQUEST, P.MODULE_ADMIN]);

  return (
    <CongeAppShell
      title="Tableau de bord"
      description="Situation des congés aujourd’hui"
      actions={
        canRequest ? (
          <Link
            href="/conge/demandes-conge"
            className="rounded-lg bg-canopy-900 px-4 py-2.5 text-sm font-medium text-white hover:bg-canopy-800"
          >
            Nouvelle demande
          </Link>
        ) : undefined
      }
    >
      {error && (
        <p className="mb-4 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          {error}
        </p>
      )}
      <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        <KpiTile
          label="Demandes en attente"
          value={data?.pending ?? '—'}
          hint="À valider ou approuver"
          href={canTreat ? '/conge/traitement-demandes' : undefined}
          attention={!!data && data.pending > 0}
          loading={loading}
        />
        <KpiTile
          label="Agents en congé aujourd’hui"
          value={data?.onLeaveCount ?? '—'}
          loading={loading}
        />
        <KpiTile
          label="Décisions ce mois"
          value={data ? data.approvedMonth + data.refusedMonth : '—'}
          hint={
            data
              ? `${data.approvedMonth} approuvée(s), ${data.refusedMonth} refusée(s)`
              : undefined
          }
          loading={loading}
        />
        <KpiTile
          label="Jours pris cette année"
          value={data?.daysTakenYear ?? '—'}
          hint={
            data?.avgBalance != null
              ? `Solde moyen restant : ${data.avgBalance} j`
              : undefined
          }
          loading={loading}
        />
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-3">
        <Panel title="Jours de congé approuvés, 12 derniers mois" className="lg:col-span-2">
          {data ? (
            <BarChart
              unit=" j"
              series={[{ key: 'v', label: 'Jours', className: 'bg-canopy-700' }]}
              data={data.byMonth.map((m) => ({
                label: m.label,
                parts: [{ key: 'v', value: m.value }],
              }))}
            />
          ) : (
            <div className="h-40 animate-pulse rounded bg-stone-50" />
          )}
        </Panel>

        <Panel title="En congé aujourd’hui">
          {data && data.onLeave.length === 0 ? (
            <EmptyNote>Personne n’est en congé aujourd’hui.</EmptyNote>
          ) : (
            <ul className="divide-y divide-stone-100">
              {data?.onLeave.slice(0, 8).map((p) => (
                <li key={p.id} className="flex justify-between gap-3 py-2 text-sm">
                  <span className="truncate text-ink">{p.name}</span>
                  <span className="shrink-0 text-stone-500">
                    jusqu’au {fmtDate(p.until)}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>

      <Panel title="Départs des 14 prochains jours" className="mt-4">
        {data && data.upcoming.length === 0 ? (
          <EmptyNote>Aucun départ en congé prévu dans les 14 jours.</EmptyNote>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full text-sm">
              <thead className="text-left text-xs text-stone-500">
                <tr>
                  <th className="py-2 pr-4 font-medium">Agent</th>
                  <th className="py-2 pr-4 font-medium">Du</th>
                  <th className="py-2 pr-4 font-medium">Au</th>
                  <th className="py-2 text-right font-medium">Jours</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100">
                {data?.upcoming.map((u) => (
                  <tr key={u.id}>
                    <td className="py-2 pr-4 text-ink">{u.name}</td>
                    <td className="py-2 pr-4 text-stone-600">{fmtDate(u.from)}</td>
                    <td className="py-2 pr-4 text-stone-600">{fmtDate(u.to)}</td>
                    <td className="py-2 text-right text-ink">{u.days}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>
    </CongeAppShell>
  );
};

export default CongeDashboard;
