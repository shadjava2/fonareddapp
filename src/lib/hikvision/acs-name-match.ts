import { prisma } from '@/lib/prisma';

/**
 * Rapprochement agent du lecteur (acs_users) ↔ compte utilisateur par le nom,
 * pour les agents sans liaison explicite (system_user_id).
 * Règle prudente : au moins 2 mots du nom en commun (ou le nom complet s'il n'a
 * qu'un mot), et une seule correspondance possible des deux côtés.
 */

function tokens(...parts: Array<string | null | undefined>): string[] {
  const s = parts
    .filter(Boolean)
    .join(' ')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
  return [...new Set(s.split(' ').filter((t) => t.length >= 2))];
}

function normNo(raw: string): string {
  return String(raw || '').trim().replace(/^'+/, '').replace(/'+$/, '').trim();
}

export type NameMatch = {
  acsId: bigint;
  employeeNo: string;
  acsName: string;
  userId: bigint;
  userName: string;
};

export async function matchUnlinkedAcsByName(): Promise<{
  /** Correspondances sûres (uniques des deux côtés) : peuvent être liées. */
  matches: NameMatch[];
  /** Agent → un seul compte possible (doublons lecteur inclus) : pour les congés. */
  single: NameMatch[];
  ambiguous: Array<{ employeeNo: string; acsName: string; candidates: string[] }>;
  unmatched: Array<{ employeeNo: string; acsName: string }>;
}> {
  const [acs, users, linked] = await Promise.all([
    prisma.$queryRaw<Array<{ id: bigint; employee_no: string; name: string | null }>>`
      SELECT id, employee_no, name FROM acs_users WHERE system_user_id IS NULL
    `,
    prisma.utilisateurs.findMany({
      select: { id: true, nom: true, postnom: true, prenom: true },
    }),
    prisma.$queryRaw<Array<{ system_user_id: bigint }>>`
      SELECT DISTINCT system_user_id FROM acs_users WHERE system_user_id IS NOT NULL
    `,
  ]);
  const taken = new Set(linked.map((l) => String(l.system_user_id)));
  const userTok = users
    .filter((u) => !taken.has(String(u.id)))
    .map((u) => ({
      id: u.id,
      label: [u.prenom, u.nom, u.postnom].filter(Boolean).join(' '),
      t: new Set(tokens(u.nom, u.postnom, u.prenom)),
    }));

  const candidatesByAcs = new Map<string, typeof userTok>();
  const acsByUser = new Map<string, string[]>();
  for (const a of acs) {
    const at = tokens(a.name);
    if (at.length === 0) continue;
    const need = Math.min(2, at.length);
    const c = userTok.filter((u) => at.filter((t) => u.t.has(t)).length >= need);
    candidatesByAcs.set(String(a.id), c);
    for (const u of c) {
      const k = String(u.id);
      acsByUser.set(k, [...(acsByUser.get(k) || []), String(a.id)]);
    }
  }

  const matches: NameMatch[] = [];
  const single: NameMatch[] = [];
  const ambiguous: Array<{ employeeNo: string; acsName: string; candidates: string[] }> = [];
  const unmatched: Array<{ employeeNo: string; acsName: string }> = [];
  for (const a of acs) {
    const c = candidatesByAcs.get(String(a.id)) || [];
    const name = a.name || '';
    if (c.length === 0) {
      unmatched.push({ employeeNo: normNo(a.employee_no), acsName: name });
    } else if (c.length === 1) {
      const m: NameMatch = {
        acsId: a.id,
        employeeNo: normNo(a.employee_no),
        acsName: name,
        userId: c[0].id,
        userName: c[0].label,
      };
      single.push(m);
      if ((acsByUser.get(String(c[0].id)) || []).length === 1) matches.push(m);
      else
        ambiguous.push({
          employeeNo: m.employeeNo,
          acsName: name,
          candidates: [`${c[0].label} (plusieurs ID lecteur pour ce compte)`],
        });
    } else {
      ambiguous.push({
        employeeNo: normNo(a.employee_no),
        acsName: name,
        candidates: c.map((u) => u.label),
      });
    }
  }
  return { matches, single, ambiguous, unmatched };
}
