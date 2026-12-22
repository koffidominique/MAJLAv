import { useEffect, useState } from 'react';
import { LockKeyhole, Save, ShieldCheck, UserRound } from 'lucide-react';
import { GRANULAR_PERMISSION_DESCRIPTORS, PERMISSION_GROUP_LABELS, type PermissionGroup } from '../../lib/permissions';
import { normalizePermissions } from '../../lib/permissions';
import type { ManagerPermissions, UserAccount } from '../../types';

interface Props {
  employees: UserAccount[];
  canEdit: boolean;
  onUpdate: (employeeId: string, permissions: ManagerPermissions) => Promise<void> | void;
}

const groups: PermissionGroup[] = ['cash', 'pricing', 'team'];

export function TeamPermissionsPanel({ employees, canEdit, onUpdate }: Props) {
  const [savingId, setSavingId] = useState('');
  const [error, setError] = useState('');
  const [savedId, setSavedId] = useState('');
  const [drafts, setDrafts] = useState<Record<string, ManagerPermissions>>({});

  useEffect(() => {
    setDrafts((current) => {
      let next = current;
      employees.forEach((employee) => {
        if (!next[employee.id]) {
          if (next === current) next = { ...current };
          next[employee.id] = normalizePermissions(employee.permissions, employee.role);
        }
      });
      return next;
    });
  }, [employees]);

  const save = async (employee: UserAccount, permissions: ManagerPermissions) => {
    setSavingId(employee.id);
    setError('');
    setSavedId('');
    try {
      await onUpdate(employee.id, permissions);
      setSavedId(employee.id);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'La mise à jour des droits a échoué.');
    } finally {
      setSavingId('');
    }
  };

  return (
    <section className="surface-elevated space-y-5 rounded-2xl p-5" aria-labelledby="team-permissions-title">
      <div className="flex items-start gap-3">
        <div className="rounded-xl bg-violet-50 p-3 text-violet-700"><ShieldCheck className="h-5 w-5" /></div>
        <div>
          <h2 id="team-permissions-title" className="font-display text-base font-bold text-slate-900">Permissions des employés</h2>
          <p className="mt-1 max-w-3xl text-xs leading-relaxed text-slate-500">Choisissez précisément qui peut accéder à la caisse, encaisser ou modifier les tarifs. Les changements s’appliquent au compte de l’employé sur cette équipe.</p>
        </div>
      </div>

      {!canEdit && <p className="flex items-center gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800"><LockKeyhole className="h-4 w-4 shrink-0" />Seul le propriétaire de la station peut modifier ces permissions.</p>}
      {error && <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-700">{error}</p>}
      {employees.length === 0 ? (
        <p className="rounded-xl border border-dashed border-slate-300 p-6 text-center text-sm text-slate-500">Aucun gérant ou caissier actif à configurer. Invitez un membre depuis l’onglet Paie & invitations.</p>
      ) : (
        <div className="space-y-4">
          {employees.map((employee) => {
            const permissions = drafts[employee.id] ?? normalizePermissions(employee.permissions, employee.role);
            return (
              <article key={employee.id} className="rounded-2xl border border-slate-200 bg-white p-4">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3">
                  <div className="flex min-w-0 items-center gap-3">
                    <div className="rounded-full bg-slate-100 p-2 text-slate-600"><UserRound className="h-4 w-4" /></div>
                    <div className="min-w-0">
                      <p className="truncate text-sm font-bold text-slate-900">{employee.fullName || employee.email}</p>
                      <p className="truncate text-xs text-slate-500">{employee.email} · {employee.role === 'cashier' ? 'Caissier' : 'Gérant'}</p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    {savedId === employee.id && <span role="status" className="text-xs font-semibold text-emerald-700">Enregistré</span>}
                    <button type="button" disabled={!canEdit || savingId === employee.id} onClick={() => void save(employee, permissions)} className="inline-flex min-h-[38px] items-center gap-2 rounded-lg bg-slate-900 px-3 py-2 text-xs font-bold text-white disabled:cursor-not-allowed disabled:opacity-40">
                      <Save className="h-3.5 w-3.5" />{savingId === employee.id ? 'Enregistrement…' : 'Enregistrer'}
                    </button>
                  </div>
                </div>
                <div className="mt-3 grid gap-4 lg:grid-cols-3">
                  {groups.map((group) => (
                    <fieldset key={group} className="space-y-2">
                      <legend className="mb-2 text-[0.6875rem] font-extrabold uppercase tracking-wide text-slate-500">{PERMISSION_GROUP_LABELS[group]}</legend>
                      {GRANULAR_PERMISSION_DESCRIPTORS.filter((item) => item.group === group).map((permission) => (
                        <label key={permission.key} className="flex cursor-pointer items-start gap-2.5 rounded-lg p-2 hover:bg-slate-50">
                          <input type="checkbox" disabled={!canEdit || savingId === employee.id} checked={Boolean(permissions[permission.key])} onChange={(event) => {
                            setSavedId('');
                            const next = { ...permissions, [permission.key]: event.target.checked };
                            // Reading cash and closing the day are separate grants; closing still requires cash access.
                            if (permission.key === 'canAccessCash' && !event.target.checked) next.canCloseCash = false;
                            if (permission.key === 'canCloseCash' && event.target.checked) next.canAccessCash = true;
                            setDrafts((current) => ({ ...current, [employee.id]: next }));
                          }} className="mt-0.5 h-4 w-4 shrink-0 rounded border-slate-300 text-sky-700 focus:ring-sky-600 disabled:opacity-50" />
                          <span><span className="block text-xs font-bold text-slate-800">{permission.label}</span><span className="mt-0.5 block text-[0.625rem] leading-relaxed text-slate-500">{permission.description}</span></span>
                        </label>
                      ))}
                    </fieldset>
                  ))}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
