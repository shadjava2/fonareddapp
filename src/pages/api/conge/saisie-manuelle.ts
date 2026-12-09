import { requireApiPermissions } from '@/lib/api-auth';
import { ensureCongeSchemaAdditive } from '@/lib/conge/superviseur-principal';
import { getCongeUploadsRoot } from '@/lib/conge/uploads-path';
import fs from 'fs/promises';
import path from 'path';
import { countFonareddWorkingDays } from '@/lib/calendrier';
import { prisma } from '@/lib/prisma';
import { PERMISSIONS } from '@/lib/rbac';
import { formatPersonDisplayName } from '@/lib/user-display-name';
import type { NextApiRequest, NextApiResponse } from 'next';

/**
 * Saisie manuelle d'un congé déjà pris : demande APPROUVEE + retrait solde,
 * sans workflow de traitements.
 * Option `sansPoints` : congé exceptionnel (maladie, etc.) — période enregistrée
 * sans débit ni plafond sur le solde.
 */
export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse
) {
  if (req.method === 'GET') {
    const authUser = await requireApiPermissions(req, res, [
      PERMISSIONS.CONGE_REQUEST,
      PERMISSIONS.CONGE_TRAITEMENT,
      PERMISSIONS.MODULE_CONGE,
      PERMISSIONS.MODULE_ADMIN,
    ]);
    if (!authUser) return;

    // Liste des saisies récentes (pour Modifier / Supprimer)
    if (String(req.query.list || '') === '1') {
      const rows = await prisma.congedemande.findMany({
        where: { section: { startsWith: 'Saisie manuelle' } },
        orderBy: { id: 'desc' },
        take: 100,
      });
      const typeIds = Array.from(new Set(rows.map((r) => r.fkTypeConge).filter(Boolean))) as bigint[];
      const typesMap = new Map(
        (
          await prisma.congetypes.findMany({
            where: { id: { in: typeIds } },
            select: { id: true, nom: true },
          })
        ).map((t) => [String(t.id), t.nom])
      );
      // Nombre de justificatifs par saisie
      const nbFichiers = new Map<string, number>();
      if (rows.length > 0) {
        try {
          await ensureCongeSchemaAdditive();
          const counts = await prisma.$queryRawUnsafe<Array<{ fkDemande: bigint; n: bigint }>>(
            `SELECT fkDemande, COUNT(*) AS n FROM congedemande_fichier
             WHERE fkDemande IN (${rows.map(() => '?').join(',')}) GROUP BY fkDemande`,
            ...rows.map((r) => r.id)
          );
          for (const c of counts) nbFichiers.set(String(c.fkDemande), Number(c.n));
        } catch (e) {
          console.warn('saisie-manuelle: comptage justificatifs', e);
        }
      }
      return res.status(200).json({
        success: true,
        saisies: rows.map((r) => ({
          nbFichiers: nbFichiers.get(String(r.id)) ?? 0,
          id: String(r.id),
          utilisateurId: r.usercreateid != null ? String(r.usercreateid) : '',
          demandeur: r.demandeur,
          fkTypeConge: r.fkTypeConge != null ? String(r.fkTypeConge) : '',
          type: r.fkTypeConge != null ? typesMap.get(String(r.fkTypeConge)) || '' : '',
          du: r.du ? r.du.toISOString().slice(0, 10) : '',
          au: r.au ? r.au.toISOString().slice(0, 10) : '',
          nbrjour: r.nbrjour,
          sansPoints: r.section !== 'Saisie manuelle',
          commentaire: String(r.remiseetreprise || '')
            .replace(/^Saisie manuelle[^.]*\.(\s*)?/, '')
            .trim(),
          datecreate: r.datecreate,
        })),
      });
    }

    try {
      const [types, users] = await Promise.all([
        prisma.congetypes.findMany({
          select: { id: true, nom: true },
          orderBy: { nom: 'asc' },
          take: 200,
        }),
        prisma.utilisateurs.findMany({
          where: { locked: false },
          select: {
            id: true,
            nom: true,
            prenom: true,
            postnom: true,
            username: true,
          },
          orderBy: [{ nom: 'asc' }, { prenom: 'asc' }],
          take: 500,
        }),
      ]);

      return res.status(200).json({
        success: true,
        types: types.map((t) => ({
          id: t.id.toString(),
          designation: t.nom || `Type #${t.id}`,
        })),
        users: users.map((u) => ({
          id: u.id.toString(),
          label:
            `${formatPersonDisplayName(u) || u.username} (${u.username})`.trim(),
        })),
      });
    } catch (e: unknown) {
      console.error('saisie-manuelle GET:', e);
      return res.status(500).json({
        success: false,
        message: e instanceof Error ? e.message : 'Erreur serveur',
      });
    }
  }

  if (!['POST', 'PUT', 'DELETE'].includes(req.method || '')) {
    return res.status(405).json({ success: false, message: 'Méthode non autorisée' });
  }

  // Saisir un congé déjà validé (et débiter un solde) est un acte de gestion :
  // réservé aux gestionnaires / validateurs, pas à tout demandeur.
  const authUser = await requireApiPermissions(req, res, [
    PERMISSIONS.CONGE_MANAGE,
    PERMISSIONS.CONGE_TRAITEMENT,
    PERMISSIONS.CONGE_TRAITEMENT_ACT,
    PERMISSIONS.MODULE_ADMIN,
  ]);
  if (!authUser) return;

  const editId = req.query.id ? BigInt(String(req.query.id)) : null;
  const existing =
    editId != null
      ? await prisma.congedemande.findUnique({ where: { id: editId } })
      : null;
  if (req.method !== 'POST') {
    if (!existing || !String(existing.section || '').startsWith('Saisie manuelle')) {
      return res.status(404).json({ success: false, message: 'Saisie manuelle introuvable' });
    }
  }

  /** Rend au solde les jours débités par une saisie « avec points ». */
  const restoreDebit = async (tx: any, d: NonNullable<typeof existing>) => {
    if (d.section !== 'Saisie manuelle' || !d.usercreateid) return;
    const jours = Number(d.nbrjour) || 0;
    if (jours <= 0) return;
    const solde = await tx.congesolde.findFirst({
      where: { fkUtilisateur: d.usercreateid },
      orderBy: { datecreate: 'desc' },
    });
    if (!solde) return;
    await tx.congesolde.update({
      where: { id: solde.id },
      data: {
        solde: Math.round(((Number(solde.solde) || 0) + jours) * 1000) / 1000,
        soldeConsomme: Math.max(
          0,
          Math.round(((Number(solde.soldeConsomme) || 0) - jours) * 1000) / 1000
        ),
        userupdateid: BigInt(authUser.id),
      },
    });
  };

  if (req.method === 'DELETE') {
    await prisma.$transaction(async (tx) => {
      await restoreDebit(tx, existing!);
      await tx.congetraitements.deleteMany({ where: { fkDemande: existing!.id } });
      await tx.congedemande.delete({ where: { id: existing!.id } });
    });
    // Justificatifs liés : lignes en base puis dossier sur disque
    try {
      await ensureCongeSchemaAdditive();
      await prisma.$executeRawUnsafe(
        'DELETE FROM congedemande_fichier WHERE fkDemande = ?',
        existing!.id
      );
      await fs.rm(path.join(getCongeUploadsRoot(), String(existing!.id)), {
        recursive: true,
        force: true,
      });
    } catch (e) {
      console.warn('saisie-manuelle DELETE: justificatifs', e);
    }
    return res.status(200).json({
      success: true,
      message: 'Saisie supprimée, solde rétabli.',
    });
  }

  try {
    const {
      utilisateurId,
      fkTypeConge,
      du,
      au,
      commentaire,
      sansPoints,
    } = req.body || {};

    const uidRaw =
      req.method === 'PUT'
        ? String(existing?.usercreateid ?? '')
        : String(utilisateurId || '').trim();
    const typeRaw = String(fkTypeConge || '').trim();
    const duStr = String(du || '').trim().slice(0, 10);
    const auStr = String(au || '').trim().slice(0, 10);
    const isSansPoints =
      sansPoints === true ||
      sansPoints === 1 ||
      String(sansPoints || '').toLowerCase() === 'true';

    if (!uidRaw) {
      return res.status(400).json({
        success: false,
        message: 'utilisateurId est requis',
      });
    }
    if (!typeRaw) {
      return res.status(400).json({
        success: false,
        message: 'fkTypeConge est requis',
      });
    }
    if (
      !/^\d{4}-\d{2}-\d{2}$/.test(duStr) ||
      !/^\d{4}-\d{2}-\d{2}$/.test(auStr)
    ) {
      return res.status(400).json({
        success: false,
        message: 'du et au (AAAA-MM-JJ) sont requis',
      });
    }
    if (duStr > auStr) {
      return res.status(400).json({
        success: false,
        message: 'La date de début ne peut pas être après la fin',
      });
    }

    const holidays = await prisma.calendrier.findMany({
      select: { d: true },
      take: 5000,
    });
    const workingDays = countFonareddWorkingDays(duStr, auStr, holidays);
    if (workingDays <= 0) {
      return res.status(400).json({
        success: false,
        message:
          'Aucun jour ouvré dans cette période (week-ends / fériés Fonaredd exclus).',
      });
    }

    // Jours débités = jours ouvrés de la période (lun–ven + calendrier Fonaredd)
    const jours = workingDays;

    const uid = BigInt(uidRaw);
    const typeId = BigInt(typeRaw);

    const [user, typeConge] = await Promise.all([
      prisma.utilisateurs.findUnique({
        where: { id: uid },
        select: {
          id: true,
          nom: true,
          prenom: true,
          postnom: true,
          username: true,
        },
      }),
      prisma.congetypes.findUnique({
        where: { id: typeId },
        select: { id: true, nom: true },
      }),
    ]);

    if (!user) {
      return res.status(404).json({
        success: false,
        message: 'Utilisateur introuvable',
      });
    }
    if (!typeConge) {
      return res.status(404).json({
        success: false,
        message: 'Type de congé introuvable',
      });
    }

    const displayName =
      formatPersonDisplayName(user) || user.username;
    const note =
      typeof commentaire === 'string' && commentaire.trim()
        ? commentaire.trim().slice(0, 2000)
        : null;

    const created = await prisma.$transaction(async (tx) => {
      // Modification : on rend d'abord l'ancien débit, puis on applique le nouveau
      if (req.method === 'PUT' && existing) await restoreDebit(tx, existing);
      const solde = await tx.congesolde.findFirst({
        where: { fkUtilisateur: uid },
        orderBy: { datecreate: 'desc' },
      });

      if (!solde) {
        throw Object.assign(new Error('SOLDE_MANQUANT'), {
          code: 'SOLDE_MANQUANT',
        });
      }

      const disponible = Number(solde.solde) || 0;
      let nouveauSolde = disponible;

      if (!isSansPoints) {
        if (jours > disponible + 1e-9) {
          throw Object.assign(new Error('SOLDE_INSUFFISANT'), {
            code: 'SOLDE_INSUFFISANT',
            restant: disponible,
          });
        }

        nouveauSolde = Math.round((disponible - jours) * 1000) / 1000;
        const consomme =
          Math.round(((Number(solde.soldeConsomme) || 0) + jours) * 1000) /
          1000;

        await tx.congesolde.update({
          where: { id: solde.id },
          data: {
            solde: nouveauSolde,
            soldeConsomme: consomme,
            userupdateid: BigInt(authUser.id),
          },
        });
      }

      const remiseBase = isSansPoints
        ? 'Saisie manuelle — congé exceptionnel SANS POINTS (pas de débit du solde).'
        : 'Saisie manuelle (congés déjà pris, hors workflow).';
      const remise = note ? `${remiseBase} ${note}` : remiseBase;

      // section marqueur → trigger DB ne crée PAS de phases
      const section = isSansPoints
        ? 'Saisie manuelle (sans points)'
        : 'Saisie manuelle';

      const demandeData = {
          du: new Date(`${duStr}T00:00:00.000Z`),
          au: new Date(`${auStr}T00:00:00.000Z`),
          statut: 'APPROUVEE',
          niveau: 0,
          fkTypeConge: typeId,
          nbrjour: jours,
          soldeconge: nouveauSolde,
          section,
          demandeur: displayName,
          remiseetreprise: remise,
          fkSoldes: String(solde.id),
          usercreateid: uid,
          userupdateid: BigInt(authUser.id),
      };
      const demande =
        req.method === 'PUT' && existing
          ? await tx.congedemande.update({
              where: { id: existing.id },
              data: demandeData as any,
            })
          : await tx.congedemande.create({ data: demandeData as any });

      await tx.congetraitements.deleteMany({
        where: { fkDemande: demande.id },
      });

      return { demande, nouveauSolde, sansPoints: isSansPoints };
    });

    const msg = created.sansPoints
      ? `Congé exceptionnel enregistré pour ${displayName} (${jours} j. ouvrés) — sans débit du solde. Solde inchangé : ${created.nouveauSolde}.`
      : `Congé enregistré pour ${displayName} (${jours} j.). Solde restant : ${created.nouveauSolde}.`;

    return res.status(req.method === 'PUT' ? 200 : 201).json({
      success: true,
      message: req.method === 'PUT' ? `Saisie modifiée. ${msg}` : msg,
      demandeId: created.demande.id.toString(),
      soldeRestant: created.nouveauSolde,
      sansPoints: created.sansPoints,
    });
  } catch (e: unknown) {
    const err = e as { code?: string; restant?: number; message?: string };
    if (err?.code === 'SOLDE_MANQUANT') {
      return res.status(400).json({
        success: false,
        message: 'Aucun solde de congé pour cet agent. Créez d’abord un solde.',
      });
    }
    if (err?.code === 'SOLDE_INSUFFISANT') {
      return res.status(400).json({
        success: false,
        message: `Solde insuffisant (disponible : ${err.restant} j.).`,
        restant: err.restant,
      });
    }
    console.error('saisie-manuelle POST:', e);
    return res.status(500).json({
      success: false,
      message: err?.message || 'Erreur serveur',
    });
  }
}
