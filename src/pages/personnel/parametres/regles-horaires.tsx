import PersonnelLayout from '@/components/layout/PersonnelLayout';
import { apiGet, apiPost, getAxiosErrorMessage } from '@/lib/fetcher';
import {
  arrivalStatusFor,
  DEFAULT_PRESENCE_RULES,
  departureStatusFor,
  describePresenceRules,
  hmToMin,
  minToHm,
  type PresenceRulesConfig,
} from '@/lib/presence/presence-rules-config';
import React, { useEffect, useMemo, useState } from 'react';

type TimeKey =
  | 'checkin_valid_from'
  | 'late_from'
  | 'checkin_valid_to'
  | 'end_work_time'
  | 'checkout_valid_to';
type NumKey =
  | 'score_on_time'
  | 'score_late'
  | 'score_early_leave'
  | 'score_late_exit'
  | 'score_absent'
  | 'score_mission_day'
  | 'excellent_min'
  | 'bon_min'
  | 'moyen_min';

const ARRIVAL_FIELDS: { key: TimeKey; label: string; help: string }[] = [
  {
    key: 'checkin_valid_from',
    label: 'Entrée anticipée avant',
    help: 'Une arrivée plus tôt est signalée « Entrée anticipée ».',
  },
  {
    key: 'late_from',
    label: 'En retard à partir de',
    help: 'Avant cette heure, l’agent est à l’heure.',
  },
  {
    key: 'checkin_valid_to',
    label: 'Absent à partir de',
    help: 'Une première arrivée à cette heure ou plus tard compte comme absence.',
  },
];

const DEPARTURE_FIELDS: { key: TimeKey; label: string; help: string }[] = [
  {
    key: 'end_work_time',
    label: 'Sortie anticipée avant',
    help: 'Heure de fin de service : partir plus tôt est une sortie anticipée.',
  },
  {
    key: 'checkout_valid_to',
    label: 'Sortie tardive après',
    help: 'Partir après cette heure est signalé « Sortie tardive ».',
  },
];

const SCORE_FIELDS: { key: NumKey; label: string }[] = [
  { key: 'score_on_time', label: 'Jour à l’heure' },
  { key: 'score_late', label: 'Jour avec retard' },
  { key: 'score_early_leave', label: 'Sortie anticipée' },
  { key: 'score_late_exit', label: 'Sortie tardive' },
  { key: 'score_absent', label: 'Absence' },
  { key: 'score_mission_day', label: 'Jour de mission' },
];
const LEVEL_FIELDS: { key: NumKey; label: string }[] = [
  { key: 'excellent_min', label: '« Excellent » dès' },
  { key: 'bon_min', label: '« Bon » dès' },
  { key: 'moyen_min', label: '« Moyen » dès' },
];

const ARRIVAL_LABEL: Record<string, string> = {
  entree_anticipee: 'Entrée anticipée',
  a_l_heure: 'À l’heure',
  en_retard: 'En retard',
  absent: 'Absent (arrivée hors délai)',
};
const DEPARTURE_LABEL: Record<string, string> = {
  sortie_anticipee: 'Sortie anticipée',
  normale: 'Sortie normale',
  sortie_tardive: 'Sortie tardive',
};

function validate(r: PresenceRulesConfig): string | null {
  const early = hmToMin(r.checkin_valid_from);
  const late = hmToMin(r.late_from);
  const absent = hmToMin(r.checkin_valid_to);
  const end = hmToMin(r.end_work_time);
  const lateExit = hmToMin(r.checkout_valid_to);
  if (!(early <= late && late < absent))
    return 'Les heures d’arrivée doivent se suivre : entrée anticipée ≤ retard < absent.';
  if (absent >= 12 * 60) return 'L’heure « Absent à partir de » doit être le matin (avant 12:00).';
  if (end < 12 * 60) return 'L’heure de fin de service doit être l’après-midi.';
  if (lateExit < end) return '« Sortie tardive après » doit être après la fin de service.';
  if (!(r.excellent_min >= r.bon_min && r.bon_min >= r.moyen_min))
    return 'Les niveaux doivent décroître : Excellent ≥ Bon ≥ Moyen.';
  return null;
}

const inputCls =
  'w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm text-ink focus:border-canopy-700 focus:outline-none focus:ring-2 focus:ring-leaf-300';

const Section: React.FC<{ title: string; hint?: string; children: React.ReactNode }> = ({
  title,
  hint,
  children,
}) => (
  <section className="rounded-xl border border-stone-200 bg-white p-5">
    <h2 className="text-base font-semibold text-ink">{title}</h2>
    {hint ? <p className="mt-1 text-sm text-stone-500">{hint}</p> : null}
    <div className="mt-4">{children}</div>
  </section>
);

const ReglesHorairesPage: React.FC = () => {
  const [rules, setRules] = useState<PresenceRulesConfig | null>(null);
  const [saved, setSaved] = useState<PresenceRulesConfig | null>(null);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [testIn, setTestIn] = useState('08:30');
  const [testOut, setTestOut] = useState('17:45');

  useEffect(() => {
    apiGet<{ success: boolean; rules: PresenceRulesConfig }>('/api/hikvision/presence-rules')
      .then((res) => {
        const r = res.rules ?? DEFAULT_PRESENCE_RULES;
        setRules(r);
        setSaved(r);
      })
      .catch((e) => {
        setMessage({ ok: false, text: getAxiosErrorMessage(e) });
        setRules(DEFAULT_PRESENCE_RULES);
      });
  }, []);

  const error = rules ? validate(rules) : null;
  const dirty = useMemo(
    () => !!rules && !!saved && JSON.stringify(rules) !== JSON.stringify(saved),
    [rules, saved]
  );

  const setTime = (key: TimeKey, raw: string) => {
    const m = raw.match(/^(\d{1,2}):(\d{2})/);
    const v = m ? `${m[1].padStart(2, '0')}:${m[2]}` : raw;
    setRules((prev) => (prev ? { ...prev, [key]: v } : prev));
    setMessage(null);
  };
  const setNum = (key: NumKey, raw: string) => {
    setRules((prev) => (prev ? { ...prev, [key]: Number(raw) } : prev));
    setMessage(null);
  };

  const save = async () => {
    if (!rules || error) return;
    const absent = hmToMin(rules.checkin_valid_to);
    const payload: PresenceRulesConfig = {
      ...rules,
      // Champs dérivés gardés cohérents pour les anciens écrans et le PDF
      late_until: minToHm(absent - 1),
      start_work_time: minToHm(hmToMin(rules.late_from) - 1),
      checkout_valid_from: rules.end_work_time,
      late_allowable_minutes: 0,
      early_leave_allowable_minutes: 0,
    };
    try {
      setSaving(true);
      const res = await apiPost<{
        success: boolean;
        message?: string;
        rules: PresenceRulesConfig;
      }>('/api/hikvision/presence-rules', payload);
      if (res.success && res.rules) {
        setRules(res.rules);
        setSaved(res.rules);
        setMessage({
          ok: true,
          text: 'Règles enregistrées. Rapports et tableau de bord les appliquent dès maintenant.',
        });
      } else {
        setMessage({ ok: false, text: res.message || 'Enregistrement impossible.' });
      }
    } catch (e) {
      setMessage({ ok: false, text: getAxiosErrorMessage(e) });
    } finally {
      setSaving(false);
    }
  };

  const timeField = (f: { key: TimeKey; label: string; help: string }) =>
    rules ? (
      <label key={f.key} className="block">
        <span className="block text-sm font-medium text-ink">{f.label}</span>
        <input
          type="time"
          step={60}
          value={rules[f.key] || ''}
          onChange={(e) => setTime(f.key, e.target.value)}
          className={`${inputCls} mt-1 tabular`}
        />
        <span className="mt-1 block text-xs text-stone-500">{f.help}</span>
      </label>
    ) : null;

  const numField = (f: { key: NumKey; label: string }, suffix: string) =>
    rules ? (
      <label key={f.key} className="block">
        <span className="block text-sm text-stone-600">{f.label}</span>
        <div className="mt-1 flex items-center gap-2">
          <input
            type="number"
            min={0}
            max={100}
            value={rules[f.key]}
            onChange={(e) => setNum(f.key, e.target.value)}
            className={`${inputCls} tabular`}
          />
          <span className="text-xs text-stone-500">{suffix}</span>
        </div>
      </label>
    ) : null;

  return (
    <PersonnelLayout
      title="Règles horaires"
      description="Quand un agent est à l’heure, en retard, absent ou sort en avance. Ces règles s’appliquent aux rapports et au tableau de bord."
      actions={
        <button
          type="button"
          disabled={!rules || !!error || saving || !dirty}
          onClick={() => void save()}
          className="rounded-lg bg-canopy-900 px-4 py-2.5 text-sm font-medium text-white hover:bg-canopy-800 disabled:opacity-40"
        >
          {saving ? 'Enregistrement…' : 'Enregistrer'}
        </button>
      }
    >
      {!rules ? (
        <div className="h-64 animate-pulse rounded-xl bg-stone-100" />
      ) : (
        <div className="space-y-5">
          {message ? (
            <p
              className={`rounded-lg px-4 py-3 text-sm ${
                message.ok ? 'bg-leaf-50 text-canopy-900' : 'bg-red-50 text-red-800'
              }`}
            >
              {message.text}
            </p>
          ) : null}
          {error ? (
            <p className="rounded-lg bg-amber-50 px-4 py-3 text-sm text-amber-900">{error}</p>
          ) : null}

          <div className="rounded-xl bg-leaf-50 px-5 py-4 text-sm text-canopy-900">
            <p className="font-medium">En résumé</p>
            <p className="mt-1">{describePresenceRules(rules)}</p>
          </div>

          <div className="grid gap-5 lg:grid-cols-2">
            <Section
              title="Arrivée"
              hint="Basée sur le premier pointage de la journée, à l’heure du lecteur."
            >
              <div className="grid gap-4 sm:grid-cols-3 lg:grid-cols-1 xl:grid-cols-3">
                {ARRIVAL_FIELDS.map(timeField)}
              </div>
            </Section>

            <Section
              title="Départ"
              hint="Basé sur le dernier pointage de la journée."
            >
              <div className="grid gap-4 sm:grid-cols-2">
                {DEPARTURE_FIELDS.map(timeField)}
              </div>
              <label className="mt-4 flex items-center gap-2 text-sm text-ink">
                <input
                  type="checkbox"
                  checked={rules.count_mission_as_presence}
                  onChange={(e) =>
                    setRules({ ...rules, count_mission_as_presence: e.target.checked })
                  }
                />
                Un jour de mission compte comme présence
              </label>
            </Section>
          </div>

          <Section
            title="Tester une heure"
            hint="Vérifiez le résultat avant d’enregistrer."
          >
            <div className="grid gap-4 sm:grid-cols-2">
              <label className="block">
                <span className="block text-sm font-medium text-ink">Arrivée à</span>
                <div className="mt-1 flex items-center gap-3">
                  <input
                    type="time"
                    value={testIn}
                    onChange={(e) => setTestIn(e.target.value)}
                    className={`${inputCls} max-w-[9rem] tabular`}
                  />
                  <span className="text-sm font-medium text-canopy-800">
                    {ARRIVAL_LABEL[arrivalStatusFor(hmToMin(testIn), rules)]}
                  </span>
                </div>
              </label>
              <label className="block">
                <span className="block text-sm font-medium text-ink">Départ à</span>
                <div className="mt-1 flex items-center gap-3">
                  <input
                    type="time"
                    value={testOut}
                    onChange={(e) => setTestOut(e.target.value)}
                    className={`${inputCls} max-w-[9rem] tabular`}
                  />
                  <span className="text-sm font-medium text-canopy-800">
                    {DEPARTURE_LABEL[departureStatusFor(hmToMin(testOut), rules)]}
                  </span>
                </div>
              </label>
            </div>
          </Section>

          <Section
            title="Cotation"
            hint="Points attribués par jour (sur 100), puis niveau selon la moyenne du mois."
          >
            <div className="grid gap-4 sm:grid-cols-3 lg:grid-cols-6">
              {SCORE_FIELDS.map((f) => numField(f, 'pts'))}
            </div>
            <div className="mt-5 grid gap-4 border-t border-stone-100 pt-4 sm:grid-cols-3">
              {LEVEL_FIELDS.map((f) => numField(f, '/ 100'))}
            </div>
          </Section>
        </div>
      )}
    </PersonnelLayout>
  );
};

export default ReglesHorairesPage;
