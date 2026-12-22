import { useState, type FormEvent } from 'react';
import { Plus, Users, UserCheck, Phone, ArrowUpRight, Lock, Trash2 } from 'lucide-react';
import type { ManagerPermissions, PlanDefinition, Station, UserAccount, Washer } from '../types';
import { TeamPermissionsPanel } from './settings/TeamPermissionsPanel';
import { formatFCFA } from '../utils/format';
import { stationSchema, washerSchema } from '../lib/validation/schemas';
import { EmptyState } from './QueryState';

interface Props {
  station: Station;
  washers: Washer[];
  plan: PlanDefinition;
  onAddWasher: (data: {
    fullName: string;
    phone: string;
    specialty: string;
    commissionPercent: number;
  }) => void;
  onRemoveWasher: (washerId: string) => void;
  onToggleWasherStatus: (washerId: string) => void;
  onUpdateManager: (managerName: string, managerPhone: string) => void;
  onUpgradeClick: () => void;
  employees: UserAccount[];
  canEditPermissions: boolean;
  onUpdateEmployeePermissions: (employeeId: string, permissions: ManagerPermissions) => Promise<void> | void;
}

export function TeamView({
  station,
  washers,
  plan,
  onAddWasher,
  onRemoveWasher,
  onToggleWasherStatus,
  onUpdateManager,
  onUpgradeClick,
  employees,
  canEditPermissions,
  onUpdateEmployeePermissions,
}: Props) {
  const [showAdd, setShowAdd] = useState(false);
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('+225 ');
  const [specialty, setSpecialty] = useState('Lavage complet');
  const [commissionPercent, setCommissionPercent] = useState(station.commissionRate);
  const [formError, setFormError] = useState('');

  const [editManager, setEditManager] = useState(false);
  const [managerName, setManagerName] = useState(station.managerName);
  const [managerPhone, setManagerPhone] = useState(station.managerPhone);

  const canAddWasher = plan.maxWashers === -1 || washers.length < plan.maxWashers;
  const totalCommissions = washers.reduce((sum, w) => sum + w.earnedToday, 0);

  const handleCreateWasher = (e: FormEvent) => {
    e.preventDefault();
    setFormError('');
    if (!canAddWasher) return;
    const candidate = {
      fullName: fullName.trim(),
      phone: phone.trim(),
      specialty: specialty.trim(),
      commissionPercent,
    };
    const validation = washerSchema.safeParse(candidate);
    if (!validation.success) {
      setFormError(validation.error.issues[0]?.message ?? 'Informations du laveur invalides.');
      return;
    }
    onAddWasher(candidate);
    setFullName('');
    setPhone('+225 ');
    setShowAdd(false);
  };

  const handleSaveManager = (e: FormEvent) => {
    e.preventDefault();
    setFormError('');
    const validation = stationSchema.safeParse({
      ...station,
      managerName: managerName.trim(),
      managerPhone: managerPhone.trim(),
    });
    if (!validation.success) {
      setFormError(validation.error.issues[0]?.message ?? 'Informations du gérant invalides.');
      return;
    }
    onUpdateManager(managerName.trim(), managerPhone.trim());
    setEditManager(false);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-extrabold tracking-tight text-slate-900">
            Laveurs & gérant de station
          </h1>
          <p className="text-sm text-slate-600 tabular-nums">
            {washers.length} laveur{washers.length > 1 ? 's' : ''} enregistré{washers.length > 1 ? 's' : ''}
            {plan.maxWashers !== -1
              ? ` sur ${plan.maxWashers} autorisés (Plan ${plan.name})`
              : ' · Laveurs illimités (Plan Pro)'}
          </p>
        </div>
        {canAddWasher ? (
          <button
            type="button"
            onClick={() => setShowAdd((v) => !v)}
            className="inline-flex items-center gap-2 rounded-lg bg-sky-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-sky-800 whitespace-nowrap"
          >
            <Plus className="h-4 w-4" />
            Ajouter un laveur
          </button>
        ) : (
          <button
            type="button"
            onClick={onUpgradeClick}
            className="inline-flex items-center gap-2 rounded-lg bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white hover:bg-slate-800 whitespace-nowrap"
          >
            <ArrowUpRight className="h-4 w-4" />
            Limite atteinte · Passer au Pro
          </button>
        )}
      </div>

      {formError && <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-700">{formError}</p>}

      {/* Quota Bar */}
      {plan.maxWashers !== -1 && (
        <div className="surface-elevated rounded-2xl p-4 flex flex-wrap items-center justify-between gap-4">
          <div className="min-w-0 flex-1">
            <div className="flex items-center justify-between text-xs mb-1.5">
              <span className="font-semibold text-slate-800">
                Quota laveurs · {plan.name}
              </span>
              <span className="font-mono font-bold text-slate-900 tabular-nums">
                {washers.length} / {plan.maxWashers}
              </span>
            </div>
            <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100">
              <div
                className={`h-full rounded-full ${
                  washers.length >= plan.maxWashers ? 'bg-amber-500' : 'bg-sky-600'
                }`}
                style={{ width: `${Math.min(100, (washers.length / plan.maxWashers) * 100)}%` }}
              />
            </div>
          </div>
          <button
            type="button"
            onClick={onUpgradeClick}
            className="text-xs font-semibold text-sky-700 hover:text-sky-800 whitespace-nowrap"
          >
            Débloquer illimité
          </button>
        </div>
      )}

      {/* Manager Card */}
      <section className="surface-elevated rounded-2xl p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-sky-50 text-sky-700">
              <UserCheck className="h-5 w-5" />
            </div>
            <div>
              <p className="text-xs font-medium text-slate-500">
                Gérant principal · {plan.maxManagers} gérant{plan.maxManagers > 1 ? 's' : ''} inclus
              </p>
              <h2 className="font-display text-base font-bold text-slate-900">
                {station.managerName || 'Non renseigné'}
              </h2>
              <p className="text-xs text-slate-500">{station.managerPhone || 'Aucun numéro'}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              setManagerName(station.managerName);
              setManagerPhone(station.managerPhone);
              setEditManager((v) => !v);
            }}
            className="rounded-lg border border-slate-300 px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap"
          >
            {editManager ? 'Annuler' : 'Modifier le gérant'}
          </button>
        </div>

        {editManager && (
          <form onSubmit={handleSaveManager} className="mt-4 pt-4 border-t border-slate-100 flex flex-col sm:flex-row sm:items-end gap-3">
            <div className="flex-1 min-w-0">
              <label className="block text-xs font-medium text-slate-600 mb-1">Nom du gérant</label>
              <input
                type="text"
                required
                value={managerName}
                onChange={(e) => setManagerName(e.target.value)}
                className="w-full min-h-[44px] rounded-xl border border-slate-300 px-3 py-2 text-sm outline-none focus:border-sky-600"
              />
            </div>
            <div className="flex-1 min-w-0">
              <label className="block text-xs font-medium text-slate-600 mb-1">Téléphone</label>
              <input
                type="tel"
                required
                value={managerPhone}
                onChange={(e) => setManagerPhone(e.target.value)}
                className="w-full min-h-[44px] rounded-xl border border-slate-300 px-3 py-2 text-sm outline-none focus:border-sky-600"
              />
            </div>
            <button
              type="submit"
              className="w-full sm:w-auto min-h-[44px] rounded-xl bg-slate-900 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-800 whitespace-nowrap"
            >
              Enregistrer
            </button>
          </form>
        )}
      </section>

      <TeamPermissionsPanel employees={employees} canEdit={canEditPermissions} onUpdate={onUpdateEmployeePermissions} />

      {/* Add Washer Form */}
      {showAdd && canAddWasher && (
        <form onSubmit={handleCreateWasher} className="bg-white border border-sky-200 rounded-xl p-5 animate-slide-up">
          <h3 className="font-display text-sm font-bold text-slate-900 mb-3">Nouveau laveur</h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Nom complet *</label>
              <input
                type="text"
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="Ex. Konaté Ali"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-sky-600"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Téléphone CI</label>
              <input
                type="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="+225 07..."
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-sky-600"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Spécialité</label>
              <select
                value={specialty}
                onChange={(e) => setSpecialty(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-sky-600"
              >
                <option>Lavage complet</option>
                <option>Haute pression & 4x4</option>
                <option>Intérieur & finition</option>
                <option>Polish & cire</option>
                <option>Lavage moteur</option>
                <option>Motos & tricycles</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                Commission (%) {plan.hasCommissions ? '' : '· Pro'}
              </label>
              <input
                type="number"
                min={0}
                max={60}
                disabled={!plan.hasCommissions}
                value={commissionPercent}
                onChange={(e) => setCommissionPercent(Number(e.target.value))}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm tabular-nums outline-none focus:border-sky-600 disabled:bg-slate-100"
              />
            </div>
          </div>
          <div className="mt-4 flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowAdd(false)}
              className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              Annuler
            </button>
            <button
              type="submit"
              className="rounded-lg bg-sky-700 px-4 py-2 text-xs font-semibold text-white hover:bg-sky-800"
            >
              Enregistrer le laveur
            </button>
          </div>
        </form>
      )}

      {/* Washers Table */}
      <div className="surface-elevated rounded-2xl overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-2 px-5 py-4 border-b border-slate-100">
          <div className="flex items-center gap-2">
            <Users className="h-4 w-4 text-slate-500" />
            <h2 className="font-display text-base font-bold text-slate-900">Équipe de lavage</h2>
          </div>
          {plan.hasCommissions ? (
            <span className="text-xs font-semibold text-slate-700 tabular-nums">
              Commissions du jour : <span className="font-mono">{formatFCFA(totalCommissions)}</span>
            </span>
          ) : (
            <button
              type="button"
              onClick={onUpgradeClick}
              className="inline-flex items-center gap-1 text-xs font-medium text-amber-700 hover:text-amber-800"
            >
              <Lock className="h-3.5 w-3.5" />
              Commissions auto réservées au Plan Pro
            </button>
          )}
        </div>
        {/* Mobile-first Washer Cards */}
        <div className="md:hidden divide-y divide-slate-100">
          {washers.map((w) => (
            <div key={w.id} className="p-4 space-y-2.5">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-sm font-bold text-slate-900 truncate">{w.fullName}</p>
                  <p className="text-xs text-slate-500">{w.specialty}</p>
                  <p className="inline-flex items-center gap-1 text-xs text-slate-500 mt-0.5">
                    <Phone className="h-3 w-3" />
                    {w.phone || '—'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onRemoveWasher(w.id)}
                  aria-label="Retirer le laveur"
                  className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-xl border border-slate-200 text-slate-400 hover:bg-red-50 hover:text-red-600"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
              <div className="flex items-center justify-between gap-2 pt-1 text-xs">
                <button
                  type="button"
                  onClick={() => onToggleWasherStatus(w.id)}
                  className={`min-h-[36px] rounded-lg border px-3 py-1.5 font-bold ${
                    w.status === 'disponible'
                      ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                      : w.status === 'occupe'
                        ? 'border-sky-200 bg-sky-50 text-sky-700'
                        : 'border-slate-200 bg-slate-50 text-slate-600'
                  }`}
                >
                  {w.status === 'disponible'
                    ? 'Disponible'
                    : w.status === 'occupe'
                      ? 'En baie'
                      : 'En repos'}
                </button>
                <div className="text-right font-mono tabular-nums">
                  <p className="font-bold text-slate-900">{w.washesToday} lav.</p>
                  {plan.hasCommissions && (
                    <p className="text-[0.6875rem] font-semibold text-emerald-700">
                      {formatFCFA(w.earnedToday)} ({w.commissionPercent}%)
                    </p>
                  )}
                </div>
              </div>
            </div>
          ))}
        </div>

        {washers.length === 0 && <EmptyState title="Aucune équipe" message="Ajoutez un premier laveur pour suivre les commissions et la disponibilité." />}

        <div className="hidden md:block overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-semibold text-slate-600">
                <th className="py-3 px-4">Laveur</th>
                <th className="py-3 px-4">Spécialité</th>
                <th className="py-3 px-4">Disponibilité</th>
                <th className="py-3 px-4 text-right">Lavages du jour</th>
                <th className="py-3 px-4 text-right">Commission</th>
                <th className="py-3 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {washers.map((w) => (
                <tr key={w.id} className="hover:bg-slate-50/70">
                  <td className="py-3 px-4">
                    <div className="font-semibold text-slate-900">{w.fullName}</div>
                    <div className="inline-flex items-center gap-1 text-xs text-slate-500">
                      <Phone className="h-3 w-3" />
                      {w.phone || '—'}
                    </div>
                  </td>
                  <td className="py-3 px-4 text-xs text-slate-600">{w.specialty}</td>
                  <td className="py-3 px-4">
                    <button
                      type="button"
                      onClick={() => onToggleWasherStatus(w.id)}
                      className={`text-xs font-semibold hover:underline ${
                        w.status === 'disponible'
                          ? 'text-emerald-700'
                          : w.status === 'occupe'
                            ? 'text-sky-700'
                            : 'text-slate-500'
                      }`}
                    >
                      {w.status === 'disponible'
                        ? 'Disponible'
                        : w.status === 'occupe'
                          ? 'En baie'
                          : 'En repos'}
                    </button>
                  </td>
                  <td className="py-3 px-4 text-right font-mono text-xs font-semibold tabular-nums text-slate-900">
                    {w.washesToday}
                  </td>
                  <td className="py-3 px-4 text-right font-mono text-xs tabular-nums">
                    {plan.hasCommissions ? (
                      <span className="font-semibold text-emerald-700">
                        {formatFCFA(w.earnedToday)} ({w.commissionPercent}%)
                      </span>
                    ) : (
                      <span className="text-slate-400">Plan Pro</span>
                    )}
                  </td>
                  <td className="py-3 px-4 text-right">
                    <button
                      type="button"
                      onClick={() => onRemoveWasher(w.id)}
                      title="Retirer le laveur"
                      className="rounded-md p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
