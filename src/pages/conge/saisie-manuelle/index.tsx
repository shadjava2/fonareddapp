import CongeAppShell from '@/components/layout/CongeAppShell';
import AutocompleteSelect from '@/components/ui/AutocompleteSelect';
import Button from '@/components/ui/Button';
import Input from '@/components/ui/Input';
import ModernSelect from '@/components/ui/ModernSelect';
import { useToast } from '@/hooks/useToast';
import { countFonareddWorkingDays } from '@/lib/calendrier';
import { apiDelete, apiGet, apiPost, apiPut, getAxiosErrorMessage } from '@/lib/fetcher';
import { formatDecimalFR } from '@/lib/formatDate';
import {
  JustificatifsList,
  JustificatifsPicker,
  uploadJustificatifs,
} from '@/components/conge/Justificatifs';
import { DocumentPlusIcon, PaperClipIcon } from '@heroicons/react/24/outline';
import React, { useCallback, useEffect, useMemo, useState } from 'react';

type AgentOption = { value: string; label: string };
type TypeOption = { id: string; designation: string };
type CalendrierEntry = { id?: number | string; d: string; label?: string | null };

/** Types dont le libellé suggère un congé exceptionnel (sans débit). */
function typeSuggestsSansPoints(designation: string): boolean {
  const n = designation
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
  return (
    n.includes('maladie') ||
    n.includes('maternit') ||
    n.includes('paternit') ||
    n.includes('exception') ||
    n.includes('sans point') ||
    n.includes('accident') ||
    n.includes('deuil')
  );
}

type Saisie = {
  id: string;
  utilisateurId: string;
  demandeur: string | null;
  fkTypeConge: string;
  type: string;
  du: string;
  au: string;
  nbrjour: number | null;
  sansPoints: boolean;
  commentaire: string;
  nbFichiers?: number;
};

const SaisieManuelleCongePage: React.FC = () => {
  const { showSuccess, showError } = useToast();
  const [agents, setAgents] = useState<AgentOption[]>([]);
  const [types, setTypes] = useState<TypeOption[]>([]);
  const [calendrier, setCalendrier] = useState<CalendrierEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [soldeLoading, setSoldeLoading] = useState(false);

  const [utilisateurId, setUtilisateurId] = useState('');
  const [fkTypeConge, setFkTypeConge] = useState<string>('');
  const [du, setDu] = useState('');
  const [au, setAu] = useState('');
  const [nbrjour, setNbrjour] = useState('');
  const [commentaire, setCommentaire] = useState('');
  const [sansPoints, setSansPoints] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  /** Saisie en cours de modification (null = nouvelle saisie) */
  const [editing, setEditing] = useState<Saisie | null>(null);
  const [saisies, setSaisies] = useState<Saisie[]>([]);
  /** Justificatifs choisis, envoyés après l'enregistrement de la saisie */
  const [pendingFiles, setPendingFiles] = useState<File[]>([]);
  const [uploadInfo, setUploadInfo] = useState('');
  const [storedCount, setStoredCount] = useState(0);
  const [filesRefresh, setFilesRefresh] = useState(0);
  /** Saisie dont on consulte les justificatifs dans la liste */
  const [openFilesId, setOpenFilesId] = useState<string | null>(null);

  const loadSaisies = useCallback(async () => {
    try {
      const r = await apiGet<{ success: boolean; saisies?: Saisie[] }>(
        '/api/conge/saisie-manuelle?list=1'
      );
      if (r.success) setSaisies(r.saisies || []);
    } catch {
      /* liste facultative */
    }
  }, []);

  useEffect(() => {
    void loadSaisies();
  }, [loadSaisies]);

  const resetForm = () => {
    setEditing(null);
    setCommentaire('');
    setDu('');
    setAu('');
    setNbrjour('');
    setSansPoints(false);
    setErrors({});
    setPendingFiles([]);
    setUploadInfo('');
    setStoredCount(0);
  };

  const startEdit = (row: Saisie) => {
    setEditing(row);
    setUtilisateurId(row.utilisateurId);
    setFkTypeConge(row.fkTypeConge);
    setDu(row.du);
    setAu(row.au);
    setNbrjour(String(row.nbrjour ?? ''));
    setSansPoints(row.sansPoints);
    setCommentaire(row.commentaire || '');
    setErrors({});
    setPendingFiles([]);
    setUploadInfo('');
    if (typeof window !== 'undefined') window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const removeSaisie = async (row: Saisie) => {
    if (
      typeof window !== 'undefined' &&
      !window.confirm(
        `Supprimer la saisie de ${row.demandeur || 'cet agent'} (${row.du} → ${row.au}) ? Le solde sera rétabli.`
      )
    )
      return;
    try {
      const r = await apiDelete<{ success: boolean; message?: string }>(
        `/api/conge/saisie-manuelle?id=${row.id}`
      );
      if (r.success) {
        showSuccess(r.message || 'Saisie supprimée.');
        if (editing?.id === row.id) resetForm();
        await loadSaisies();
        if (utilisateurId) await loadSolde(utilisateurId);
      } else showError('Erreur', r.message || 'Suppression impossible');
    } catch (err: unknown) {
      showError('Erreur', getAxiosErrorMessage(err) || 'Suppression impossible');
    }
  };

  const [solde, setSolde] = useState<number | null>(null);
  const [soldeConsomme, setSoldeConsomme] = useState<number | null>(null);
  const [soldeRestant, setSoldeRestant] = useState<number | null>(null);

  const loadMeta = useCallback(async () => {
    setLoading(true);
    try {
      const [metaRes, calRes] = await Promise.all([
        apiGet<{
          success: boolean;
          users?: Array<{ id?: string; value?: string; label: string }>;
          types?: TypeOption[];
          message?: string;
        }>('/api/conge/saisie-manuelle'),
        apiGet<{
          success: boolean;
          calendrier?: CalendrierEntry[];
        }>('/api/conge/calendrier?limit=1000'),
      ]);

      if (metaRes.success) {
        setAgents(
          (metaRes.users || []).map((u) => ({
            value: String(u.value || u.id),
            label: u.label,
          }))
        );
        setTypes(metaRes.types || []);
      } else {
        showError(metaRes.message || 'Chargement impossible');
      }

      if (calRes.success) {
        setCalendrier(calRes.calendrier || []);
      }
    } catch (e: unknown) {
      showError(getAxiosErrorMessage(e) || 'Chargement impossible');
    } finally {
      setLoading(false);
    }
  }, [showError]);

  useEffect(() => {
    void loadMeta();
  }, [loadMeta]);

  const loadSolde = useCallback(
    async (userId: string) => {
      if (!userId) {
        setSolde(null);
        setSoldeConsomme(null);
        setSoldeRestant(null);
        return;
      }
      setSoldeLoading(true);
      try {
        const res = await apiGet<{
          success: boolean;
          solde?: {
            solde: number;
            soldeConsomme: number;
            soldeRestant: number;
          };
        }>(`/api/conge/solde?userId=${encodeURIComponent(userId)}`);
        if (res.success && res.solde) {
          setSolde(Number(res.solde.solde) || 0);
          setSoldeConsomme(Number(res.solde.soldeConsomme) || 0);
          setSoldeRestant(Number(res.solde.soldeRestant) || 0);
        } else {
          setSolde(0);
          setSoldeConsomme(0);
          setSoldeRestant(0);
        }
      } catch {
        setSolde(null);
        setSoldeConsomme(null);
        setSoldeRestant(null);
        showError('Impossible de charger le solde de cet agent.');
      } finally {
        setSoldeLoading(false);
      }
    },
    [showError]
  );

  useEffect(() => {
    void loadSolde(utilisateurId);
  }, [utilisateurId, loadSolde]);

  /** Calcul auto des jours ouvrés (lun–ven + calendrier Fonaredd) */
  const calculatedDays = useMemo(() => {
    if (!du || !au || du > au) return null;
    return countFonareddWorkingDays(du, au, calendrier);
  }, [du, au, calendrier]);

  useEffect(() => {
    if (calculatedDays == null) {
      setNbrjour('');
      return;
    }

    // Congé sans points : durée = période complète, jamais plafonnée
    if (sansPoints) {
      setNbrjour(String(calculatedDays));
      setErrors((p) => {
        const n = { ...p };
        delete n.jours;
        return n;
      });
      return;
    }

    const restant = soldeRestant ?? Infinity;
    if (Number.isFinite(restant) && calculatedDays > restant) {
      setNbrjour(String(restant));
      setErrors((p) => ({
        ...p,
        jours: `Période = ${calculatedDays} j. ouvrés, plafonné au solde restant (${restant}).`,
      }));
    } else {
      setNbrjour(String(calculatedDays));
      setErrors((p) => {
        const n = { ...p };
        delete n.jours;
        return n;
      });
    }
  }, [calculatedDays, soldeRestant, sansPoints]);

  const typeOptions = useMemo(
    () =>
      types.map((t) => ({
        value: t.id,
        label: t.designation,
      })),
    [types]
  );

  const canSubmit =
    Boolean(utilisateurId) &&
    Boolean(fkTypeConge) &&
    Boolean(du) &&
    Boolean(au) &&
    Number(nbrjour) > 0 &&
    (sansPoints ||
      ((soldeRestant == null || Number(nbrjour) <= soldeRestant + 1e-9) &&
        (soldeRestant == null || soldeRestant > 0)));

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const next: Record<string, string> = {};
    const j = Number.parseFloat(String(nbrjour).replace(',', '.'));
    if (!utilisateurId) next.agent = 'Sélectionnez un agent.';
    if (!fkTypeConge) next.type = 'Sélectionnez un type de congé.';
    if (!du || !au) next.periode = 'Indiquez du / au.';
    else if (du > au)
      next.periode = 'La date de début ne peut pas être après la fin.';
    if (!Number.isFinite(j) || j <= 0) next.jours = 'Nombre de jours invalide.';
    // En modification, l'ancien débit sera rendu avant d'appliquer le nouveau
    const credit =
      editing && !editing.sansPoints ? Number(editing.nbrjour) || 0 : 0;
    const dispo = soldeRestant != null ? soldeRestant + credit : null;
    if (!sansPoints) {
      if (dispo != null && dispo <= 0) {
        next.jours = 'Solde insuffisant : aucun jour disponible.';
      } else if (dispo != null && j > dispo + 1e-9) {
        next.jours = `Impossible : ${j} j. demandés > solde disponible (${dispo}).`;
      }
    }
    setErrors(next);
    if (Object.keys(next).length > 0) {
      showError('Formulaire', 'Corrigez les champs indiqués.');
      return;
    }

    setSubmitting(true);
    try {
      const payload = {
        utilisateurId,
        fkTypeConge,
        du,
        au,
        nbrjour: j,
        commentaire: commentaire.trim() || undefined,
        sansPoints,
      };
      const res = editing
        ? await apiPut<{ success: boolean; message?: string; demandeId?: string }>(
            `/api/conge/saisie-manuelle?id=${editing.id}`,
            payload
          )
        : await apiPost<{ success: boolean; message?: string; demandeId?: string }>(
            '/api/conge/saisie-manuelle',
            payload
          );
      if (res.success) {
        const demandeId = res.demandeId || editing?.id;
        if (demandeId && pendingFiles.length > 0) {
          const up = await uploadJustificatifs(demandeId, pendingFiles, (d, t) =>
            setUploadInfo(`Envoi des justificatifs : ${d}/${t}…`)
          );
          setUploadInfo('');
          if (up.errors.length > 0) {
            showError(
              'Justificatifs',
              `Congé enregistré, mais ${up.errors.length} fichier(s) non envoyé(s) : ${up.errors.join(' ; ')}. Rejoignez-les via « Justificatifs » dans la liste.`
            );
          }
        }
        showSuccess(res.message || 'Congé enregistré.');
        resetForm();
        await Promise.all([loadSolde(utilisateurId), loadSaisies()]);
      } else {
        showError('Erreur', res.message || 'Enregistrement impossible');
      }
    } catch (err: unknown) {
      showError(
        'Erreur',
        getAxiosErrorMessage(err) || 'Enregistrement impossible'
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <CongeAppShell>
      <div className="space-y-6">
        <div className="rounded-lg bg-white p-6 shadow">
          <div className="flex items-start gap-3">
            <DocumentPlusIcon className="h-8 w-8 text-indigo-600" />
            <div>
              <h1 className="text-2xl font-bold text-gray-900">
                Saisie manuelle de congé
              </h1>
              <p className="mt-1 text-sm text-gray-600">
                Congé déjà pris : validé immédiatement, sans passer par
                Traitement Demandes. Avec débit du solde (congés annuels) ou{' '}
                <strong>sans points</strong> (maladie, exceptionnel…) : la
                période est enregistrée en entier sans toucher au solde.
              </p>
            </div>
          </div>
        </div>

        <div className="rounded-lg bg-white p-6 shadow">
          {loading ? (
            <p className="text-sm text-gray-500">Chargement…</p>
          ) : (
            <form
              onSubmit={(e) => void handleSubmit(e)}
              className="space-y-5 max-w-xl"
            >
              {editing && (
                <div className="flex items-center justify-between rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
                  <span>
                    Modification de la saisie #{editing.id} ({editing.demandeur})
                    : l’ancien débit est rendu au solde puis recalculé.
                  </span>
                  <button
                    type="button"
                    className="ml-3 font-medium underline"
                    onClick={resetForm}
                  >
                    Annuler
                  </button>
                </div>
              )}
              <AutocompleteSelect
                disabled={!!editing}
                label="Agent"
                options={agents}
                value={utilisateurId || null}
                onChange={(v) => {
                  setUtilisateurId(v != null ? String(v) : '');
                  setErrors((p) => {
                    const n = { ...p };
                    delete n.agent;
                    return n;
                  });
                }}
                error={errors.agent}
                required
                placeholder="Rechercher un agent…"
              />

              {utilisateurId && (
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3 rounded-lg border border-indigo-100 bg-indigo-50/60 p-3">
                  <div>
                    <p className="text-xs font-medium uppercase tracking-wide text-indigo-700">
                      Solde
                    </p>
                    <p className="text-lg font-semibold tabular-nums text-indigo-950">
                      {soldeLoading ? '…' : formatDecimalFR(solde ?? 0)}
                    </p>
                  </div>
                  <div>
                    <p className="text-xs font-medium uppercase tracking-wide text-indigo-700">
                      Consommé
                    </p>
                    <p className="text-lg font-semibold tabular-nums text-indigo-950">
                      {soldeLoading
                        ? '…'
                        : formatDecimalFR(soldeConsomme ?? 0)}
                    </p>
                  </div>
                  <div>
                    <p className="text-xs font-medium uppercase tracking-wide text-indigo-700">
                      Restant
                    </p>
                    <p className="text-lg font-bold tabular-nums text-emerald-800">
                      {soldeLoading
                        ? '…'
                        : formatDecimalFR(soldeRestant ?? 0)}
                    </p>
                  </div>
                </div>
              )}

              <ModernSelect
                label="Type de congé"
                options={typeOptions}
                value={fkTypeConge || null}
                onChange={(v) => {
                  const id = v != null ? String(v) : '';
                  setFkTypeConge(id);
                  const t = types.find((x) => x.id === id);
                  if (t && typeSuggestsSansPoints(t.designation)) {
                    setSansPoints(true);
                  }
                  setErrors((p) => {
                    const n = { ...p };
                    delete n.type;
                    return n;
                  });
                }}
                error={errors.type}
                required
                placeholder="Choisir un type"
              />

              <label
                className={`flex items-start gap-3 rounded-lg border p-4 cursor-pointer ${
                  sansPoints
                    ? 'border-amber-400 bg-amber-50'
                    : 'border-gray-200 hover:bg-gray-50'
                }`}
              >
                <input
                  type="checkbox"
                  className="mt-1 h-4 w-4 rounded border-gray-300 text-amber-600 focus:ring-amber-500"
                  checked={sansPoints}
                  onChange={(e) => setSansPoints(e.target.checked)}
                />
                <span className="text-sm">
                  <span className="font-semibold text-gray-900">
                    Congé sans points (exceptionnel)
                  </span>
                  <span className="block text-gray-600 mt-0.5">
                    Maladie, maternité, etc. : la période est enregistrée en
                    entier <strong>sans déduire</strong> le solde de congés.
                    {sansPoints && calculatedDays != null ? (
                      <span className="block mt-1 text-amber-900 font-medium">
                        → {calculatedDays} j. ouvrés seront enregistrés, solde
                        inchangé.
                      </span>
                    ) : null}
                  </span>
                </span>
              </label>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <Input
                  label="Du"
                  type="date"
                  value={du}
                  onChange={(e) => {
                    setDu(e.target.value);
                    setErrors((p) => {
                      const n = { ...p };
                      delete n.periode;
                      return n;
                    });
                  }}
                  required
                />
                <Input
                  label="Au"
                  type="date"
                  value={au}
                  onChange={(e) => {
                    setAu(e.target.value);
                    setErrors((p) => {
                      const n = { ...p };
                      delete n.periode;
                      return n;
                    });
                  }}
                  required
                />
              </div>
              {errors.periode && (
                <p className="text-sm text-red-600">{errors.periode}</p>
              )}

              <div>
                <Input
                  label="Nombre de jours (ouvrés)"
                  type="text"
                  inputMode="decimal"
                  value={nbrjour}
                  readOnly
                  error={errors.jours}
                  required
                  className="bg-gray-50"
                />
                <p className="mt-1.5 text-xs text-gray-500">
                  Calcul automatique : lundi–vendredi, hors samedis/dimanches et
                  jours du calendrier Fonaredd
                  {calculatedDays != null
                    ? ` → ${calculatedDays} jour${calculatedDays > 1 ? 's' : ''} ouvré${calculatedDays > 1 ? 's' : ''}`
                    : ''}
                  {sansPoints
                    ? ' (sans plafond solde).'
                    : ' (plafonné au solde restant si besoin).'}
                </p>
              </div>

              <div>
                <p className="mb-1 block text-sm font-medium text-gray-700">
                  Justificatifs
                  {sansPoints ? (
                    <span className="ml-1 font-normal text-amber-800">
                      (recommandé pour un congé maladie ou exceptionnel)
                    </span>
                  ) : (
                    <span className="ml-1 font-normal text-gray-500">(optionnel)</span>
                  )}
                </p>
                {editing ? (
                  <div className="mb-3">
                    <JustificatifsList
                      demandeId={editing.id}
                      canDelete
                      refreshKey={filesRefresh}
                      onCount={setStoredCount}
                    />
                  </div>
                ) : null}
                <JustificatifsPicker
                  files={pendingFiles}
                  onChange={setPendingFiles}
                  alreadyStored={editing ? storedCount : 0}
                  disabled={submitting}
                />
                {uploadInfo ? (
                  <p className="mt-2 text-sm text-canopy-700">{uploadInfo}</p>
                ) : null}
              </div>

              <div>
                <label className="mb-1 block text-sm font-medium text-gray-700">
                  Commentaire (optionnel)
                </label>
                <textarea
                  className="w-full rounded-md border border-gray-300 px-3 py-2 text-sm shadow-sm focus:border-indigo-500 focus:outline-none focus:ring-1 focus:ring-indigo-500"
                  rows={3}
                  value={commentaire}
                  onChange={(e) => setCommentaire(e.target.value)}
                  placeholder="Référence feuille, motif…"
                  maxLength={500}
                />
              </div>

              <Button
                type="submit"
                variant="primary"
                loading={submitting}
                disabled={!canSubmit || submitting || soldeLoading}
              >
                {pendingFiles.length > 0 ? `(${pendingFiles.length} justificatif(s)) ` : ''}
                {editing
                  ? 'Enregistrer la modification'
                  : sansPoints
                    ? 'Enregistrer sans débit du solde'
                    : 'Enregistrer et valider le congé'}
              </Button>
            </form>
          )}
        </div>

        <div className="rounded-lg bg-white p-6 shadow">
          <h2 className="text-lg font-semibold text-gray-900">
            Saisies récentes
          </h2>
          {saisies.length === 0 ? (
            <p className="mt-2 text-sm text-gray-500">Aucune saisie manuelle.</p>
          ) : (
            <div className="mt-3 overflow-x-auto">
              <table className="min-w-full text-sm">
                <thead>
                  <tr className="border-b text-left text-gray-500">
                    <th className="py-2 pr-3">Agent</th>
                    <th className="py-2 pr-3">Type</th>
                    <th className="py-2 pr-3">Période</th>
                    <th className="py-2 pr-3">Jours</th>
                    <th className="py-2 pr-3">Solde</th>
                    <th className="py-2 pr-3">Justificatifs</th>
                    <th className="py-2 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {saisies.map((r) => (
                    <React.Fragment key={r.id}>
                    <tr
                      className={`border-b last:border-0 ${editing?.id === r.id ? 'bg-amber-50' : ''}`}
                    >
                      <td className="py-2 pr-3">{r.demandeur}</td>
                      <td className="py-2 pr-3">{r.type}</td>
                      <td className="py-2 pr-3 whitespace-nowrap">
                        {r.du} → {r.au}
                      </td>
                      <td className="py-2 pr-3">{r.nbrjour}</td>
                      <td className="py-2 pr-3">
                        {r.sansPoints ? 'Sans points' : 'Débité'}
                      </td>
                      <td className="py-2 pr-3">
                        <button
                          type="button"
                          onClick={() => setOpenFilesId(openFilesId === r.id ? null : r.id)}
                          className={`inline-flex items-center gap-1 rounded px-2 py-1 ${
                            r.nbFichiers ? 'text-canopy-700 hover:bg-leaf-50' : 'text-gray-400 hover:bg-gray-50'
                          }`}
                        >
                          <PaperClipIcon className="h-4 w-4" />
                          {r.nbFichiers || 0}
                        </button>
                      </td>
                      <td className="py-2 text-right whitespace-nowrap">
                        <button
                          type="button"
                          className="rounded px-2 py-1 font-medium text-emerald-700 hover:bg-emerald-50"
                          onClick={() => startEdit(r)}
                        >
                          Modifier
                        </button>
                        <button
                          type="button"
                          className="ml-1 rounded px-2 py-1 font-medium text-red-700 hover:bg-red-50"
                          onClick={() => void removeSaisie(r)}
                        >
                          Supprimer
                        </button>
                      </td>
                    </tr>
                    {openFilesId === r.id ? (
                      <tr className="border-b bg-gray-50/60">
                        <td colSpan={7} className="px-3 py-3">
                          <p className="mb-2 text-xs font-medium uppercase tracking-wide text-gray-500">
                            Justificatifs de {r.demandeur} ({r.du} → {r.au})
                          </p>
                          <JustificatifsList
                            demandeId={r.id}
                            canDelete
                            onCount={(n) =>
                              setSaisies((prev) =>
                                prev.map((x) => (x.id === r.id ? { ...x, nbFichiers: n } : x))
                              )
                            }
                          />
                          <p className="mt-2 text-xs text-gray-500">
                            Pour ajouter un document, cliquez sur « Modifier ».
                          </p>
                        </td>
                      </tr>
                    ) : null}
                    </React.Fragment>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </CongeAppShell>
  );
};

export default SaisieManuelleCongePage;
