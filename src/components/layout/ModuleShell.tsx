import LogoutConfirmDialog from '@/components/auth/LogoutConfirmDialog';
import ProfileModal from '@/components/auth/ProfileModal';
import BottomSheet, { SheetRow } from '@/components/ui/BottomSheet';
import NotificationBell from '@/components/ui/NotificationBell';
import { useAuth, usePermissions } from '@/hooks/useAuth';
import { useToast } from '@/hooks/useToast';
import {
  currentNavItem,
  isItemActive,
  MODULE_DEFS,
  mobileTabs,
  moduleForPath,
  visibleGroups,
  visibleModules,
  type ModuleDef,
} from '@/lib/navigation';
import { useMobileTableCards } from '@/lib/mobile-tables';
import {
  canPromptInstall,
  disablePush,
  enablePush,
  getPushState,
  isIOS,
  isStandalone,
  onInstallAvailabilityChange,
  promptInstall,
  type PushState,
} from '@/lib/push-client';
import { formatPersonDisplayName } from '@/lib/user-display-name';
import { cn } from '@/lib/utils';
import {
  ArrowDownTrayIcon,
  ArrowRightOnRectangleIcon,
  BellAlertIcon,
  CheckIcon,
  ChevronDownIcon,
  ChevronRightIcon,
  ChevronUpDownIcon,
  EllipsisHorizontalCircleIcon,
  HomeIcon,
  MagnifyingGlassIcon,
  SpeakerWaveIcon,
  SpeakerXMarkIcon,
  Squares2X2Icon,
  UserCircleIcon,
} from '@heroicons/react/24/outline';
import Image from 'next/image';
import Link from 'next/link';
import { useRouter } from 'next/router';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import CommandPalette from './CommandPalette';

export interface ModuleShellProps {
  children: React.ReactNode;
  /** Titre de page affiché en tête du contenu (optionnel : certaines pages ont déjà le leur) */
  title?: string;
  description?: string;
  /** Boutons d'action principaux de la page, alignés à droite du titre */
  actions?: React.ReactNode;
  /** Élément affiché à droite de la barre supérieure (ex. état du lecteur) */
  topbarExtra?: React.ReactNode;
  /** Compteurs dynamiques du menu (ex. { traitement: 3 }) */
  badges?: Partial<Record<'traitement', number>>;
  /** Fait clignoter les badges non lus (alarme de traitement) */
  badgePulse?: boolean;
  /** Affiche la cloche des notifications (congés) */
  showNotifications?: boolean;
}

const initials = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase())
    .join('') || '?';

/**
 * Coque commune à toute l'application : même barre latérale, même barre
 * supérieure, même menu mobile pour les modules Congés, Personnel et
 * Administration.
 */
const ModuleShell: React.FC<ModuleShellProps> = ({
  children,
  title,
  description,
  actions,
  topbarExtra,
  badges,
  badgePulse,
  showNotifications,
}) => {
  const router = useRouter();
  const { user, checkAuth } = useAuth();
  const { hasAnyPermission } = usePermissions();
  const { showSuccess, showError } = useToast();
  /** Feuille mobile ouverte : menu complet, compte ou changement de module */
  const [sheet, setSheet] = useState<null | 'more' | 'account' | 'modules'>(null);
  const [pushState, setPushState] = useState<PushState>('unsupported');
  const [pushBusy, setPushBusy] = useState(false);
  const [installable, setInstallable] = useState(false);
  const [standalone, setStandalone] = useState(false);
  const mainRef = useRef<HTMLElement>(null);
  useMobileTableCards(mainRef);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [logoutOpen, setLogoutOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const [switchOpen, setSwitchOpen] = useState(false);
  const [soundOff, setSoundOff] = useState(false);
  useEffect(() => {
    try {
      setSoundOff(localStorage.getItem('fonaredd_sound_off') === '1');
    } catch {
      /* ignore */
    }
  }, []);
  const switchRef = useRef<HTMLDivElement>(null);

  // État des notifications push et de l'installation sur cet appareil
  useEffect(() => {
    setStandalone(isStandalone());
    setInstallable(canPromptInstall());
    void getPushState().then(setPushState).catch(() => undefined);
    return onInstallAvailabilityChange(() => setInstallable(canPromptInstall()));
  }, []);

  const togglePush = async () => {
    if (pushBusy) return;
    setPushBusy(true);
    try {
      if (pushState === 'on') {
        setPushState(await disablePush());
        showSuccess('Notifications', 'Notifications désactivées sur cet appareil.');
      } else {
        const next = await enablePush();
        setPushState(next);
        if (next === 'on') showSuccess('Notifications', 'Cet appareil recevra les notifications.');
        else if (next === 'denied')
          showError('Notifications', 'Autorisez les notifications dans les réglages du téléphone.');
      }
    } catch (e: any) {
      showError('Notifications', e?.message || 'Activation impossible sur cet appareil.');
    } finally {
      setPushBusy(false);
    }
  };

  const toggleSound = () => {
    const next = !soundOff;
    setSoundOff(next);
    try {
      localStorage.setItem('fonaredd_sound_off', next ? '1' : '0');
    } catch {
      /* ignore */
    }
  };

  const pathname = router.pathname;
  const moduleKey = moduleForPath(pathname);
  const modules = visibleModules(hasAnyPermission);
  const mod: ModuleDef | undefined = MODULE_DEFS.find(
    (m) => m.key === moduleKey
  );
  const groups = mod ? visibleGroups(mod, hasAnyPermission) : [];
  const page = currentNavItem(pathname);
  const isHub = moduleKey === 'home' || !mod;
  const tabs = mod && !isHub ? mobileTabs(mod, hasAnyPermission) : [];
  const tabActive = tabs.some((t) => isItemActive(t, pathname));

  const userName = user
    ? formatPersonDisplayName(user) || user.username
    : 'Utilisateur';

  // Fermer feuilles et menus à chaque navigation
  useEffect(() => {
    setSheet(null);
    setMenuOpen(false);
    setSwitchOpen(false);
  }, [router.asPath]);

  // Raccourcis clavier : Ctrl/⌘+K pour la recherche, Échap pour fermer
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setPaletteOpen((o) => !o);
      } else if (e.key === 'Escape') {
        setMenuOpen(false);
        setSwitchOpen(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // Fermer les menus déroulants au clic extérieur
  useEffect(() => {
    if (!menuOpen && !switchOpen) return;
    const onDown = (e: MouseEvent) => {
      const t = e.target as Node;
      if (menuRef.current && !menuRef.current.contains(t)) setMenuOpen(false);
      if (switchRef.current && !switchRef.current.contains(t)) setSwitchOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [menuOpen, switchOpen]);

  const onNavClick = useCallback(
    (e: React.MouseEvent, href: string) => {
      // Évite « Invariant: attempted to hard navigate to the same URL »
      if (router.asPath.split('?')[0].replace(/\/$/, '') === href) {
        e.preventDefault();
        setSheet(null);
      }
      // Petit retour haptique (Android)
      try {
        navigator.vibrate?.(8);
      } catch {
        /* ignore */
      }
    },
    [router.asPath]
  );

  const sidebar = (
    <div className="flex h-full flex-col bg-canopy-900 text-white">
      {/* Marque + module courant */}
      <div className="flex h-16 shrink-0 items-center gap-3 border-b border-white/10 px-4">
        <span className="flex h-10 w-14 shrink-0 items-center justify-center rounded-md bg-white px-1">
          <Image src="/logo.png" alt="Fonaredd" width={56} height={38} className="object-contain" priority />
        </span>
        <span className="min-w-0 leading-tight">
          <span className="block truncate text-[15px] font-semibold">
            {mod?.label ?? 'Fonaredd'}
          </span>
          <span className="block truncate text-xs text-leaf-300">
            Fonaredd
          </span>
        </span>
      </div>

      {/* Navigation du module */}
      <nav
        className="flex-1 overflow-y-auto px-3 py-4"
        aria-label={mod ? `Menu ${mod.label}` : 'Menu principal'}
      >
        {
          groups.map((g, gi) => (
            <div key={g.label ?? gi} className={gi > 0 ? 'mt-5' : ''}>
              {g.label && (
                <p className="mb-1 px-3 text-xs font-medium text-leaf-300/80">
                  {g.label}
                </p>
              )}
              <ul className="space-y-0.5">
                {g.items.map((item) => (
                  <NavLink
                    key={item.href}
                    label={item.label}
                    href={item.href}
                    icon={item.icon}
                    active={isItemActive(item, pathname)}
                    badge={item.badgeKey ? badges?.[item.badgeKey] : undefined}
                    pulse={badgePulse}
                    onClick={onNavClick}
                  />
                ))}
              </ul>
            </div>
          ))
        }
      </nav>

    </div>
  );

  return (
    <div className="min-h-[100dvh] bg-mineral">
      <a
        href="#contenu"
        className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-[80] focus:rounded-md focus:bg-white focus:px-3 focus:py-2 focus:text-sm focus:shadow"
      >
        Aller au contenu
      </a>

      {/* Barre latérale fixe (grand écran) — seulement dans un module */}
      {!isHub && (
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-64 lg:block print:hidden">
        {sidebar}
      </aside>
      )}

      {/* Colonne principale */}
      <div className={cn('flex min-h-[100dvh] min-w-0 flex-col', !isHub && 'lg:pl-64')}>
        {/* Téléphone / tablette : barre d'application */}
        <header className="app-chrome sticky top-0 z-30 bg-canopy-900 pt-[env(safe-area-inset-top)] text-white shadow-[0_1px_0_rgba(0,0,0,0.08)] lg:hidden print:hidden">
          <div className="flex h-14 items-center gap-1 pl-3 pr-1.5">
            {isHub || !mod ? (
              <span className="flex min-w-0 flex-1 items-center gap-2.5 pl-1">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-white">
                  <Image src="/icons/app-192.png" alt="" width={36} height={36} priority />
                </span>
                <span className="truncate text-[18px] font-semibold tracking-tight">Fonaredd</span>
              </span>
            ) : (
              <button
                type="button"
                onClick={() => setSheet('modules')}
                className="flex min-w-0 flex-1 items-center gap-2.5 rounded-xl py-1.5 pl-1 pr-2 text-left active:bg-white/10"
                aria-label={`Module ${mod.label} : changer de module`}
              >
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-white/10">
                  <mod.icon className="h-5 w-5 text-leaf-300" />
                </span>
                <span className="min-w-0 leading-tight">
                  <span className="flex items-center gap-1 text-[17px] font-semibold tracking-tight">
                    <span className="truncate">{mod.label}</span>
                    <ChevronDownIcon className="h-4 w-4 shrink-0 text-leaf-300" />
                  </span>
                  {page && page.href !== mod.href && (
                    <span className="block truncate text-xs text-leaf-300">{page.label}</span>
                  )}
                </span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setPaletteOpen(true)}
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-white/85 active:bg-white/10"
              aria-label="Rechercher une page"
            >
              <MagnifyingGlassIcon className="h-6 w-6" />
            </button>
            {showNotifications && user && (
              <div className="shrink-0">
                <NotificationBell tone="dark" />
              </div>
            )}
            <button
              type="button"
              onClick={() => setSheet('account')}
              className="ml-0.5 flex h-11 w-11 shrink-0 items-center justify-center rounded-full active:bg-white/10"
              aria-label={`Compte de ${userName}`}
            >
              <span className="flex h-8 w-8 items-center justify-center rounded-full bg-leaf-100 text-[13px] font-semibold text-canopy-900">
                {initials(userName)}
              </span>
            </button>
          </div>
        </header>

        {/* Grand écran : barre supérieure */}
        <header className="sticky top-0 z-20 hidden border-b border-stone-200 bg-white/95 backdrop-blur lg:block print:hidden">
          <div className="flex h-14 items-center gap-2 px-3 sm:px-6">
            {isHub ? (
              <Link href="/home" className="flex min-w-0 flex-1 items-center gap-3">
                <Image src="/logo.png" alt="Fonaredd" width={84} height={34} className="object-contain" priority />
                <span className="hidden truncate text-sm font-semibold text-ink sm:block">
                  Espace Fonaredd
                </span>
              </Link>
            ) : (
              <>
                {/* Changer de module */}
                <div className="relative shrink-0" ref={switchRef}>
                  <button
                    type="button"
                    onClick={() => setSwitchOpen((o) => !o)}
                    aria-haspopup="menu"
                    aria-expanded={switchOpen}
                    className="flex h-10 items-center gap-2 rounded-lg border border-stone-200 px-2.5 text-sm font-medium text-ink hover:border-stone-300 sm:px-3"
                  >
                    {mod && <mod.icon className="h-5 w-5 text-canopy-700" />}
                    <span className="max-w-[7.5rem] truncate sm:max-w-none">{mod?.label}</span>
                    <ChevronUpDownIcon className="h-4 w-4 text-stone-400" />
                  </button>
                  {switchOpen && (
                    <div
                      role="menu"
                      className="absolute left-0 mt-2 w-72 overflow-hidden rounded-xl border border-stone-200 bg-white py-1 shadow-lg"
                    >
                      <p className="px-4 pb-1 pt-2 text-xs text-stone-500">Changer de module</p>
                      {modules.map((m) => (
                        <Link
                          key={m.key}
                          href={m.href}
                          role="menuitem"
                          onClick={(e) => onNavClick(e, m.href)}
                          className={cn(
                            'flex items-start gap-3 px-4 py-2.5 hover:bg-stone-50',
                            m.key === moduleKey && 'bg-leaf-50'
                          )}
                        >
                          <m.icon className="mt-0.5 h-5 w-5 shrink-0 text-canopy-700" />
                          <span className="min-w-0">
                            <span className="block text-sm font-medium text-ink">{m.label}</span>
                            <span className="block truncate text-xs text-stone-500">{m.description}</span>
                          </span>
                          {m.key === moduleKey && <CheckIcon className="ml-auto mt-0.5 h-4 w-4 shrink-0 text-canopy-700" />}
                        </Link>
                      ))}
                      <Link
                        href="/home"
                        role="menuitem"
                        className="mt-1 flex items-center gap-3 border-t border-stone-100 px-4 py-2.5 text-sm text-stone-700 hover:bg-stone-50"
                      >
                        <Squares2X2Icon className="h-5 w-5 text-stone-400" />
                        Espace modules
                      </Link>
                    </div>
                  )}
                </div>

                {/* Page courante */}
                <span className="hidden min-w-0 flex-1 truncate text-sm text-stone-600 md:block">
                  {page && mod && page.href !== mod.href ? page.label : ''}
                </span>
                <span className="flex-1 md:hidden" />
              </>
            )}

            {topbarExtra && (
              <div className="hidden shrink-0 md:block">{topbarExtra}</div>
            )}

            <button
              type="button"
              onClick={() => setPaletteOpen(true)}
              className="flex h-10 shrink-0 items-center gap-2 rounded-lg border border-stone-200 px-2.5 text-sm text-stone-500 hover:border-stone-300 hover:text-ink sm:px-3"
              aria-label="Rechercher une page (Ctrl+K)"
            >
              <MagnifyingGlassIcon className="h-5 w-5" />
              <span className="hidden md:inline">Aller à…</span>
              <kbd className="hidden rounded bg-stone-100 px-1.5 text-[11px] text-stone-500 md:inline">
                Ctrl K
              </kbd>
            </button>

            {!isHub && (
              <Link
                href="/home"
                className="hidden h-10 shrink-0 items-center gap-2 rounded-lg px-2.5 text-sm text-stone-600 hover:bg-stone-100 hover:text-ink sm:flex"
                title="Revenir à l’espace modules"
              >
                <Squares2X2Icon className="h-5 w-5" />
                <span className="hidden xl:inline">Modules</span>
              </Link>
            )}

            {showNotifications && user && (
              <div className="shrink-0">
                <NotificationBell />
              </div>
            )}

            {/* Menu utilisateur */}
            <div className="relative shrink-0" ref={menuRef}>
              <button
                type="button"
                onClick={() => setMenuOpen((o) => !o)}
                className="flex h-10 w-10 items-center justify-center rounded-full bg-leaf-100 text-sm font-semibold text-canopy-900 hover:bg-leaf-300/50"
                aria-haspopup="menu"
                aria-expanded={menuOpen}
                aria-label={`Compte de ${userName}`}
              >
                {initials(userName)}
              </button>
              {menuOpen && (
                <div
                  role="menu"
                  className="absolute right-0 mt-2 w-60 overflow-hidden rounded-xl border border-stone-200 bg-white py-1 shadow-lg"
                >
                  <div className="border-b border-stone-100 px-4 py-3">
                    <p className="truncate text-sm font-medium text-ink">
                      {userName}
                    </p>
                    <p className="truncate text-xs text-stone-500">
                      {user?.roleNom?.trim() || user?.username}
                    </p>
                  </div>
                  {!isHub && (
                    <Link
                      href="/home"
                      role="menuitem"
                      className="flex w-full items-center gap-3 px-4 py-2.5 text-sm text-ink hover:bg-stone-50"
                    >
                      <Squares2X2Icon className="h-5 w-5 text-stone-400" />
                      Espace modules
                    </Link>
                  )}
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setMenuOpen(false);
                      setProfileOpen(true);
                    }}
                    className="flex w-full items-center gap-3 px-4 py-2.5 text-sm text-ink hover:bg-stone-50"
                  >
                    <UserCircleIcon className="h-5 w-5 text-stone-400" />
                    Mon profil et mot de passe
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={toggleSound}
                    className="flex w-full items-center gap-3 px-4 py-2.5 text-sm text-ink hover:bg-stone-50"
                  >
                    <span className="flex h-5 w-5 items-center justify-center text-stone-400">
                      {soundOff ? '🔕' : '🔔'}
                    </span>
                    {soundOff ? 'Activer le son des notifications' : 'Couper le son des notifications'}
                  </button>
                  {(pushState === 'on' || pushState === 'off') && (
                    <button
                      type="button"
                      role="menuitem"
                      onClick={togglePush}
                      className="flex w-full items-center gap-3 px-4 py-2.5 text-sm text-ink hover:bg-stone-50"
                    >
                      <BellAlertIcon className="h-5 w-5 text-stone-400" />
                      {pushState === 'on'
                        ? 'Désactiver les notifications du navigateur'
                        : 'Activer les notifications du navigateur'}
                    </button>
                  )}
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setMenuOpen(false);
                      setLogoutOpen(true);
                    }}
                    className="flex w-full items-center gap-3 px-4 py-2.5 text-sm text-red-700 hover:bg-red-50"
                  >
                    <ArrowRightOnRectangleIcon className="h-5 w-5" />
                    Se déconnecter
                  </button>
                </div>
              )}
            </div>
          </div>
        </header>

        <main
          id="contenu"
          ref={mainRef}
          className="page-enter w-full min-w-0 flex-1 px-3.5 pb-[calc(6rem+env(safe-area-inset-bottom))] pt-4 sm:px-6 sm:pt-6 lg:pb-6 break-words"
        >
          {(title || actions) && (
            <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
              <div className="min-w-0">
                {title && (
                  <h1 className="text-[26px] font-bold leading-tight tracking-tight text-ink sm:text-2xl sm:font-semibold">
                    {title}
                  </h1>
                )}
                {description && (
                  <p className="mt-1 max-w-3xl text-sm text-stone-600">
                    {description}
                  </p>
                )}
              </div>
              {actions && (
                <div className="flex flex-wrap items-center gap-2">
                  {actions}
                </div>
              )}
            </div>
          )}
          {children}
        </main>
      </div>

      {/* Téléphone / tablette : barre d'onglets */}
      <nav
        aria-label="Navigation principale"
        className="app-chrome fixed inset-x-0 bottom-0 z-30 border-t border-stone-200/80 bg-white/95 pb-[env(safe-area-inset-bottom)] backdrop-blur-md lg:hidden print:hidden"
      >
        <ul className="mx-auto flex max-w-xl px-1">
          {isHub || !mod ? (
            <>
              <TabItem href="/home" label="Accueil" icon={HomeIcon} active={pathname === '/home'} onClick={onNavClick} />
              {modules.slice(0, 3).map((m) => (
                <TabItem key={m.key} href={m.href} label={m.shortLabel} icon={m.icon} active={false} onClick={onNavClick} />
              ))}
              <TabButton label="Compte" icon={UserCircleIcon} active={sheet === 'account'} onClick={() => setSheet('account')} />
            </>
          ) : (
            <>
              {tabs.map((t) => (
                <TabItem
                  key={t.href}
                  href={t.href}
                  label={t.tab || t.label}
                  icon={t.icon}
                  active={isItemActive(t, pathname)}
                  badge={t.badgeKey ? badges?.[t.badgeKey] : undefined}
                  pulse={badgePulse}
                  onClick={onNavClick}
                />
              ))}
              <TabButton
                label="Plus"
                icon={EllipsisHorizontalCircleIcon}
                active={sheet === 'more' || (!tabActive && !!page)}
                onClick={() => setSheet('more')}
              />
            </>
          )}
        </ul>
      </nav>

      {/* Feuille « Plus » : tout le menu du module */}
      <BottomSheet open={sheet === 'more'} onClose={() => setSheet(null)} title={mod?.label}>
        <div className="pb-2">
          {groups.map((g, gi) => (
            <div key={g.label ?? gi} className="mt-2">
              {g.label && (
                <p className="px-5 pb-1 pt-3 text-[13px] font-medium uppercase tracking-wide text-stone-500">{g.label}</p>
              )}
              {g.items.map((item) => {
                const active = isItemActive(item, pathname);
                const badge = item.badgeKey ? badges?.[item.badgeKey] : undefined;
                return (
                  <Link key={item.href} href={item.href} onClick={(e) => onNavClick(e, item.href)} className="block">
                    <SheetRow
                      as="div"
                      icon={item.icon}
                      label={item.label}
                      active={active}
                      trailing={
                        badge ? (
                          <span className="min-w-[1.5rem] rounded-full bg-amber-400 px-1.5 py-0.5 text-center text-xs font-semibold text-canopy-950">
                            {badge > 99 ? '99+' : badge}
                          </span>
                        ) : (
                          <ChevronRightIcon className="h-4 w-4 text-stone-300" />
                        )
                      }
                    />
                  </Link>
                );
              })}
            </div>
          ))}
          <div className="mx-5 my-3 border-t border-stone-100" />
          <SheetRow
            icon={Squares2X2Icon}
            label="Changer de module"
            hint={modules.map((m) => m.shortLabel).join(' · ')}
            onClick={() => setSheet('modules')}
            trailing={<ChevronRightIcon className="h-4 w-4 text-stone-300" />}
          />
          <SheetRow
            icon={MagnifyingGlassIcon}
            label="Rechercher une page"
            onClick={() => {
              setSheet(null);
              setPaletteOpen(true);
            }}
          />
        </div>
      </BottomSheet>

      {/* Feuille « Modules » */}
      <BottomSheet open={sheet === 'modules'} onClose={() => setSheet(null)} title="Changer de module">
        <div className="pb-2 pt-1">
          {modules.map((m) => (
            <Link key={m.key} href={m.href} onClick={(e) => onNavClick(e, m.href)} className="block">
              <SheetRow
                as="div"
                icon={m.icon}
                label={m.label}
                hint={m.description}
                active={m.key === moduleKey}
                trailing={m.key === moduleKey ? <CheckIcon className="h-5 w-5 text-canopy-700" /> : undefined}
              />
            </Link>
          ))}
          <Link href="/home" onClick={(e) => onNavClick(e, '/home')} className="block">
            <SheetRow as="div" icon={HomeIcon} label="Espace modules" active={isHub} />
          </Link>
        </div>
      </BottomSheet>

      {/* Feuille « Compte » */}
      <BottomSheet open={sheet === 'account'} onClose={() => setSheet(null)}>
        <div className="flex items-center gap-3.5 px-5 pb-3 pt-2">
          <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full bg-leaf-100 text-lg font-semibold text-canopy-900">
            {initials(userName)}
          </span>
          <span className="min-w-0">
            <span className="block truncate text-[17px] font-semibold text-ink">{userName}</span>
            <span className="block truncate text-[13px] text-stone-500">{user?.roleNom?.trim() || user?.username}</span>
          </span>
        </div>
        <div className="border-t border-stone-100 py-1">
          <SheetRow
            icon={UserCircleIcon}
            label="Mon profil et mot de passe"
            onClick={() => {
              setSheet(null);
              setProfileOpen(true);
            }}
            trailing={<ChevronRightIcon className="h-4 w-4 text-stone-300" />}
          />
          <SheetRow
            icon={BellAlertIcon}
            label="Notifications sur ce téléphone"
            hint={pushHint(pushState, standalone)}
            onClick={pushState === 'needs-install' || pushState === 'unsupported' ? undefined : togglePush}
            trailing={
              pushState === 'needs-install' || pushState === 'unsupported' ? undefined : (
                <Switch on={pushState === 'on'} busy={pushBusy} />
              )
            }
          />
          <SheetRow
            icon={soundOff ? SpeakerXMarkIcon : SpeakerWaveIcon}
            label="Son des notifications"
            onClick={toggleSound}
            trailing={<Switch on={!soundOff} />}
          />
          {!standalone && (installable || isIOS()) && (
            <SheetRow
              icon={ArrowDownTrayIcon}
              label="Installer l'application"
              hint={
                installable
                  ? 'Ajoute Fonaredd à l’écran d’accueil'
                  : 'Safari : Partager, puis « Sur l’écran d’accueil »'
              }
              onClick={
                installable
                  ? async () => {
                      await promptInstall();
                      setInstallable(canPromptInstall());
                    }
                  : undefined
              }
            />
          )}
          {!isHub && (
            <Link href="/home" onClick={(e) => onNavClick(e, '/home')} className="block">
              <SheetRow as="div" icon={Squares2X2Icon} label="Espace modules" />
            </Link>
          )}
        </div>
        <div className="border-t border-stone-100 pt-1">
          <SheetRow
            icon={ArrowRightOnRectangleIcon}
            label="Se déconnecter"
            danger
            onClick={() => {
              setSheet(null);
              setLogoutOpen(true);
            }}
          />
        </div>
      </BottomSheet>

      <CommandPalette open={paletteOpen} onClose={() => setPaletteOpen(false)} />
      <LogoutConfirmDialog
        isOpen={logoutOpen}
        onClose={() => setLogoutOpen(false)}
      />
      {user && (
        <ProfileModal
          isOpen={profileOpen}
          user={{
            id: user.id,
            nom: user.nom,
            prenom: user.prenom,
            username: user.username,
            mail: user.mail,
            phone: user.phone,
            fkRole: user.fkRole,
            roleNom: user.roleNom ?? null,
          }}
          onClose={() => setProfileOpen(false)}
          onSuccess={async () => {
            await checkAuth();
            showSuccess('Profil', 'Vos modifications ont été enregistrées.');
          }}
          onError={(message) => showError('Profil', message)}
        />
      )}
    </div>
  );
};

const pushHint = (state: PushState, standalone: boolean): string => {
  switch (state) {
    case 'on':
      return 'Activées : demandes et validations de congé';
    case 'off':
      return 'Recevoir les alertes même application fermée';
    case 'denied':
      return 'Bloquées : autorisez-les dans les réglages du téléphone';
    case 'needs-install':
      return 'iPhone : installez d’abord l’application (Partager → Sur l’écran d’accueil)';
    default:
      return standalone ? 'Non prises en charge sur cet appareil' : 'Non prises en charge par ce navigateur';
  }
};

const Switch: React.FC<{ on: boolean; busy?: boolean }> = ({ on, busy }) => (
  <span
    aria-hidden
    className={cn(
      'relative inline-flex h-[30px] w-[50px] shrink-0 rounded-full transition-colors duration-200',
      on ? 'bg-leaf-500' : 'bg-stone-300',
      busy && 'opacity-60'
    )}
  >
    <span
      className={cn(
        'absolute top-[2px] h-[26px] w-[26px] rounded-full bg-white shadow transition-transform duration-200',
        on ? 'translate-x-[22px]' : 'translate-x-[2px]'
      )}
    />
  </span>
);

interface TabProps {
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  active: boolean;
  badge?: number;
  pulse?: boolean;
}

const TabInner: React.FC<TabProps> = ({ label, icon: Icon, active, badge, pulse }) => (
  <>
    <span
      className={cn(
        'relative flex h-8 w-14 items-center justify-center rounded-full transition-colors duration-200',
        active ? 'bg-leaf-100 text-canopy-900' : 'text-stone-500'
      )}
    >
      <Icon className={cn('h-6 w-6', active && 'stroke-[2]')} />
      {badge !== undefined && badge > 0 && (
        <span
          className={cn(
            'tabular absolute -top-1 right-1.5 min-w-[18px] rounded-full bg-red-600 px-1 text-center text-[11px] font-semibold leading-[18px] text-white ring-2 ring-white',
            pulse && 'animate-pulse'
          )}
        >
          {badge > 99 ? '99+' : badge}
        </span>
      )}
    </span>
    <span
      className={cn(
        'max-w-full truncate px-0.5 text-[11.5px] leading-tight',
        active ? 'font-semibold text-canopy-900' : 'text-stone-600'
      )}
    >
      {label}
    </span>
  </>
);

const tabClass =
  'flex h-16 w-full flex-col items-center justify-center gap-1 outline-none active:opacity-70';

const TabItem: React.FC<TabProps & { href: string; onClick: (e: React.MouseEvent, href: string) => void }> = ({
  href,
  onClick,
  ...rest
}) => (
  <li className="min-w-0 flex-1">
    <Link
      href={href}
      onClick={(e) => onClick(e, href)}
      aria-current={rest.active ? 'page' : undefined}
      className={tabClass}
    >
      <TabInner {...rest} />
    </Link>
  </li>
);

const TabButton: React.FC<TabProps & { onClick: () => void }> = ({ onClick, ...rest }) => (
  <li className="min-w-0 flex-1">
    <button type="button" onClick={onClick} className={cn(tabClass, 'no-touch-size')}>
      <TabInner {...rest} />
    </button>
  </li>
);

interface NavLinkProps {
  label: string;
  href: string;
  icon: React.ComponentType<{ className?: string }>;
  active: boolean;
  badge?: number;
  pulse?: boolean;
  onClick: (e: React.MouseEvent, href: string) => void;
}

const NavLink: React.FC<NavLinkProps> = ({
  label,
  href,
  icon: Icon,
  active,
  badge,
  pulse,
  onClick,
}) => (
  <li>
    <Link
      href={href}
      onClick={(e) => onClick(e, href)}
      aria-current={active ? 'page' : undefined}
      className={cn(
        'group relative flex min-h-[40px] items-center gap-3 rounded-lg px-3 py-2 text-sm transition-colors',
        active
          ? 'bg-canopy-800 font-medium text-white before:absolute before:inset-y-2 before:left-0 before:w-[3px] before:rounded-full before:bg-leaf-300'
          : 'text-leaf-100/85 hover:bg-canopy-800/70 hover:text-white'
      )}
    >
      <Icon
        className={cn(
          'h-5 w-5 shrink-0',
          active ? 'text-leaf-300' : 'text-leaf-300/70 group-hover:text-leaf-300'
        )}
      />
      <span className="min-w-0 flex-1 truncate">{label}</span>
      {badge !== undefined && badge > 0 && (
        <span
          className={cn(
            'tabular min-w-[1.5rem] rounded-full bg-amber-400 px-1.5 py-0.5 text-center text-xs font-semibold text-canopy-950',
            pulse && !active && 'animate-pulse'
          )}
        >
          {badge > 99 ? '99+' : badge}
        </span>
      )}
    </Link>
  </li>
);

export default ModuleShell;
