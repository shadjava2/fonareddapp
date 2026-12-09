/**
 * Liaison automatique agents du lecteur ↔ comptes utilisateurs, par le nom.
 * GET  : aperçu (liaisons sûres, cas ambigus, sans correspondance)
 * POST : applique les liaisons sûres (system_user_id), rien d'autre.
 */
import { withApiAuth } from '@/lib/api-auth';
import { matchUnlinkedAcsByName } from '@/lib/hikvision/acs-name-match';
import { setAcsSystemUserId } from '@/lib/hikvision/acs-system-user-link-sql';
import { PERMISSIONS as P } from '@/lib/rbac';
import type { NextApiRequest, NextApiResponse } from 'next';

async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== 'GET' && req.method !== 'POST') {
    return res.status(405).json({ success: false, message: 'Méthode non autorisée' });
  }
  const { matches, ambiguous, unmatched } = await matchUnlinkedAcsByName();
  const view = (m: (typeof matches)[number]) => ({
    employeeNo: m.employeeNo,
    acsName: m.acsName,
    userId: String(m.userId),
    userName: m.userName,
  });

  if (req.method === 'GET') {
    return res.status(200).json({
      success: true,
      matches: matches.map(view),
      ambiguous,
      unmatched,
    });
  }

  let linked = 0;
  for (const m of matches) {
    try {
      await setAcsSystemUserId(m.acsId, m.userId);
      linked++;
    } catch (e) {
      console.warn('auto-link', m.employeeNo, e);
    }
  }
  return res.status(200).json({
    success: true,
    linked,
    message: `${linked} agent(s) lié(s) à leur compte.`,
  });
}

export default withApiAuth(handler, {
  anyOf: [P.MODULE_PERSONNEL, P.PRESENCE_VIEW, P.PRESENCE_MANAGE, P.MODULE_ADMIN],
  writeAnyOf: [P.PRESENCE_MANAGE, P.MODULE_ADMIN],
});
