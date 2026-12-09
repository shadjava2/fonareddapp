import { currentNavItem } from '@/lib/navigation';
import { useRouter } from 'next/router';
import { useAuth, usePermissions } from '@/hooks/useAuth';
import { PERMISSIONS } from '@/lib/rbac';
import React from 'react';
import { AccessGate } from './AccessGate';
import ModuleShell from './ModuleShell';

interface PersonnelLayoutProps {
  children: React.ReactNode;
  title: string;
  description?: string;
  actions?: React.ReactNode;
}

/**
 * Module Personnel : les pointages arrivent uniquement par import des
 * rapports CSV exportés depuis iVMS-4200 (l'application est hébergée dans
 * le cloud et ne joint plus le lecteur sur le réseau local).
 */
const PersonnelLayout: React.FC<PersonnelLayoutProps> = ({
  children,
  title,
  description,
  actions,
}) => {
  const { user, loading } = useAuth();
  const { hasAnyPermission } = usePermissions();
  const navPage = currentNavItem(useRouter().pathname);
  const allowed =
    hasAnyPermission([PERMISSIONS.MODULE_PERSONNEL, PERMISSIONS.MODULE_ADMIN]) &&
    (!navPage?.anyOf?.length || hasAnyPermission(navPage.anyOf));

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

  return (
    <ModuleShell title={title} description={description} actions={actions}>
      {children}
    </ModuleShell>
  );
};

export default PersonnelLayout;
