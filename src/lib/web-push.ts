/**
 * Notifications push (Web Push, RFC 8030 / 8291 / 8292) sans dépendance :
 * signature VAPID et chiffrement aes128gcm avec le module `crypto` de Node.
 *
 * - Clés VAPID : variables VAPID_PUBLIC_KEY / VAPID_PRIVATE_KEY (base64url),
 *   sinon générées une fois et gardées dans data/push/vapid.json.
 * - Abonnements : data/push/subscriptions.json (un tableau par utilisateur).
 *
 * Android (Chrome, Edge, Samsung) : fonctionne dans le navigateur et une fois
 * l'application installée. iPhone : iOS 16.4+ et application ajoutée à
 * l'écran d'accueil (exigence d'Apple).
 */
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';

export interface PushSubscriptionJSON {
  endpoint: string;
  keys: { p256dh: string; auth: string };
}

interface StoredSub extends PushSubscriptionJSON {
  userId: number;
  createdAt: string;
  userAgent?: string;
}

export interface PushMessage {
  title: string;
  body?: string;
  url?: string;
  tag?: string;
  badgeCount?: number;
}

const DATA_DIR = path.join(process.cwd(), 'data', 'push');
const VAPID_FILE = path.join(DATA_DIR, 'vapid.json');
const SUBS_FILE = path.join(DATA_DIR, 'subscriptions.json');

const b64u = (buf: Buffer) =>
  buf.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const fromB64u = (s: string) =>
  Buffer.from(s.replace(/-/g, '+').replace(/_/g, '/'), 'base64');

function ensureDir() {
  if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
}

function writeJsonAtomic(file: string, data: unknown) {
  ensureDir();
  const tmp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2));
  fs.renameSync(tmp, file);
}

/* ------------------------------------------------------------------ VAPID */

let vapidCache: { publicKey: string; privateKey: string } | null = null;

export function getVapidKeys(): { publicKey: string; privateKey: string } {
  if (vapidCache) return vapidCache;
  const envPub = process.env.VAPID_PUBLIC_KEY?.trim();
  const envPriv = process.env.VAPID_PRIVATE_KEY?.trim();
  if (envPub && envPriv) {
    vapidCache = { publicKey: envPub, privateKey: envPriv };
    return vapidCache;
  }
  try {
    const saved = JSON.parse(fs.readFileSync(VAPID_FILE, 'utf8'));
    if (saved?.publicKey && saved?.privateKey) {
      vapidCache = saved;
      return saved;
    }
  } catch {
    /* pas encore de clés */
  }
  const ecdh = crypto.createECDH('prime256v1');
  ecdh.generateKeys();
  vapidCache = {
    publicKey: b64u(ecdh.getPublicKey()),
    privateKey: b64u(ecdh.getPrivateKey()),
  };
  writeJsonAtomic(VAPID_FILE, vapidCache);
  return vapidCache;
}

function vapidPrivateKeyObject() {
  const { publicKey, privateKey } = getVapidKeys();
  const pub = fromB64u(publicKey); // 0x04 || X(32) || Y(32)
  return crypto.createPrivateKey({
    key: {
      kty: 'EC',
      crv: 'P-256',
      x: b64u(pub.subarray(1, 33)),
      y: b64u(pub.subarray(33, 65)),
      d: privateKey,
    },
    format: 'jwk',
  });
}

function vapidAuthorization(endpoint: string): string {
  const aud = new URL(endpoint).origin;
  const header = b64u(Buffer.from(JSON.stringify({ typ: 'JWT', alg: 'ES256' })));
  const claims = b64u(
    Buffer.from(
      JSON.stringify({
        aud,
        exp: Math.floor(Date.now() / 1000) + 12 * 3600,
        sub: process.env.VAPID_SUBJECT?.trim() || 'mailto:noreply@fonaredd.cd',
      })
    )
  );
  const input = `${header}.${claims}`;
  const sig = crypto.sign('sha256', Buffer.from(input), {
    key: vapidPrivateKeyObject(),
    dsaEncoding: 'ieee-p1363',
  });
  return `vapid t=${input}.${b64u(sig)}, k=${getVapidKeys().publicKey}`;
}

/* ------------------------------------------------------- Chiffrement 8291 */

const hmac = (key: Buffer, data: Buffer) =>
  crypto.createHmac('sha256', key).update(data).digest();

function encryptPayload(sub: PushSubscriptionJSON, payload: Buffer): Buffer {
  const uaPublic = fromB64u(sub.keys.p256dh);
  const authSecret = fromB64u(sub.keys.auth);

  const ecdh = crypto.createECDH('prime256v1');
  ecdh.generateKeys();
  const asPublic = ecdh.getPublicKey();
  const sharedSecret = ecdh.computeSecret(uaPublic);

  const prkKey = hmac(authSecret, sharedSecret);
  const keyInfo = Buffer.concat([
    Buffer.from('WebPush: info\0'),
    uaPublic,
    asPublic,
  ]);
  const ikm = hmac(prkKey, Buffer.concat([keyInfo, Buffer.from([1])]));

  const salt = crypto.randomBytes(16);
  const prk = hmac(salt, ikm);
  const cek = hmac(prk, Buffer.from('Content-Encoding: aes128gcm\0\x01', 'binary')).subarray(0, 16);
  const nonce = hmac(prk, Buffer.from('Content-Encoding: nonce\0\x01', 'binary')).subarray(0, 12);

  const cipher = crypto.createCipheriv('aes-128-gcm', cek, nonce);
  const body = Buffer.concat([
    cipher.update(Buffer.concat([payload, Buffer.from([2])])),
    cipher.final(),
    cipher.getAuthTag(),
  ]);

  const rs = Buffer.alloc(4);
  rs.writeUInt32BE(4096, 0);
  return Buffer.concat([salt, rs, Buffer.from([asPublic.length]), asPublic, body]);
}

/* ------------------------------------------------------------ Abonnements */

function readSubs(): StoredSub[] {
  try {
    const list = JSON.parse(fs.readFileSync(SUBS_FILE, 'utf8'));
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}

export function saveSubscription(
  userId: number,
  sub: PushSubscriptionJSON,
  userAgent?: string
) {
  if (!sub?.endpoint || !sub?.keys?.p256dh || !sub?.keys?.auth) {
    throw new Error('Abonnement invalide');
  }
  if (!/^https:\/\//.test(sub.endpoint)) throw new Error('Adresse push invalide');
  const list = readSubs().filter((s) => s.endpoint !== sub.endpoint);
  list.push({
    userId,
    endpoint: sub.endpoint,
    keys: { p256dh: sub.keys.p256dh, auth: sub.keys.auth },
    createdAt: new Date().toISOString(),
    userAgent: userAgent?.slice(0, 200),
  });
  writeJsonAtomic(SUBS_FILE, list);
}

export function removeSubscription(endpoint: string, userId?: number) {
  const list = readSubs();
  const next = list.filter(
    (s) => !(s.endpoint === endpoint && (userId === undefined || s.userId === userId))
  );
  if (next.length !== list.length) writeJsonAtomic(SUBS_FILE, next);
}

export function countSubscriptions(userId: number): number {
  return readSubs().filter((s) => s.userId === userId).length;
}

/* ------------------------------------------------------------------ Envoi */

async function sendOne(sub: StoredSub, message: PushMessage): Promise<boolean> {
  const body = encryptPayload(sub, Buffer.from(JSON.stringify(message)));
  const res = await fetch(sub.endpoint, {
    method: 'POST',
    headers: {
      Authorization: vapidAuthorization(sub.endpoint),
      'Content-Encoding': 'aes128gcm',
      'Content-Type': 'application/octet-stream',
      TTL: String(24 * 3600),
      Urgency: 'high',
      ...(message.tag ? { Topic: message.tag.replace(/[^A-Za-z0-9_-]/g, '').slice(0, 32) } : {}),
    },
    body,
  });
  if (res.status === 404 || res.status === 410) {
    removeSubscription(sub.endpoint);
    return false;
  }
  if (!res.ok) {
    console.warn(`⚠️ Push refusé (${res.status}) : ${await res.text().catch(() => '')}`);
    return false;
  }
  return true;
}

/** Envoie une notification système sur tous les appareils de l'utilisateur. Ne lève jamais. */
export async function sendPushToUser(userId: number, message: PushMessage): Promise<number> {
  try {
    const subs = readSubs().filter((s) => s.userId === userId);
    if (!subs.length) return 0;
    const results = await Promise.allSettled(subs.map((s) => sendOne(s, message)));
    return results.filter((r) => r.status === 'fulfilled' && r.value).length;
  } catch (e) {
    console.warn('⚠️ Envoi push impossible :', e);
    return 0;
  }
}

/** Lien à ouvrir au toucher d'une notification, deviné d'après son sujet. */
export function urlForNotification(sujet?: string | null, contenu?: string | null): string {
  const t = `${sujet || ''} ${contenu || ''}`.toLowerCase();
  if (/(à traiter|a traiter|validation|valider|approbation|nouvelle demande)/.test(t)) {
    return '/conge/traitement-demandes';
  }
  if (/retour/.test(t)) return '/conge/retour-conge';
  if (/(congé|conge|demande)/.test(t)) return '/conge/demandes-conge';
  return '/home';
}
