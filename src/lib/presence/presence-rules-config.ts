/** Config horaires / cotation — sans Prisma (safe côté navigateur). */

export type PresenceRulesConfig = {
  /** Entrée — fin plage « à l’heure » (inclus), ex. 08:30 */
  start_work_time: string;
  /** Sortie — heure de fin de service, ex. 18:00 */
  end_work_time: string;
  /** Entrée — début plage « à l’heure », ex. 08:00 */
  checkin_valid_from: string;
  /** Entrée — absent dès cette heure, ex. 09:30 */
  checkin_valid_to: string;
  /** Entrée — retard dès, ex. 08:40 */
  late_from: string;
  /** Entrée — retard jusqu’à (inclus), ex. 09:10 */
  late_until: string;
  /** Sortie — fenêtre normale dès, ex. 17:30 */
  checkout_valid_from: string;
  /** Sortie — fenêtre normale jusqu’à, ex. 18:30 */
  checkout_valid_to: string;
  late_allowable_minutes: number;
  early_leave_allowable_minutes: number;
  absent_after_hours: number;
  count_mission_as_presence: boolean;
  score_on_time: number;
  score_late: number;
  score_early_leave: number;
  score_late_exit: number;
  score_absent: number;
  score_mission_day: number;
  excellent_min: number;
  bon_min: number;
  moyen_min: number;
};

export const DEFAULT_PRESENCE_RULES: PresenceRulesConfig = {
  start_work_time: '08:30',
  end_work_time: '18:00',
  checkin_valid_from: '08:00',
  checkin_valid_to: '09:30',
  late_from: '08:40',
  late_until: '09:10',
  checkout_valid_from: '17:30',
  checkout_valid_to: '18:30',
  late_allowable_minutes: 10,
  early_leave_allowable_minutes: 10,
  absent_after_hours: 3,
  count_mission_as_presence: true,
  score_on_time: 100,
  score_late: 70,
  score_early_leave: 80,
  score_late_exit: 90,
  score_absent: 0,
  score_mission_day: 95,
  excellent_min: 90,
  bon_min: 75,
  moyen_min: 50,
};

/** Statut d’arrivée (entrée service). */
export type ArrivalStatus =
  | 'a_l_heure'
  | 'entree_anticipee'
  | 'en_retard'
  | 'absent'
  | 'mission'
  | 'conge'
  | 'conge_non_justifie'
  | 'non_ouvre'
  | 'sans_pointage_weekend';

/** Statut de sortie (sortie service). */
export type DepartureStatus =
  | 'normale'
  | 'sortie_anticipee'
  | 'sortie_tardive'
  | 'non_detectee'
  | 'sans_objet';

export type DayPerformanceRow = {
  date: string;
  dayLabel: string;
  isWorkingDay: boolean;
  firstEntryIso: string | null;
  lastExitIso: string | null;
  entryStr: string;
  exitStr: string;
  durationMinutes: number | null;
  durationStr: string;
  arrivalStatus: ArrivalStatus;
  arrivalLabel: string;
  departureStatus: DepartureStatus;
  departureLabel: string;
  hasMission: boolean;
  missionLabel: string;
  remark: string;
  dayScore: number | null;
  eventsThatDay: number;
};

export type MonthPerformanceSummary = {
  year: number;
  month: number;
  monthLabel: string;
  workingDays: number;
  onTime: number;
  late: number;
  absent: number;
  earlyLeave: number;
  lateExit: number;
  missionDays: number;
  averageScore: number | null;
  statusLabel: string;
  days: DayPerformanceRow[];
};

export type EmployeePerformanceReport = {
  employeeNo: string;
  employeeName: string;
  department: string;
  /** Infos compte système lié (si aligné ACS ↔ utilisateurs) */
  fonction?: string | null;
  role?: string | null;
  services?: string | null;
  linkedSystemUser?: boolean;
  from: string;
  to: string;
  rules: PresenceRulesConfig;
  totals: Omit<MonthPerformanceSummary, 'year' | 'month' | 'monthLabel' | 'days'>;
  months: MonthPerformanceSummary[];
};

/* ------------------------------------------------------------------ */
/* Règles de classement — source unique (rapports, tableau de bord,    */
/* page Paramètres › Règles horaires). Pur, utilisable côté navigateur. */
/* ------------------------------------------------------------------ */

export function hmToMin(hm: string | null | undefined): number {
  const m = String(hm ?? '').match(/^(\d{1,2}):(\d{2})/);
  return m ? Number(m[1]) * 60 + Number(m[2]) : 0;
}

export function minToHm(min: number): string {
  const v = Math.max(0, Math.min(24 * 60 - 1, Math.round(min)));
  return `${String(Math.floor(v / 60)).padStart(2, '0')}:${String(v % 60).padStart(2, '0')}`;
}

/**
 * Arrivée (première entrée du jour, heure du lecteur en minutes) :
 *  - avant checkin_valid_from        → Entrée anticipée
 *  - jusqu'à late_from (exclu)       → À l'heure
 *  - de late_from à checkin_valid_to → En retard
 *  - dès checkin_valid_to            → Absent (arrivée hors délai)
 */
export function arrivalStatusFor(
  entryMin: number,
  rules: PresenceRulesConfig
): 'entree_anticipee' | 'a_l_heure' | 'en_retard' | 'absent' {
  const earlyBefore = hmToMin(rules.checkin_valid_from);
  const lateFrom = hmToMin(rules.late_from);
  const absentFrom = hmToMin(rules.checkin_valid_to);
  if (entryMin >= absentFrom) return 'absent';
  if (entryMin < earlyBefore) return 'entree_anticipee';
  if (entryMin >= lateFrom) return 'en_retard';
  return 'a_l_heure';
}

/**
 * Départ (dernière sortie du jour) :
 *  - avant end_work_time          → Sortie anticipée
 *  - après checkout_valid_to      → Sortie tardive
 *  - sinon                        → Normale
 */
export function departureStatusFor(
  exitMin: number,
  rules: PresenceRulesConfig
): 'sortie_anticipee' | 'sortie_tardive' | 'normale' {
  const endMin = hmToMin(rules.end_work_time);
  const lateAfter = Math.max(endMin, hmToMin(rules.checkout_valid_to));
  if (exitMin < endMin) return 'sortie_anticipee';
  if (exitMin > lateAfter) return 'sortie_tardive';
  return 'normale';
}

/** Résumé lisible des règles (page de paramétrage, PDF). */
export function describePresenceRules(r: PresenceRulesConfig): string {
  const lateFrom = hmToMin(r.late_from);
  const absentFrom = hmToMin(r.checkin_valid_to);
  return (
    `Entrée : avant ${r.checkin_valid_from} = entrée anticipée ; ` +
    `${r.checkin_valid_from}–${minToHm(lateFrom - 1)} à l’heure ; ` +
    `${r.late_from}–${minToHm(absentFrom - 1)} retard ; absent dès ${r.checkin_valid_to}. ` +
    `Sortie : avant ${r.end_work_time} = sortie anticipée ; après ${r.checkout_valid_to} = sortie tardive.` +
    (r.count_mission_as_presence ? ' Mission = présence.' : '')
  );
}
