/**
 * Format d'affichage français : dd/MM/yyyy (et variantes date+heure).
 */

const optsDate: Intl.DateTimeFormatOptions = {
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
};

const optsDateTime: Intl.DateTimeFormatOptions = {
  ...optsDate,
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
};

const optsDateTimeShort: Intl.DateTimeFormatOptions = {
  ...optsDate,
  hour: '2-digit',
  minute: '2-digit',
};

/**
 * Date seule au format français : dd/MM/yyyy
 */
export function formatDateFR(value: Date | string | null | undefined): string {
  if (value == null) return '';
  const d = typeof value === 'string' ? new Date(value) : value;
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleDateString('fr-FR', optsDate);
}

/**
 * Date et heure au format français : dd/MM/yyyy HH:mm:ss
 */
export function formatDateTimeFR(value: Date | string | null | undefined): string {
  if (value == null) return '';
  const d = typeof value === 'string' ? new Date(value) : value;
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleString('fr-FR', optsDateTime);
}

/**
 * Date et heure (sans secondes) : dd/MM/yyyy HH:mm
 */
export function formatDateTimeShortFR(value: Date | string | null | undefined): string {
  if (value == null) return '';
  const d = typeof value === 'string' ? new Date(value) : value;
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleString('fr-FR', optsDateTimeShort);
}

/**
 * Heure seule : HH:mm ou HH:mm:ss
 */
export function formatTimeFR(value: Date | string | null | undefined, withSeconds = false): string {
  if (value == null) return '';
  const d = typeof value === 'string' ? new Date(value) : value;
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleTimeString('fr-FR', {
    hour: '2-digit',
    minute: '2-digit',
    ...(withSeconds && { second: '2-digit' }),
  });
}

/** Affichage FR pour paramètres numériques (ex. jours/mois congés). */
export function formatDecimalFR(
  value: number | null | undefined,
  maxFractionDigits = 2
): string {
  if (value == null || Number.isNaN(Number(value))) return '—';
  return Number(value).toLocaleString('fr-FR', {
    minimumFractionDigits: 0,
    maximumFractionDigits: maxFractionDigits,
  });
}

/*
 * Pointages (acs_events.event_time) : l'heure affichée par le lecteur est
 * enregistrée telle quelle, « comme si » c'était de l'UTC (08:30 au lecteur
 * → 08:30Z). Pour la relire sans décalage, il faut formater en UTC et non
 * dans le fuseau du navigateur ou du serveur.
 */

/** Pointage : dd/MM/yyyy HH:mm:ss, heure du lecteur. */
export function formatPointageDateTimeFR(
  value: Date | string | null | undefined
): string {
  if (value == null) return '';
  const d = typeof value === 'string' ? new Date(value) : value;
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleString('fr-FR', { ...optsDateTime, timeZone: 'UTC' });
}

/** Pointage : HH:mm (ou HH:mm:ss), heure du lecteur. */
export function formatPointageTimeFR(
  value: Date | string | null | undefined,
  withSeconds = false
): string {
  if (value == null) return '';
  const d = typeof value === 'string' ? new Date(value) : value;
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleTimeString('fr-FR', {
    hour: '2-digit',
    minute: '2-digit',
    ...(withSeconds && { second: '2-digit' }),
    timeZone: 'UTC',
  });
}

/**
 * Valeur d'un champ datetime-local (« 2026-12-09T08:00 ») → ISO à envoyer à
 * l'API des pointages, sans conversion de fuseau.
 */
export function pointageInputToIso(value: string): string {
  const s = value.trim();
  if (/Z$|[+-]\d{2}:\d{2}$/.test(s)) return new Date(s).toISOString();
  const withSec = /T\d{2}:\d{2}$/.test(s) ? `${s}:00` : s;
  return new Date(`${withSec}Z`).toISOString();
}

/** Champ datetime-local à partir de la date du jour (heure du poste) ± jours. */
export function pointageInputForDay(
  offsetDays: number,
  endOfDay = false
): string {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  const ymd = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
    d.getDate()
  ).padStart(2, '0')}`;
  return `${ymd}T${endOfDay ? '23:59' : '00:00'}`;
}
