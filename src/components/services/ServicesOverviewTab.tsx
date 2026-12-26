import {
  CheckCircle2,
  Clock,
  DownloadCloud,
  Layers,
  Package,
  RefreshCw,
  ShieldAlert,
  Sparkles,
  Wrench,
} from 'lucide-react';
import { getStationServiceCategories, getStationServiceTypes, getStationVehicleCategories, getTaxonomyColorStyle, type CatalogUpdateDiff } from '../../lib/serviceCatalog';
import type { GlobalCatalogSnapshot, StationPricing } from '../../types';
import { formatDateShort } from '../../utils/format';

interface Props {
  pricing: StationPricing;
  globalCatalog: GlobalCatalogSnapshot;
  updates: CatalogUpdateDiff;
  canManage: boolean;
  onImportAllUpdates: () => void;
  onNavigateTab: (tab: 'taxonomy' | 'services' | 'packages' | 'matrix' | 'compatibility' | 'equipment' | 'supplements') => void;
}

export function ServicesOverviewTab({
  pricing,
  globalCatalog,
  updates,
  canManage,
  onImportAllUpdates,
  onNavigateTab,
}: Props) {
  const services = (pricing.services ?? []).filter((service) => !service.archived);
  const activeServices = services.filter((service) => service.enabled);
  const inactiveServices = services.filter((service) => !service.enabled);
  const quoteServices = services.filter((service) => service.pricingMode === 'on_quote');
  const packages = (pricing.packages ?? []).filter((pkg) => !pkg.archived);
  const equipments = pricing.equipments ?? [];
  const operationalEquipments = equipments.filter((eq) => eq.status === 'operational' && eq.quantity > 0);
  const unavailableEquipments = equipments.filter((eq) => eq.status !== 'operational' || eq.quantity <= 0);
  const supplements = (pricing.supplements ?? []).filter((sup) => sup.enabled);
  const allVehicleCategories = getStationVehicleCategories(pricing, { includeDisabled: true });
  const enabledVehicleCategories = allVehicleCategories.filter((v) => v.enabled !== false);
  const allServiceTypes = getStationServiceTypes(pricing, { includeDisabled: true });
  const enabledServiceTypes = allServiceTypes.filter((t) => t.enabled);
  const allServiceCategories = getStationServiceCategories(pricing, { includeDisabled: true });
  const enabledServiceCategories = allServiceCategories.filter((c) => c.enabled);

  const cards = [
    { label: 'Prestations totales', value: services.length, sub: `${activeServices.length} active(s) · ${inactiveServices.length} inactive(s)`, icon: Sparkles, tone: 'text-sky-700 bg-sky-50', tab: 'services' as const },
    { label: 'Forfaits configurés', value: packages.length, sub: `${packages.filter((p) => p.enabled).length} actif(s)`, icon: Layers, tone: 'text-indigo-700 bg-indigo-50', tab: 'packages' as const },
    { label: 'Prestations sur devis', value: quoteServices.length, sub: 'Montant validé à la création', icon: ShieldAlert, tone: 'text-amber-700 bg-amber-50', tab: 'matrix' as const },
    { label: 'Catégories véhicules', value: `${enabledVehicleCategories.length}/${allVehicleCategories.length}`, sub: `${enabledServiceTypes.length} type(s) · ${enabledServiceCategories.length} cat. actives`, icon: Package, tone: 'text-emerald-700 bg-emerald-50', tab: 'taxonomy' as const },
    { label: 'Équipements prêts', value: `${operationalEquipments.length}/${equipments.length}`, sub: unavailableEquipments.length > 0 ? `${unavailableEquipments.length} indispo./maintenance` : 'Parc opérationnel', icon: Wrench, tone: unavailableEquipments.length > 0 ? 'text-rose-700 bg-rose-50' : 'text-emerald-700 bg-emerald-50', tab: 'equipment' as const },
    { label: 'Suppléments actifs', value: supplements.length, sub: 'Soumis à accord client', icon: CheckCircle2, tone: 'text-slate-700 bg-slate-100', tab: 'supplements' as const },
  ];

  return (
    <div className="space-y-5">
      {updates.hasUpdates && (
        <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-sky-200 bg-sky-50/80 p-4">
          <div className="flex items-start gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-sky-600 text-white">
              <DownloadCloud className="h-5 w-5" />
            </span>
            <div>
              <h3 className="text-sm font-bold text-slate-900">
                Mises à jour disponibles du catalogue global (v{globalCatalog.version})
              </h3>
              <p className="mt-0.5 text-xs text-slate-600">
                {updates.newServices.length} nouvelle(s) prestation(s), {updates.updatedServices.length} mise(s) à jour, {updates.newPackages.length} forfait(s)
                {updates.newEquipments.length > 0 ? `, ${updates.newEquipments.length} équipement(s)` : ''}
                {updates.newSupplements.length > 0 ? `, ${updates.newSupplements.length} supplément(s)` : ''}
                . Vos tarifs locaux personnalisés ne seront jamais écrasés.
              </p>
            </div>
          </div>
          {canManage && (
            <button
              type="button"
              onClick={onImportAllUpdates}
              className="inline-flex items-center gap-2 rounded-xl bg-sky-700 px-4 py-2.5 text-xs font-bold text-white hover:bg-sky-800"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Importer sans écraser mes prix
            </button>
          )}
        </div>
      )}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {cards.map((card) => {
          const Icon = card.icon;
          return (
            <button
              key={card.label}
              type="button"
              onClick={() => onNavigateTab(card.tab)}
              className="flex items-start gap-3.5 rounded-2xl border border-slate-200 bg-white p-4 text-left shadow-xs transition-colors hover:border-sky-300 hover:bg-slate-50/60"
            >
              <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${card.tone}`}>
                <Icon className="h-5 w-5" />
              </span>
              <div className="min-w-0">
                <p className="text-xs font-semibold text-slate-500">{card.label}</p>
                <p className="mt-0.5 font-display text-2xl font-extrabold text-slate-900 tabular-nums">{card.value}</p>
                <p className="mt-0.5 text-[0.6875rem] text-slate-500">{card.sub}</p>
              </div>
            </button>
          );
        })}
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
          <div className="flex items-center justify-between gap-2">
            <h3 className="font-display text-sm font-bold text-slate-900">Catégories de véhicules actives ({enabledVehicleCategories.length})</h3>
            {canManage && (
              <button
                type="button"
                onClick={() => onNavigateTab('taxonomy')}
                className="text-xs font-bold text-sky-700 hover:underline"
              >
                Personnaliser →
              </button>
            )}
          </div>
          <div className="mt-3 grid gap-2 sm:grid-cols-2">
            {enabledVehicleCategories.map((vehicle) => {
              const colorStyle = getTaxonomyColorStyle(vehicle.color);
              return (
                <div key={vehicle.id} className="rounded-xl border border-slate-100 bg-slate-50/70 p-3">
                  <div className="flex items-center gap-2">
                    <span className={`h-2 w-2 rounded-full ${colorStyle.dot}`} />
                    <p className="text-xs font-bold text-slate-900">{vehicle.label}</p>
                    {vehicle.isCustom && (
                      <span className="rounded bg-indigo-50 px-1.5 py-0.5 text-[0.5625rem] font-bold text-indigo-700">Perso</span>
                    )}
                  </div>
                  <p className="mt-0.5 text-[0.6875rem] text-slate-500">{vehicle.description}</p>
                  <p className="mt-1 font-mono text-[0.625rem] uppercase text-slate-400">id : {vehicle.id}</p>
                </div>
              );
            })}
          </div>
        </section>

        <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
          <h3 className="font-display text-sm font-bold text-slate-900">État & traçabilité du catalogue</h3>
          <dl className="mt-3 space-y-2.5 text-xs">
            <div className="flex items-center justify-between border-b border-slate-100 pb-2">
              <dt className="text-slate-500">Version locale du schéma</dt>
              <dd className="font-mono font-semibold text-slate-800">v{pricing.schemaVersion ?? 2}</dd>
            </div>
            <div className="flex items-center justify-between border-b border-slate-100 pb-2">
              <dt className="text-slate-500">Version bibliothèque globale importée</dt>
              <dd className="font-mono font-semibold text-slate-800">v{pricing.globalCatalogVersion ?? 1} / v{globalCatalog.version}</dd>
            </div>
            <div className="flex items-center justify-between border-b border-slate-100 pb-2">
              <dt className="text-slate-500">Formules historiques actives</dt>
              <dd className="font-semibold text-slate-800">{pricing.formulas.filter((f) => f.enabled).length} / {pricing.formulas.length}</dd>
            </div>
            <div className="flex items-center justify-between">
              <dt className="inline-flex items-center gap-1.5 text-slate-500"><Clock className="h-3.5 w-3.5" />Dernière modification</dt>
              <dd className="font-semibold text-slate-800">{pricing.updatedAt ? formatDateShort(pricing.updatedAt) : 'Catalogue initial'}</dd>
            </div>
          </dl>
          <p className="mt-4 rounded-xl bg-slate-50 p-3 text-[0.6875rem] text-slate-600">
            Chaque station dispose de sa propre copie indépendante. Vos modifications de prix, de forfaits et d’équipements n’affectent ni le catalogue global ni les autres stations, et ne modifient jamais les tickets déjà créés.
          </p>
        </section>
      </div>
    </div>
  );
}
