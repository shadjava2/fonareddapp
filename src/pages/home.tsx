import ForcePasswordModal from '@/components/auth/ForcePasswordModal';
import AppShell from '@/components/layout/AppShell';
import { useAuth, usePermissions } from '@/hooks/useAuth';
import { visibleGroups, visibleModules, type ModuleKey } from '@/lib/navigation';
import { ChevronRightIcon } from '@heroicons/react/24/outline';
import Link from 'next/link';
import { formatDateTimeFR } from '@/lib/formatDate';
import { apiGet } from '@/lib/fetcher';
import type { LoginHistoryEntry } from '@/lib/login-history-types';
import { useRouter } from 'next/router';
import React, { useCallback, useEffect, useMemo, useState } from 'react';

/** Raccourcis proposés sur l'accueil, par module (filtrés selon les droits) */
const QUICK: Partial<Record<ModuleKey, string[]>> = {
  conge: [
    '/conge/demandes-conge',
    '/conge/traitement-demandes',
    '/conge/retour-conge',
    '/conge/repertoire-personnel',
  ],
  personnel: [
    '/personnel/events',
    '/personnel/presence-monitoring',
    '/personnel/hikvision-ingest',
    '/personnel/reports',
  ],
  admin: ['/admin/users', '/admin/roles-permissions', '/admin/services'],
};

const HomePage: React.FC = () => {
  const { user } = useAuth();
  const { hasAnyPermission } = usePermissions();
  const router = useRouter();
  const [loginHistory, setLoginHistory] = useState<LoginHistoryEntry[] | null>(
    null
  );
  const [historyError, setHistoryError] = useState<string | null>(null);

  const loadLoginHistory = useCallback(async () => {
    try {
      const res = await apiGet<{
        success: boolean;
        entries?: LoginHistoryEntry[];
        message?: string;
      }>('/api/auth/login-history');
      if (res.success && res.entries) {
        setLoginHistory(res.entries);
        setHistoryError(null);
      } else {
        setLoginHistory([]);
        setHistoryError(res.message || 'Historique indisponible');
      }
    } catch {
      setLoginHistory([]);
      setHistoryError('Impossible de charger l’historique de connexion.');
    }
  }, []);

  useEffect(() => {
    if (user) void loadLoginHistory();
  }, [user, loadLoginHistory]);

  const lastLoginLabel = useMemo(() => {
    if (loginHistory === null) return '…';
    if (loginHistory.length === 0) return '—';
    return formatDateTimeFR(loginHistory[0].datecreate);
  }, [loginHistory]);

  const handlePasswordSuccess = () => {
    router.reload(); // Recharger pour mettre à jour les données utilisateur
  };

  const handlePasswordError = (message: string) => {
    console.error('Erreur lors de la configuration du mot de passe:', message);
  };

  const modules = visibleModules(hasAnyPermission);
  const firstName =
    user?.prenom?.trim() || user?.nom?.trim() || user?.username || '';
  const hour = new Date().getHours();
  const greeting = hour < 12 ? 'Bonjour' : hour < 18 ? 'Bon après-midi' : 'Bonsoir';

  return (
    <AppShell>
      <div className="mx-auto max-w-5xl space-y-8">
        <header className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight text-ink sm:text-3xl">
              {greeting}
              {firstName ? `, ${firstName}` : ''}
            </h1>
            <p className="mt-1 text-sm text-stone-600">
              {user?.roleNom?.trim() || 'Aucun rôle attribué'}. Dernière
              connexion : {lastLoginLabel}
            </p>
          </div>
          <p className="hidden text-xs text-stone-500 sm:block">
            Astuce : <kbd className="rounded bg-white px-1.5 py-0.5 ring-1 ring-stone-200">Ctrl K</kbd>{' '}
            pour ouvrir n’importe quelle page
          </p>
        </header>

        {modules.length === 0 ? (
          <div className="rounded-xl border border-amber-200 bg-amber-50 p-6 text-sm text-amber-900">
            Votre compte n’a encore accès à aucun module. Demandez à un
            administrateur de vous attribuer un rôle.
          </div>
        ) : (
          <section aria-label="Modules" className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {modules.map((m) => {
              const Icon = m.icon;
              const shortcuts = visibleGroups(m, hasAnyPermission)
                .flatMap((g) => g.items)
                .filter((i) => QUICK[m.key]?.includes(i.href))
                .slice(0, 4);
              return (
                <article
                  key={m.key}
                  className="flex flex-col rounded-xl border border-stone-200 bg-white"
                >
                  <Link
                    href={m.href}
                    className="group flex items-start gap-4 rounded-t-xl p-5 hover:bg-leaf-50"
                  >
                    <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-canopy-900 text-leaf-300">
                      <Icon className="h-6 w-6" />
                    </span>
                    <span className="min-w-0">
                      <span className="block text-lg font-semibold text-ink group-hover:text-canopy-800">
                        {m.label}
                      </span>
                      <span className="mt-0.5 block text-sm text-stone-600">
                        {m.description}
                      </span>
                    </span>
                  </Link>
                  {shortcuts.length > 0 && (
                    <ul className="mt-auto divide-y divide-stone-100 border-t border-stone-100">
                      {shortcuts.map((s) => {
                        const SIcon = s.icon;
                        return (
                          <li key={s.href}>
                            <Link
                              href={s.href}
                              className="flex items-center gap-3 px-5 py-3 text-sm text-stone-700 hover:bg-stone-50 hover:text-ink"
                            >
                              <SIcon className="h-5 w-5 shrink-0 text-stone-400" />
                              <span className="flex-1">{s.label}</span>
                              <ChevronRightIcon className="h-4 w-4 text-stone-300" />
                            </Link>
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </article>
              );
            })}
          </section>
        )}

        <details className="group rounded-xl border border-stone-200 bg-white">
          <summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-5 py-4">
            <span>
              <span className="block font-medium text-ink">
                Mes dernières connexions
              </span>
              <span className="block text-sm text-stone-600">
                Une connexion inconnue ? Changez votre mot de passe depuis votre
                profil et prévenez un administrateur.
              </span>
            </span>
            <ChevronRightIcon className="h-5 w-5 shrink-0 text-stone-400 transition-transform group-open:rotate-90" />
          </summary>
          {historyError && (
            <div className="border-t border-amber-100 bg-amber-50 px-5 py-3 text-sm text-amber-900">
              {historyError}
            </div>
          )}
          <div className="overflow-x-auto border-t border-stone-100">
            <table className="min-w-full text-sm">
              <thead className="bg-stone-50 text-left text-xs text-stone-500">
                <tr>
                  <th scope="col" className="px-5 py-2.5 font-medium">Date et heure</th>
                  <th scope="col" className="px-5 py-2.5 font-medium">Adresse IP</th>
                  <th scope="col" className="px-5 py-2.5 font-medium">Navigateur / appareil</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100">
                {loginHistory === null ? (
                  <tr>
                    <td colSpan={3} className="px-5 py-6 text-center text-stone-500">
                      Chargement…
                    </td>
                  </tr>
                ) : loginHistory.length === 0 ? (
                  <tr>
                    <td colSpan={3} className="px-5 py-6 text-center text-stone-500">
                      Aucune connexion enregistrée pour le moment.
                    </td>
                  </tr>
                ) : (
                  loginHistory.map((row) => (
                    <tr key={row.id}>
                      <td className="whitespace-nowrap px-5 py-2.5 text-ink">
                        {formatDateTimeFR(row.datecreate)}
                      </td>
                      <td className="px-5 py-2.5 text-stone-700">{row.ipAddress || '—'}</td>
                      <td className="max-w-md truncate px-5 py-2.5 text-stone-600" title={row.userAgent || ''}>
                        {row.userAgent || '—'}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </details>
      </div>

      {/* Modal pour forcer le changement de mot de passe */}
      {user && user.initPassword === 0 && (
        <ForcePasswordModal
          isOpen={true}
          username={user.username}
          onSuccess={handlePasswordSuccess}
          onError={handlePasswordError}
        />
      )}
    </AppShell>
  );
};

export default HomePage;
