import { useAuth, usePermissions } from '@/hooks/useAuth';
import { currentNavItem } from '@/lib/navigation';
import { ADMIN_ZONE_PERMISSIONS } from '@/lib/rbac';
import { useRouter } from 'next/router';
import React, { useEffect } from 'react';
import { AccessGate } from './AccessGate';
import ModuleShell from './ModuleShell';

interface AdminLayoutProps {
  children: React.ReactNode;
  title?: string;
  description?: string;
  actions?: React.ReactNode;
}

const AdminLayout: React.FC<AdminLayoutProps> = ({
  children,
  title = 'Administration',
  description,
  actions,
}) => {
  const { user, loading } = useAuth();
  const { hasAnyPermission } = usePermissions();
  const router = useRouter();
  // Zone admin + droit propre à la page (plan de navigation)
  const page = currentNavItem(router.pathname);
  const allowed =
    hasAnyPermission(ADMIN_ZONE_PERMISSIONS) &&
    (!page?.anyOf?.length || hasAnyPermission(page.anyOf));

  useEffect(() => {
    if (loading) return;
    if (!user) void router.replace('/');
    else if (!allowed) void router.replace('/home');
  }, [loading, user, allowed, router]);

  if (loading || !user || !allowed) {
    return (
      <AccessGate
        loading={loading || !user}
        message="Votre compte n’a pas accès à l’administration."
      />
    );
  }

  return (
    <ModuleShell title={title} description={description} actions={actions}>
      {children}
    </ModuleShell>
  );
};

export default AdminLayout;
