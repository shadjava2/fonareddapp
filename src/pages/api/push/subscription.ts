import { getAuthUser, withApiAuth } from '@/lib/api-auth';
import {
  countSubscriptions,
  getVapidKeys,
  removeSubscription,
  saveSubscription,
  sendPushToUser,
} from '@/lib/web-push';
import type { NextApiRequest, NextApiResponse } from 'next';

/**
 * GET    : clé publique VAPID + nombre d'appareils abonnés
 * POST   : enregistre l'abonnement push de cet appareil ({ subscription, test? })
 * DELETE : supprime l'abonnement de cet appareil ({ endpoint })
 */
async function handler(req: NextApiRequest, res: NextApiResponse) {
  const user = getAuthUser(req);
  const userId = Number(user?.id);
  if (!userId) return res.status(401).json({ success: false });

  try {
    if (req.method === 'GET') {
      return res.status(200).json({
        success: true,
        publicKey: getVapidKeys().publicKey,
        devices: countSubscriptions(userId),
      });
    }
    if (req.method === 'POST') {
      const { subscription, test } = req.body || {};
      saveSubscription(userId, subscription, String(req.headers['user-agent'] || ''));
      if (test) {
        await sendPushToUser(userId, {
          title: 'Notifications activées',
          body: 'Vous recevrez ici les demandes et validations de congé.',
          url: '/home',
          tag: 'push-test',
        });
      }
      return res.status(200).json({ success: true });
    }
    if (req.method === 'DELETE') {
      const endpoint = String(req.body?.endpoint || '');
      if (endpoint) removeSubscription(endpoint, userId);
      return res.status(200).json({ success: true });
    }
    return res.status(405).json({ success: false, message: 'Méthode non autorisée' });
  } catch (e: any) {
    return res.status(400).json({ success: false, message: e?.message || 'Erreur' });
  }
}

export default withApiAuth(handler);
