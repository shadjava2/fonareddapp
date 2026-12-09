import { getTokenFromRequest, getUserFromToken } from '@/lib/auth';
import { getDemandeAccess } from '@/lib/conge/access';
import { ensureCongeSchemaAdditive } from '@/lib/conge/superviseur-principal';
import {
  absolutePathFromChemin,
  ensureDir,
  getCongeUploadsRoot,
} from '@/lib/conge/uploads-path';
import { prisma } from '@/lib/prisma';
import { hasAnyPermission, PERMISSIONS } from '@/lib/rbac';
import fs from 'fs/promises';
import path from 'path';
import type { NextApiRequest, NextApiResponse } from 'next';
import { createReadStream, existsSync } from 'fs';
import { randomUUID } from 'crypto';

export const config = {
  api: {
    bodyParser: {
      sizeLimit: '20mb',
    },
  },
};

const ALLOWED_MIME = new Set([
  'application/pdf',
  'image/jpeg',
  'image/jpg',
  'image/png',
]);
const MAX_BYTES = 10 * 1024 * 1024;

/** Vérifie le contenu réel du fichier (signature), pas seulement le type annoncé. */
function sniffMime(buf: Buffer): string | null {
  if (buf.length >= 5 && buf.subarray(0, 5).toString('latin1') === '%PDF-') return 'application/pdf';
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'image/jpeg';
  if (
    buf.length >= 8 &&
    buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
  )
    return 'image/png';
  return null;
}

function safeName(name: string): string {
  return name.replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 180);
}

function canViewAttachments(user: any): boolean {
  return hasAnyPermission(user, [
    PERMISSIONS.CONGE_ATTACHMENT_VIEW,
    PERMISSIONS.CONGE_REQUEST,
    PERMISSIONS.CONGE_TRAITEMENT,
    PERMISSIONS.CONGE_TRAITEMENT_ACT,
    PERMISSIONS.CONGE_MANAGE,
    PERMISSIONS.MODULE_CONGE,
    PERMISSIONS.MODULE_ADMIN,
  ]);
}

function downloadUrl(id: number): string {
  return `/api/conge/demande-fichiers?id=${id}&download=1`;
}

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse
) {
  const token = getTokenFromRequest(req);
  if (!token) {
    return res.status(401).json({ success: false, message: 'Non authentifié' });
  }
  const user = await getUserFromToken(token);
  if (!user) {
    return res.status(401).json({ success: false, message: 'Token invalide' });
  }
  if (!prisma) {
    return res.status(500).json({ success: false, message: 'Prisma non initialisé' });
  }

  await ensureCongeSchemaAdditive();

  try {
    if (req.method === 'GET') {
      if (!canViewAttachments(user as any)) {
        return res
          .status(403)
          .json({ success: false, message: 'Permissions insuffisantes' });
      }

      // Téléchargement authentifié (évite 404 static Docker)
      const downloadId = Number(req.query.id);
      const wantDownload =
        String(req.query.download || '') === '1' ||
        String(req.query.download || '') === 'true';

      if (wantDownload && downloadId) {
        const rows = await prisma.$queryRawUnsafe<any[]>(
          `SELECT id, fkDemande, nom_original, chemin, mime FROM congedemande_fichier WHERE id = ? LIMIT 1`,
          downloadId
        );
        const row = rows?.[0];
        if (!row) {
          return res
            .status(404)
            .json({ success: false, message: 'Fichier introuvable en base' });
        }
        // Justificatif (ex. certificat médical) : demandeur, validateurs de la demande ou RH uniquement
        const acc = await getDemandeAccess(user as any, row.fkDemande);
        if (!acc.canView) {
          return res.status(403).json({ success: false, message: 'Accès refusé à ce justificatif' });
        }
        const abs = absolutePathFromChemin(String(row.chemin || ''));
        if (!existsSync(abs)) {
          console.error('PJ manquant sur disque:', abs, 'chemin=', row.chemin);
          return res.status(404).json({
            success: false,
            message:
              'Fichier absent du serveur (souvent perdu au redéploiement sans volume). Re-joignez le document.',
          });
        }
        const mime = row.mime || 'application/octet-stream';
        const filename = String(row.nom_original || `fichier-${downloadId}`);
        res.setHeader('Content-Type', mime);
        res.setHeader('Cache-Control', 'private, no-store');
        res.setHeader('X-Content-Type-Options', 'nosniff');
        const asAttachment = String(req.query.attachment || '') === '1';
        res.setHeader(
          'Content-Disposition',
          `${asAttachment ? 'attachment' : 'inline'}; filename*=UTF-8''${encodeURIComponent(filename)}`
        );
        const stream = createReadStream(abs);
        stream.pipe(res);
        return;
      }

      const demandeId = Number(req.query.demandeId);
      if (!demandeId) {
        return res
          .status(400)
          .json({ success: false, message: 'demandeId requis' });
      }
      const accList = await getDemandeAccess(user as any, demandeId);
      if (!accList.canView) {
        return res.status(403).json({ success: false, message: 'Accès refusé' });
      }
      const rows = await prisma.$queryRawUnsafe<any[]>(
        `SELECT id, fkDemande, nom_original, chemin, mime, taille, datecreate, usercreateid
         FROM congedemande_fichier
         WHERE fkDemande = ?
         ORDER BY id ASC`,
        demandeId
      );
      return res.status(200).json({
        success: true,
        fichiers: (rows || []).map((r) => ({
          id: Number(r.id),
          fkDemande: Number(r.fkDemande),
          nom_original: r.nom_original,
          chemin: r.chemin,
          mime: r.mime,
          taille: r.taille != null ? Number(r.taille) : null,
          datecreate: r.datecreate,
          url: downloadUrl(Number(r.id)),
        })),
      });
    }

    if (req.method === 'POST') {
      if (
        !hasAnyPermission(user as any, [
          PERMISSIONS.CONGE_ATTACHMENT_UPLOAD,
          PERMISSIONS.CONGE_REQUEST,
          PERMISSIONS.CONGE_REQUEST_CREATE,
          PERMISSIONS.CONGE_MANAGE,
          PERMISSIONS.CONGE_TRAITEMENT,
          PERMISSIONS.CONGE_TRAITEMENT_ACT,
          PERMISSIONS.MODULE_CONGE,
          PERMISSIONS.MODULE_ADMIN,
        ])
      ) {
        return res
          .status(403)
          .json({ success: false, message: 'Permissions insuffisantes' });
      }

      const { demandeId, files } = req.body || {};
      const fkDemande = Number(demandeId);
      if (!fkDemande || !Array.isArray(files) || files.length === 0) {
        return res.status(400).json({
          success: false,
          message: 'demandeId et files[] requis',
        });
      }
      const accUp = await getDemandeAccess(user as any, fkDemande);
      if (!accUp.exists) {
        return res.status(404).json({ success: false, message: 'Demande introuvable' });
      }
      if (
        !accUp.isOwner &&
        !accUp.isManager &&
        !hasAnyPermission(user as any, [PERMISSIONS.CONGE_ATTACHMENT_UPLOAD])
      ) {
        return res.status(403).json({
          success: false,
          message: 'Seul le demandeur ou un gestionnaire peut joindre un justificatif',
        });
      }

      const uploadDir = path.join(getCongeUploadsRoot(), String(fkDemande));
      await ensureDir(uploadDir);

      const saved: any[] = [];
      for (const file of files.slice(0, 10)) {
        const nom = String(file.nom || file.name || 'fichier');
        const mime = String(file.mime || file.type || '').toLowerCase();
        const b64 = String(file.contentBase64 || file.data || '');
        if (!ALLOWED_MIME.has(mime)) {
          return res.status(400).json({
            success: false,
            message: `Type non autorisé: ${mime || nom} (PDF/JPG/PNG)`,
          });
        }
        const buf = Buffer.from(
          b64.replace(/^data:[^;]+;base64,/, ''),
          'base64'
        );
        if (buf.length === 0 || buf.length > MAX_BYTES) {
          return res.status(400).json({
            success: false,
            message: `Fichier trop volumineux ou vide: ${nom} (max 10 Mo)`,
          });
        }
        const real = sniffMime(buf);
        if (!real) {
          return res.status(400).json({
            success: false,
            message: `Contenu non reconnu pour ${nom} : seuls les vrais PDF, JPG et PNG sont acceptés.`,
          });
        }
        const filename = `${randomUUID()}-${safeName(nom)}`;
        const abs = path.join(uploadDir, filename);
        // Écriture atomique : fichier temporaire puis renommage
        const tmp = `${abs}.part`;
        await fs.writeFile(tmp, buf);
        await fs.rename(tmp, abs);
        const chemin = `/uploads/conge/${fkDemande}/${filename}`;
        await prisma.$executeRawUnsafe(
          `INSERT INTO congedemande_fichier
            (fkDemande, nom_original, chemin, mime, taille, usercreateid)
           VALUES (?, ?, ?, ?, ?, ?)`,
          fkDemande,
          nom.slice(0, 255),
          chemin,
          real,
          buf.length,
          Number(user.id)
        );
        const insertRows = await prisma.$queryRawUnsafe<any[]>(
          `SELECT id FROM congedemande_fichier WHERE chemin = ? ORDER BY id DESC LIMIT 1`,
          chemin
        );
        const newId = insertRows?.[0]?.id != null ? Number(insertRows[0].id) : null;
        saved.push({
          id: newId,
          nom_original: nom,
          chemin,
          mime: real,
          taille: buf.length,
          url: newId ? downloadUrl(newId) : chemin,
        });
      }

      return res.status(201).json({
        success: true,
        message: `${saved.length} fichier(s) enregistré(s)`,
        fichiers: saved,
      });
    }

    if (req.method === 'DELETE') {
      if (
        !hasAnyPermission(user as any, [
          PERMISSIONS.CONGE_ATTACHMENT_UPLOAD,
          PERMISSIONS.CONGE_REQUEST_EDIT,
          PERMISSIONS.CONGE_REQUEST,
          PERMISSIONS.CONGE_MANAGE,
          PERMISSIONS.CONGE_TRAITEMENT,
          PERMISSIONS.CONGE_TRAITEMENT_ACT,
          PERMISSIONS.MODULE_ADMIN,
        ])
      ) {
        return res
          .status(403)
          .json({ success: false, message: 'Permissions insuffisantes' });
      }
      const id = Number(req.query.id);
      if (!id) {
        return res.status(400).json({ success: false, message: 'id requis' });
      }
      const rows = await prisma.$queryRawUnsafe<any[]>(
        `SELECT id, fkDemande, chemin, usercreateid FROM congedemande_fichier WHERE id = ? LIMIT 1`,
        id
      );
      const row = rows?.[0];
      if (!row) {
        return res
          .status(404)
          .json({ success: false, message: 'Fichier introuvable' });
      }
      const accDel = await getDemandeAccess(user as any, row.fkDemande);
      const isUploader = String(row.usercreateid ?? '') === String(user.id);
      if (!isUploader && !accDel.isManager) {
        return res.status(403).json({ success: false, message: 'Accès refusé' });
      }
      try {
        if (row.chemin) {
          const abs = absolutePathFromChemin(String(row.chemin));
          await fs.unlink(abs).catch(() => undefined);
        }
      } catch {
        /* ignore */
      }
      await prisma.$executeRawUnsafe(
        `DELETE FROM congedemande_fichier WHERE id = ?`,
        id
      );
      return res.status(200).json({ success: true, message: 'Fichier supprimé' });
    }

    return res.status(405).json({ success: false, message: 'Méthode non autorisée' });
  } catch (e: any) {
    console.error('demande-fichiers:', e);
    return res.status(500).json({
      success: false,
      message: e?.message || 'Erreur serveur',
    });
  }
}
