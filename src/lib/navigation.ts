/**
 * Plan de navigation unique de l'application.
 *
 * Toutes les barres latérales, le sélecteur de module et la recherche rapide
 * (Ctrl+K) lisent cette configuration : ajouter une page ici la rend visible
 * partout, avec les mêmes droits.
 */
import {
  ADMIN_ZONE_PERMISSIONS,
  API_ADMIN,
  PERMISSIONS as P,
} from '@/lib/rbac';
import {
  ArrowsRightLeftIcon,
  ArrowUturnLeftIcon,
  BellIcon,
  BriefcaseIcon,
  BuildingOffice2Icon,
  BuildingOfficeIcon,
  CalendarDaysIcon,
  ChartBarIcon,
  ClipboardDocumentCheckIcon,
  ClockIcon,
  CloudArrowUpIcon,
  Cog6ToothIcon,
  DocumentPlusIcon,
  DocumentTextIcon,
  ExclamationTriangleIcon,
  FingerPrintIcon,
  HomeIcon,
  KeyIcon,
  PresentationChartLineIcon,
  ScaleIcon,
  ShieldCheckIcon,
  Squares2X2Icon,
  TableCellsIcon,
  TagIcon,
  UserGroupIcon,
  UsersIcon,
} from '@heroicons/react/24/outline';
import type React from 'react';

export type ModuleKey = 'home' | 'conge' | 'personnel' | 'admin';

export type NavIcon = React.ComponentType<{ className?: string }>;

export interface NavItem {
  label: string;
  href: string;
  icon: NavIcon;
  /** Au moins une permission requise (vide = toute personne ayant accès au module) */
  anyOf?: string[];
  /** Mots-clés supplémentaires pour la recherche rapide */
  keywords?: string;
  /** Correspondance exacte du chemin (sinon préfixe) */
  exact?: boolean;
  /** Clé d'un compteur dynamique (ex. demandes à traiter) */
  badgeKey?: 'traitement';
  /** Libellé court : présent = raccourci dans la barre d'onglets mobile */
  tab?: string;
}

export interface NavGroup {
  label?: string;
  items: NavItem[];
}

export interface ModuleDef {
  key: ModuleKey;
  label: string;
  shortLabel: string;
  description: string;
  href: string;
  icon: NavIcon;
  /** Droits pour entrer dans le module */
  anyOf: string[];
  groups: NavGroup[];
}

const CONGE_ACCESS = [
  P.MODULE_CONGE,
  P.CONGE_DASHBOARD,
  P.CONGE_CONFIG,
  P.CONGE_NON_JUSTIFIE,
  P.CONGE_TRAITEMENT,
  P.CONGE_TYPES,
  P.CONGE_NOTIFICATIONS,
  P.CONGE_REQUEST,
  P.CONGE_RETURN,
  P.CALENDAR_MANAGE,
  P.MODULE_ADMIN,
];

const PERSONNEL_ACCESS = [P.MODULE_PERSONNEL, P.MODULE_ADMIN];

export const MODULE_DEFS: ModuleDef[] = [
  {
    key: 'conge',
    label: 'Congés',
    shortLabel: 'Congés',
    description: 'Demandes, validations, retours et soldes',
    href: '/conge',
    icon: CalendarDaysIcon,
    anyOf: CONGE_ACCESS,
    groups: [
      {
        items: [
          {
            label: 'Tableau de bord',
            href: '/conge',
            tab: 'Accueil',
            icon: HomeIcon,
            exact: true,
            anyOf: CONGE_ACCESS,
          },
        ],
      },
      {
        label: 'Au quotidien',
        items: [
          {
            label: 'Demandes de congé',
            href: '/conge/demandes-conge',
            tab: 'Demandes',
            icon: DocumentTextIcon,
            anyOf: [P.CONGE_REQUEST, P.MODULE_ADMIN],
            keywords: 'nouvelle demande congé',
          },
          {
            label: 'Demandes à traiter',
            href: '/conge/traitement-demandes',
            tab: 'À traiter',
            icon: ClipboardDocumentCheckIcon,
            anyOf: [P.CONGE_TRAITEMENT, P.MODULE_ADMIN],
            keywords: 'validation approuver refuser traitement',
            badgeKey: 'traitement',
          },
          {
            label: 'Retours de congé',
            href: '/conge/retour-conge',
            tab: 'Retours',
            icon: ArrowUturnLeftIcon,
            anyOf: [P.CONGE_RETURN, P.MODULE_ADMIN],
          },
          {
            label: 'Saisie manuelle',
            href: '/conge/saisie-manuelle',
            icon: DocumentPlusIcon,
            anyOf: [P.CONGE_MANAGE, P.CONGE_TRAITEMENT, P.CONGE_TRAITEMENT_ACT, P.MODULE_ADMIN],
            keywords: 'maladie exceptionnel encoder',
          },
        ],
      },
      {
        label: 'Suivi',
        items: [
          {
            label: 'Congés non justifiés',
            href: '/conge/non-justifie',
            icon: ExclamationTriangleIcon,
            anyOf: [P.CONGE_NON_JUSTIFIE, P.MODULE_ADMIN],
            keywords: 'absence',
          },
          {
            label: 'Répertoire du personnel',
            href: '/conge/repertoire-personnel',
            icon: UsersIcon,
            anyOf: [
              P.CONGE_CONFIG,
              P.CONGE_TRAITEMENT,
              P.MODULE_CONGE,
              P.MODULE_ADMIN,
            ],
            keywords: 'agents annuaire solde',
          },
          {
            label: 'Historique des notifications',
            href: '/conge/historique-notifications',
            icon: BellIcon,
            anyOf: [P.CONGE_NOTIFICATIONS, P.MODULE_ADMIN],
          },
        ],
      },
      {
        label: 'Paramètres',
        items: [
          {
            label: 'Calendrier Fonaredd',
            href: '/conge/calendrier',
            icon: CalendarDaysIcon,
            anyOf: [P.CALENDAR_MANAGE, P.MODULE_ADMIN],
            keywords: 'jours fériés',
          },
          {
            label: 'Types de congé',
            href: '/conge/types-conges',
            icon: TagIcon,
            anyOf: [P.CONGE_TYPES, P.MODULE_ADMIN],
          },
          {
            label: 'Configuration des congés',
            href: '/conge/config-conge',
            icon: Cog6ToothIcon,
            anyOf: [P.CONGE_CONFIG, P.MODULE_ADMIN],
            keywords: 'phase circuit validation',
          },
        ],
      },
    ],
  },
  {
    key: 'personnel',
    label: 'Personnel',
    shortLabel: 'Personnel',
    description: 'Import des pointages iVMS, présences et rapports',
    href: '/personnel',
    icon: FingerPrintIcon,
    anyOf: PERSONNEL_ACCESS,
    groups: [
      {
        items: [
          {
            label: 'Tableau de bord',
            href: '/personnel',
            tab: 'Accueil',
            icon: HomeIcon,
            exact: true,
          },
          {
            label: 'Importer un rapport iVMS',
            href: '/personnel/hikvision-ingest',
            icon: CloudArrowUpIcon,
            keywords: 'csv import ivms-4200 rapport enregistrements',
          },
        ],
      },
      {
        label: 'Au quotidien',
        items: [
          {
            label: 'Pointages',
            href: '/personnel/events',
            tab: 'Pointages',
            icon: ClockIcon,
            exact: true,
            keywords: 'arrivées départs événements saisie manuelle',
          },
          {
            label: 'Suivi des présences',
            href: '/personnel/presence-monitoring',
            tab: 'Présences',
            icon: ExclamationTriangleIcon,
            keywords: 'retards absences monitoring',
          },
        ],
      },
      {
        label: 'Rapports',
        items: [
          {
            label: 'Rapports de présence',
            href: '/personnel/reports',
            tab: 'Rapports',
            icon: ChartBarIcon,
            exact: true,
            keywords: 'export excel pdf',
          },
          {
            label: 'Performance mensuelle',
            href: '/personnel/reports/monthly-performance',
            icon: PresentationChartLineIcon,
          },
        ],
      },
      {
        label: 'Agents',
        items: [
          {
            label: 'Agents (ID iVMS)',
            href: '/personnel/users',
            icon: UserGroupIcon,
            keywords: 'personnes identifiant liaison compte',
          },
          {
            label: 'Doublons à fusionner',
            href: '/personnel/acs-duplicates',
            icon: ArrowsRightLeftIcon,
            keywords: 'fusion double id',
          },
        ],
      },
      {
        label: 'Paramètres',
        items: [
          {
            label: 'Règles horaires',
            href: '/personnel/parametres/regles-horaires',
            icon: Cog6ToothIcon,
            anyOf: [P.PRESENCE_MANAGE, P.MODULE_ADMIN],
            keywords: 'retard horaire seuil sortie anticipée entrée absent cotation timetable',
          },
        ],
      },
    ],
  },
  {
    key: 'admin',
    label: 'Administration',
    shortLabel: 'Admin',
    description: 'Comptes, rôles, droits et structure',
    href: '/admin',
    icon: ShieldCheckIcon,
    anyOf: ADMIN_ZONE_PERMISSIONS,
    groups: [
      {
        items: [
          {
            label: 'Tableau de bord',
            href: '/admin',
            tab: 'Accueil',
            icon: HomeIcon,
            exact: true,
          },
          {
            label: 'Vue des données',
            href: '/admin/data-overview',
            icon: TableCellsIcon,
            anyOf: [P.MODULE_ADMIN, P.SERVICE_MANAGE, P.USER_MANAGE],
          },
        ],
      },
      {
        label: 'Accès',
        items: [
          {
            label: 'Utilisateurs',
            href: '/admin/users',
            tab: 'Comptes',
            icon: UsersIcon,
            anyOf: [P.USER_MANAGE, P.MODULE_ADMIN],
            keywords: 'comptes mot de passe',
          },
          {
            label: 'Rôles',
            href: '/admin/roles',
            tab: 'Rôles',
            icon: ShieldCheckIcon,
            exact: true,
            anyOf: [P.ROLE_MANAGE, P.MODULE_ADMIN],
          },
          {
            label: 'Permissions des rôles',
            href: '/admin/roles-permissions',
            icon: KeyIcon,
            anyOf: [P.ROLE_MANAGE, P.MODULE_ADMIN],
            keywords: 'droits',
          },
          {
            label: 'Droits par service',
            href: '/admin/droits-services',
            icon: Squares2X2Icon,
            anyOf: [P.USER_MANAGE, P.MODULE_ADMIN],
          },
        ],
      },
      {
        label: 'Structure',
        items: [
          {
            label: 'Services',
            href: '/admin/services',
            tab: 'Services',
            icon: BuildingOffice2Icon,
            anyOf: [P.SERVICE_MANAGE, P.MODULE_ADMIN],
          },
          {
            label: 'Fonctions',
            href: '/admin/fonctions',
            icon: BriefcaseIcon,
            anyOf: [P.MODULE_ADMIN, P.USER_MANAGE],
            keywords: 'postes',
          },
          {
            label: 'Sites',
            href: '/admin/sites',
            icon: BuildingOfficeIcon,
            anyOf: [P.SITE_MANAGE, P.ITEM_SITES, P.MODULE_ADMIN],
            keywords: 'lieux bureaux',
          },
        ],
      },
      {
        label: 'Congés (paramétrage)',
        items: [
          {
            label: 'Soldes de congé',
            href: '/admin/personnel/conge-solde',
            icon: ScaleIcon,
            anyOf: [...API_ADMIN.personnel],
            keywords: 'régularisation jours',
          },
        ],
      },
    ],
  },
];

export const HOME_ITEM: NavItem = {
  label: 'Accueil',
  href: '/home',
  icon: HomeIcon,
  exact: true,
};

export function moduleForPath(pathname: string): ModuleKey {
  if (pathname.startsWith('/conge')) return 'conge';
  if (pathname.startsWith('/personnel')) return 'personnel';
  if (pathname.startsWith('/admin')) return 'admin';
  return 'home';
}

export function isItemActive(item: NavItem, pathname: string): boolean {
  const href = item.href.replace(/\/$/, '') || '/';
  if (item.exact) return pathname === href;
  return pathname === href || pathname.startsWith(`${href}/`);
}

type HasAny = (perms: string[]) => boolean;

export function visibleModules(hasAny: HasAny): ModuleDef[] {
  return MODULE_DEFS.filter((m) => hasAny(m.anyOf));
}

export function visibleGroups(mod: ModuleDef, hasAny: HasAny): NavGroup[] {
  return mod.groups
    .map((g) => ({
      ...g,
      items: g.items.filter((i) => !i.anyOf?.length || hasAny(i.anyOf)),
    }))
    .filter((g) => g.items.length > 0);
}

/**
 * Raccourcis de la barre d'onglets mobile (4 au plus) : les pages marquées
 * `tab` que l'utilisateur peut ouvrir, complétées par ses autres pages.
 */
export function mobileTabs(mod: ModuleDef, hasAny: HasAny, max = 4): NavItem[] {
  const items = visibleGroups(mod, hasAny).flatMap((g) => g.items);
  const picked = items.filter((i) => i.tab).slice(0, max);
  for (const i of items) {
    if (picked.length >= max) break;
    if (!picked.includes(i)) picked.push(i);
  }
  return items.filter((i) => picked.includes(i));
}

/** Toutes les pages accessibles, pour la recherche rapide */
export function searchablePages(
  hasAny: HasAny
): Array<NavItem & { moduleLabel: string }> {
  const out: Array<NavItem & { moduleLabel: string }> = [
    { ...HOME_ITEM, moduleLabel: 'Général' },
  ];
  for (const mod of visibleModules(hasAny)) {
    for (const g of visibleGroups(mod, hasAny)) {
      for (const item of g.items) {
        out.push({ ...item, moduleLabel: mod.label });
      }
    }
  }
  return out;
}

/** Page courante (élément de menu le plus précis correspondant au chemin) */
export function currentNavItem(pathname: string): NavItem | null {
  let best: NavItem | null = null;
  for (const mod of MODULE_DEFS) {
    for (const g of mod.groups) {
      for (const item of g.items) {
        if (
          isItemActive(item, pathname) &&
          (!best || item.href.length > best.href.length)
        ) {
          best = item;
        }
      }
    }
  }
  return best;
}
