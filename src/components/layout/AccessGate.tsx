import Link from 'next/link';
import React from 'react';

interface AccessGateProps {
  loading?: boolean;
  /** Message quand l'accès est refusé */
  message?: string;
  /** Afficher le lien de connexion (utilisateur non connecté) */
  needsLogin?: boolean;
}

/** Écran d'attente ou de refus d'accès, identique dans tous les modules. */
export const AccessGate: React.FC<AccessGateProps> = ({
  loading,
  message,
  needsLogin,
}) => (
  <div className="flex min-h-[100dvh] flex-col items-center justify-center gap-4 bg-mineral px-6 text-center">
    {loading ? (
      <>
        <span
          className="h-8 w-8 animate-spin rounded-full border-2 border-leaf-300 border-t-canopy-900"
          aria-hidden
        />
        <p className="text-sm text-stone-600">Ouverture de votre session…</p>
      </>
    ) : (
      <>
        <p className="max-w-sm text-base text-ink">{message}</p>
        <div className="flex flex-wrap justify-center gap-3">
          {needsLogin ? (
            <Link
              href="/"
              className="rounded-lg bg-canopy-900 px-4 py-2.5 text-sm font-medium text-white hover:bg-canopy-800"
            >
              Se connecter
            </Link>
          ) : (
            <Link
              href="/home"
              className="rounded-lg bg-canopy-900 px-4 py-2.5 text-sm font-medium text-white hover:bg-canopy-800"
            >
              Retour à l’accueil
            </Link>
          )}
        </div>
      </>
    )}
  </div>
);

export default AccessGate;
