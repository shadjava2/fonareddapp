import { sendEmail } from '@/lib/email';
import { prisma } from '@/lib/prisma';
import { formatPersonDisplayName } from '@/lib/user-display-name';

/**
 * Notifications du circuit de validation des congés.
 * Règle : seules les personnes ASSIGNÉES à l'étape concernée (congetraitements.userupdateid)
 * et le demandeur reçoivent un message. Jamais de diffusion à tout le monde.
 * Tout est non bloquant : un échec d'e-mail n'empêche jamais la validation.
 */

const PHASE_LABELS: Record<number, string> = {
  1: 'Remplaçant(e)',
  2: 'Administration',
  3: 'Visa superviseur',
  4: 'Approbation coordination',
  5: 'Approbation coordination',
};

type InAppNotifier = (
  userId: number,
  sujet: string,
  contenu: string,
  type?: string
) => Promise<void>;

function esc(v: unknown): string {
  return String(v ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function appBase(): string {
  return (
    process.env.EMAIL_PUBLIC_BASE_URL?.trim() ||
    process.env.NEXTAUTH_URL?.trim() ||
    ''
  ).replace(/\/$/, '');
}

function fmt(d: Date | null | undefined): string {
  return d ? new Date(d).toLocaleDateString('fr-FR') : '—';
}

function emailHtml(title: string, intro: string, rows: Array<[string, string]>, cta?: { href: string; label: string }) {
  const lines = rows
    .map(
      ([k, v]) =>
        `<tr><td style="padding:6px 12px 6px 0;color:#57534e">${esc(k)}</td><td style="padding:6px 0;font-weight:600;color:#1c1917">${esc(v)}</td></tr>`
    )
    .join('');
  const button = cta
    ? `<p style="margin:24px 0 0"><a href="${esc(cta.href)}" style="background:#166534;color:#fff;padding:10px 18px;border-radius:8px;text-decoration:none;font-weight:600">${esc(cta.label)}</a></p>`
    : '';
  return `<!DOCTYPE html><html><head><meta charset="utf-8"></head>
<body style="margin:0;background:#f5f5f4;font-family:Segoe UI,Arial,sans-serif">
<div style="max-width:560px;margin:24px auto;background:#fff;border:1px solid #e7e5e4;border-radius:12px;overflow:hidden">
<div style="background:#14532d;color:#fff;padding:18px 24px;font-size:16px;font-weight:600">FONAREDD · ${esc(title)}</div>
<div style="padding:24px;color:#292524;font-size:14px;line-height:1.6">
<p style="margin:0 0 16px">${esc(intro)}</p>
<table style="border-collapse:collapse">${lines}</table>${button}
<p style="margin:24px 0 0;color:#a8a29e;font-size:12px">Message automatique : vous le recevez parce que vous êtes concerné(e) par cette demande.</p>
</div></div></body></html>`;
}

async function loadDemande(demandeId: bigint) {
  const d = await prisma.congedemande.findUnique({ where: { id: demandeId } });
  if (!d) return null;
  let typeConge = '';
  if (d.fkTypeConge) {
    const t = await (prisma as any).congetypes
      ?.findUnique({ where: { id: d.fkTypeConge }, select: { nom: true } })
      .catch(() => null);
    typeConge = t?.nom || '';
  }
  return { ...d, typeConge };
}

function demandeRows(d: NonNullable<Awaited<ReturnType<typeof loadDemande>>>): Array<[string, string]> {
  return [
    ['Demande', `#${String(d.id)}`],
    ['Demandeur', d.demandeur || '—'],
    ...(d.typeConge ? ([['Type', d.typeConge]] as Array<[string, string]>) : []),
    ['Période', `du ${fmt(d.du)} au ${fmt(d.au)}`],
    ['Durée', `${d.nbrjour ?? 0} jour(s)`],
  ];
}

/** E-mail aux seuls validateurs assignés aux phases données. */
async function emailValidators(
  demandeId: bigint,
  phases: number[],
  d: NonNullable<Awaited<ReturnType<typeof loadDemande>>>,
  intro: string,
  excludeUserId?: string | number
) {
  if (!phases.length) return;
  const rows = await (prisma as any).congetraitements.findMany({
    where: { fkDemande: demandeId, fkPhase: { in: phases.map((p) => BigInt(p)) } },
    select: { userupdateid: true, fkPhase: true },
  });
  const ids = Array.from(
    new Set<string>(
      rows
        .map((r: any) => (r.userupdateid != null ? String(r.userupdateid) : ''))
        .filter((id: string) => id && id !== String(excludeUserId ?? ''))
    )
  );
  if (!ids.length) return;
  const users = await prisma.utilisateurs.findMany({
    where: { id: { in: ids.map((i) => BigInt(i)) }, locked: false },
    select: { id: true, nom: true, prenom: true, mail: true },
  });
  const base = appBase();
  for (const u of users) {
    if (!u.mail) continue;
    const phase = rows.find((r: any) => String(r.userupdateid) === String(u.id));
    const label = PHASE_LABELS[Number(phase?.fkPhase)] || 'Validation';
    await sendEmail({
      to: u.mail,
      subject: `Congé à traiter (${label}) – ${d.demandeur || 'demande #' + String(d.id)}`,
      html: emailHtml(
        'Demande de congé à traiter',
        `Bonjour ${formatPersonDisplayName(u) || ''}, ${intro}`,
        [...demandeRows(d), ['Votre étape', label]],
        base ? { href: `${base}/conge/traitement-demandes`, label: 'Ouvrir les demandes à traiter' } : undefined
      ),
    });
  }
}

async function informDemandeur(
  d: NonNullable<Awaited<ReturnType<typeof loadDemande>>>,
  sujet: string,
  intro: string,
  notifyInApp?: InAppNotifier
) {
  if (!d.usercreateid) return;
  const u = await prisma.utilisateurs.findUnique({
    where: { id: d.usercreateid },
    select: { id: true, nom: true, prenom: true, mail: true },
  });
  if (!u) return;
  if (notifyInApp) {
    await notifyInApp(Number(u.id), sujet, `${intro} (demande #${String(d.id)})`, 'CONGE');
  }
  if (u.mail) {
    const base = appBase();
    await sendEmail({
      to: u.mail,
      subject: `${sujet} – demande #${String(d.id)}`,
      html: emailHtml(sujet, `Bonjour ${formatPersonDisplayName(u) || ''}, ${intro}`, demandeRows(d),
        base ? { href: `${base}/conge/demandes-conge`, label: 'Voir mes demandes' } : undefined),
    });
  }
}

/** Nouvelle demande : e-mail au premier validateur du circuit uniquement. */
export async function notifyNewDemande(demandeId: number | bigint): Promise<void> {
  if (!prisma) return;
  const id = BigInt(String(demandeId));
  const d = await loadDemande(id);
  if (!d) return;
  if (String(d.section || '').startsWith('Saisie manuelle')) return; // hors circuit
  const phases = await (prisma as any).congetraitements.findMany({
    where: { fkDemande: id },
    select: { fkPhase: true },
  });
  const first = phases
    .map((p: any) => Number(p.fkPhase))
    .filter((n: number) => n > 0)
    .sort((a: number, b: number) => a - b)[0];
  if (!first) return;
  await emailValidators(id, [first], d, 'une nouvelle demande de congé attend votre validation.');
}

/** Étape terminée : e-mail aux validateurs suivants, information du demandeur. */
export async function notifyWorkflowStep(params: {
  demandeId: bigint | number;
  completedPhase: number;
  nextPhases: number[];
  approbation?: boolean | null;
  actorId: string | number;
  notifyInApp?: InAppNotifier;
}): Promise<void> {
  if (!prisma) return;
  const id = BigInt(String(params.demandeId));
  const d = await loadDemande(id);
  if (!d) return;
  const label = PHASE_LABELS[params.completedPhase] || `Phase ${params.completedPhase}`;

  if (params.approbation === false) {
    await informDemandeur(
      d,
      'Demande de congé non approuvée',
      `votre demande n'a pas été approuvée à l'étape « ${label} ». Consultez l'observation dans l'application.`,
      params.notifyInApp
    );
    return;
  }

  if (params.nextPhases.length) {
    await emailValidators(
      id,
      params.nextPhases,
      d,
      `l'étape « ${label} » est validée : c'est maintenant à vous de traiter cette demande.`,
      params.actorId
    );
    return;
  }

  // Dernière étape (4 ou 5) approuvée
  if (params.completedPhase >= 4) {
    await informDemandeur(
      d,
      'Demande de congé approuvée',
      'votre demande de congé a été approuvée. Bon congé !',
      params.notifyInApp
    );
  }
}
