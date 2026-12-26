import { useMemo, useState, type FormEvent } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Pencil,
  Plus,
  Search,
  Trash2,
  Wrench,
  X,
  XCircle,
} from 'lucide-react';
import { VEHICLE_CATEGORIES } from '../../constants';
import type {
  CompatibilityStatus,
  EquipmentStatus,
  ServiceDefinition,
  ServiceSupplement,
  StationEquipment,
  VehicleCategoryDefinition,
  VehicleType,
} from '../../types';
import { formatFCFA, generateId } from '../../utils/format';
import {
  getServiceCompatibilityStatus,
  getServicesUsingEquipment,
  toIntegerFcfa,
} from '../../lib/pricingEngine';

const COMPAT_OPTIONS: Array<{ value: CompatibilityStatus; label: string; tone: string }> = [
  { value: 'yes', label: 'Oui', tone: 'bg-emerald-50 text-emerald-800 border-emerald-200' },
  { value: 'conditional', label: 'Conditionnel', tone: 'bg-sky-50 text-sky-800 border-sky-200' },
  { value: 'on_quote', label: 'Sur devis', tone: 'bg-amber-50 text-amber-800 border-amber-200' },
  { value: 'no', label: 'Non', tone: 'bg-slate-100 text-slate-500 border-slate-200' },
];

export function CompatibilityMatrixTab({
  services,
  vehicleCategories: vehicleCategoriesProp,
  canManage,
  onSetCompatibility,
}: {
  services: ServiceDefinition[];
  vehicleCategories?: VehicleCategoryDefinition[];
  canManage: boolean;
  onSetCompatibility: (serviceId: string, vehicleType: VehicleType, status: CompatibilityStatus) => void;
}) {
  const vehicleCategories = useMemo(
    () => (vehicleCategoriesProp && vehicleCategoriesProp.length > 0 ? vehicleCategoriesProp : VEHICLE_CATEGORIES),
    [vehicleCategoriesProp]
  );
  const [query, setQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('all');

  const activeServices = useMemo(() => {
    const q = query.trim().toLocaleLowerCase('fr-FR');
    return services
      .filter((s) => !s.archived)
      .filter((s) => categoryFilter === 'all' || s.category === categoryFilter)
      .filter((s) => !q || `${s.name} ${s.category}`.toLocaleLowerCase('fr-FR').includes(q));
  }, [services, query, categoryFilter]);

  const categories = useMemo(
    () => [...new Set(services.filter((s) => !s.archived).map((s) => s.category))],
    [services]
  );

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
        <label className="relative block min-w-[200px] flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Rechercher une prestation…"
            className="w-full rounded-xl border border-slate-300 py-2 pl-9 pr-3 text-xs outline-none focus:border-sky-600"
          />
        </label>
        <select
          value={categoryFilter}
          onChange={(event) => setCategoryFilter(event.target.value)}
          className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs"
        >
          <option value="all">Toutes les catégories</option>
          {categories.map((cat) => <option key={cat} value={cat}>{cat}</option>)}
        </select>
        <div className="flex flex-wrap items-center gap-1.5 text-[0.625rem] font-semibold">
          {COMPAT_OPTIONS.map((opt) => (
            <span key={opt.value} className={`rounded-md border px-2 py-0.5 ${opt.tone}`}>
              {opt.label}
            </span>
          ))}
        </div>
      </div>

      <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-xs">
        <table className="w-full min-w-[820px] text-left text-xs">
          <thead className="bg-slate-50 text-[0.6875rem] font-bold uppercase tracking-wide text-slate-500">
            <tr>
              <th className="sticky left-0 z-10 bg-slate-50 px-4 py-3">Prestation</th>
              {vehicleCategories.map((vehicle) => (
                <th key={vehicle.id} className="px-2.5 py-3 text-center whitespace-nowrap">
                  {vehicle.shortLabel}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {activeServices.map((service) => (
              <tr key={service.id} className="group hover:bg-slate-50/60">
                <td className="sticky left-0 z-10 bg-white px-4 py-2.5 group-hover:bg-slate-50/60">
                  <p className="font-semibold text-slate-900">{service.name}</p>
                  <p className="text-[0.625rem] text-slate-500">{service.category}</p>
                </td>
                {vehicleCategories.map((vehicle) => {
                  const status = getServiceCompatibilityStatus(service, vehicle.id);
                  const style = COMPAT_OPTIONS.find((opt) => opt.value === status) ?? COMPAT_OPTIONS[3]!;
                  return (
                    <td key={vehicle.id} className="px-2 py-2 text-center">
                      <select
                        disabled={!canManage}
                        aria-label={`${service.name} compatibilité ${vehicle.label}`}
                        value={status}
                        onChange={(event) =>
                          onSetCompatibility(service.id, vehicle.id, event.target.value as CompatibilityStatus)
                        }
                        className={`rounded-lg border px-2 py-1 text-[0.6875rem] font-bold outline-none disabled:opacity-70 ${style.tone}`}
                      >
                        {COMPAT_OPTIONS.map((opt) => (
                          <option key={opt.value} value={opt.value}>{opt.label}</option>
                        ))}
                      </select>
                    </td>
                  );
                })}
              </tr>
            ))}
            {activeServices.length === 0 && (
              <tr>
                <td colSpan={vehicleCategories.length + 1} className="px-4 py-8 text-center text-xs text-slate-500">
                  Aucune prestation ne correspond à ce filtre.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

const EQUIPMENT_STATUS_META: Record<EquipmentStatus, { label: string; badge: string; icon: typeof CheckCircle2 }> = {
  operational: { label: 'Opérationnel', badge: 'bg-emerald-50 text-emerald-800 border-emerald-200', icon: CheckCircle2 },
  maintenance: { label: 'En maintenance', badge: 'bg-amber-50 text-amber-800 border-amber-200', icon: AlertTriangle },
  unavailable: { label: 'Indisponible', badge: 'bg-rose-50 text-rose-800 border-rose-200', icon: XCircle },
};

export function EquipmentManagerTab({
  equipments,
  services,
  canManage,
  onSaveEquipment,
  onDeleteEquipment,
}: {
  equipments: StationEquipment[];
  services: ServiceDefinition[];
  canManage: boolean;
  onSaveEquipment: (equipment: StationEquipment, isNew: boolean) => void;
  onDeleteEquipment: (equipment: StationEquipment) => void;
}) {
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [quantity, setQuantity] = useState(1);
  const [status, setStatus] = useState<EquipmentStatus>('operational');
  const [notes, setNotes] = useState('');
  const [formError, setFormError] = useState('');
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | EquipmentStatus>('all');
  const [expandedDeps, setExpandedDeps] = useState<Record<string, boolean>>({});
  const [editing, setEditing] = useState<StationEquipment | null>(null);

  const summary = useMemo(() => {
    let operational = 0;
    let maintenance = 0;
    let unavailable = 0;
    const blockedServiceIds = new Set<string>();
    for (const eq of equipments) {
      if (eq.status === 'operational' && eq.quantity > 0) operational += 1;
      else if (eq.status === 'maintenance') maintenance += 1;
      else unavailable += 1;
      if (eq.status !== 'operational' || eq.quantity <= 0) {
        for (const svc of getServicesUsingEquipment(eq.id, services).required) {
          blockedServiceIds.add(svc.id);
        }
      }
    }
    return { operational, maintenance, unavailable, blockedServices: blockedServiceIds.size };
  }, [equipments, services]);

  const filteredEquipments = useMemo(() => {
    const q = query.trim().toLocaleLowerCase('fr-FR');
    return equipments.filter((eq) => {
      if (statusFilter !== 'all' && eq.status !== statusFilter) return false;
      if (!q) return true;
      return `${eq.name} ${eq.description} ${eq.notes ?? ''}`.toLocaleLowerCase('fr-FR').includes(q);
    });
  }, [equipments, query, statusFilter]);

  const handleAdd = (event: FormEvent) => {
    event.preventDefault();
    const trimmedName = name.trim();
    if (!trimmedName) return;
    if (equipments.some((eq) => eq.name.trim().toLocaleLowerCase('fr-FR') === trimmedName.toLocaleLowerCase('fr-FR'))) {
      setFormError(`Un équipement nommé « ${trimmedName} » existe déjà.`);
      return;
    }
    onSaveEquipment(
      {
        id: generateId('eq'),
        name: trimmedName,
        description: description.trim(),
        quantity: Math.max(0, Math.min(999, Math.round(Number(quantity) || 0))),
        status,
        notes: notes.trim() || undefined,
        updatedAt: new Date().toISOString(),
      },
      true
    );
    setName('');
    setDescription('');
    setQuantity(1);
    setStatus('operational');
    setNotes('');
    setFormError('');
  };

  const handleSaveEdit = (event: FormEvent) => {
    event.preventDefault();
    if (!editing) return;
    const trimmedName = editing.name.trim();
    if (!trimmedName) return;
    onSaveEquipment(
      {
        ...editing,
        name: trimmedName,
        description: editing.description.trim(),
        quantity: Math.max(0, Math.min(999, Math.round(Number(editing.quantity) || 0))),
        notes: editing.notes?.trim() || undefined,
        updatedAt: new Date().toISOString(),
      },
      false
    );
    setEditing(null);
  };

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rounded-2xl border border-emerald-200 bg-emerald-50/60 p-3.5">
          <p className="text-[0.625rem] font-bold uppercase tracking-wider text-emerald-700">Opérationnels</p>
          <p className="mt-1 font-display text-2xl font-extrabold text-emerald-950">{summary.operational}</p>
        </div>
        <div className="rounded-2xl border border-amber-200 bg-amber-50/60 p-3.5">
          <p className="text-[0.625rem] font-bold uppercase tracking-wider text-amber-700">En maintenance</p>
          <p className="mt-1 font-display text-2xl font-extrabold text-amber-950">{summary.maintenance}</p>
        </div>
        <div className="rounded-2xl border border-rose-200 bg-rose-50/60 p-3.5">
          <p className="text-[0.625rem] font-bold uppercase tracking-wider text-rose-700">Indisponibles / Qté 0</p>
          <p className="mt-1 font-display text-2xl font-extrabold text-rose-950">{summary.unavailable}</p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-3.5">
          <p className="text-[0.625rem] font-bold uppercase tracking-wider text-slate-500">Prestations bloquées</p>
          <p className="mt-1 font-display text-2xl font-extrabold text-slate-900">{summary.blockedServices}</p>
        </div>
      </div>

      {canManage && (
        <form onSubmit={handleAdd} className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs space-y-2.5">
          <h3 className="font-display text-sm font-bold text-slate-900">Ajouter un équipement personnalisé</h3>
          {formError && (
            <p role="alert" className="rounded-lg bg-rose-50 px-3 py-1.5 text-xs font-medium text-rose-700">
              {formError}
            </p>
          )}
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-[1.5fr_2fr_100px_160px_auto]">
            <input
              required
              value={name}
              onChange={(event) => { setName(event.target.value); setFormError(''); }}
              placeholder="Ex. Pont élévateur, ozoneur…"
              className="rounded-xl border border-slate-300 px-3 py-2 text-xs"
            />
            <input
              value={description}
              onChange={(event) => setDescription(event.target.value)}
              placeholder="Description courte (optionnel)"
              className="rounded-xl border border-slate-300 px-3 py-2 text-xs"
            />
            <input
              type="number"
              min={0}
              max={999}
              value={quantity}
              onChange={(event) => setQuantity(Number(event.target.value))}
              aria-label="Quantité"
              className="rounded-xl border border-slate-300 px-3 py-2 font-mono text-xs"
            />
            <select
              value={status}
              onChange={(event) => setStatus(event.target.value as EquipmentStatus)}
              aria-label="Statut initial"
              className="rounded-xl border border-slate-300 bg-white px-2.5 py-2 text-xs"
            >
              <option value="operational">Opérationnel</option>
              <option value="maintenance">En maintenance</option>
              <option value="unavailable">Indisponible</option>
            </select>
            <button
              type="submit"
              className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-sky-700 px-4 py-2 text-xs font-bold text-white hover:bg-sky-800"
            >
              <Plus className="h-3.5 w-3.5" />
              Ajouter
            </button>
          </div>
          <input
            value={notes}
            onChange={(event) => setNotes(event.target.value)}
            placeholder="Note interne / suivi maintenance (optionnel)"
            className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs"
          />
        </form>
      )}

      {editing && canManage && (
        <form onSubmit={handleSaveEdit} className="rounded-2xl border border-sky-200 bg-sky-50/70 p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h3 className="font-display text-sm font-bold text-slate-900">Modifier l’équipement : {editing.name}</h3>
            <button type="button" onClick={() => setEditing(null)} aria-label="Fermer" className="rounded-lg p-1 text-slate-500 hover:bg-white">
              <X className="h-4 w-4" />
            </button>
          </div>
          <div className="grid gap-2.5 sm:grid-cols-2">
            <label className="text-xs font-semibold text-slate-700">
              Nom *
              <input
                required
                value={editing.name}
                onChange={(event) => setEditing({ ...editing, name: event.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-normal"
              />
            </label>
            <label className="text-xs font-semibold text-slate-700">
              Description
              <input
                value={editing.description}
                onChange={(event) => setEditing({ ...editing, description: event.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-normal"
              />
            </label>
            <label className="text-xs font-semibold text-slate-700 sm:col-span-2">
              Note de maintenance / suivi interne
              <input
                value={editing.notes ?? ''}
                onChange={(event) => setEditing({ ...editing, notes: event.target.value })}
                placeholder="Ex. Flexible remplacé le 15/12, révision prévue en février"
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-normal"
              />
            </label>
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setEditing(null)} className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700">Annuler</button>
            <button type="submit" className="rounded-lg bg-sky-700 px-3.5 py-1.5 text-xs font-bold text-white hover:bg-sky-800">Enregistrer</button>
          </div>
        </form>
      )}

      <div className="flex flex-wrap items-center gap-2.5">
        <label className="relative min-w-[200px] flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Rechercher un équipement…"
            className="w-full rounded-xl border border-slate-300 bg-white py-2 pl-9 pr-3 text-xs outline-none focus:border-sky-600"
          />
        </label>
        <select
          value={statusFilter}
          onChange={(event) => setStatusFilter(event.target.value as 'all' | EquipmentStatus)}
          aria-label="Filtrer par statut d’équipement"
          className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs outline-none focus:border-sky-600"
        >
          <option value="all">Tous les statuts</option>
          <option value="operational">Opérationnels</option>
          <option value="maintenance">En maintenance</option>
          <option value="unavailable">Indisponibles</option>
        </select>
      </div>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        {filteredEquipments.map((equipment) => {
          const deps = getServicesUsingEquipment(equipment.id, services);
          const isReady = equipment.status === 'operational' && equipment.quantity > 0;
          const meta = EQUIPMENT_STATUS_META[equipment.status];
          const Icon = meta.icon;
          const isExpanded = Boolean(expandedDeps[equipment.id]);
          const shownRequired = isExpanded ? deps.required : deps.required.slice(0, 6);
          const shownOptional = isExpanded ? deps.optional : deps.optional.slice(0, 4);
          return (
            <section
              key={equipment.id}
              className={`rounded-2xl border p-4 shadow-xs ${
                isReady ? 'border-slate-200 bg-white' : 'border-rose-200 bg-rose-50/40'
              }`}
            >
              <div className="flex items-start justify-between gap-3">
                <div className="flex min-w-0 items-start gap-2.5">
                  <span className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border ${meta.badge}`}>
                    <Wrench className="h-4 w-4" />
                  </span>
                  <div className="min-w-0">
                    <h3 className="truncate font-display text-sm font-bold text-slate-900">{equipment.name}</h3>
                    {equipment.description && (
                      <p className="mt-0.5 text-[0.6875rem] text-slate-500">{equipment.description}</p>
                    )}
                    {equipment.notes && (
                      <p className="mt-1 inline-flex items-center gap-1 rounded-md bg-amber-50 px-2 py-0.5 text-[0.625rem] font-medium text-amber-900">
                        Note : {equipment.notes}
                      </p>
                    )}
                  </div>
                </div>
                {canManage && (
                  <div className="flex shrink-0 items-center gap-1">
                    <button
                      type="button"
                      onClick={() => setEditing({ ...equipment })}
                      aria-label={`Modifier ${equipment.name}`}
                      className="rounded-lg p-1.5 text-slate-400 hover:bg-sky-50 hover:text-sky-700"
                    >
                      <Pencil className="h-4 w-4" />
                    </button>
                    {!equipment.sourceGlobalId && (
                      <button
                        type="button"
                        onClick={() => onDeleteEquipment(equipment)}
                        aria-label={`Supprimer ${equipment.name}`}
                        className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    )}
                  </div>
                )}
              </div>

              <div className="mt-3 flex flex-wrap items-center gap-2.5">
                <label className="flex items-center gap-1.5 text-xs font-semibold text-slate-600">
                  Qté :
                  <input
                    type="number"
                    min={0}
                    max={999}
                    disabled={!canManage}
                    aria-label={`Quantité ${equipment.name}`}
                    value={equipment.quantity}
                    onChange={(event) =>
                      onSaveEquipment(
                        { ...equipment, quantity: Math.max(0, Math.min(999, Math.round(Number(event.target.value) || 0))) },
                        false
                      )
                    }
                    className="w-16 rounded-lg border border-slate-300 bg-white px-2 py-1 font-mono text-xs"
                  />
                </label>

                <select
                  disabled={!canManage}
                  aria-label={`Statut ${equipment.name}`}
                  value={equipment.status}
                  onChange={(event) =>
                    onSaveEquipment({ ...equipment, status: event.target.value as EquipmentStatus }, false)
                  }
                  className={`rounded-lg border px-2.5 py-1 text-xs font-bold ${meta.badge}`}
                >
                  <option value="operational">Opérationnel</option>
                  <option value="maintenance">En maintenance</option>
                  <option value="unavailable">Indisponible</option>
                </select>

                <span className="inline-flex items-center gap-1 text-[0.6875rem] text-slate-500">
                  <Icon className="h-3.5 w-3.5" />
                  {isReady ? 'Autorise les prestations' : 'Bloque les prestations requises'}
                </span>
              </div>

              <div className="mt-3 rounded-xl bg-slate-50/90 p-2.5 text-[0.6875rem] space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <p className="font-semibold text-slate-700">
                    {deps.required.length} prestation(s) bloquée(s) si indisponible
                    {deps.optional.length > 0 ? ` · ${deps.optional.length} optionnelle(s)` : ''}
                  </p>
                  {(deps.required.length > 6 || deps.optional.length > 4) && (
                    <button
                      type="button"
                      onClick={() => setExpandedDeps((prev) => ({ ...prev, [equipment.id]: !isExpanded }))}
                      className="shrink-0 font-bold text-sky-700 hover:underline"
                    >
                      {isExpanded ? 'Réduire' : 'Voir tout'}
                    </button>
                  )}
                </div>
                {shownRequired.length > 0 && (
                  <p className="text-slate-600">
                    <span className="font-semibold text-slate-700">Requises : </span>
                    {shownRequired.map((s) => s.name).join(', ')}
                    {!isExpanded && deps.required.length > 6 ? ` +${deps.required.length - 6}` : ''}
                  </p>
                )}
                {shownOptional.length > 0 && (
                  <p className="text-slate-500">
                    <span className="font-semibold text-slate-600">Recommandées : </span>
                    {shownOptional.map((s) => s.name).join(', ')}
                    {!isExpanded && deps.optional.length > 4 ? ` +${deps.optional.length - 4}` : ''}
                  </p>
                )}
              </div>
            </section>
          );
        })}
        {filteredEquipments.length === 0 && (
          <p className="col-span-full rounded-2xl border border-dashed border-slate-200 py-10 text-center text-xs text-slate-500">
            Aucun équipement ne correspond à ce filtre.
          </p>
        )}
      </div>
    </div>
  );
}

export function SupplementsManagerTab({
  supplements,
  vehicleCategories: vehicleCategoriesProp,
  canManage,
  onSaveSupplement,
  onDeleteSupplement,
}: {
  supplements: ServiceSupplement[];
  vehicleCategories?: VehicleCategoryDefinition[];
  canManage: boolean;
  onSaveSupplement: (supplement: ServiceSupplement, isNew: boolean) => void;
  onDeleteSupplement: (supplement: ServiceSupplement) => void;
}) {
  const vehicleCategories = useMemo(
    () => (vehicleCategoriesProp && vehicleCategoriesProp.length > 0 ? vehicleCategoriesProp : VEHICLE_CATEGORIES),
    [vehicleCategoriesProp]
  );
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [pricingMode, setPricingMode] = useState<'fixed' | 'by_vehicle'>('fixed');
  const [amount, setAmount] = useState(1000);
  const [requiresApproval, setRequiresApproval] = useState(true);

  const handleAdd = (event: FormEvent) => {
    event.preventDefault();
    if (!name.trim()) return;
    const base = toIntegerFcfa(amount);
    const vehicleAmounts =
      pricingMode === 'by_vehicle'
        ? Object.fromEntries(
            vehicleCategories.map((v) => [v.id, Math.max(0, Math.round((base * v.multiplier) / 100) * 100)])
          )
        : undefined;
    onSaveSupplement(
      {
        id: generateId('sup'),
        name: name.trim(),
        description: description.trim() || undefined,
        pricingMode,
        amount: base,
        vehicleAmounts,
        enabled: true,
        requiresClientApproval: requiresApproval,
      },
      true
    );
    setName('');
    setDescription('');
    setAmount(1000);
    setRequiresApproval(true);
  };

  return (
    <div className="space-y-5">
      {canManage && (
        <form onSubmit={handleAdd} className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
          <h3 className="font-display text-sm font-bold text-slate-900">Créer un supplément configurable</h3>
          <div className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-[1.5fr_1.5fr_130px_120px_auto]">
            <input
              required
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder="Ex. Odeur persistante, sable plage…"
              className="rounded-xl border border-slate-300 px-3 py-2 text-xs"
            />
            <input
              value={description}
              onChange={(event) => setDescription(event.target.value)}
              placeholder="Détail visible sur le ticket"
              className="rounded-xl border border-slate-300 px-3 py-2 text-xs"
            />
            <select
              value={pricingMode}
              onChange={(event) => setPricingMode(event.target.value as 'fixed' | 'by_vehicle')}
              className="rounded-xl border border-slate-300 bg-white px-2.5 py-2 text-xs"
            >
              <option value="fixed">Prix fixe</option>
              <option value="by_vehicle">Par véhicule</option>
            </select>
            <input
              type="number"
              min={0}
              step={100}
              value={amount}
              onChange={(event) => setAmount(Number(event.target.value))}
              aria-label="Montant FCFA"
              className="rounded-xl border border-slate-300 px-3 py-2 font-mono text-xs"
            />
            <button
              type="submit"
              className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-sky-700 px-4 py-2 text-xs font-bold text-white hover:bg-sky-800"
            >
              <Plus className="h-3.5 w-3.5" />
              Ajouter
            </button>
          </div>
          <label className="mt-2.5 inline-flex items-center gap-2 text-xs text-slate-600">
            <input
              type="checkbox"
              checked={requiresApproval}
              onChange={(event) => setRequiresApproval(event.target.checked)}
            />
            Accord explicite du client requis avant facturation
          </label>
        </form>
      )}

      <div className="space-y-3">
        {supplements.map((supplement) => (
          <section key={supplement.id} className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="font-display text-sm font-bold text-slate-900">{supplement.name}</h3>
                  <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[0.625rem] font-semibold text-slate-600">
                    {supplement.pricingMode === 'by_vehicle' ? 'Par véhicule' : 'Fixe'}
                  </span>
                  {supplement.requiresClientApproval && (
                    <span className="rounded-md bg-amber-50 px-2 py-0.5 text-[0.625rem] font-semibold text-amber-800">
                      Accord client
                    </span>
                  )}
                </div>
                {supplement.description && (
                  <p className="mt-0.5 text-xs text-slate-500">{supplement.description}</p>
                )}
              </div>
              <div className="flex items-center gap-2.5">
                <label className="flex items-center gap-1.5 text-xs font-semibold text-slate-700">
                  <input
                    type="checkbox"
                    disabled={!canManage}
                    checked={supplement.enabled}
                    onChange={(event) =>
                      onSaveSupplement({ ...supplement, enabled: event.target.checked }, false)
                    }
                  />
                  Actif
                </label>
                {canManage && (
                  <button
                    type="button"
                    onClick={() => onDeleteSupplement(supplement)}
                    aria-label={`Supprimer ${supplement.name}`}
                    className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                )}
              </div>
            </div>

            {supplement.pricingMode === 'fixed' ? (
              <div className="mt-3 flex items-center gap-2 text-xs">
                <span className="font-semibold text-slate-600">Montant :</span>
                <input
                  type="number"
                  min={0}
                  step={100}
                  disabled={!canManage}
                  aria-label={`Montant ${supplement.name}`}
                  value={toIntegerFcfa(supplement.amount)}
                  onChange={(event) =>
                    onSaveSupplement({ ...supplement, amount: toIntegerFcfa(Number(event.target.value)) }, false)
                  }
                  className="w-28 rounded-lg border border-slate-300 px-2.5 py-1 font-mono text-xs"
                />
                <span className="text-slate-400">{formatFCFA(supplement.amount)}</span>
              </div>
            ) : (
              <div className="mt-3 grid grid-cols-2 gap-2.5 sm:grid-cols-6">
                {vehicleCategories.map((vehicle) => {
                  const val = toIntegerFcfa(supplement.vehicleAmounts?.[vehicle.id] ?? supplement.amount);
                  return (
                    <label key={vehicle.id} className="text-[0.6875rem] font-semibold text-slate-600">
                      {vehicle.shortLabel}
                      <input
                        type="number"
                        min={0}
                        step={100}
                        disabled={!canManage}
                        aria-label={`${supplement.name} ${vehicle.label}`}
                        value={val}
                        onChange={(event) =>
                          onSaveSupplement(
                            {
                              ...supplement,
                              vehicleAmounts: {
                                ...supplement.vehicleAmounts,
                                [vehicle.id]: toIntegerFcfa(Number(event.target.value)),
                              },
                            },
                            false
                          )
                        }
                        className="mt-1 w-full rounded-lg border border-slate-300 px-2 py-1 font-mono text-xs"
                      />
                    </label>
                  );
                })}
              </div>
            )}
          </section>
        ))}
        {supplements.length === 0 && (
          <p className="rounded-2xl border border-dashed border-slate-200 py-10 text-center text-xs text-slate-500">
            Aucun supplément configuré pour cette station.
          </p>
        )}
      </div>
    </div>
  );
}
