import { useAuth } from '@/hooks/useAuth';
import { useToast } from '@/hooks/useToast';
import { apiPost, getAxiosErrorMessage } from '@/lib/fetcher';
import RootsBackdrop from '@/components/auth/RootsBackdrop';
import Image from 'next/image';
import { useRouter } from 'next/router';
import React, { useEffect, useState } from 'react';

const IndexPage: React.FC = () => {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [showForgotModal, setShowForgotModal] = useState(false);
  const [forgotUsername, setForgotUsername] = useState('');
  const [forgotMail, setForgotMail] = useState('');
  const [forgotOtp, setForgotOtp] = useState('');
  const [forgotNewPassword, setForgotNewPassword] = useState('');
  const [forgotNewPasswordConfirm, setForgotNewPasswordConfirm] = useState('');
  const [forgotStep, setForgotStep] = useState<'request' | 'confirm' | 'done'>(
    'request'
  );
  const [forgotLoading, setForgotLoading] = useState(false);
  const [forgotMessage, setForgotMessage] = useState<string | null>(null);
  const [errors, setErrors] = useState<{
    username?: string;
    password?: string;
    general?: string;
  }>({});
  const router = useRouter();
  const { user } = useAuth();
  const { showToast } = useToast();

  // Déjà connecté : aller directement à l'accueil.
  // Ne PAS précharger /home tant qu'on n'est pas connecté : sans cookie, le
  // middleware répond par une redirection vers « / » que Next garde en cache,
  // et la navigation après connexion retombait sur la page de connexion
  // (bouton bloqué sur « Veuillez patienter… »).
  useEffect(() => {
    if (user) void router.replace('/home');
  }, [user, router]);

  const validateForm = () => {
    const newErrors: {
      username?: string;
      password?: string;
      general?: string;
    } = {};

    if (!username.trim()) {
      newErrors.username = "Saisissez votre nom d'utilisateur.";
    }
    if (!password) {
      newErrors.password = 'Saisissez votre mot de passe.';
    }

    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  const clearErrors = () => {
    setErrors({});
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    clearErrors();

    if (!validateForm()) return;

    setLoading(true);
    try {
      const response = await apiPost<{
        success: boolean;
        token?: string;
        user?: any;
        message?: string;
      }>('/api/auth/login', {
        username: username.trim(),
        password,
      });

      if (response.success && response.token && response.user) {
        // Stocker le token dans un cookie
        document.cookie = `authToken=${response.token}; path=/; max-age=43200; samesite=strict`;

        // Chargement complet de l'accueil (le cookie vient d'être posé : on
        // évite tout résultat de middleware mis en cache côté client).
        // replace : « Retour » ne ramène pas au formulaire.
        window.location.replace('/home');
        return;
      } else {
        const errorMessage = response.message || 'Identifiants incorrects';
        setErrors({ general: errorMessage });
      }
    } catch (error: any) {
      console.error('Erreur de connexion:', error);
      let errorMessage = 'Erreur de connexion. Veuillez réessayer.';

      if (error.code === 'ECONNABORTED' || error.message?.includes('timeout')) {
        errorMessage =
          'Délai dépassé : la base distante met trop longtemps à répondre. Réessayez.';
      } else if (error.response?.status === 401) {
        errorMessage = "Nom d'utilisateur ou mot de passe incorrect";
      } else if (error.response?.status === 429) {
        errorMessage = 'Trop de tentatives de connexion. Veuillez patienter.';
      } else if (error.response?.status >= 500) {
        errorMessage =
          error.response?.data?.message ||
          'Erreur du serveur. Veuillez réessayer plus tard.';
      } else if (!navigator.onLine) {
        errorMessage = 'Aucune connexion internet. Vérifiez votre connexion.';
      }

      setErrors({ general: errorMessage });
    } finally {
      setLoading(false);
    }
  };

  const openForgotModal = () => {
    setForgotUsername(username.trim());
    setForgotMail('');
    setForgotOtp('');
    setForgotNewPassword('');
    setForgotNewPasswordConfirm('');
    setForgotStep('request');
    setForgotMessage(null);
    setShowForgotModal(true);
  };

  const closeForgotModal = () => {
    setShowForgotModal(false);
    setForgotLoading(false);
    setForgotMessage(null);
    setForgotStep('request');
    setForgotOtp('');
    setForgotNewPassword('');
    setForgotNewPasswordConfirm('');
  };

  const handleForgotSendOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setForgotMessage(null);

    const u = forgotUsername.trim();
    if (u.length < 3) {
      setForgotMessage(
        "Le nom d'utilisateur doit contenir au moins 3 caractères."
      );
      return;
    }
    if (!forgotMail.trim()) {
      setForgotMessage("L'adresse e-mail est requise.");
      return;
    }

    setForgotLoading(true);
    try {
      const response = await apiPost<{
        success: boolean;
        message?: string;
      }>(
        '/api/auth/forgot-password/send-otp',
        {
          username: u,
          mail: forgotMail.trim(),
        },
        { timeout: 60000 }
      );

      if (response.success) {
        setForgotStep('confirm');
        setForgotOtp('');
        setForgotNewPassword('');
        setForgotNewPasswordConfirm('');
        setForgotMessage(null);
        showToast({
          type: 'success',
          title: 'Code envoyé',
          message:
            response.message ||
            'Consultez votre boîte e-mail pour le code à 6 chiffres.',
        });
      } else {
        setForgotMessage(
          response.message ||
            "Impossible d'envoyer le code pour le moment."
        );
      }
    } catch (err: unknown) {
      console.error('forgot-password/send-otp:', err);
      setForgotMessage(getAxiosErrorMessage(err));
    } finally {
      setForgotLoading(false);
    }
  };

  const handleForgotConfirm = async (e: React.FormEvent) => {
    e.preventDefault();
    setForgotMessage(null);

    const u = forgotUsername.trim();
    const mail = forgotMail.trim();
    const code = forgotOtp.trim().replace(/\s/g, '');

    if (u.length < 3 || !mail) {
      setForgotMessage('Complétez le nom d’utilisateur et l’e-mail.');
      return;
    }
    if (!/^\d{6}$/.test(code)) {
      setForgotMessage('Saisissez le code à 6 chiffres reçu par e-mail.');
      return;
    }
    if (forgotNewPassword.length < 8) {
      setForgotMessage('Le nouveau mot de passe doit contenir au moins 8 caractères.');
      return;
    }
    if (forgotNewPassword !== forgotNewPasswordConfirm) {
      setForgotMessage('Les deux mots de passe ne correspondent pas.');
      return;
    }

    setForgotLoading(true);
    try {
      const response = await apiPost<{
        success: boolean;
        message?: string;
      }>(
        '/api/auth/forgot-password/confirm',
        {
          username: u,
          mail,
          otp: code,
          newPassword: forgotNewPassword,
          newPasswordConfirm: forgotNewPasswordConfirm,
        },
        { timeout: 30000 }
      );

      if (response.success) {
        setForgotStep('done');
        setForgotMessage(response.message ?? '');
        showToast({
          type: 'success',
          title: 'Mot de passe mis à jour',
          message: 'Vous pouvez vous connecter avec votre nouveau mot de passe.',
        });
      } else {
        setForgotMessage(
          response.message || 'La confirmation a échoué. Réessayez.'
        );
      }
    } catch (err: unknown) {
      console.error('forgot-password/confirm:', err);
      setForgotMessage(getAxiosErrorMessage(err));
    } finally {
      setForgotLoading(false);
    }
  };

  return (
    <div className="flex min-h-[100dvh] bg-white">
      {/* Panneau d'identité (grand écran uniquement : l'image n'est pas chargée sur téléphone) */}
      <aside
        aria-hidden
        className="relative hidden w-[44%] max-w-2xl flex-col justify-between overflow-hidden bg-canopy-950 p-10 text-white lg:flex"
        style={{
          backgroundImage:
            "linear-gradient(180deg, rgba(10,42,32,.35) 0%, rgba(10,42,32,.85) 70%), url('/forest-bg.jpg')",
          backgroundSize: 'cover',
          backgroundPosition: 'center',
        }}
      >
        <span className="inline-flex w-fit rounded-lg bg-white px-3 py-2">
          <Image src="/logo.png" alt="" width={150} height={60} className="object-contain" priority />
        </span>
        <div className="max-w-md">
          <p className="text-3xl font-semibold leading-tight tracking-tight">
            Fonds National REDD+
          </p>
          <p className="mt-3 text-base text-leaf-100/90">
            Congés, présences et administration du personnel, au même endroit.
          </p>
        </div>
      </aside>

      {/* Formulaire */}
      <main className="relative flex flex-1 flex-col overflow-hidden bg-[radial-gradient(120%_80%_at_100%_0%,#F1F7F3_0%,#FFFFFF_55%),linear-gradient(#fff,#F3F5F4)]">
        {/* Racines : prolongement du logo (téléphone) ou de la forêt (grand écran) */}
        <RootsBackdrop variant="mobile" className="pointer-events-none absolute inset-x-0 top-0 h-full w-full lg:hidden" />
        <RootsBackdrop variant="desktop" className="pointer-events-none absolute inset-0 hidden h-full w-full lg:block" />

        <div className="relative flex flex-1 flex-col items-center px-5 pb-8 sm:px-8 lg:justify-center lg:py-10">
          {/* Téléphone : logo centré, comme l'écran d'accueil d'une application */}
          <div
            className="flex flex-col items-center text-center lg:hidden"
            style={{ marginTop: 'max(calc(env(safe-area-inset-top) + 1.5rem), calc(37.5vw - 92px))' }}
          >
            <span className="flex h-[88px] w-[88px] items-center justify-center rounded-[26px] bg-white shadow-[0_10px_30px_rgba(15,59,46,0.16)] ring-1 ring-canopy-900/5">
              <Image src="/icons/app-192.png" alt="Fonds National REDD" width={76} height={76} priority />
            </span>
            <p className="mt-5 rounded-full bg-white/70 px-3 text-[22px] font-bold tracking-tight text-canopy-900 backdrop-blur-[2px] [text-shadow:0_0_10px_#fff,0_0_3px_#fff]">Fonds National REDD+</p>
            <p className="mt-1 max-w-[18rem] rounded-full bg-white/70 px-3 text-sm text-stone-600 backdrop-blur-[2px] [text-shadow:0_0_8px_#fff]">
              Congés, présences et personnel, au même endroit.
            </p>
          </div>

          <div className="mt-8 w-full max-w-sm rounded-[24px] bg-white/85 p-6 shadow-[0_12px_40px_rgba(15,59,46,0.10)] ring-1 ring-canopy-900/5 backdrop-blur-md sm:p-8 lg:mt-0 lg:max-w-[26rem] lg:p-10">
            <h1 className="text-2xl font-semibold tracking-tight text-ink">
              Connexion
            </h1>
            <p className="mt-1 text-sm text-stone-600">
              Utilisez l’identifiant fourni par votre administrateur.
            </p>

            {errors.general && (
              <div
                role="alert"
                className="mt-6 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
              >
                {errors.general}
              </div>
            )}

            <form className="mt-6 space-y-5" onSubmit={handleSubmit} noValidate>
              <div>
                <label htmlFor="username" className="mb-1.5 block text-sm font-medium text-ink">
                  Nom d'utilisateur
                </label>
                <input
                  id="username"
                  name="username"
                  type="text"
                  autoComplete="username"
                  autoCapitalize="none"
                  autoCorrect="off"
                  spellCheck={false}
                  autoFocus
                  required
                  value={username}
                  aria-invalid={!!errors.username}
                  aria-describedby={errors.username ? 'username-error' : undefined}
                  onChange={(e) => {
                    setUsername(e.target.value);
                    if (errors.username || errors.general) clearErrors();
                  }}
                  className={`block w-full rounded-lg border bg-white px-3.5 py-3 text-base text-ink placeholder:text-stone-400 focus:outline-none focus:ring-2 sm:text-sm ${
                    errors.username
                      ? 'border-red-400 focus:ring-red-500/40'
                      : 'border-stone-300 focus:border-canopy-700 focus:ring-leaf-500/30'
                  }`}
                />
                {errors.username && (
                  <p id="username-error" className="mt-1.5 text-sm text-red-700">
                    {errors.username}
                  </p>
                )}
              </div>

              <div>
                <div className="mb-1.5 flex items-baseline justify-between">
                  <label htmlFor="password" className="block text-sm font-medium text-ink">
                    Mot de passe
                  </label>
                  <button
                    type="button"
                    onClick={openForgotModal}
                    className="no-touch-size text-sm font-medium text-canopy-700 hover:text-canopy-900 hover:underline underline-offset-2"
                  >
                    Mot de passe oublié ?
                  </button>
                </div>
                <div className="relative">
                  <input
                    id="password"
                    name="password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="current-password"
                    required
                    value={password}
                    aria-invalid={!!errors.password}
                    aria-describedby={errors.password ? 'password-error' : undefined}
                    onChange={(e) => {
                      setPassword(e.target.value);
                      if (errors.password || errors.general) clearErrors();
                    }}
                    className={`${`block w-full rounded-lg border bg-white px-3.5 py-3 text-base text-ink placeholder:text-stone-400 focus:outline-none focus:ring-2 sm:text-sm ${
                    errors.password
                      ? 'border-red-400 focus:ring-red-500/40'
                      : 'border-stone-300 focus:border-canopy-700 focus:ring-leaf-500/30'
                  }`} pr-24`}
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    className="no-touch-size absolute inset-y-1 right-1 rounded-md px-3 text-sm font-medium text-stone-600 hover:bg-stone-100 hover:text-ink"
                    aria-pressed={showPassword}
                  >
                    {showPassword ? 'Masquer' : 'Afficher'}
                  </button>
                </div>
                {errors.password && (
                  <p id="password-error" className="mt-1.5 text-sm text-red-700">
                    {errors.password}
                  </p>
                )}
              </div>

              <button
                type="submit"
                disabled={loading}
                className="flex w-full items-center justify-center gap-2 rounded-lg bg-canopy-900 px-4 py-3 text-base font-medium text-white hover:bg-canopy-800 focus-visible:outline-offset-2 disabled:cursor-wait disabled:opacity-70 sm:text-sm"
              >
                {loading && (
                  <span className="h-4 w-4 animate-spin rounded-full border-2 border-white/40 border-t-white" aria-hidden />
                )}
                {loading ? 'Connexion…' : 'Se connecter'}
              </button>
            </form>
          </div>
        </div>
        <footer className="relative px-5 pb-[max(1.5rem,env(safe-area-inset-bottom))] text-center text-xs text-stone-500 sm:px-8">
          Développé par KLIMS ets
        </footer>
      </main>

        {showForgotModal && (
          <div className="fixed inset-0 z-50 flex items-end justify-center bg-canopy-950/50 sm:items-center sm:p-4">
            <div
              role="dialog"
              aria-modal="true"
              aria-labelledby="forgot-password-title"
              className="max-h-[92dvh] w-full max-w-md space-y-4 overflow-y-auto rounded-t-2xl bg-white p-6 shadow-xl sm:rounded-2xl"
            >
              <div className="flex items-start justify-between gap-4">
                <h3
                  id="forgot-password-title"
                  className="text-lg font-semibold text-gray-900"
                >
                  Mot de passe oublié
                </h3>
                <button
                  type="button"
                  onClick={closeForgotModal}
                  className="text-gray-400 hover:text-gray-600 p-1 rounded-lg"
                  aria-label="Fermer"
                >
                  <svg
                    className="h-5 w-5"
                    fill="none"
                    viewBox="0 0 24 24"
                    stroke="currentColor"
                  >
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      strokeWidth={2}
                      d="M6 18L18 6M6 6l12 12"
                    />
                  </svg>
                </button>
              </div>
              {forgotStep === 'request' && (
                <p className="text-sm text-gray-600">
                  Indiquez votre nom d&apos;utilisateur et l&apos;e-mail associé
                  au compte. Un code de confirmation à 6 chiffres sera envoyé
                  par e-mail (valable 15 minutes). Sans e-mail enregistré,
                  contactez un administrateur.
                </p>
              )}
              {forgotStep === 'confirm' && (
                <p className="text-sm text-gray-600">
                  Saisissez le code reçu par e-mail puis choisissez votre nouveau
                  mot de passe.
                </p>
              )}
              {forgotStep === 'done' ? (
                <div className="rounded-lg bg-green-50 border border-green-200 p-4 space-y-2">
                  <p className="text-sm text-green-900">{forgotMessage}</p>
                  <button
                    type="button"
                    onClick={closeForgotModal}
                    className="w-full mt-2 py-2.5 rounded-lg text-sm font-medium text-white bg-green-600 hover:bg-green-700"
                  >
                    Fermer
                  </button>
                </div>
              ) : forgotStep === 'confirm' ? (
                <form className="space-y-4" onSubmit={handleForgotConfirm}>
                  <div>
                    <label
                      htmlFor="forgot-username-ro"
                      className="block text-sm font-medium text-gray-700 mb-1"
                    >
                      Nom d&apos;utilisateur
                    </label>
                    <input
                      id="forgot-username-ro"
                      type="text"
                      readOnly
                      value={forgotUsername}
                      className="block w-full px-3 py-2.5 border border-gray-200 rounded-lg bg-gray-50 text-gray-700"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="forgot-mail-ro"
                      className="block text-sm font-medium text-gray-700 mb-1"
                    >
                      E-mail
                    </label>
                    <input
                      id="forgot-mail-ro"
                      type="email"
                      readOnly
                      value={forgotMail}
                      className="block w-full px-3 py-2.5 border border-gray-200 rounded-lg bg-gray-50 text-gray-700"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="forgot-otp"
                      className="block text-sm font-medium text-gray-700 mb-1"
                    >
                      Code à 6 chiffres
                    </label>
                    <input
                      id="forgot-otp"
                      type="text"
                      inputMode="numeric"
                      autoComplete="one-time-code"
                      maxLength={6}
                      value={forgotOtp}
                      onChange={(e) =>
                        setForgotOtp(e.target.value.replace(/\D/g, '').slice(0, 6))
                      }
                      className="block w-full px-3 py-2.5 border border-gray-300 rounded-lg focus:ring-2 focus:ring-green-500 focus:border-transparent font-mono tracking-widest text-lg"
                      placeholder="••••••"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="forgot-new-pwd"
                      className="block text-sm font-medium text-gray-700 mb-1"
                    >
                      Nouveau mot de passe
                    </label>
                    <input
                      id="forgot-new-pwd"
                      type="password"
                      autoComplete="new-password"
                      value={forgotNewPassword}
                      onChange={(e) => setForgotNewPassword(e.target.value)}
                      className="block w-full px-3 py-2.5 border border-gray-300 rounded-lg focus:ring-2 focus:ring-green-500 focus:border-transparent"
                      minLength={8}
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="forgot-new-pwd2"
                      className="block text-sm font-medium text-gray-700 mb-1"
                    >
                      Confirmer le mot de passe
                    </label>
                    <input
                      id="forgot-new-pwd2"
                      type="password"
                      autoComplete="new-password"
                      value={forgotNewPasswordConfirm}
                      onChange={(e) =>
                        setForgotNewPasswordConfirm(e.target.value)
                      }
                      className="block w-full px-3 py-2.5 border border-gray-300 rounded-lg focus:ring-2 focus:ring-green-500 focus:border-transparent"
                      minLength={8}
                    />
                  </div>
                  {forgotMessage && (
                    <div className="text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg p-3">
                      {forgotMessage}
                    </div>
                  )}
                  <div className="flex flex-col sm:flex-row gap-3 pt-1">
                    <button
                      type="button"
                      onClick={() => {
                        setForgotStep('request');
                        setForgotMessage(null);
                        setForgotOtp('');
                        setForgotNewPassword('');
                        setForgotNewPasswordConfirm('');
                      }}
                      className="flex-1 py-2.5 rounded-lg text-sm font-medium border border-gray-300 text-gray-700 hover:bg-gray-50"
                    >
                      Retour
                    </button>
                    <button
                      type="button"
                      disabled={forgotLoading}
                      onClick={async () => {
                        setForgotMessage(null);
                        const u = forgotUsername.trim();
                        const m = forgotMail.trim();
                        if (u.length < 3 || !m) {
                          setForgotMessage(
                            'Identifiants incomplets pour renvoyer le code.'
                          );
                          return;
                        }
                        setForgotLoading(true);
                        try {
                          const response = await apiPost<{
                            success: boolean;
                            message?: string;
                          }>(
                            '/api/auth/forgot-password/send-otp',
                            { username: u, mail: m },
                            { timeout: 60000 }
                          );
                          if (response.success) {
                            showToast({
                              type: 'success',
                              title: 'Code renvoyé',
                              message:
                                response.message ||
                                'Un nouveau code a été envoyé.',
                            });
                          } else {
                            setForgotMessage(
                              response.message || "Impossible d'envoyer le code."
                            );
                          }
                        } catch (err: unknown) {
                          setForgotMessage(getAxiosErrorMessage(err));
                        } finally {
                          setForgotLoading(false);
                        }
                      }}
                      className="flex-1 py-2.5 rounded-lg text-sm font-medium border border-green-600 text-green-700 hover:bg-green-50 disabled:opacity-50"
                    >
                      Renvoyer le code
                    </button>
                    <button
                      type="submit"
                      disabled={forgotLoading}
                      className="flex-1 py-2.5 rounded-lg text-sm font-medium text-white bg-green-600 hover:bg-green-700 disabled:opacity-50"
                    >
                      {forgotLoading ? 'Patientez…' : 'Confirmer'}
                    </button>
                  </div>
                </form>
              ) : (
                <form className="space-y-4" onSubmit={handleForgotSendOtp}>
                  <div>
                    <label
                      htmlFor="forgot-username"
                      className="block text-sm font-medium text-gray-700 mb-1"
                    >
                      Nom d&apos;utilisateur
                    </label>
                    <input
                      id="forgot-username"
                      type="text"
                      autoComplete="username"
                      value={forgotUsername}
                      onChange={(e) => setForgotUsername(e.target.value)}
                      className="block w-full px-3 py-2.5 border border-gray-300 rounded-lg focus:ring-2 focus:ring-green-500 focus:border-transparent"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="forgot-mail"
                      className="block text-sm font-medium text-gray-700 mb-1"
                    >
                      E-mail du compte
                    </label>
                    <input
                      id="forgot-mail"
                      type="email"
                      autoComplete="email"
                      value={forgotMail}
                      onChange={(e) => setForgotMail(e.target.value)}
                      className="block w-full px-3 py-2.5 border border-gray-300 rounded-lg focus:ring-2 focus:ring-green-500 focus:border-transparent"
                      placeholder="même adresse que dans votre profil"
                    />
                  </div>
                  {forgotMessage && (
                    <div className="text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg p-3">
                      {forgotMessage}
                    </div>
                  )}
                  <div className="flex gap-3 pt-1">
                    <button
                      type="button"
                      onClick={closeForgotModal}
                      className="flex-1 py-2.5 rounded-lg text-sm font-medium border border-gray-300 text-gray-700 hover:bg-gray-50"
                    >
                      Annuler
                    </button>
                    <button
                      type="submit"
                      disabled={forgotLoading}
                      className="flex-1 py-2.5 rounded-lg text-sm font-medium text-white bg-green-600 hover:bg-green-700 disabled:opacity-50"
                    >
                      {forgotLoading ? 'Envoi…' : 'Envoyer le code'}
                    </button>
                  </div>
                </form>
              )}
            </div>
          </div>
        )}

    </div>
  );
};

export default IndexPage;
