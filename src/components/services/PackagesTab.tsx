import { useMemo, useState, type FormEvent } from 'react';
import { AlertTriangle, Archive, Check, Copy, Layers, Pencil, Plus, Search, Trash2, Wrench, X } from 'lucide-react';
import { VEHICLE_CATEGORIES } from '../../constants';
import type {
  ServiceDefinition,
  ServicePackage,
  ServicePricingMode,
  ServiceTier,
  ServiceTypeDefinition,
  StationEquipment,
  VehicleCategoryDefinition,
  VehicleType,
} from '../../types';
import { formatDuration, formatFCFA, generateId } from '../../utils/format';
import { getDefaultServiceTypes } from '../../lib/serviceCatalog';
import { checkEquipmentAvailability, getServiceCompatibilityStatus } from '../../lib/pricingEngine';
import { servicePackageSchema } from '../../lib/validation/schemas';

const TIER_STYLES: Record<ServiceTier, { badge: string; border: string; label: string }> = {
  standard: { badge: 'bg-slate-900 text-white', border: 'border-slate-200', label: 'STANDARD' },
  premium: { badge: 'bg-sky-700 text-white', border: 'border-sky-200', label: 'PREMIUM' },
  prestige: { badge: 'bg-amber-600 text-white', border: 'border-amber-200', label: 'PRESTIGE' },
  custom: { badge: 'bg-indigo-700 text-white', border: 'border-indigo-200', label: 'PERSONNALISÉ' },
};

interface Props {
  packages: ServicePackage[];
  services: ServiceDefinition[];
  equipments: StationEquipment[];
  vehicleCategories?: VehicleCategoryDefinition[];
  serviceTypes?: ServiceTypeDefinition[];
  canManage: boolean;
  onSavePackage: (pkg: ServicePackage, isNew: boolean) => boolean;
  onDeletePackage: (pkg: ServicePackage) => void;
  onTogglePackage: (pkgId: string) => void;
}

function emptyPackage(vehicleCategories: VehicleCategoryDefinition[]): ServicePackage {
  const basePrice = 5000;
  return {
    id: generateId('pkg'),
    name: '',
    tier: 'custom',
    description: '',
    serviceIds: [],
    compatibleVehicles: vehicleCategories.map((v) => v.id),
    pricingMode: 'by_vehicle',
    basePrice,
    vehiclePrices: Object.fromEntries(
      vehicleCategories.map((v) => [v.id, Math.max(0, Math.round((basePrice * v.multiplier) / 100) * 100)])
    ),
    estimatedMinutes: 45,
    enabled: true,
    archived: false,
  };
}

export function PackagesTab({
  packages,
  services,
  equipments,
  vehicleCategories: vehicleCategoriesProp,
  serviceTypes: serviceTypesProp,
  canManage,
  onSavePackage,
  onDeletePackage,
  onTogglePackage,
}: Props) {
  const vehicleCategories = useMemo(
    () => (vehicleCategoriesProp && vehicleCategoriesProp.length > 0 ? vehicleCategoriesProp : VEHICLE_CATEGORIES),
    [vehicleCategoriesProp]
  );
  const serviceTypes = useMemo(
    () => (serviceTypesProp && serviceTypesProp.length > 0 ? serviceTypesProp : getDefaultServiceTypes()),
    [serviceTypesProp]
  );
  const [editing, setEditing] = useState<{ pkg: ServicePackage; isNew: boolean } | null>(null);
  const [error, setError] = useState('');
  const [serviceQuery, setServiceQuery] = useState('');
  const [serviceCategory, setServiceCategory] = useState('all');
  const [showArchived, setShowArchived] = useState(false);

  const activeServices = useMemo(() => services.filter((service) => !service.archived), [services]);
  const serviceCategories = useMemo(
    () => [...new Set(activeServices.map((service) => service.category))],
    [activeServices]
  );

  const pickerServices = useMemo(() => {
    const q = serviceQuery.trim().toLocaleLowerCase('fr-FR');
    return activeServices.filter((service) => {
      if (serviceCategory !== 'all' && service.category !== serviceCategory) return false;
      if (!q) return true;
      return `${service.name} ${service.category}`.toLocaleLowerCase('fr-FR').includes(q);
    });
  }, [activeServices, serviceQuery, serviceCategory]);

  const toggleService = (serviceId: string) => {
    if (!editing) return;
    const exists = editing.pkg.serviceIds.includes(serviceId);
    const next = exists
      ? editing.pkg.serviceIds.filter((id) => id !== serviceId)
      : [...new Set([...editing.pkg.serviceIds, serviceId])];
    setEditing({ ...editing, pkg: { ...editing.pkg, serviceIds: next } });
  };

  const toggleVehicle = (vehicleId: VehicleType) => {
    if (!editing) return;
    const exists = editing.pkg.compatibleVehicles.includes(vehicleId);
    const next = exists
      ? editing.pkg.compatibleVehicles.filter((id) => id !== vehicleId)
      : [...editing.pkg.compatibleVehicles, vehicleId];
    setEditing({ ...editing, pkg: { ...editing.pkg, compatibleVehicles: next } });
  };

  const duplicatePackage = (pkg: ServicePackage) => {
    const copy: ServicePackage = {
      ...pkg,
      id: generateId('pkg'),
      name: `${pkg.name} (copie)`,
      tier: 'custom',
      sourceGlobalId: undefined,
      sourceVersion: undefined,
      serviceIds: [...pkg.serviceIds],
      compatibleVehicles: [...pkg.compatibleVehicles],
      vehiclePrices: { ...pkg.vehiclePrices },
      archived: false,
      updatedAt: new Date().toISOString(),
    };
    onSavePackage(copy, true);
  };

  const toggleArchivePackage = (pkg: ServicePackage) => {
    onSavePackage(
      {
        ...pkg,
        archived: !pkg.archived,
        enabled: pkg.archived ? true : false,
        updatedAt: new Date().toISOString(),
      },
      false
    );
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!editing) return;
    const candidate: ServicePackage = {
      ...editing.pkg,
      name: editing.pkg.name.trim(),
      description: editing.pkg.description.trim(),
      serviceIds: [...new Set(editing.pkg.serviceIds)],
      basePrice: Math.max(0, Math.round(editing.pkg.basePrice || 0)),
      estimatedMinutes: Math.max(5, Math.min(1440, Math.round(editing.pkg.estimatedMinutes || 30))),
      vehiclePrices: Object.fromEntries(
        Object.entries(editing.pkg.vehiclePrices ?? {})
          .filter(([, value]) => typeof value === 'number' && Number.isFinite(value))
          .map(([k, v]) => [k, Math.max(0, Math.round(v!))])
      ),
      updatedAt: new Date().toISOString(),
    };
    const parsed = servicePackageSchema.safeParse(candidate);
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? 'Forfait invalide.');
      return;
    }
    if (candidate.pricingMode === 'by_vehicle') {
      const missingVehicles = candidate.compatibleVehicles.filter((v) => {
        const price = candidate.vehiclePrices?.[v] ?? candidate.basePrice;
        return !Number.isFinite(price) || price <= 0;
      });
      if (missingVehicles.length > 0) {
        const labels = missingVehicles
          .map((id) => vehicleCategories.find((c) => c.id === id)?.shortLabel ?? id)
          .join(', ');
        setError(`Renseignez un tarif supérieur à 0 FCFA pour : ${labels} (ou passez en « Sur devis »).`);
        return;
      }
    }
    if (onSavePackage(candidate, editing.isNew)) {
      setEditing(null);
      setError('');
    }
  };

  const visiblePackages = packages.filter((pkg) => showArchived || !pkg.archived);
  const archivedCount = packages.filter((pkg) => pkg.archived).length;
  const incompatibleIncluded = editing
    ? editing.pkg.serviceIds
        .map((id) => services.find((item) => item.id === id))
        .filter((item): item is ServiceDefinition => Boolean(item))
        .filter((service) =>
          editing.pkg.compatibleVehicles.length > 0 &&
          editing.pkg.compatibleVehicles.every((v) => getServiceCompatibilityStatus(service, v) === 'no')
        )
    : [];

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-lg font-bold text-slate-900">Mes forfaits (Standard, Premium, Prestige & personnalisés)</h2>
          <p className="text-xs text-slate-500">Regroupez vos prestations sans double facturation : les prestations incluses ne seront pas refacturées en supplément.</p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          {archivedCount > 0 && (
            <label className="inline-flex items-center gap-1.5 text-xs text-slate-600">
              <input type="checkbox" checked={showArchived} onChange={(event) => setShowArchived(event.target.checked)} />
              Archivés ({archivedCount})
            </label>
          )}
          {canManage && (
            <button
              type="button"
              onClick={() => { setEditing({ pkg: emptyPackage(vehicleCategories), isNew: true }); setServiceQuery(''); setServiceCategory('all'); setError(''); }}
              className="inline-flex items-center gap-2 rounded-xl bg-sky-700 px-4 py-2 text-xs font-bold text-white hover:bg-sky-800"
            >
              <Plus className="h-4 w-4" />
              Nouveau forfait
            </button>
          )}
        </div>
      </div>

      {editing && (
        <form onSubmit={submit} className="rounded-2xl border border-sky-200 bg-sky-50/70 p-4 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h3 className="font-display text-base font-bold text-slate-900">
              {editing.isNew ? 'Créer un forfait' : `Modifier le forfait : ${editing.pkg.name}`}
            </h3>
            <button type="button" onClick={() => setEditing(null)} aria-label="Fermer" className="rounded-lg p-1 text-slate-500 hover:bg-white"><X className="h-4 w-4" /></button>
          </div>
          {error && <p role="alert" className="rounded-lg bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700">{error}</p>}

          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <label className="text-xs font-semibold text-slate-700">
              Nom du forfait *
              <input
                required
                value={editing.pkg.name}
                onChange={(event) => setEditing({ ...editing, pkg: { ...editing.pkg, name: event.target.value } })}
                placeholder="Ex. Express, VIP, Flotte..."
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
              />
            </label>
            <label className="text-xs font-semibold text-slate-700">
              Niveau commercial
              <select
                value={editing.pkg.tier}
                onChange={(event) => setEditing({ ...editing, pkg: { ...editing.pkg, tier: event.target.value as ServiceTier } })}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
              >
                <option value="standard">Standard</option>
                <option value="premium">Premium</option>
                <option value="prestige">Prestige</option>
                <option value="custom">Personnalisé</option>
              </select>
            </label>
            <label className="text-xs font-semibold text-slate-700">
              Type de prestation
              <select
                value={editing.pkg.serviceTypeId ?? ''}
                onChange={(event) => setEditing({ ...editing, pkg: { ...editing.pkg, serviceTypeId: event.target.value || undefined } })}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
              >
                <option value="">Multi-types</option>
                {serviceTypes.map((type) => (
                  <option key={type.id} value={type.id}>{type.name}</option>
                ))}
              </select>
            </label>
            <label className="text-xs font-semibold text-slate-700">
              Tarification
              <select
                value={editing.pkg.pricingMode}
                onChange={(event) => setEditing({ ...editing, pkg: { ...editing.pkg, pricingMode: event.target.value as ServicePricingMode } })}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
              >
                <option value="by_vehicle">Par véhicule</option>
                <option value="fixed">Prix fixe</option>
                <option value="on_quote">Sur devis</option>
              </select>
            </label>
            <label className="text-xs font-semibold text-slate-700">
              Durée estimée (min)
              <input
                type="number"
                min={5}
                max={1440}
                value={editing.pkg.estimatedMinutes}
                onChange={(event) => setEditing({ ...editing, pkg: { ...editing.pkg, estimatedMinutes: Number(event.target.value) } })}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-mono"
              />
            </label>
            <label className="text-xs font-semibold text-slate-700 sm:col-span-2 lg:col-span-3">
              Description
              <input
                value={editing.pkg.description}
                onChange={(event) => setEditing({ ...editing, pkg: { ...editing.pkg, description: event.target.value } })}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
              />
            </label>
            <label className="text-xs font-semibold text-slate-700">
              Prix de base (FCFA)
              <input
                type="number"
                min={0}
                value={editing.pkg.basePrice}
                onChange={(event) => setEditing({ ...editing, pkg: { ...editing.pkg, basePrice: Number(event.target.value) } })}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-mono"
              />
            </label>
          </div>

          <div>
            <p className="text-xs font-semibold text-slate-700">Véhicules compatibles</p>
            <div className="mt-2 flex flex-wrap gap-2">
              {vehicleCategories.map((vehicle) => {
                const selected = editing.pkg.compatibleVehicles.includes(vehicle.id);
                return (
                  <button
                    key={vehicle.id}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => toggleVehicle(vehicle.id)}
                    className={`rounded-lg border px-2.5 py-1.5 text-xs font-semibold ${selected ? 'border-sky-600 bg-sky-700 text-white' : 'border-slate-300 bg-white text-slate-600'}`}
                  >
                    {vehicle.shortLabel}
                  </button>
                );
              })}
            </div>
          </div>

          {editing.pkg.pricingMode === 'by_vehicle' && (
            <div>
              <p className="text-xs font-semibold text-slate-700">Prix du forfait par véhicule (FCFA)</p>
              <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
                {vehicleCategories.map((vehicle) => {
                  const compatible = editing.pkg.compatibleVehicles.includes(vehicle.id);
                  return (
                    <label key={vehicle.id} className={`text-[0.6875rem] font-medium ${compatible ? 'text-slate-700' : 'text-slate-400'}`}>
                      {vehicle.shortLabel}
                      <input
                        type="number"
                        min={0}
                        disabled={!compatible}
                        value={editing.pkg.vehiclePrices?.[vehicle.id] ?? 0}
                        onChange={(event) => setEditing({
                          ...editing,
                          pkg: {
                            ...editing.pkg,
                            vehiclePrices: { ...editing.pkg.vehiclePrices, [vehicle.id]: Number(event.target.value) },
                          },
                        })}
                        className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2 py-1.5 font-mono text-xs disabled:bg-slate-100"
                      />
                    </label>
                  );
                })}
              </div>
            </div>
          )}

          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs font-semibold text-slate-700">
                Prestations incluses ({editing.pkg.serviceIds.length})
              </p>
              <div className="flex flex-wrap items-center gap-2">
                <label className="relative">
                  <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                  <input
                    type="search"
                    value={serviceQuery}
                    onChange={(event) => setServiceQuery(event.target.value)}
                    placeholder="Rechercher…"
                    aria-label="Rechercher une prestation à inclure"
                    className="w-40 rounded-lg border border-slate-300 bg-white py-1 pl-8 pr-2 text-[0.6875rem] outline-none focus:border-sky-600"
                  />
                </label>
                <select
                  value={serviceCategory}
                  onChange={(event) => setServiceCategory(event.target.value)}
                  aria-label="Filtrer par catégorie de prestation"
                  className="rounded-lg border border-slate-300 bg-white px-2 py-1 text-[0.6875rem] outline-none focus:border-sky-600"
                >
                  <option value="all">Toutes catégories</option>
                  {serviceCategories.map((cat) => (
                    <option key={cat} value={cat}>{cat}</option>
                  ))}
                </select>
              </div>
            </div>
            {incompatibleIncluded.length > 0 && (
              <p className="flex items-center gap-1.5 rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-[0.6875rem] font-medium text-amber-800">
                <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                Incompatible avec les véhicules sélectionnés : {incompatibleIncluded.map((s) => s.name).join(', ')}.
              </p>
            )}
            <div className="grid max-h-56 grid-cols-1 gap-1.5 overflow-y-auto rounded-xl border border-slate-200 bg-white p-2.5 sm:grid-cols-2 lg:grid-cols-3">
              {pickerServices.map((service) => {
                const checked = editing.pkg.serviceIds.includes(service.id);
                return (
                  <button
                    key={service.id}
                    type="button"
                    aria-pressed={checked}
                    onClick={() => toggleService(service.id)}
                    className={`flex items-center justify-between gap-2 rounded-lg border px-2.5 py-1.5 text-left text-[0.6875rem] transition-colors ${checked ? 'border-sky-600 bg-sky-50 font-semibold text-sky-950' : 'border-slate-200 text-slate-600 hover:bg-slate-50'}`}
                  >
                    <span className="truncate">{service.name}</span>
                    {checked && <Check className="h-3.5 w-3.5 shrink-0 text-sky-700" />}
                  </button>
                );
              })}
              {pickerServices.length === 0 && (
                <p className="col-span-full py-4 text-center text-[0.6875rem] text-slate-400">
                  Aucune prestation trouvée.
                </p>
              )}
            </div>
          </div>

          <div className="flex items-center justify-between gap-3 border-t border-sky-200/70 pt-3">
            <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700">
              <input
                type="checkbox"
                checked={editing.pkg.enabled}
                onChange={(event) => setEditing({ ...editing, pkg: { ...editing.pkg, enabled: event.target.checked } })}
              />
              Forfait actif
            </label>
            <div className="flex gap-2">
              <button type="button" onClick={() => setEditing(null)} className="rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700">Annuler</button>
              <button type="submit" className="rounded-lg bg-sky-700 px-4 py-2 text-xs font-bold text-white hover:bg-sky-800">Enregistrer le forfait</button>
            </div>
          </div>
        </form>
      )}

      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {visiblePackages.map((pkg) => {
          const style = TIER_STYLES[pkg.tier];
          const includedServices = pkg.serviceIds
            .map((id) => services.find((item) => item.id === id))
            .filter((item): item is ServiceDefinition => Boolean(item));
          const requiredEq = [...new Set(includedServices.flatMap((service) => service.requiredEquipmentIds))];
          const optionalEq = [...new Set(includedServices.flatMap((service) => service.optionalEquipmentIds ?? []))].filter(
            (id) => !requiredEq.includes(id)
          );
          const eqCheck = checkEquipmentAvailability(requiredEq, optionalEq, equipments);

          return (
            <article key={pkg.id} className={`flex flex-col justify-between rounded-2xl border bg-white p-5 shadow-xs ${pkg.archived ? 'opacity-60 border-slate-200' : style.border}`}>
              <div>
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[0.625rem] font-extrabold tracking-wider ${style.badge}`}>
                      <Layers className="h-3 w-3" />{style.label}
                    </span>
                    <h3 className="mt-2 font-display text-lg font-extrabold text-slate-900">{pkg.name}</h3>
                  </div>
                  <span className={`rounded-full px-2 py-0.5 text-[0.625rem] font-bold ${pkg.archived ? 'bg-slate-200 text-slate-600' : !eqCheck.available ? 'bg-rose-100 text-rose-800' : pkg.enabled ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-100 text-slate-500'}`}>
                    {pkg.archived ? 'Archivé' : !eqCheck.available ? 'Équip. indispo' : pkg.enabled ? 'Actif' : 'Inactif'}
                  </span>
                </div>
                <p className="mt-1 text-xs text-slate-600">{pkg.description}</p>
                <div className="mt-3 flex flex-wrap gap-2 text-[0.6875rem] text-slate-500">
                  <span className="rounded-lg bg-slate-100 px-2 py-1 font-semibold">{includedServices.length} prestation(s)</span>
                  <span className="rounded-lg bg-slate-100 px-2 py-1 font-semibold">~{formatDuration(pkg.estimatedMinutes)}</span>
                </div>
                {!eqCheck.available && (
                  <p className="mt-2 flex items-center gap-1 text-[0.625rem] font-semibold text-rose-700">
                    <Wrench className="h-3 w-3 shrink-0" />
                    Bloqué par : {eqCheck.blockedBy.map((e) => e.name).join(', ')}
                  </p>
                )}
                {eqCheck.available && eqCheck.warnings.length > 0 && (
                  <p className="mt-2 flex items-center gap-1 text-[0.625rem] font-semibold text-amber-700">
                    <Wrench className="h-3 w-3 shrink-0" />
                    Option indispo : {eqCheck.warnings.map((e) => e.name).join(', ')}
                  </p>
                )}

                <div className="mt-3 space-y-1">
                  <p className="text-[0.625rem] font-bold uppercase tracking-wider text-slate-400">Tarifs par véhicule</p>
                  <div className="grid grid-cols-2 gap-1.5 text-[0.6875rem]">
                    {vehicleCategories.filter((v) => pkg.compatibleVehicles.includes(v.id)).map((vehicle) => {
                      const rawPrice = pkg.vehiclePrices?.[vehicle.id] ?? pkg.basePrice;
                      const label = pkg.pricingMode === 'on_quote'
                        ? 'Devis'
                        : pkg.pricingMode === 'fixed'
                          ? (pkg.basePrice > 0 ? formatFCFA(pkg.basePrice) : 'À config.')
                          : (rawPrice > 0 ? formatFCFA(rawPrice) : 'À config.');
                      return (
                        <div key={vehicle.id} className="flex items-center justify-between rounded-lg bg-slate-50 px-2 py-1">
                          <span className="text-slate-600">{vehicle.shortLabel}</span>
                          <span className={`font-mono font-bold ${label === 'À config.' ? 'text-amber-700' : 'text-slate-900'}`}>
                            {label}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {includedServices.length > 0 && (
                  <ul className="mt-3 max-h-28 space-y-1 overflow-y-auto border-t border-slate-100 pt-2.5 text-[0.6875rem] text-slate-600">
                    {includedServices.map((service) => (
                      <li key={service.id} className="flex items-center gap-1.5">
                        <Check className="h-3 w-3 shrink-0 text-emerald-600" />
                        <span className="truncate">{service.name}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              {canManage && (
                <div className="mt-4 flex items-center justify-between gap-2 border-t border-slate-100 pt-3">
                  <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600">
                    <input type="checkbox" disabled={pkg.archived} checked={pkg.enabled} onChange={() => onTogglePackage(pkg.id)} />
                    Actif
                  </label>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => { setEditing({ pkg: { ...pkg, serviceIds: [...pkg.serviceIds], compatibleVehicles: [...pkg.compatibleVehicles], vehiclePrices: { ...pkg.vehiclePrices } }, isNew: false }); setServiceQuery(''); setServiceCategory('all'); setError(''); }}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                    >
                      <Pencil className="h-3.5 w-3.5" />Modifier
                    </button>
                    <button
                      type="button"
                      onClick={() => duplicatePackage(pkg)}
                      aria-label={`Dupliquer ${pkg.name}`}
                      title="Dupliquer"
                      className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900"
                    >
                      <Copy className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => toggleArchivePackage(pkg)}
                      aria-label={pkg.archived ? `Restaurer ${pkg.name}` : `Archiver ${pkg.name}`}
                      title={pkg.archived ? 'Restaurer' : 'Archiver'}
                      className="rounded-lg p-1.5 text-slate-500 hover:bg-amber-50 hover:text-amber-700"
                    >
                      <Archive className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeletePackage(pkg)}
                      aria-label={`Supprimer ${pkg.name}`}
                      className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-700"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              )}
            </article>
          );
        })}
        {visiblePackages.length === 0 && (
          <p className="col-span-full rounded-2xl border border-dashed border-slate-200 py-10 text-center text-xs text-slate-500">
            Aucun forfait à afficher.
          </p>
        )}
      </div>
    </div>
  );
}
