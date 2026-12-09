import LogoutConfirmDialog from '@/components/auth/LogoutConfirmDialog';
import ProfileModal from '@/components/auth/ProfileModal';
import NotificationBell from '@/components/ui/NotificationBell';
import { useAuth, usePermissions } from '@/hooks/useAuth';
import { useToast } from '@/hooks/useToast';
import {
  currentNavItem,
  HOME_ITEM,
  isItemActive,
  MODULE_DEFS,
  moduleForPath,
  visibleGroups,
  visibleModules,
  type ModuleDef,
} from '@/lib/navigation';
import { formatPersonDisplayName } from '@/lib/user-display-name';
import { cn } from '@/lib/utils';
import {
  ArrowRightOnRectangleIcon,
  Bars3Icon,
  ChevronRightIcon,
  MagnifyingGlassIcon,
  UserCircleIcon,
  XMarkIcon,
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
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [logoutOpen, setLogoutOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  const pathname = router.pathname;
  const moduleKey = moduleForPath(pathname);
  const modules = visibleModules(hasAnyPermission);
  const mod: ModuleDef | undefined = MODULE_DEFS.find(
    (m) => m.key === moduleKey
  );
  const groups = mod ? visibleGroups(mod, hasAnyPermission) : [];
  const page = currentNavItem(pathname);

  const userName = user
    ? formatPersonDisplayName(user) || user.username
    : 'Utilisateur';

  // Fermer le tiroir mobile à chaque navigation
  useEffect(() => {
    setDrawerOpen(false);
    setMenuOpen(false);
  }, [router.asPath]);

  // Raccourcis clavier : Ctrl/⌘+K pour la recherche, Échap pour fermer
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setPaletteOpen((o) => !o);
      } else if (e.key === 'Escape') {
        setDrawerOpen(false);
        setMenuOpen(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // Bloquer le défilement de la page quand le tiroir est ouvert
  useEffect(() => {
    if (!drawerOpen) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prev;
    };
  }, [drawerOpen]);

  // Fermer le menu utilisateur au clic extérieur
  useEffect(() => {
    if (!menuOpen) return;
    const onDown = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [menuOpen]);

  const onNavClick = useCallback(
    (e: React.MouseEvent, href: string) => {
      // Évite « Invariant: attempted to hard navigate to the same URL »
      if (router.asPath.split('?')[0].replace(/\/$/, '') === href) {
        e.preventDefault();
        setDrawerOpen(false);
      }
    },
    [router.asPath]
  );

  const sidebar = (
    <div className="flex h-full flex-col bg-canopy-900 text-white">
      {/* Marque */}
      <div className="flex h-16 shrink-0 items-center gap-3 px-4">
        <Link
          href="/home"
          className="flex items-center gap-3 rounded-lg focus-visible:outline-white"
          aria-label="Accueil Fonaredd"
        >
          <span className="flex h-11 w-16 items-center justify-center rounded-md bg-white px-1">
            <Image
              src="/logo.png"
              alt=""
              width={60}
              height={40}
              className="object-contain"
              priority
            />
          </span>
          <span className="leading-tight">
            <span className="block text-[15px] font-semibold">Fonaredd</span>
            <span className="block text-xs text-leaf-300">
              Gestion du personnel
            </span>
          </span>
        </Link>
      </div>

      {/* Sélecteur de module */}
      {modules.length > 0 && (
        <div className="px-3 pb-3">
          <div
            className="grid gap-1 rounded-lg bg-canopy-950/60 p-1"
            style={{
              gridTemplateColumns: `repeat(${Math.min(modules.length, 3)}, minmax(0, 1fr))`,
            }}
            role="tablist"
            aria-label="Modules"
          >
            {modules.map((m) => {
              const Icon = m.icon;
              const on = m.key === moduleKey;
              return (
                <Link
                  key={m.key}
                  href={m.href}
                  role="tab"
                  aria-selected={on}
                  title={m.description}
                  onClick={(e) => onNavClick(e, m.href)}
                  className={cn(
                    'flex flex-col items-center gap-1 rounded-md px-1 py-2 text-[11px] font-medium transition-colors',
                    on
                      ? 'bg-white text-canopy-900 shadow-sm'
                      : 'text-leaf-100/80 hover:bg-canopy-800 hover:text-white'
                  )}
                >
                  <Icon className="h-5 w-5" />
                  <span className="truncate">{m.shortLabel}</span>
                </Link>
              );
            })}
          </div>
        </div>
      )}

      {/* Navigation du module */}
      <nav
        className="flex-1 overflow-y-auto px-3 pb-4"
        aria-label={mod ? `Menu ${mod.label}` : 'Menu principal'}
      >
        {moduleKey === 'home' || !mod ? (
          <ul className="space-y-0.5">
            <NavLink
              label={HOME_ITEM.label}
              href={HOME_ITEM.href}
              icon={HOME_ITEM.icon}
              active={pathname === '/home'}
              onClick={onNavClick}
            />
          </ul>
        ) : (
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
        )}
      </nav>

      {/* Utilisateur */}
      <div className="shrink-0 border-t border-white/10 p-3">
        <button
          type="button"
          onClick={() => user && setProfileOpen(true)}
          className="flex w-full items-center gap-3 rounded-lg p-2 text-left hover:bg-canopy-800"
        >
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-leaf-500 text-sm font-semibold">
            {initials(userName)}
          </span>
          <span className="min-w-0 flex-1">
            <span className="block truncate text-sm font-medium">
              {userName}
            </span>
            <span className="block truncate text-xs text-leaf-300">
              {user?.roleNom?.trim() || 'Mon profil'}
            </span>
          </span>
        </button>
        <button
          type="button"
          onClick={() => setLogoutOpen(true)}
          className="mt-1 flex w-full items-center gap-3 rounded-lg px-2 py-2 text-sm text-leaf-100/80 hover:bg-canopy-800 hover:text-white"
        >
          <ArrowRightOnRectangleIcon className="h-5 w-5" />
          Se déconnecter
        </button>
      </div>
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

      {/* Barre latérale fixe (grand écran) */}
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-64 lg:block print:hidden">
        {sidebar}
      </aside>

      {/* Tiroir (téléphone et tablette) */}
      <div
        className={cn(
          'fixed inset-0 z-50 lg:hidden print:hidden',
          drawerOpen ? '' : 'pointer-events-none'
        )}
        aria-hidden={!drawerOpen}
      >
        <button
          type="button"
          tabIndex={drawerOpen ? 0 : -1}
          aria-label="Fermer le menu"
          onClick={() => setDrawerOpen(false)}
          className={cn(
            'absolute inset-0 bg-canopy-950/50 transition-opacity duration-200',
            drawerOpen ? 'opacity-100' : 'opacity-0'
          )}
        />
        <div
          className={cn(
            'absolute inset-y-0 left-0 w-[min(18rem,85vw)] shadow-2xl transition-transform duration-200 ease-out',
            drawerOpen ? 'translate-x-0' : '-translate-x-full'
          )}
        >
          {drawerOpen && sidebar}
          <button
            type="button"
            onClick={() => setDrawerOpen(false)}
            className="absolute right-2 top-3 flex h-10 w-10 items-center justify-center rounded-full text-white/80 hover:bg-white/10"
            aria-label="Fermer le menu"
          >
            <XMarkIcon className="h-6 w-6" />
          </button>
        </div>
      </div>

      {/* Colonne principale */}
      <div className="flex min-h-[100dvh] min-w-0 flex-col lg:pl-64">
        <header className="sticky top-0 z-20 border-b border-stone-200 bg-white/95 backdrop-blur print:hidden">
          <div className="flex h-14 items-center gap-2 px-3 sm:px-6">
            <button
              type="button"
              onClick={() => setDrawerOpen(true)}
              className="-ml-1 flex h-10 w-10 items-center justify-center rounded-lg text-stone-600 hover:bg-stone-100 lg:hidden"
              aria-label="Ouvrir le menu"
              aria-expanded={drawerOpen}
            >
              <Bars3Icon className="h-6 w-6" />
            </button>

            {/* Fil d'Ariane */}
            <nav
              aria-label="Fil d'Ariane"
              className="flex min-w-0 flex-1 items-center gap-1 text-sm"
            >
              {mod && (
                <>
                  <Link
                    href={mod.href}
                    className="hidden shrink-0 text-stone-500 hover:text-ink sm:inline"
                  >
                    {mod.label}
                  </Link>
                  {page && page.href !== mod.href && (
                    <ChevronRightIcon className="hidden h-4 w-4 shrink-0 text-stone-300 sm:block" />
                  )}
                </>
              )}
              <span className="truncate font-semibold text-ink">
                {page && (!mod || page.href !== mod.href)
                  ? page.label
                  : mod
                    ? mod.label
                    : title || 'Accueil'}
              </span>
            </nav>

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
          className="w-full min-w-0 flex-1 px-3 py-4 pb-[max(1.25rem,env(safe-area-inset-bottom))] sm:px-6 sm:py-6 break-words"
        >
          {(title || actions) && (
            <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
              <div className="min-w-0">
                {title && (
                  <h1 className="text-xl font-semibold tracking-tight text-ink sm:text-2xl">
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
