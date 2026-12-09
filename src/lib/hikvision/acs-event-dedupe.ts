import { prisma } from '@/lib/prisma';
import { Prisma } from '@prisma/client';

type RawExecutor = {
  $executeRaw: (
    query: TemplateStringsArray | Prisma.Sql,
    ...values: unknown[]
  ) => Prisma.PrismaPromise<number>;
};

/**
 * Supprime les pointages en double : même agent, même horodatage, même sens.
 * On garde la ligne la plus ancienne (plus petit id). Sert après un import
 * iVMS et après une fusion de doublons, quand le même pointage existe sous
 * deux clés techniques différentes (ancien ID, import précédent, etc.).
 */
export async function dedupeAcsEvents(
  employeeNos: string[],
  db?: RawExecutor
): Promise<number> {
  const exec = db ?? prisma;
  if (!exec) throw new Error('Prisma non initialisé');
  const list = [...new Set(employeeNos.map((x) => String(x).trim()).filter(Boolean))];
  if (list.length === 0) return 0;
  let removed = 0;
  for (let i = 0; i < list.length; i += 200) {
    const chunk = list.slice(i, i + 200);
    removed += await exec.$executeRaw`
      DELETE e1 FROM acs_events e1
      JOIN acs_events e2
        ON e1.employee_no = e2.employee_no
       AND e1.event_time = e2.event_time
       AND COALESCE(e1.direction, '') = COALESCE(e2.direction, '')
       AND e1.id > e2.id
      WHERE e1.employee_no IN (${Prisma.join(chunk)})
    `;
  }
  return removed;
}
