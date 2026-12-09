import { existsSync } from 'fs';
import fs from 'fs/promises';
import path from 'path';

/**
 * Les justificatifs (certificats médicaux, etc.) sont des données sensibles :
 * ils sont stockés HORS du dossier public et servis uniquement par l'API
 * authentifiée `/api/conge/demande-fichiers` (contrôle d'accès par demande).
 * Variable d'environnement optionnelle : CONGE_UPLOADS_DIR.
 */
export function getCongeUploadsRoot(): string {
  const fromEnv = process.env.CONGE_UPLOADS_DIR?.trim();
  if (fromEnv) return fromEnv;
  return path.join(process.cwd(), 'storage', 'uploads', 'conge');
}

/** Chemin logique enregistré en base : /uploads/conge/<demande>/<fichier> */
export function absolutePathFromChemin(chemin: string): string {
  const rel = String(chemin || '').replace(/^\/+/, '');
  const sub = rel.replace(/^uploads\/conge\/?/, '');
  // Protection contre la traversée de répertoires
  const safeSub = path.normalize(sub).replace(/^(\.\.(\/|\\|$))+/, '');
  const privatePath = path.join(getCongeUploadsRoot(), safeSub);
  if (existsSync(privatePath)) return privatePath;
  // Anciens fichiers (avant déc. 2026) stockés dans public/uploads/conge
  return path.join(process.cwd(), 'public', 'uploads', 'conge', safeSub);
}

export async function ensureDir(dir: string): Promise<void> {
  await fs.mkdir(dir, { recursive: true });
}
