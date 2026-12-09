import type { UserProfile } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { hasAnyPermission, PERMISSIONS as P } from '@/lib/rbac';

/** Permissions donnant une vue transversale sur toutes les demandes. */
export const CONGE_VIEW_ALL_PERMS = [
  P.CONGE_DEMANDES_ALL,
  P.CONGE_TRAITEMENT_VIEW_ALL,
  P.CONGE_MANAGE,
  P.MODULE_ADMIN,
];

/** Droits de la page Saisie manuelle (création, modification, justificatifs). */
export const MANUAL_ENTRY_PERMS = [
  P.CONGE_MANAGE,
  P.CONGE_TRAITEMENT,
  P.CONGE_TRAITEMENT_ACT,
  P.MODULE_ADMIN,
];

export type DemandeAccess = {
  exists: boolean;
  /** Le demandeur (ou la personne qui a saisi la demande) */
  isOwner: boolean;
  /** Validateur assigné à au moins une phase de la demande */
  isValidator: boolean;
  /** Vue transversale (RH / admin) */
  isManager: boolean;
  canView: boolean;
};

/**
 * Droit d'accès à UNE demande de congé (et donc à ses justificatifs,
 * traitements et observations) : principe du moindre privilège.
 */
export async function getDemandeAccess(
  user: UserProfile,
  demandeId: number | bigint | string
): Promise<DemandeAccess> {
  const none: DemandeAccess = {
    exists: false,
    isOwner: false,
    isValidator: false,
    isManager: false,
    canView: false,
  };
  if (!prisma || !demandeId) return none;
  const id = BigInt(String(demandeId));
  const uid = BigInt(String(user.id));
  const [demande, validatorCount] = await Promise.all([
    prisma.congedemande.findUnique({
      where: { id },
      select: { id: true, usercreateid: true, idremplacant: true, section: true },
    }),
    (prisma as any).congetraitements.count({
      where: { fkDemande: id, userupdateid: uid },
    }) as Promise<number>,
  ]);
  if (!demande) return none;
  const isOwner = demande.usercreateid != null && demande.usercreateid === uid;
  const isValidator =
    validatorCount > 0 ||
    (demande.idremplacant != null && demande.idremplacant === uid);
  // Saisie manuelle : gérée par ceux qui ont le droit de saisir (RH / validateurs)
  const isManualEntry = String(demande.section || '').startsWith('Saisie manuelle');
  const isManager =
    hasAnyPermission(user, CONGE_VIEW_ALL_PERMS) ||
    (isManualEntry && hasAnyPermission(user, MANUAL_ENTRY_PERMS));
  return {
    exists: true,
    isOwner,
    isValidator,
    isManager,
    canView: isOwner || isValidator || isManager,
  };
}
