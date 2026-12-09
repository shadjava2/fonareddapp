import { apiDelete, apiGet, apiPost, getAxiosErrorMessage } from '@/lib/fetcher';
import {
  ArrowDownTrayIcon,
  DocumentTextIcon,
  EyeIcon,
  PaperClipIcon,
  PhotoIcon,
  TrashIcon,
  XMarkIcon,
} from '@heroicons/react/24/outline';
import React, { useCallback, useEffect, useRef, useState } from 'react';

/** Mêmes règles que le serveur (/api/conge/demande-fichiers). */
export const JUSTIF_ACCEPT = '.pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png';
export const JUSTIF_MAX_BYTES = 10 * 1024 * 1024;
export const JUSTIF_MAX_FILES = 10;
const OK_MIME = new Set(['application/pdf', 'image/jpeg', 'image/jpg', 'image/png']);

export type StoredFile = {
  id: number;
  nom_original: string;
  mime: string | null;
  taille: number | null;
  url: string;
};

export function formatBytes(n: number | null | undefined): string {
  if (!n) return '';
  if (n < 1024 * 1024) return `${Math.max(1, Math.round(n / 1024))} Ko`;
  return `${(n / 1024 / 1024).toFixed(1).replace('.', ',')} Mo`;
}

function mimeOf(f: File): string {
  if (f.type) return f.type.toLowerCase();
  const ext = f.name.split('.').pop()?.toLowerCase();
  if (ext === 'pdf') return 'application/pdf';
  if (ext === 'png') return 'image/png';
  if (ext === 'jpg' || ext === 'jpeg') return 'image/jpeg';
  return '';
}

/** Contrôle côté navigateur ; renvoie un message d'erreur ou null. */
export function checkJustificatif(f: File): string | null {
  if (!OK_MIME.has(mimeOf(f))) return `${f.name} : format refusé (PDF, JPG ou PNG).`;
  if (f.size === 0) return `${f.name} : fichier vide.`;
  if (f.size > JUSTIF_MAX_BYTES) return `${f.name} : trop lourd (max 10 Mo).`;
  return null;
}

function toBase64(f: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result || ''));
    r.onerror = () => reject(r.error || new Error('Lecture impossible'));
    r.readAsDataURL(f);
  });
}

/**
 * Envoie les fichiers un par un (une requête par fichier : pas de limite de
 * taille de requête dépassée, et un échec n'annule pas les autres).
 */
export async function uploadJustificatifs(
  demandeId: string | number,
  files: File[],
  onProgress?: (done: number, total: number) => void
): Promise<{ ok: number; errors: string[] }> {
  let ok = 0;
  const errors: string[] = [];
  for (let i = 0; i < files.length; i++) {
    const f = files[i];
    try {
      const contentBase64 = await toBase64(f);
      await apiPost('/api/conge/demande-fichiers', {
        demandeId,
        files: [{ nom: f.name, mime: mimeOf(f), contentBase64 }],
      });
      ok++;
    } catch (e) {
      errors.push(`${f.name} : ${getAxiosErrorMessage(e) || 'envoi impossible'}`);
    }
    onProgress?.(i + 1, files.length);
  }
  return { ok, errors };
}

const FileIcon: React.FC<{ mime?: string | null }> = ({ mime }) =>
  mime?.startsWith('image/') ? (
    <PhotoIcon className="h-5 w-5 shrink-0 text-stone-500" />
  ) : (
    <DocumentTextIcon className="h-5 w-5 shrink-0 text-stone-500" />
  );

/** Zone de dépôt + liste des fichiers en attente d'envoi. */
export const JustificatifsPicker: React.FC<{
  files: File[];
  onChange: (files: File[]) => void;
  alreadyStored?: number;
  disabled?: boolean;
}> = ({ files, onChange, alreadyStored = 0, disabled }) => {
  const input = useRef<HTMLInputElement>(null);
  const [drag, setDrag] = useState(false);
  const [errors, setErrors] = useState<string[]>([]);

  const add = (list: FileList | File[] | null) => {
    if (!list) return;
    const errs: string[] = [];
    const next = [...files];
    for (const f of Array.from(list)) {
      const err = checkJustificatif(f);
      if (err) errs.push(err);
      else if (next.some((x) => x.name === f.name && x.size === f.size)) continue;
      else if (next.length + alreadyStored >= JUSTIF_MAX_FILES)
        errs.push(`Maximum ${JUSTIF_MAX_FILES} justificatifs par congé.`);
      else next.push(f);
    }
    setErrors([...new Set(errs)]);
    onChange(next);
  };

  return (
    <div>
      <div
        role="button"
        tabIndex={0}
        aria-disabled={disabled}
        onClick={() => !disabled && input.current?.click()}
        onKeyDown={(e) => {
          if (!disabled && (e.key === 'Enter' || e.key === ' ')) input.current?.click();
        }}
        onDragOver={(e) => {
          e.preventDefault();
          if (!disabled) setDrag(true);
        }}
        onDragLeave={() => setDrag(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDrag(false);
          if (!disabled) add(e.dataTransfer.files);
        }}
        className={`flex cursor-pointer flex-col items-center justify-center gap-1 rounded-lg border-2 border-dashed px-4 py-6 text-center transition ${
          drag ? 'border-canopy-700 bg-leaf-50' : 'border-stone-300 hover:bg-stone-50'
        } ${disabled ? 'cursor-not-allowed opacity-50' : ''}`}
      >
        <PaperClipIcon className="h-6 w-6 text-stone-500" />
        <p className="text-sm font-medium text-ink">
          Glissez vos justificatifs ici ou <span className="text-canopy-700 underline">parcourez</span>
        </p>
        <p className="text-xs text-stone-500">
          Certificat médical, attestation… PDF, JPG ou PNG, 10 Mo max par fichier, {JUSTIF_MAX_FILES} fichiers max.
          Sur téléphone, vous pouvez prendre une photo.
        </p>
        <input
          ref={input}
          type="file"
          multiple
          accept={JUSTIF_ACCEPT}
          className="hidden"
          onChange={(e) => {
            add(e.target.files);
            e.target.value = '';
          }}
        />
      </div>
      {errors.length > 0 ? (
        <ul className="mt-2 space-y-0.5 text-xs text-red-700">
          {errors.map((e) => (
            <li key={e}>{e}</li>
          ))}
        </ul>
      ) : null}
      {files.length > 0 ? (
        <ul className="mt-3 divide-y divide-stone-100 rounded-lg border border-stone-200">
          {files.map((f, i) => (
            <li key={`${f.name}-${f.size}`} className="flex items-center gap-3 px-3 py-2 text-sm">
              <FileIcon mime={mimeOf(f)} />
              <span className="min-w-0 flex-1 truncate text-ink">{f.name}</span>
              <span className="shrink-0 text-xs text-stone-500">{formatBytes(f.size)}</span>
              <button
                type="button"
                aria-label={`Retirer ${f.name}`}
                onClick={() => onChange(files.filter((_, j) => j !== i))}
                className="rounded p-1 text-stone-500 hover:bg-stone-100 hover:text-red-700"
              >
                <XMarkIcon className="h-4 w-4" />
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
};

/** Justificatifs déjà enregistrés pour une demande : voir, télécharger, supprimer. */
export const JustificatifsList: React.FC<{
  demandeId: string | number;
  canDelete?: boolean;
  refreshKey?: number;
  onCount?: (n: number) => void;
}> = ({ demandeId, canDelete, refreshKey, onCount }) => {
  const [files, setFiles] = useState<StoredFile[] | null>(null);
  const [error, setError] = useState('');
  const onCountRef = useRef(onCount);
  onCountRef.current = onCount;

  const load = useCallback(async () => {
    try {
      setError('');
      const r = await apiGet<{ success: boolean; fichiers?: StoredFile[] }>(
        `/api/conge/demande-fichiers?demandeId=${demandeId}`
      );
      setFiles(r.fichiers || []);
      onCountRef.current?.((r.fichiers || []).length);
    } catch (e) {
      setError(getAxiosErrorMessage(e) || 'Chargement impossible');
      setFiles([]);
    }
  }, [demandeId]);

  useEffect(() => {
    void load();
  }, [load, refreshKey]);

  const remove = async (f: StoredFile) => {
    if (typeof window !== 'undefined' && !window.confirm(`Supprimer « ${f.nom_original} » ?`)) return;
    try {
      await apiDelete(`/api/conge/demande-fichiers?id=${f.id}`);
      await load();
    } catch (e) {
      setError(getAxiosErrorMessage(e) || 'Suppression impossible');
    }
  };

  if (files == null) return <p className="text-sm text-stone-500">Chargement des justificatifs…</p>;
  return (
    <div>
      {error ? <p className="mb-2 text-sm text-red-700">{error}</p> : null}
      {files.length === 0 ? (
        <p className="text-sm text-stone-500">Aucun justificatif joint.</p>
      ) : (
        <ul className="divide-y divide-stone-100 rounded-lg border border-stone-200">
          {files.map((f) => (
            <li key={f.id} className="flex items-center gap-3 px-3 py-2 text-sm">
              <FileIcon mime={f.mime} />
              <span className="min-w-0 flex-1 truncate text-ink">{f.nom_original}</span>
              <span className="hidden shrink-0 text-xs text-stone-500 sm:inline">
                {formatBytes(f.taille)}
              </span>
              <a
                href={f.url}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 rounded px-2 py-1 text-canopy-700 hover:bg-leaf-50"
              >
                <EyeIcon className="h-4 w-4" />
                <span className="hidden sm:inline">Voir</span>
              </a>
              <a
                href={`${f.url}&attachment=1`}
                className="inline-flex items-center gap-1 rounded px-2 py-1 text-canopy-700 hover:bg-leaf-50"
              >
                <ArrowDownTrayIcon className="h-4 w-4" />
                <span className="hidden sm:inline">Télécharger</span>
              </a>
              {canDelete ? (
                <button
                  type="button"
                  aria-label={`Supprimer ${f.nom_original}`}
                  onClick={() => void remove(f)}
                  className="rounded p-1 text-stone-500 hover:bg-red-50 hover:text-red-700"
                >
                  <TrashIcon className="h-4 w-4" />
                </button>
              ) : null}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
};
