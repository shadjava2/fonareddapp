import {
  BarChart,
  EmptyNote,
  KpiTile,
  Panel,
  useDashboard,
} from '@/components/dashboard/Kpi';
import PersonnelLayout from '@/components/layout/PersonnelLayout';
import { formatPointageDateTimeFR } from '@/lib/formatDate';
import Link from 'next/link';
import React from 'react';

interface PersonnelKpis {
  agents: number;
  presentToday: number;
  absentToday: number;
  lateToday: number;
  presenceRate: number | null;
  lateFrom: string;
  lastEventAt: string | null;
  lastEventSource: string | null;
  days: { label: string; present: number; late: number }[];
  absentFrom?: string;
  onLeaveToday?: number;
  lateList: { name: string; time: string; beyond?: boolean }[];
}

const SOURCE: Record<string, string> = {
  ivms_csv: 'import iVMS',
  ivms_push: 'envoi iVMS',
  isapi: 'lecteur',
  manual: 'saisie manuelle',
};

const PersonnelDashboard: React.FC = () => {
  const { data, error, loading } = useDashboard<PersonnelKpis>('personnel');
  const stale =
    data?.lastEventAt &&
    Date.now() - new Date(data.lastEventAt).getTime() > 24 * 3600 * 1000;

  return (
    <PersonnelLayout
      title="Tableau de bord"
      description="Présences du jour d’après les pointages reçus"
      actions={
        <Link
          href="/personnel/hikvision-ingest"
          className="rounded-lg bg-canopy-900 px-4 py-2.5 text-sm font-medium text-white hover:bg-canopy-800"
        >
          Importer des pointages
        </Link>
      }
    >
      {error && (
        <p className="mb-4 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          {error}
        </p>
      )}
      {stale && (
        <p className="mb-4 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          Dernier pointage reçu le {formatPointageDateTimeFR(data!.lastEventAt!)} : les
          chiffres du jour sont incomplets tant que les pointages récents ne sont
          pas importés.
        </p>
      )}
      <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        <KpiTile
          label="Taux de présence"
          value={data?.presenceRate != null ? `${data.presenceRate} %` : '—'}
          hint={data ? `${data.presentToday} sur ${data.agents} agents` : undefined}
          loading={loading}
        />
        <KpiTile
          label="Présents aujourd’hui"
          value={data?.presentToday ?? '—'}
          href="/personnel/events"
          loading={loading}
        />
        <KpiTile
          label="Retards aujourd’hui"
          value={data?.lateToday ?? '—'}
          hint={data ? `Arrivée à partir de ${data.lateFrom}` : undefined}
          href="/personnel/presence-monitoring"
          attention={!!data && data.lateToday > 0}
          loading={loading}
        />
        <KpiTile
          label="Sans pointage aujourd’hui"
          value={data?.absentToday ?? '—'}
          hint={
            data?.onLeaveToday
              ? `Hors ${data.onLeaveToday} agent(s) en congé`
              : 'Absents ou en mission'
          }
          href="/personnel/presence-monitoring"
          loading={loading}
        />
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-3">
        <Panel title="Présences, 10 derniers jours ouvrables" className="lg:col-span-2">
          {data ? (
            <BarChart
              series={[
                { key: 'ok', label: 'À l’heure', className: 'bg-canopy-700' },
                { key: 'late', label: 'En retard', className: 'bg-amber-400' },
              ]}
              data={data.days.slice(-10).map((d) => ({
                label: d.label,
                parts: [
                  { key: 'ok', value: d.present - d.late },
                  { key: 'late', value: d.late },
                ],
              }))}
            />
          ) : (
            <div className="h-40 animate-pulse rounded bg-stone-50" />
          )}
        </Panel>

        <Panel title="Arrivés en retard aujourd’hui">
          {data && data.lateList.length === 0 ? (
            <EmptyNote>Aucun retard enregistré aujourd’hui.</EmptyNote>
          ) : (
            <ul className="divide-y divide-stone-100">
              {data?.lateList.map((l) => (
                <li key={l.name} className="flex justify-between gap-3 py-2 text-sm">
                  <span className="truncate text-ink">{l.name}</span>
                  <span className="tabular shrink-0 text-amber-700">
                    {l.time}
                    {l.beyond ? (
                      <span className="ml-2 text-xs text-red-700">hors délai</span>
                    ) : null}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>

      <p className="mt-4 text-xs text-stone-500">
        Dernier pointage reçu :{' '}
        {data?.lastEventAt
          ? `${formatPointageDateTimeFR(data.lastEventAt)}${
              data.lastEventSource && SOURCE[data.lastEventSource]
                ? ` (${SOURCE[data.lastEventSource]})`
                : ''
            }`
          : 'aucun'}
        .{' '}
        <Link href="/personnel/hikvision-ingest" className="text-canopy-700 hover:underline">
          Importer le dernier rapport iVMS
        </Link>
      </p>
    </PersonnelLayout>
  );
};

export default PersonnelDashboard;
