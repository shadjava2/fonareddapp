import { IngestProgressPanel } from '@/components/personnel/IngestProgressPanel';
import PersonnelLayout from '@/components/layout/PersonnelLayout';
import { consumeNdjsonStream } from '@/lib/fetch-ndjson-stream';
import {
  computePercent,
  emptyIngestProgress,
  type IngestStreamProgress,
} from '@/lib/hikvision/ingest-progress';
import React, { useRef, useState } from 'react';

function validateCsvFile(file: File): { ok: true } | { ok: false; msg: string } {
  const name = file.name.toLowerCase();
  const isCsv = name.endsWith('.csv') || file.type === 'text/csv';
  const maxBytes = 32 * 1024 * 1024;
  if (!isCsv) return { ok: false, msg: 'Fichier invalide : un .csv est requis.' };
  if (file.size > maxBytes) {
    return { ok: false, msg: 'Fichier trop volumineux (max ~32 Mo).' };
  }
  return { ok: true };
}

function progressFromNdjson(evt: Record<string, unknown>): IngestStreamProgress {
  const mode =
    evt.mode === 'full' || evt.mode === 'normalize'
      ? evt.mode
      : 'incremental';
  const total = Number(evt.total || 0);
  const current = Number(evt.current || evt.rowsParsed || evt.processed || 0);
  const percent = Number(
    evt.percent ??
      (total > 0 ? computePercent(current, total) : evt.percent || 0)
  );
  return {
    phase:
      evt.phase === 'start' || evt.phase === 'done' ? evt.phase : 'progress',
    mode,
    total,
    current,
    percent,
    inserted: Number(evt.inserted || 0),
    updated: Number(evt.updated || 0),
    skipped: Number(evt.skipped || 0),
    fetched: Number(evt.fetched || 0),
    pages: Number(evt.pages || evt.batches || 0),
    monthsProcessed: Number(evt.monthsProcessed || 0),
    usersUpserted: Number(evt.usersUpserted || 0),
    monthLabel: evt.monthLabel ? String(evt.monthLabel) : undefined,
    message: evt.message ? String(evt.message) : undefined,
  };
}

async function fileToBase64(file: File): Promise<string> {
  const buf = await file.arrayBuffer();
  const bytes = new Uint8Array(buf);
  let binary = '';
  for (const b of bytes) {
    binary += String.fromCharCode(b);
  }
  return btoa(binary);
}

const HikvisionIngestPage: React.FC = () => {
  const [csvLoading, setCsvLoading] = useState(false);
  const [csvProgress, setCsvProgress] = useState<IngestStreamProgress | null>(
    null
  );
  const [result, setResult] = useState<Record<string, unknown> | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [csvDragActive, setCsvDragActive] = useState(false);
  const [selectedCsvName, setSelectedCsvName] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const busy = csvLoading;

  const onCsvFile = async (file: File | null) => {
    if (!file || busy) return;

    const v = validateCsvFile(file);
    if (!v.ok) {
      setError(v.msg);
      setCsvProgress(null);
      setSelectedCsvName(null);
      setResult(null);
      return;
    }

    try {
      setCsvLoading(true);
      setError(null);
      setResult(null);
      setSelectedCsvName(file.name);
      setCsvProgress(
        emptyIngestProgress('incremental', {
          message: `Lecture de ${file.name}…`,
        })
      );

      const csvBase64 = await fileToBase64(file);

      const res = await fetch('/api/hikvision/import-ivms-csv', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/x-ndjson',
        },
        body: JSON.stringify({ csvBase64, stream: true }),
      });

      if (!res.ok) {
        const errText = await res.text();
        let msg = `Échec de l’import (HTTP ${res.status})`;
        try {
          const j = JSON.parse(errText) as { error?: string };
          if (j.error) msg = j.error;
        } catch {
          /* ignore */
        }
        throw new Error(msg);
      }

      const finalResult = await consumeNdjsonStream(res, async (evt) => {
        if (evt.type === 'progress' || evt.type === 'start') {
          setCsvProgress(progressFromNdjson({ ...evt, mode: 'incremental' }));
        }
        if (evt.type === 'done') {
          setCsvProgress({
            ...progressFromNdjson({
              ...evt,
              mode: 'incremental',
              current: Number(evt.rowsParsed || evt.current || 0),
            }),
            phase: 'done',
            percent: 100,
            message: 'Import terminé',
          });
        }
      });

      setResult({ file: file.name, ...finalResult });
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Erreur inconnue');
      setCsvProgress(null);
    } finally {
      setCsvLoading(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  const errors = Array.isArray(result?.errors) ? (result!.errors as string[]) : [];

  return (
    <PersonnelLayout
      title="Importer un rapport iVMS"
      description="Les pointages arrivent uniquement par le rapport CSV exporté depuis iVMS-4200"
    >
      <div className="mx-auto max-w-3xl space-y-6">
        <div className="rounded-lg bg-white p-6 shadow">
          <h2 className="mb-2 text-lg font-semibold">Comment faire</h2>
          <ol className="list-decimal space-y-1 pl-5 text-sm text-gray-700">
            <li>
              Dans iVMS-4200, importez les enregistrements du lecteur (clé USB).
            </li>
            <li>
              Ouvrez <strong>Heure et présence</strong>, puis exportez le{' '}
              <strong>Rapport sur les enregistrements originaux</strong> en CSV.
            </li>
            <li>Déposez ce fichier ci-dessous.</li>
          </ol>
          <p className="mt-3 text-sm text-gray-600">
            Vous pouvez réimporter un fichier qui recouvre une période déjà
            importée : chaque pointage n’est enregistré qu’une fois, et chaque
            personne est rattachée à son identifiant iVMS (ou à l’identifiant
            conservé après une fusion de doublons).
          </p>
        </div>

        <div className="rounded-lg bg-white p-6 shadow">
          <button
            type="button"
            className={[
              'flex w-full flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed p-8 text-center transition-colors',
              csvDragActive
                ? 'border-canopy-700 bg-canopy-50'
                : 'border-gray-300 bg-white hover:border-canopy-500 hover:bg-canopy-50/40',
              busy ? 'cursor-not-allowed opacity-60' : 'cursor-pointer',
            ].join(' ')}
            onClick={() => {
              if (!busy) fileRef.current?.click();
            }}
            disabled={busy}
            onDragEnter={(e) => {
              e.preventDefault();
              if (!busy) setCsvDragActive(true);
            }}
            onDragOver={(e) => {
              e.preventDefault();
              if (!busy) setCsvDragActive(true);
            }}
            onDragLeave={(e) => {
              e.preventDefault();
              setCsvDragActive(false);
            }}
            onDrop={(e) => {
              e.preventDefault();
              setCsvDragActive(false);
              if (!busy) void onCsvFile(e.dataTransfer.files?.[0] ?? null);
            }}
          >
            <div className="mb-1 text-3xl text-canopy-700">⬆</div>
            <div className="text-sm font-medium text-gray-800">
              Glissez-déposez le rapport CSV ici
            </div>
            <div className="text-xs text-gray-500">
              ou cliquez pour parcourir (.csv, max ~32 Mo)
            </div>
            {selectedCsvName ? (
              <div className="mt-2 rounded-full bg-canopy-50 px-3 py-1 text-xs text-canopy-800">
                Dernier fichier : {selectedCsvName}
              </div>
            ) : null}
          </button>

          <input
            ref={fileRef}
            type="file"
            accept=".csv,text/csv"
            disabled={busy}
            className="sr-only"
            onChange={(e) => void onCsvFile(e.target.files?.[0] ?? null)}
          />

          <IngestProgressPanel
            title="Import du rapport"
            loading={csvLoading}
            progress={csvProgress}
            accent="emerald"
            showUpdated
            showAgents
            hint="À 100 %, les rapports et le suivi des présences sont à jour."
          />
        </div>

        {error ? (
          <div className="rounded-lg border border-red-100 bg-red-50 p-4 text-sm text-red-700">
            {error}
          </div>
        ) : null}

        {result ? (
          <div className="space-y-2 rounded-lg border border-emerald-100 bg-emerald-50 p-4 text-sm text-emerald-900">
            <p className="font-medium">Résultat de l’import : {String(result.file)}</p>
            <ul className="list-disc space-y-0.5 pl-5">
              <li>Lignes lues : <strong>{String(result.rowsParsed ?? 0)}</strong></li>
              <li>Nouveaux pointages : <strong>{String(result.inserted ?? 0)}</strong></li>
              <li>
                Pointages déjà présents (non dupliqués) :{' '}
                <strong>{String(result.updated ?? 0)}</strong>
              </li>
              {Number(result.duplicatesRemoved || 0) > 0 ? (
                <li>
                  Doublons supprimés : <strong>{String(result.duplicatesRemoved)}</strong>
                </li>
              ) : null}
              <li>Agents dans le fichier : <strong>{String(result.usersUpserted ?? 0)}</strong></li>
              {Number(result.skipped || 0) > 0 ? (
                <li>Lignes ignorées : <strong>{String(result.skipped)}</strong></li>
              ) : null}
            </ul>
            {errors.length > 0 ? (
              <pre className="whitespace-pre-wrap rounded bg-white/60 p-2 text-xs text-amber-900">
                {errors.slice(0, 8).join('\n')}
              </pre>
            ) : null}
          </div>
        ) : null}
      </div>
    </PersonnelLayout>
  );
};

export default HikvisionIngestPage;
