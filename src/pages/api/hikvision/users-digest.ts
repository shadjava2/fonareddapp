import { withApiAuth } from '@/lib/api-auth';
import { PERMISSIONS as P } from '@/lib/rbac';
import { HikvisionDigestService } from '@/lib/hikvision-digest';
import { NextApiRequest, NextApiResponse } from 'next';
import { getHikvisionConfig } from './config';

async function handler(
  req: NextApiRequest,
  res: NextApiResponse
) {
  if (req.method === 'GET') {
    try {
      console.log('🔍 Récupération des utilisateurs avec DIGEST...');

      const config = await getHikvisionConfig();

      // Créer le service DIGEST
      const digestService = new HikvisionDigestService({
        ip: config.ip,
        username: config.username,
        password: config.password,
        port: config.port,
        useHttps: false,
        timezone_offset_minutes: config.timezone_offset_minutes ?? undefined,
      });

      // Récupérer les utilisateurs
      const users = await digestService.getUsers();

      console.log(`✅ ${users.length} utilisateurs récupérés avec DIGEST`);

      return res.status(200).json({
        success: true,
        users: users,
        message: `${users.length} utilisateurs récupérés`,
      });
    } catch (error: any) {
      console.error(
        '❌ Erreur lors de la récupération des utilisateurs DIGEST:',
        error
      );
      return res.status(500).json({
        success: false,
        message: 'Erreur lors de la récupération des utilisateurs',
        error: error.message,
      });
    }
  }

  return res.status(405).json({
    success: false,
    message: 'Méthode non autorisée',
  });
}

export default withApiAuth(handler, { anyOf: [P.MODULE_PERSONNEL, P.PRESENCE_VIEW, P.PRESENCE_MANAGE, P.MODULE_ADMIN], writeAnyOf: [P.MODULE_PERSONNEL, P.PRESENCE_MANAGE, P.MODULE_ADMIN] });
