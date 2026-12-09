import TraitementAlarmManager from '@/components/global/TraitementAlarmManager';
import { AlarmProvider, useAlarm } from '@/contexts/AlarmContext';
import { useTraitementCount } from '@/hooks/useTraitementCount';
import { UserProfile } from '@/lib/auth';
import { currentNavItem } from '@/lib/navigation';
import { canAccessCongeModule, hasAnyPermission } from '@/lib/rbac';
import { useRouter } from 'next/router';
import React from 'react';
import { useAuth } from '../../hooks/useAuth';
import { AccessGate } from './AccessGate';
import ModuleShell from './ModuleShell';

interface CongeAppShellProps {
  children: React.ReactNode;
  title?: string;
  description?: string;
  actions?: React.ReactNode;
}

const CongeInner: React.FC<CongeAppShellProps> = ({
  children,
  title,
  description,
  actions,
}) => {
  const count = useTraitementCount();
  const { isAlarmPlaying } = useAlarm();
  return (
    <ModuleShell
      title={title}
      description={description}
      actions={actions}
      badges={{ traitement: count }}
      badgePulse={isAlarmPlaying}
      showNotifications
    >
      {children}
    </ModuleShell>
  );
};

const CongeAppShell: React.FC<CongeAppShellProps> = (props) => {
  const { user, loading } = useAuth();
  const router = useRouter();
  const profile = user as unknown as UserProfile | null;
  const canConge = canAccessCongeModule(profile);

  // Les droits de chaque page sont ceux déclarés dans le plan de navigation
  const page = currentNavItem(router.pathname);
  const canCurrentRoute =
    page?.anyOf?.length && page.href !== '/conge'
      ? hasAnyPermission(profile, page.anyOf)
      : canConge;

  if (loading) return <AccessGate loading />;

  if (!user || !canConge || !canCurrentRoute) {
    return (
      <AccessGate
        needsLogin={!user}
        message={
          user
            ? 'Votre rôle ne donne pas accès à cette page du module Congés.'
            : 'Connectez-vous pour ouvrir le module Congés.'
        }
      />
    );
  }

  return (
    <AlarmProvider>
      <TraitementAlarmManager />
      <CongeInner {...props} />
    </AlarmProvider>
  );
};

export default CongeAppShell;
