import { useMemo, useState } from 'react';
import { CheckCircle2, Clock, KeyRound, Lock, Mail, Search, ShieldCheck, UserRound } from 'lucide-react';
import type { ManagerInvite, UserAccount } from '../../types';
import { EmptyState } from '../QueryState';
import { Badge, Panel, PanelHeader, PLAN_LABELS, ROLE_LABELS, StatusBadge, formatDateTime, roleTone } from './ui';

interface Props {
  users: UserAccount[];
  managerInvites: ManagerInvite[];
}

const PERMISSIONS = [
  { key: 'canManageTeam', label: 'Gérer l’équipe', owner: true, manager: false, cashier: false },
  { key: 'canManagePricing', label: 'Gérer les tarifs', owner: true, manager: false, cashier: false },
  { key: 'canViewProfit', label: 'Voir les résultats', owner: true, manager: false, cashier: false },
  { key: 'canCloseCash', label: 'Clôturer la caisse', owner: true, manager: false, cashier: false },
  { key: 'canDeleteTickets', label: 'Supprimer les tickets', owner: true, manager: false, cashier: false },
  { key: 'canCollectPayment', label: 'Encaisser', owner: true, manager: true, cashier: true },
] as const;

export function SuperAdminAccessCenter({ users, managerInvites }: Props) {
  const [query, setQuery] = useState('');
  const filteredUsers = useMemo(() => {
    const normalized = query.trim().toLocaleLowerCase('fr-FR');
    if (!normalized) return users;
    return users.filter((user) => [user.fullName, user.email, ROLE_LABELS[user.role], user.city]
      .join(' ')
      .toLocaleLowerCase('fr-FR')
      .includes(normalized));
  }, [users, query]);
  const pendingInvites = managerInvites.filter((invite) => invite.status === 'pending');
  const roleCounts = (['super_admin', 'owner', 'manager', 'cashier'] as const).map((role) => ({
    role,
    count: users.filter((user) => user.role === role).length,
  }));

  return (
    <div className="min-w-0 space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="mb-1 flex items-center gap-2 text-xs font-semibold text-violet-700"><ShieldCheck className="h-4 w-4" />Sécurité & administration</div>
          <h1 className="font-display text-2xl font-extrabold tracking-tight text-slate-900 sm:text-3xl">Accès & rôles</h1>
          <p className="mt-1 text-sm text-slate-500">Consultez les identités, les rôles et les invitations de l’équipe.</p>
        </div>
        <Badge tone="violet"><Lock className="mr-1 h-3.5 w-3.5" />Lecture seule</Badge>
      </div>

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        {roleCounts.map(({ role, count }) => (
          <Panel key={role} className="p-4">
            <div className="flex items-center justify-between gap-2"><span className="text-xs font-semibold text-slate-500">{ROLE_LABELS[role]}</span><Badge tone={roleTone(role)}>{count}</Badge></div>
            <p className="mt-3 font-display text-2xl font-extrabold text-slate-900">{count}</p>
            <p className="mt-1 text-[0.6875rem] text-slate-400">profil(s) avec ce rôle</p>
          </Panel>
        ))}
      </div>

      <div className="grid grid-cols-1 items-start gap-6 xl:grid-cols-[minmax(0,1fr)_360px]">
        <Panel className="overflow-hidden">
          <PanelHeader title="Annuaire des accès" description="Profils Supabase visibles pour le webmaster." />
          <div className="border-b border-slate-100 p-4">
            <label className="relative block"><Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" /><input type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Rechercher un nom, e-mail ou rôle…" className="min-h-[44px] w-full rounded-xl border border-slate-300 py-2.5 pl-9 pr-3 text-sm outline-none focus:border-sky-600" /></label>
          </div>
          <div className="divide-y divide-slate-100">
            {filteredUsers.length === 0 ? <div className="p-5"><EmptyState title="Aucun accès trouvé" message="Modifiez votre recherche." /></div> : filteredUsers.map((user) => (
              <div key={user.id} className="flex flex-wrap items-center gap-3 px-5 py-4">
                <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-slate-100 text-slate-600"><UserRound className="h-4 w-4" /></span>
                <div className="min-w-0 flex-1"><p className="truncate text-sm font-bold text-slate-900">{user.fullName}</p><p className="mt-1 truncate text-xs text-slate-500">{user.email}</p></div>
                <div className="flex flex-wrap items-center gap-2"><Badge tone={roleTone(user.role)}>{ROLE_LABELS[user.role]}</Badge><Badge tone="slate">{PLAN_LABELS[user.plan]}</Badge><StatusBadge status={user.status} /></div>
              </div>
            ))}
          </div>
        </Panel>

        <div className="min-w-0 space-y-5">
          <Panel>
            <PanelHeader title="Matrice des permissions" description="Droits de référence du modèle de rôles." />
            <div className="webmaster-table-scroll" tabIndex={0} role="region" aria-label="Matrice des permissions">
              <table className="w-full min-w-[330px] text-left text-[0.6875rem]">
                <thead><tr className="border-b border-slate-100 bg-slate-50 text-slate-500"><th className="px-4 py-3">Permission</th><th className="px-3 py-3 text-center">Owner</th><th className="px-3 py-3 text-center">Gérant</th><th className="px-3 py-3 text-center">Caissier</th></tr></thead>
                <tbody className="divide-y divide-slate-100">
                  {PERMISSIONS.map((permission) => (
                    <tr key={permission.key}><td className="px-4 py-3 text-slate-600">{permission.label}</td>{([permission.owner, permission.manager, permission.cashier] as boolean[]).map((allowed, index) => <td key={index} className="px-3 py-3 text-center">{allowed ? <CheckCircle2 className="mx-auto h-4 w-4 text-emerald-600" /> : <span className="text-slate-300">—</span>}</td>)}</tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="border-t border-slate-100 px-4 py-3 text-[0.6875rem] leading-relaxed text-slate-500">Les permissions effectives d’un gérant/caissier peuvent être plus restreintes par son profil et son invitation.</p>
          </Panel>

          <Panel>
            <PanelHeader title="Invitations en attente" description={`${pendingInvites.length} invitation(s) à accepter.`} action={<Clock className="h-4 w-4 text-amber-500" />} />
            <div className="divide-y divide-slate-100">
              {pendingInvites.length === 0 ? <p className="p-5 text-center text-xs text-slate-500">Aucune invitation en attente.</p> : pendingInvites.map((invite) => (
                <div key={invite.id} className="px-4 py-3">
                  <div className="flex items-start gap-2"><Mail className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" /><div className="min-w-0"><p className="truncate text-xs font-bold text-slate-800">{invite.email}</p><p className="mt-1 text-[0.6875rem] text-slate-500">{invite.role === 'manager' ? 'Gérant' : 'Caissier'} · {invite.status === 'pending' ? 'En attente' : invite.status}</p></div></div>
                  {invite.expiresAt && <p className="mt-2 text-[0.6875rem] text-slate-400">Expire le {formatDateTime(invite.expiresAt)}</p>}
                </div>
              ))}
            </div>
          </Panel>
        </div>
      </div>

      <div className="flex items-start gap-3 rounded-2xl border border-violet-100 bg-violet-50 p-4 text-xs leading-relaxed text-violet-800"><KeyRound className="mt-0.5 h-4 w-4 shrink-0" /><div><p className="font-bold">Attribution des rôles protégée</p><p className="mt-1">Pour éviter une élévation de privilèges depuis le navigateur, la création d’un webmaster et la modification de son rôle se font dans Supabase Auth / SQL Editor par un administrateur autorisé. Cette vue ne propose aucune mutation de rôle.</p></div></div>
    </div>
  );
}
