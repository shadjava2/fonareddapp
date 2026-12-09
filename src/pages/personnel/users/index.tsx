import PersonnelLayout from '@/components/layout/PersonnelLayout';
import AutocompleteSelect from '@/components/ui/AutocompleteSelect';
import Pagination from '@/components/ui/Pagination';
import SearchBar from '@/components/ui/SearchBar';
import { useToast } from '@/hooks/useToast';
import { apiGet, apiPatch, apiPost } from '@/lib/fetcher';
import { ArrowDownTrayIcon, UserGroupIcon } from '@heroicons/react/24/outline';
import { useCallback, useEffect, useState } from 'react';

interface SystemUserLink {
  id: string;
  label: string;
  username: string;
  fonction: string | null;
  role: string | null;
  services: string | null;
}

interface ACSUser {
  id: string;
  device_ip: string;
  employee_no: string;
  name?: string;
  department?: string;
  system_user_id?: string | null;
  system_user?: SystemUserLink | null;
  raw: any;
}

/** Valeurs affichées en priorité depuis user, puis depuis user.raw */
function displayName(user: ACSUser): string {
  const n =
    (user.name && String(user.name).trim()) ||
    (user.raw?.personName ??
      user.raw?.name ??
      user.raw?.employeeName ??
      user.raw?.Name);
  return n != null && String(n).trim() !== '' ? String(n).trim() : 'N/A';
}

function displayDepartment(user: ACSUser): string | null {
  // Source unique : droits services de l’utilisateur système lié
  if (user.system_user?.services) return user.system_user.services;
  return null;
}

const ACSUsersPage: React.FC = () => {
  const { showSuccess, showError } = useToast();
  type LinkPreview = {
    matches: Array<{ employeeNo: string; acsName: string; userName: string }>;
    ambiguous: Array<{ employeeNo: string; acsName: string; candidates: string[] }>;
    unmatched: Array<{ employeeNo: string; acsName: string }>;
  };
  const [linkPreview, setLinkPreview] = useState<LinkPreview | null>(null);
  const [linkBusy, setLinkBusy] = useState(false);

  const previewAutoLink = async () => {
    try {
      setLinkBusy(true);
      const res = await apiGet<LinkPreview & { success: boolean }>(
        '/api/hikvision/auto-link-users'
      );
      setLinkPreview(res);
    } catch {
      showError('Aperçu impossible');
    } finally {
      setLinkBusy(false);
    }
  };

  const applyAutoLink = async () => {
    try {
      setLinkBusy(true);
      const res = await apiPost<{ success: boolean; message: string }>(
        '/api/hikvision/auto-link-users',
        {}
      );
      showSuccess(res.message);
      setLinkPreview(null);
      void fetchUsers();
    } catch {
      showError('Liaison impossible (droit « Gestion des présences » requis)');
    } finally {
      setLinkBusy(false);
    }
  };
  const [users, setUsers] = useState<ACSUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [linkingId, setLinkingId] = useState<string | null>(null);
  const [currentPage, setCurrentPage] = useState(1);
  const [itemsPerPage, setItemsPerPage] = useState(25);
  const [searchQuery, setSearchQuery] = useState('');
  const [totalPages, setTotalPages] = useState(1);
  const [totalItems, setTotalItems] = useState(0);
  const [sysOptions, setSysOptions] = useState<
    Array<{ value: string; label: string }>
  >([]);
  const [sysLoading, setSysLoading] = useState(false);

  /** Charge toute la liste une fois — filtre local instantané (pas d’API à chaque frappe). */
  const loadSystemUsers = useCallback(async () => {
    try {
      setSysLoading(true);
      const res = await apiGet<{
        success: boolean;
        users: Array<{ value: string; label: string }>;
      }>('/api/hikvision/system-users-autocomplete?limit=500');
      setSysOptions(res.users || []);
    } catch {
      setSysOptions([]);
    } finally {
      setSysLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadSystemUsers();
  }, [loadSystemUsers]);

  const fetchUsers = async (
    page = currentPage,
    limit = itemsPerPage,
    search = searchQuery
  ) => {
    try {
      setLoading(true);
      const params = new URLSearchParams({
        page: page.toString(),
        limit: limit.toString(),
        ...(search && { search }),
      });

      const response = await apiGet<{
        success: boolean;
        users: ACSUser[];
        pagination: {
          page: number;
          limit: number;
          total: number;
          totalPages: number;
        };
        message: string;
      }>(`/api/hikvision/users?${params.toString()}`);

      if (response.success && response.users) {
        setUsers(response.users);
        setTotalPages(response.pagination.totalPages);
        setTotalItems(response.pagination.total);
      } else {
        setUsers([]);
      }
    } catch (error) {
      console.error(error);
      setUsers([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void fetchUsers();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handlePageChange = (page: number) => {
    setCurrentPage(page);
    void fetchUsers(page, itemsPerPage, searchQuery);
  };

  const handleItemsPerPageChange = (newItemsPerPage: number) => {
    setItemsPerPage(newItemsPerPage);
    setCurrentPage(1);
    void fetchUsers(1, newItemsPerPage, searchQuery);
  };

  const handleSearch = (query: string) => {
    setSearchQuery(query);
    setCurrentPage(1);
    void fetchUsers(1, itemsPerPage, query);
  };

  const handleLink = async (acsId: string, systemUserId: string | null) => {
    try {
      setLinkingId(acsId);
      const res = await apiPatch<{
        success: boolean;
        message?: string;
        user?: ACSUser;
        error?: string;
      }>('/api/hikvision/users', {
        id: acsId,
        system_user_id: systemUserId,
      });
      if (!res.success || !res.user) {
        showError(
          res.message ||
            res.error ||
            'Échec de la liaison'
        );
        return;
      }
      setUsers((prev) =>
        prev.map((u) => (u.id === acsId ? { ...u, ...res.user! } : u))
      );
      showSuccess(res.message || 'Liaison enregistrée');
    } catch (e: unknown) {
      const msg =
        e && typeof e === 'object' && 'response' in e
          ? String(
              (e as { response?: { data?: { message?: string } } }).response
                ?.data?.message || ''
            )
          : '';
      showError(
        msg || (e instanceof Error ? e.message : 'Erreur liaison')
      );
    } finally {
      setLinkingId(null);
    }
  };

  const getDepartmentColor = (department?: string) => {
    if (!department) return 'bg-gray-100 text-gray-800';
    return 'bg-emerald-50 text-emerald-800';
  };

  /** Options = liste API + éventuelle sélection courante absente de la liste */
  const optionsForRow = (user: ACSUser) => {
    const base = [...sysOptions];
    if (
      user.system_user_id &&
      user.system_user &&
      !base.some((o) => o.value === user.system_user_id)
    ) {
      base.unshift({
        value: user.system_user_id,
        label: user.system_user.label,
      });
    }
    return base;
  };

  return (
    <PersonnelLayout
      title="Agents (ID iVMS)"
      description="Identifiants iVMS et liaison aux comptes de l’application"
    >
      <div className="space-y-6">
        <div className="bg-white rounded-lg shadow p-6">
          <div className="flex items-center justify-between flex-wrap gap-3">
            <div className="flex items-center">
              <UserGroupIcon className="h-8 w-8 text-green-600 mr-3" />
              <div>
                <h1 className="text-2xl font-bold text-gray-900">
                  Agents (ID iVMS)
                </h1>
                <p className="text-sm text-gray-600">
                  Liez chaque identifiant iVMS à un utilisateur système pour les
                  rapports (nom, fonction, rôle, service). Le service vient des{' '}
                  <a
                    href="/admin/droits-services"
                    className="text-emerald-700 underline hover:no-underline"
                  >
                    Droits Services
                  </a>{' '}
                  — sans changer le nom dans iVMS.
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={linkBusy}
                onClick={() => void previewAutoLink()}
                className="px-4 py-2 border border-gray-300 text-gray-800 rounded-lg hover:bg-gray-50 disabled:opacity-50"
              >
                Lier par le nom
              </button>
              <button
                onClick={() => void fetchUsers()}
                className="px-4 py-2 bg-green-600 text-white rounded-lg hover:bg-green-700 transition duration-200"
              >
                Actualiser
              </button>
            </div>
          </div>
        </div>

        {linkPreview ? (
          <div className="bg-white rounded-lg shadow p-6 space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h3 className="text-lg font-medium text-gray-900">
                  Liaison par le nom
                </h3>
                <p className="text-sm text-gray-600 mt-1">
                  Un agent lié à son compte voit ses congés appliqués dans les
                  rapports de présence (au lieu de « Absent »).
                </p>
              </div>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setLinkPreview(null)}
                  className="px-4 py-2 border border-gray-300 rounded-lg text-gray-700 hover:bg-gray-50"
                >
                  Fermer
                </button>
                <button
                  type="button"
                  disabled={linkBusy || linkPreview.matches.length === 0}
                  onClick={() => void applyAutoLink()}
                  className="px-4 py-2 bg-canopy-900 text-white rounded-lg hover:bg-canopy-800 disabled:opacity-40"
                >
                  Lier {linkPreview.matches.length} agent(s)
                </button>
              </div>
            </div>
            <div className="grid gap-4 md:grid-cols-3 text-sm">
              <div>
                <p className="font-medium text-gray-900 mb-2">
                  Correspondances sûres ({linkPreview.matches.length})
                </p>
                <ul className="space-y-1 max-h-72 overflow-y-auto">
                  {linkPreview.matches.map((m) => (
                    <li key={m.employeeNo} className="text-gray-700">
                      <span className="tabular text-gray-500">{m.employeeNo}</span>{' '}
                      {m.acsName} → <strong>{m.userName}</strong>
                    </li>
                  ))}
                </ul>
              </div>
              <div>
                <p className="font-medium text-gray-900 mb-2">
                  À lier à la main ({linkPreview.ambiguous.length})
                </p>
                <ul className="space-y-1 max-h-72 overflow-y-auto">
                  {linkPreview.ambiguous.map((m) => (
                    <li key={m.employeeNo} className="text-gray-700">
                      <span className="tabular text-gray-500">{m.employeeNo}</span>{' '}
                      {m.acsName} : {m.candidates.join(' / ')}
                    </li>
                  ))}
                </ul>
              </div>
              <div>
                <p className="font-medium text-gray-900 mb-2">
                  Sans compte trouvé ({linkPreview.unmatched.length})
                </p>
                <ul className="space-y-1 max-h-72 overflow-y-auto">
                  {linkPreview.unmatched.map((m) => (
                    <li key={m.employeeNo} className="text-gray-500">
                      <span className="tabular">{m.employeeNo}</span> {m.acsName}
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          </div>
        ) : null}

        <div className="bg-white rounded-lg shadow p-6">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-lg font-medium text-gray-900">
              Rechercher des utilisateurs
            </h3>
          </div>
          <SearchBar
            onSearch={handleSearch}
            placeholder="Rechercher par identifiant iVMS ou nom..."
            loading={loading}
            className="w-full"
          />
        </div>

        {loading ? (
          <div className="p-6 text-center">
            <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-green-500 mx-auto"></div>
            <p className="mt-2 text-sm text-gray-500">
              Chargement des utilisateurs...
            </p>
          </div>
        ) : users.length === 0 ? (
          <div className="p-8 text-center bg-white rounded-lg shadow">
            <UserGroupIcon className="mx-auto h-14 w-14 text-gray-400" />
            <h3 className="mt-3 text-lg font-medium text-gray-900">
              Aucun utilisateur trouvé
            </h3>
            <p className="mt-2 text-sm text-gray-600 max-w-md mx-auto">
              Les agents apparaissent automatiquement après l’import d’un rapport iVMS.
            </p>
            <a
              href="/personnel/hikvision-ingest"
              className="mt-4 inline-flex items-center gap-2 px-5 py-2.5 bg-canopy-900 text-white rounded-lg hover:bg-canopy-800 transition duration-200"
            >
              <ArrowDownTrayIcon className="h-5 w-5" />
              Importer un rapport iVMS
            </a>
          </div>
        ) : (
          <div className="bg-white shadow rounded-lg overflow-hidden">
            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-gray-200">
                <thead className="bg-gray-50">
                  <tr>
                    <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                      ID iVMS
                    </th>
                    <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                      Nom iVMS
                    </th>
                    <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider min-w-[220px]">
                      Utilisateur système
                    </th>
                    <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                      Fonction
                    </th>
                    <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                      Service (droits)
                    </th>
                    <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                      Lecteur
                    </th>
                  </tr>
                </thead>
                <tbody className="bg-white divide-y divide-gray-200">
                  {users.map((user) => (
                    <tr key={user.id} className="hover:bg-gray-50">
                      <td className="px-4 py-3 whitespace-nowrap">
                        <div className="text-sm font-medium text-gray-900">
                          {user.employee_no}
                        </div>
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <div className="text-sm text-gray-900">
                          {displayName(user)}
                        </div>
                      </td>
                      <td className="px-4 py-3 min-w-[220px]">
                        <AutocompleteSelect
                          options={optionsForRow(user)}
                          value={user.system_user_id || null}
                          onChange={(v) =>
                            void handleLink(
                              user.id,
                              v == null || v === '' ? null : String(v)
                            )
                          }
                          placeholder="Lier à un utilisateur…"
                          disabled={linkingId === user.id}
                          loading={sysLoading || linkingId === user.id}
                          className="text-sm"
                        />
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap text-sm text-gray-700">
                        {user.system_user?.fonction || (
                          <span className="text-gray-400">—</span>
                        )}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        {(() => {
                          const dept = displayDepartment(user);
                          return dept ? (
                            <span
                              className={`inline-flex px-2 py-1 text-xs font-semibold rounded-full ${getDepartmentColor(dept)}`}
                            >
                              {dept}
                            </span>
                          ) : (
                            <span className="text-sm text-gray-400">—</span>
                          );
                        })()}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap text-sm text-gray-900">
                        {user.device_ip}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {!loading && users.length > 0 && (
          <Pagination
            currentPage={currentPage}
            totalPages={totalPages}
            totalItems={totalItems}
            itemsPerPage={itemsPerPage}
            onPageChange={handlePageChange}
            onItemsPerPageChange={handleItemsPerPageChange}
            loading={loading}
          />
        )}
      </div>
    </PersonnelLayout>
  );
};

export default ACSUsersPage;
