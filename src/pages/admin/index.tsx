import {
  BarChart,
  KpiTile,
  Panel,
  useDashboard,
} from '@/components/dashboard/Kpi';
import AdminLayout from '@/components/layout/AdminLayout';
import Link from 'next/link';
import React from 'react';

interface AdminKpis {
  users: number;
  active: number;
  locked: number;
  noRole: number;
  mustChange: number;
  services: number;
  sites: number;
  roles: number;
  activeUsers7d: number;
  logins7d: number;
  days: { label: string; value: number }[];
}

const AdminDashboard: React.FC = () => {
  const { data, error, loading } = useDashboard<AdminKpis>('admin');

  const todo = data
    ? [
        data.noRole > 0 && {
          text: `${data.noRole} compte(s) sans rôle : ces personnes ne voient aucun module.`,
          href: '/admin/users',
        },
        data.mustChange > 0 && {
          text: `${data.mustChange} compte(s) n’ont pas encore choisi leur mot de passe.`,
          href: '/admin/users',
        },
        data.locked > 0 && {
          text: `${data.locked} compte(s) verrouillé(s).`,
          href: '/admin/users',
        },
      ].filter(Boolean) as { text: string; href: string }[]
    : [];

  return (
    <AdminLayout title="Tableau de bord" description="Comptes, accès et structure">
      {error && (
        <p className="mb-4 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          {error}
        </p>
      )}
      <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        <KpiTile
          label="Comptes actifs"
          value={data?.active ?? '—'}
          hint={data ? `${data.users} comptes au total` : undefined}
          href="/admin/users"
          loading={loading}
        />
        <KpiTile
          label="Utilisateurs connectés (7 j)"
          value={data?.activeUsers7d ?? '—'}
          hint={data ? `${data.logins7d} connexions` : undefined}
          loading={loading}
        />
        <KpiTile
          label="Comptes à régulariser"
          value={data ? data.noRole + data.locked : '—'}
          hint="Sans rôle ou verrouillés"
          href="/admin/users"
          attention={!!data && data.noRole + data.locked > 0}
          loading={loading}
        />
        <KpiTile
          label="Structure"
          value={data ? `${data.services} services` : '—'}
          hint={data ? `${data.sites} sites, ${data.roles} rôles` : undefined}
          href="/admin/services"
          loading={loading}
        />
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-3">
        <Panel title="Connexions, 7 derniers jours" className="lg:col-span-2">
          {data ? (
            <BarChart
              series={[{ key: 'v', label: 'Connexions', className: 'bg-canopy-700' }]}
              data={data.days.map((d) => ({
                label: d.label,
                parts: [{ key: 'v', value: d.value }],
              }))}
            />
          ) : (
            <div className="h-40 animate-pulse rounded bg-stone-50" />
          )}
        </Panel>
        <Panel title="À faire">
          {data && todo.length === 0 ? (
            <p className="py-4 text-center text-sm text-stone-500">
              Tous les comptes sont en ordre.
            </p>
          ) : (
            <ul className="space-y-2">
              {todo.map((t) => (
                <li key={t.text}>
                  <Link
                    href={t.href}
                    className="block rounded-lg border border-amber-200 bg-amber-50 px-3 py-2.5 text-sm text-amber-900 hover:border-amber-300"
                  >
                    {t.text}
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>
    </AdminLayout>
  );
};

export default AdminDashboard;
