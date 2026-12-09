import type { NextApiHandler, NextApiRequest, NextApiResponse } from 'next';
import {
  getTokenFromRequest,
  getUserFromToken,
  invalidateUserProfileCache,
  type UserProfile,
} from './auth';
import { hasAnyPermission } from './rbac';

type ApiMsg = { success: boolean; message?: string };

export async function requireApiUser(
  req: NextApiRequest,
  res: NextApiResponse<ApiMsg>
): Promise<UserProfile | null> {
  const token = getTokenFromRequest(req);
  if (!token) {
    res.status(401).json({ success: false, message: 'Non authentifié' });
    return null;
  }
  const user = await getUserFromToken(token);
  if (!user) {
    res.status(401).json({ success: false, message: 'Session invalide ou expirée' });
    return null;
  }
  return user;
}

/** Au moins une permission requise (codes `permissions.nom`). */
export async function requireApiPermissions(
  req: NextApiRequest,
  res: NextApiResponse<ApiMsg>,
  anyOf: string[]
): Promise<UserProfile | null> {
  const user = await requireApiUser(req, res);
  if (!user) return null;
  // Toute écriture sur les droits/rôles/utilisateurs vide le cache des profils
  if (
    req.method !== 'GET' &&
    /^\/api\/(admin\/(users|roles|roles-permissions|permissions|droits-services|services)|rbac\/)/.test(
      req.url || ''
    )
  ) {
    invalidateUserProfileCache();
  }
  if (!hasAnyPermission(user, anyOf)) {
    res.status(403).json({
      success: false,
      message: 'Accès refusé : droits insuffisants',
    });
    return null;
  }
  return user;
}

/** Secret partagé pour les tâches planifiées (en-tête `x-cron-secret`). */
function hasValidCronSecret(req: NextApiRequest): boolean {
  const secret = process.env.CRON_SECRET?.trim();
  if (!secret) return false;
  return String(req.headers['x-cron-secret'] || '') === secret;
}

export interface ApiGuardOptions {
  /** Au moins une de ces permissions (vide = utilisateur connecté suffit). */
  anyOf?: string[];
  /** Permissions exigées pour les méthodes d'écriture (POST/PUT/PATCH/DELETE). */
  writeAnyOf?: string[];
  /** Autorise aussi un appel planifié portant le bon `x-cron-secret`. */
  allowCron?: boolean;
}

/**
 * Enveloppe un handler d'API : authentification + permissions côté serveur.
 * L'utilisateur vérifié est disponible dans `(req as any).authUser`.
 */
export function withApiAuth(
  handler: NextApiHandler,
  opts: ApiGuardOptions = {}
): NextApiHandler {
  return async (req, res) => {
    if (opts.allowCron && hasValidCronSecret(req)) {
      return handler(req, res);
    }
    const isWrite = !['GET', 'HEAD', 'OPTIONS'].includes(req.method || 'GET');
    const perms =
      isWrite && opts.writeAnyOf?.length ? opts.writeAnyOf : opts.anyOf;
    const user = perms?.length
      ? await requireApiPermissions(req, res, perms)
      : await requireApiUser(req, res);
    if (!user) return;
    (req as any).authUser = user;
    return handler(req, res);
  };
}

export function getAuthUser(req: NextApiRequest): UserProfile | null {
  return ((req as any).authUser as UserProfile) ?? null;
}
