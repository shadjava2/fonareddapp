import { currentNavItem } from '@/lib/navigation';
import { useRouter } from 'next/router';
import { useAuth, usePermissions } from '@/hooks/useAuth';
import { apiGet } from '@/lib/fetcher';
import { PERMISSIONS } from '@/lib/rbac';
import React, { useCallback, useEffect, useState } from 'react';
import { AccessGate } from './AccessGate';
import ModuleShell from './ModuleShell';

interface PersonnelLayoutProps {
  children: React.ReactNode;
  title: string;
  description?: string;
  actions?: React.ReactNode;
}

interface HikvisionConfig {
  ip: string;
  port: number;
}

const PersonnelLayout: React.FC<PersonnelLayoutProps> = ({
  children,
  title,
  description,
  actions,
}) => {
  const [readerConfig, setReaderConfig] = useState<HikvisionConfig | null>(
    null
  );
  const { user, loading } = useAuth();
  const { hasAnyPermission } = usePermissions();
  const navPage = currentNavItem(useRouter().pathname);
  const allowed =
    hasAnyPermission([PERMISSIONS.MODULE_PERSONNEL, PERMISSIONS.MODULE_ADMIN]) &&
    (!navPage?.anyOf?.length || hasAnyPermission(navPage.anyOf));

  const fetchReaderConfig = useCallback(() => {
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
    if (user && allowed) fetchReaderConfig();
  }, [user, allowed, fetchReaderConfig]);

  useEffect(() => {
    const onConfigUpdated = () => fetchReaderConfig();
    window.addEventListener('personnel:config-updated', onConfigUpdated);
    return () =>
      window.removeEventListener('personnel:config-updated', onConfigUpdated);
  }, [fetchReaderConfig]);

  if (loading) return <AccessGate loading />;
  if (!user || !allowed) {
    return (
      <AccessGate
        needsLogin={!user}
        message={
          !user
            ? 'Connectez-vous pour ouvrir le module Personnel.'
            : 'Votre rôle ne donne pas accès au module Personnel.'
        }
      />
    );
  }

  const portSuffix =
    readerConfig && readerConfig.port !== 80 ? `:${readerConfig.port}` : '';

  return (
    <ModuleShell
      title={title}
      description={description}
      actions={actions}
      topbarExtra={
        <span
          className="flex items-center gap-2 rounded-full bg-stone-100 px-3 py-1 text-xs text-stone-600"
          title="Adresse du lecteur configurée"
        >
          <span className="h-1.5 w-1.5 rounded-full bg-leaf-500" aria-hidden />
          Lecteur {readerConfig ? `${readerConfig.ip}${portSuffix}` : '—'}
        </span>
      }
    >
      {children}
    </ModuleShell>
  );
};

export default PersonnelLayout;
