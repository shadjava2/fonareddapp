import { useAuth, usePermissions } from '@/hooks/useAuth';
import { apiGet } from '@/lib/fetcher';
import { PERMISSIONS } from '@/lib/rbac';
import Link from 'next/link';
import React, { useEffect, useState } from 'react';
import PersonnelSidebar from './PersonnelSidebar';

interface PersonnelLayoutProps {
  children: React.ReactNode;
  title: string;
  description?: string;
}

interface HikvisionConfig {
  ip: string;
  port: number;
}

const PersonnelLayout: React.FC<PersonnelLayoutProps> = ({
  children,
  title,
  description,
}) => {
  const [readerConfig, setReaderConfig] = useState<HikvisionConfig | null>(
    null
  );

  const fetchReaderConfig = React.useCallback(() => {
    apiGet<{ success: boolean; config?: HikvisionConfig }>(
      '/api/hikvision/config'
    )
      .then((res) => {
        if (res.success && res.config) {
          const { ip, port } = res.config;
          setReaderConfig({ ip, port });
        }
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    fetchReaderConfig();
  }, [fetchReaderConfig]);

  useEffect(() => {
    const onConfigUpdated = () => fetchReaderConfig();
    window.addEventListener('personnel:config-updated', onConfigUpdated);
    return () =>
      window.removeEventListener('personnel:config-updated', onConfigUpdated);
  }, [fetchReaderConfig]);

  const portSuffix =
    readerConfig && readerConfig.port !== 80 ? `:${readerConfig.port}` : '';
  const readerLabel = readerConfig
    ? `Lecteur: ${readerConfig.ip}${portSuffix}`
    : 'Lecteur: —';

  const { user, loading } = useAuth();
  const { hasAnyPermission } = usePermissions();
  const allowed = hasAnyPermission([
    PERMISSIONS.MODULE_PERSONNEL,
    PERMISSIONS.MODULE_ADMIN,
  ]);

  if (!loading && (!user || !allowed)) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center gap-4 bg-gray-50 px-4 text-center">
        <p className="text-sm text-gray-700">
          {!user
            ? 'Connexion requise pour le module personnel.'
            : 'Votre rôle ne permet pas d’accéder au module personnel.'}
        </p>
        <Link
          href="/home"
          className="text-sm font-medium text-blue-600 hover:text-blue-800"
        >
          Retour au tableau de bord
        </Link>
      </div>
    );
  }

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gray-50">
        <p className="text-sm text-gray-500">Chargement…</p>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gray-50">
      <div className="flex">
        {/* Sidebar */}
        <div className="hidden md:flex md:w-64 md:shrink-0 md:flex-col">
          <div className="flex flex-col flex-grow pt-5 bg-white border-r border-gray-200">
            <PersonnelSidebar />
          </div>
        </div>

        {/* Contenu principal */}
        <div className="flex flex-col flex-1 min-w-0">
          {/* Header */}
          <div className="bg-white shadow-sm border-b border-gray-200">
            <div className="px-6 py-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="min-w-0">
                  <h1 className="text-2xl font-bold text-gray-900">{title}</h1>
                  {description && (
                    <p className="text-sm text-gray-600 mt-1">{description}</p>
                  )}
                </div>
                <div className="flex items-center space-x-4">
                  <div className="flex items-center">
                    <div className="w-2 h-2 bg-green-500 rounded-full mr-2"></div>
                    <span className="text-sm text-gray-600 whitespace-nowrap">{readerLabel}</span>
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Contenu */}
          <main className="flex-1 min-w-0 p-6 break-words">{children}</main>
        </div>
      </div>

      {/* Mobile sidebar */}
      <div className="md:hidden">
        {/* Ici vous pourriez ajouter un menu mobile si nécessaire */}
      </div>
    </div>
  );
};

export default PersonnelLayout;
