import { canAccessCongeModule } from '@/lib/rbac';
import { useAuth } from '@/hooks/useAuth';
import type { UserProfile } from '@/lib/auth';
import React from 'react';
import ModuleShell from './ModuleShell';

interface AppShellProps {
  children: React.ReactNode;
  title?: string;
  description?: string;
  actions?: React.ReactNode;
}

/** Coque des pages générales (accueil, pages admin héritées). */
const AppShell: React.FC<AppShellProps> = ({
  children,
  title,
  description,
  actions,
}) => {
  const { user } = useAuth();
  return (
    <ModuleShell
      title={title}
      description={description}
      actions={actions}
      showNotifications={canAccessCongeModule(
        user as unknown as UserProfile | null
      )}
    >
      {children}
    </ModuleShell>
  );
};

export default AppShell;
