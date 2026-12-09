/**
 * Indicateurs des tableaux de bord de module (Congés, Personnel, Administration).
 * GET /api/dashboard/conge | /api/dashboard/personnel | /api/dashboard/admin
 *
 * Les dates « aujourd'hui / ce mois » suivent l'heure locale du serveur.
 */
import { requireApiPermissions } from '@/lib/api-auth';
import { prisma } from '@/lib/prisma';
import {
  classifyArrival,
  DEFAULT_PRESENCE_RULES,
  getPresenceRules,
} from '@/lib/presence/attendance-performance';
import { loadLeaveDaysByEmployee } from '@/lib/presence/leave-day-lookup';

const db = prisma as NonNullable<typeof prisma>;
import { ADMIN_ZONE_PERMISSIONS, PERMISSIONS as P } from '@/lib/rbac';
import type { NextApiRequest, NextApiResponse } from 'next';

const CONGE_ACCESS = [
  P.MODULE_CONGE,
  P.CONGE_DASHBOARD,
  P.CONGE_CONFIG,
  P.CONGE_NON_JUSTIFIE,
  P.CONGE_TRAITEMENT,
  P.CONGE_TYPES,
  P.CONGE_NOTIFICATIONS,
  P.CONGE_REQUEST,
  P.CONGE_RETURN,
  P.CALENDAR_MANAGE,
  P.MODULE_ADMIN,
];

const startOfDay = (d: Date) =>
  new Date(d.getFullYear(), d.getMonth(), d.getDate());
const addDays = (d: Date, n: number) =>
  new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
const dayKey = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
    d.getDate()
  ).padStart(2, '0')}`;
const num = (v: unknown) => (v == null ? 0 : Number(v));

const PENDING = ['EN_ATTENTE', 'EN_COURS', 'A_VALIDER', 'A_APPROUVER'] as const;

async function congeKpis() {
  const now = new Date();
  const today = startOfDay(now);
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
  const yearStart = new Date(now.getFullYear(), 0, 1);
  const in14 = addDays(today, 14);

  const [
    pending,
    approvedMonth,
    refusedMonth,
    onLeave,
    upcoming,
    yearApproved,
    soldes,
    byMonthRows,
  ] = await Promise.all([
    db.congedemande.count({ where: { statut: { in: [...PENDING] } } }),
    db.congedemande.count({
      where: { statut: 'APPROUVEE', dateupdate: { gte: monthStart } },
    }),
    db.congedemande.count({
      where: { statut: 'REFUSEE', dateupdate: { gte: monthStart } },
    }),
    db.congedemande.findMany({
      where: { statut: 'APPROUVEE', du: { lte: today }, au: { gte: today } },
      select: { id: true, demandeur: true, au: true },
      orderBy: { au: 'asc' },
      take: 50,
    }),
    db.congedemande.findMany({
      where: {
        statut: 'APPROUVEE',
        du: { gt: today, lte: in14 },
      },
      select: { id: true, demandeur: true, du: true, au: true, nbrjour: true },
      orderBy: { du: 'asc' },
      take: 8,
    }),
    db.congedemande.aggregate({
      where: { statut: 'APPROUVEE', du: { gte: yearStart } },
      _sum: { nbrjour: true },
    }),
    db.congesolde.aggregate({
      _avg: { solde: true },
      _count: { _all: true },
    }),
    db.congedemande.findMany({
      where: {
        statut: 'APPROUVEE',
        du: { gte: new Date(now.getFullYear(), now.getMonth() - 11, 1) },
      },
      select: { du: true, nbrjour: true },
    }),
  ]);

  // Jours approuvés par mois (12 derniers mois)
  const months: { label: string; value: number }[] = [];
  for (let i = 11; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    months.push({
      label: d.toLocaleDateString('fr-FR', { month: 'short' }),
      value: 0,
    });
  }
  for (const r of byMonthRows) {
    if (!r.du) continue;
    const idx =
      11 -
      ((now.getFullYear() - r.du.getFullYear()) * 12 +
        (now.getMonth() - r.du.getMonth()));
    if (idx >= 0 && idx < 12) months[idx].value += num(r.nbrjour);
  }

  return {
    pending,
    approvedMonth,
    refusedMonth,
    onLeaveCount: onLeave.length,
    onLeave: onLeave.map((d) => ({
      id: String(d.id),
      name: d.demandeur ?? '—',
      until: d.au,
    })),
    upcoming: upcoming.map((d) => ({
      id: String(d.id),
      name: d.demandeur ?? '—',
      from: d.du,
      to: d.au,
      days: num(d.nbrjour),
    })),
    daysTakenYear: Math.round(num(yearApproved._sum.nbrjour) * 10) / 10,
    avgBalance:
      soldes._count._all > 0
        ? Math.round(num(soldes._avg.solde) * 10) / 10
        : null,
    byMonth: months.map((m) => ({ ...m, value: Math.round(m.value) })),
  };
}

/**
 * Pointages : event_time = heure du lecteur enregistrée « comme UTC ».
 * On lit donc heures et jours en UTC, et « aujourd'hui » = date locale du
 * serveur (PC à Kinshasa), exprimée dans cette même convention.
 */
const wallDay = (offsetDays = 0) => {
  const n = new Date();
  return new Date(Date.UTC(n.getFullYear(), n.getMonth(), n.getDate() + offsetDays));
};
const utcDayKey = (d: Date) => d.toISOString().slice(0, 10);
const utcMinutes = (d: Date) => d.getUTCHours() * 60 + d.getUTCMinutes();
const utcHm = (d: Date) =>
  `${String(d.getUTCHours()).padStart(2, '0')}:${String(d.getUTCMinutes()).padStart(2, '0')}`;

async function personnelKpis() {
  const today = wallDay(0);
  const from = wallDay(-13);

  const [agentsRows, rules, events, lastEvent] = await Promise.all([
    db.acs_users.findMany({ select: { employee_no: true } }),
    getPresenceRules().catch(() => DEFAULT_PRESENCE_RULES),
    db.acs_events.findMany({
      where: { event_time: { gte: from } },
      select: { event_time: true, employee_no: true, person_name: true },
      orderBy: { event_time: 'asc' },
    }),
    db.acs_events.findFirst({
      orderBy: { event_time: 'desc' },
      select: { event_time: true, source: true },
    }),
  ]);

  const agentNos = new Set(
    agentsRows.map((a) => a.employee_no.trim().replace(/^'+/, ''))
  );
  const agents = agentNos.size;

  // Première arrivée par personne et par jour
  const firstByDay = new Map<string, Map<string, Date>>();
  for (const e of events) {
    const who = e.employee_no?.trim() || e.person_name?.trim();
    if (!who) continue;
    const k = utcDayKey(e.event_time);
    let m = firstByDay.get(k);
    if (!m) firstByDay.set(k, (m = new Map()));
    if (!m.has(who)) m.set(who, e.event_time);
  }

  // Même règle que les rapports de performance (Paramètres › Règles horaires)
  const arrivalOf = (t: Date) => classifyArrival(utcMinutes(t), rules).status;
  const isLate = (t: Date) => {
    const s = arrivalOf(t);
    return s === 'en_retard' || s === 'absent';
  };

  const days: { label: string; present: number; late: number }[] = [];
  for (let i = 13; i >= 0; i--) {
    const d = wallDay(-i);
    const dow = d.getUTCDay();
    if (dow === 0 || dow === 6) continue; // jours ouvrables seulement
    const m = firstByDay.get(utcDayKey(d));
    let late = 0;
    m?.forEach((t) => {
      if (isLate(t)) late++;
    });
    days.push({
      label: d.toLocaleDateString('fr-FR', {
        weekday: 'short',
        day: 'numeric',
        timeZone: 'UTC',
      }),
      present: m?.size ?? 0,
      late,
    });
  }

  const todayMap = firstByDay.get(utcDayKey(today));
  const presentToday = todayMap?.size ?? 0;

  // Agents en congé aujourd'hui (validé ou saisi) sans pointage
  let onLeaveToday = 0;
  try {
    const k = utcDayKey(today);
    const leaves = await loadLeaveDaysByEmployee(k, k);
    leaves.forEach((byDay, emp) => {
      if (byDay.has(k) && agentNos.has(emp) && !todayMap?.has(emp)) onLeaveToday++;
    });
  } catch (e) {
    console.warn('dashboard personnel: congés du jour', e);
  }
  let lateToday = 0;
  const lateList: { name: string; time: string; beyond?: boolean }[] = [];
  todayMap?.forEach((t, who) => {
    const s = arrivalOf(t);
    if (s === 'en_retard' || s === 'absent') {
      lateToday++;
      lateList.push({ name: who, time: utcHm(t), beyond: s === 'absent' });
    }
  });
  // Noms lisibles pour les retards
  if (lateList.length) {
    const names = await db.acs_users.findMany({
      where: { employee_no: { in: lateList.map((l) => l.name) } },
      select: { employee_no: true, name: true },
    });
    const byNo = new Map(names.map((n) => [n.employee_no, n.name]));
    lateList.forEach((l) => (l.name = byNo.get(l.name) || l.name));
  }

  return {
    agents,
    presentToday,
    absentToday: Math.max(agents - presentToday - onLeaveToday, 0),
    onLeaveToday,
    lateToday,
    presenceRate: agents > 0 ? Math.round((presentToday / agents) * 100) : null,
    lateFrom: rules.late_from,
    absentFrom: rules.checkin_valid_to,
    lastEventAt: lastEvent?.event_time ?? null,
    lastEventSource: lastEvent?.source ?? null,
    days,
    lateList: lateList.sort((a, b) => a.time.localeCompare(b.time)).slice(0, 8),
  };
}

async function adminKpis() {
  const since = addDays(startOfDay(new Date()), -6);
  const [users, locked, noRole, mustChange, services, sites, roles, logins] =
    await Promise.all([
      db.utilisateurs.count(),
      db.utilisateurs.count({ where: { locked: true } }),
      db.utilisateurs.count({ where: { fkRole: null } }),
      db.utilisateurs.count({ where: { initPassword: false } }),
      db.services.count(),
      db.sites.count(),
      db.roles.count(),
      db.connexionHistorique
        .findMany({
          where: { datecreate: { gte: since } },
          select: { datecreate: true, fkUtilisateur: true },
        })
        .catch(() => [] as { datecreate: Date; fkUtilisateur: bigint }[]),
    ]);

  const days: { label: string; value: number }[] = [];
  for (let i = 6; i >= 0; i--) {
    const d = addDays(startOfDay(new Date()), -i);
    const k = dayKey(d);
    days.push({
      label: d.toLocaleDateString('fr-FR', { weekday: 'short' }),
      value: logins.filter((l) => dayKey(l.datecreate) === k).length,
    });
  }

  return {
    users,
    active: users - locked,
    locked,
    noRole,
    mustChange,
    services,
    sites,
    roles,
    activeUsers7d: new Set(logins.map((l) => String(l.fkUtilisateur))).size,
    logins7d: logins.length,
    days,
  };
}

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse
) {
  if (req.method !== 'GET') {
    return res.status(405).json({ success: false, message: 'Méthode non autorisée' });
  }
  const mod = String(req.query.module || '');
  const perms =
    mod === 'conge'
      ? CONGE_ACCESS
      : mod === 'personnel'
        ? [P.MODULE_PERSONNEL, P.MODULE_ADMIN]
        : mod === 'admin'
          ? ADMIN_ZONE_PERMISSIONS
          : null;
  if (!perms) {
    return res.status(404).json({ success: false, message: 'Module inconnu' });
  }
  const user = await requireApiPermissions(req, res, perms);
  if (!user) return;

  try {
    const data =
      mod === 'conge'
        ? await congeKpis()
        : mod === 'personnel'
          ? await personnelKpis()
          : await adminKpis();
    res.setHeader('Cache-Control', 'private, max-age=30');
    return res.status(200).json({ success: true, data });
  } catch (error: any) {
    console.error(`dashboard/${mod}:`, error);
    return res.status(500).json({
      success: false,
      message: 'Indicateurs indisponibles pour le moment.',
    });
  }
}
