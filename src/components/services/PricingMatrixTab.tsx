import { useMemo, useState } from 'react';
import { Clock3, Copy, RotateCcw, Search, Sparkles } from 'lucide-react';
import { VEHICLE_CATEGORIES } from '../../constants';
import type {
  ServiceDefinition,
  ServicePricingMode,
  StationFormulaPricing,
  VehicleCategoryDefinition,
  VehicleType,
} from '../../types';
import { formatFCFA } from '../../utils/format';
import { getServiceCompatibilityStatus, toIntegerFcfa } from '../../lib/pricingEngine';

interface Props {
  services: ServiceDefinition[];
  legacyFormulas: StationFormulaPricing[];
  vehicleCategories?: VehicleCategoryDefinition[];
  canManage: boolean;
  onUpdateService: (serviceId: string, patch: Partial<ServiceDefinition>) => void;
  onUpdateLegacyFormula: (formulaId: string, patch: Partial<StationFormulaPricing>) => void;
  onCopyVehicleColumn: (from: VehicleType, to: VehicleType) => void;
  onApplyBulkToService: (serviceId: string, amount: number) => void;
  onResetServicePrice: (serviceId: string) => void;
}

const MODE_LABELS: Record<ServicePricingMode, string> = {
  fixed: 'Fixe',
  by_vehicle: 'Par véhicule',
  by_quantity: 'Quantité',
  on_quote: 'Sur devis',
};

export function PricingMatrixTab({
  services,
  legacyFormulas,
  vehicleCategories: vehicleCategoriesProp,
  canManage,
  onUpdateService,
  onUpdateLegacyFormula,
  onCopyVehicleColumn,
  onApplyBulkToService,
  onResetServicePrice,
}: Props) {
  const vehicleCategories = useMemo(
    () => (vehicleCategoriesProp && vehicleCategoriesProp.length > 0 ? vehicleCategoriesProp : VEHICLE_CATEGORIES),
    [vehicleCategoriesProp]
  );
  const [query, setQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [copyFrom, setCopyFrom] = useState<VehicleType>(() => vehicleCategories[0]?.id ?? 'berline');
  const [copyTo, setCopyTo] = useState<VehicleType>(() => vehicleCategories[1]?.id ?? vehicleCategories[0]?.id ?? 'suv');
  const [bulkAmounts, setBulkAmounts] = useState<Record<string, string>>({});

  const visibleServices = useMemo(() => {
    const q = query.trim().toLocaleLowerCase('fr-FR');
    return services
      .filter((s) => !s.archived)
      .filter((s) => categoryFilter === 'all' || s.category === categoryFilter)
      .filter((s) => !q || `${s.name} ${s.category} ${s.id}`.toLocaleLowerCase('fr-FR').includes(q));
  }, [services, query, categoryFilter]);

  const categories = useMemo(
    () => [...new Set(services.filter((s) => !s.archived).map((s) => s.category))],
    [services]
  );

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
        <div className="flex flex-wrap items-center gap-2.5">
          <label className="relative block min-w-[200px]">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Filtrer une prestation…"
              className="w-full rounded-xl border border-slate-300 py-2 pl-9 pr-3 text-xs outline-none focus:border-sky-600"
            />
          </label>
          <select
            value={categoryFilter}
            onChange={(event) => setCategoryFilter(event.target.value)}
            className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs outline-none focus:border-sky-600"
          >
            <option value="all">Toutes les catégories</option>
            {categories.map((cat) => (
              <option key={cat} value={cat}>{cat}</option>
            ))}
          </select>
        </div>

        {canManage && (
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="font-semibold text-slate-500">Copier colonne :</span>
            <select
              value={copyFrom}
              onChange={(event) => setCopyFrom(event.target.value as VehicleType)}
              aria-label="Véhicule source"
              className="rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-xs"
            >
              {vehicleCategories.map((v) => <option key={v.id} value={v.id}>{v.shortLabel}</option>)}
            </select>
            <span className="text-slate-400">→</span>
            <select
              value={copyTo}
              onChange={(event) => setCopyTo(event.target.value as VehicleType)}
              aria-label="Véhicule destination"
              className="rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-xs"
            >
              {vehicleCategories.map((v) => <option key={v.id} value={v.id}>{v.shortLabel}</option>)}
            </select>
            <button
              type="button"
              disabled={copyFrom === copyTo}
              onClick={() => onCopyVehicleColumn(copyFrom, copyTo)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-sky-200 bg-sky-50 px-3 py-1.5 text-xs font-bold text-sky-800 hover:bg-sky-100 disabled:opacity-40"
            >
              <Copy className="h-3.5 w-3.5" />
              Appliquer
            </button>
          </div>
        )}
      </div>

      {/* Main v2 services pricing matrix */}
      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-4 py-3">
          <div>
            <h2 className="font-display text-base font-bold text-slate-900">
              Grille tarifaire des prestations ({visibleServices.length})
            </h2>
            <p className="text-xs text-slate-500">
              Montants en FCFA entiers. Les cellules marquées « N/A » sont incompatibles dans la matrice de compatibilité.
            </p>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[980px] text-left text-xs">
            <thead className="bg-slate-50 text-[0.6875rem] font-bold uppercase tracking-wide text-slate-500">
              <tr>
                <th className="sticky left-0 z-10 bg-slate-50 px-4 py-3">Prestation</th>
                <th className="px-2.5 py-3">Mode</th>
                <th className="px-2.5 py-3">Durée</th>
                {vehicleCategories.map((vehicle) => (
                  <th key={vehicle.id} className="px-2.5 py-3 text-right whitespace-nowrap">
                    {vehicle.shortLabel}
                  </th>
                ))}
                {canManage && <th className="px-3 py-3 text-right">Actions rapides</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {visibleServices.map((service) => {
                const isQuote = service.pricingMode === 'on_quote';
                const isFixedOrQty = service.pricingMode === 'fixed' || service.pricingMode === 'by_quantity';
                const bulkVal = bulkAmounts[service.id] ?? '';
                return (
                  <tr key={service.id} className={service.enabled ? 'bg-white' : 'bg-slate-50/70 opacity-75'}>
                    <td className="sticky left-0 z-10 bg-inherit px-4 py-2.5">
                      <p className="font-semibold text-slate-900">{service.name}</p>
                      <p className="text-[0.625rem] text-slate-500">{service.category}</p>
                    </td>
                    <td className="px-2.5 py-2.5">
                      {canManage ? (
                        <select
                          value={service.pricingMode}
                          aria-label={`Mode de prix ${service.name}`}
                          onChange={(event) =>
                            onUpdateService(service.id, {
                              pricingMode: event.target.value as ServicePricingMode,
                            })
                          }
                          className="rounded-lg border border-slate-300 bg-white px-2 py-1 text-[0.6875rem] font-semibold"
                        >
                          {(Object.keys(MODE_LABELS) as ServicePricingMode[]).map((mode) => (
                            <option key={mode} value={mode}>{MODE_LABELS[mode]}</option>
                          ))}
                        </select>
                      ) : (
                        <span className="rounded-md bg-slate-100 px-2 py-1 text-[0.6875rem] font-semibold text-slate-700">
                          {MODE_LABELS[service.pricingMode]}
                        </span>
                      )}
                    </td>
                    <td className="px-2.5 py-2.5">
                      <div className="flex items-center gap-1">
                        <Clock3 className="h-3 w-3 text-slate-400" />
                        <input
                          type="number"
                          min={5}
                          max={1440}
                          disabled={!canManage}
                          aria-label={`Durée ${service.name}`}
                          value={service.estimatedMinutes}
                          onChange={(event) =>
                            onUpdateService(service.id, {
                              estimatedMinutes: Math.max(5, Math.min(1440, Math.round(Number(event.target.value) || 5))),
                            })
                          }
                          className="w-16 rounded-lg border border-slate-300 px-1.5 py-1 font-mono text-[0.6875rem] tabular-nums disabled:bg-slate-50"
                        />
                        <span className="text-[0.625rem] text-slate-400">m</span>
                      </div>
                    </td>
                    {vehicleCategories.map((vehicle) => {
                      const compat = getServiceCompatibilityStatus(service, vehicle.id);
                      if (compat === 'no') {
                        return (
                          <td key={vehicle.id} className="px-2.5 py-2.5 text-right text-[0.625rem] font-semibold text-slate-300">
                            N/A
                          </td>
                        );
                      }
                      if (isQuote || compat === 'on_quote') {
                        return (
                          <td key={vehicle.id} className="px-2.5 py-2.5 text-right">
                            <span className="inline-block rounded-md bg-amber-50 px-2 py-1 text-[0.625rem] font-bold text-amber-800">
                              Devis
                            </span>
                          </td>
                        );
                      }
                      const currentPrice = isFixedOrQty
                        ? toIntegerFcfa(service.basePrice)
                        : toIntegerFcfa(service.vehiclePrices?.[vehicle.id]);
                      return (
                        <td key={vehicle.id} className="px-2.5 py-2.5 text-right">
                          <input
                            type="number"
                            min={0}
                            step={100}
                            disabled={!canManage}
                            aria-label={`${service.name} ${vehicle.label}`}
                            value={currentPrice}
                            onChange={(event) => {
                              const nextVal = toIntegerFcfa(Number(event.target.value));
                              if (isFixedOrQty) {
                                onUpdateService(service.id, { basePrice: nextVal });
                              } else {
                                onUpdateService(service.id, {
                                  vehiclePrices: { ...service.vehiclePrices, [vehicle.id]: nextVal },
                                  ...(vehicle.id === 'berline' ? { basePrice: nextVal } : {}),
                                });
                              }
                            }}
                            className="w-20 rounded-lg border border-slate-300 px-2 py-1 text-right font-mono text-[0.6875rem] tabular-nums focus:border-sky-600 focus:outline-none disabled:bg-slate-50"
                          />
                        </td>
                      );
                    })}
                    {canManage && (
                      <td className="px-3 py-2.5 text-right">
                        <div className="flex items-center justify-end gap-1.5">
                          <input
                            type="number"
                            min={0}
                            step={100}
                            value={bulkVal}
                            onChange={(event) =>
                              setBulkAmounts((prev) => ({ ...prev, [service.id]: event.target.value }))
                            }
                            placeholder="Lot"
                            aria-label={`Prix en lot pour ${service.name}`}
                            className="w-16 rounded-lg border border-slate-200 px-1.5 py-1 font-mono text-[0.6875rem]"
                          />
                          <button
                            type="button"
                            disabled={!bulkVal}
                            onClick={() => {
                              const parsed = toIntegerFcfa(Number(bulkVal));
                              onApplyBulkToService(service.id, parsed);
                              setBulkAmounts((prev) => ({ ...prev, [service.id]: '' }));
                            }}
                            title="Appliquer à tous les véhicules compatibles"
                            className="rounded-lg border border-sky-200 bg-sky-50 px-2 py-1 text-[0.625rem] font-bold text-sky-800 hover:bg-sky-100 disabled:opacity-40"
                          >
                            OK
                          </button>
                          <button
                            type="button"
                            onClick={() => onResetServicePrice(service.id)}
                            title="Réinitialiser les tarifs"
                            aria-label={`Réinitialiser ${service.name}`}
                            className="rounded-lg border border-slate-200 p-1 text-slate-500 hover:bg-slate-100 hover:text-slate-800"
                          >
                            <RotateCcw className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </td>
                    )}
                  </tr>
                );
              })}
              {visibleServices.length === 0 && (
                <tr>
                  <td colSpan={vehicleCategories.length + (canManage ? 4 : 3)} className="px-4 py-8 text-center text-xs text-slate-500">
                    Aucune prestation ne correspond à ce filtre.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Legacy formulas quick matrix */}
      {legacyFormulas.length > 0 && (
        <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs">
          <div className="flex items-center gap-2 border-b border-slate-100 px-4 py-3">
            <Sparkles className="h-4 w-4 text-sky-700" />
            <div>
              <h2 className="font-display text-sm font-bold text-slate-900">
                Formules historiques (compatibilité tickets existants)
              </h2>
              <p className="text-[0.6875rem] text-slate-500">
                Ces formules restent disponibles tant qu’elles sont actives pour préserver vos habitudes de caisse.
              </p>
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[820px] text-left text-xs">
              <thead className="bg-slate-50 text-[0.6875rem] font-bold uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-4 py-2.5">Formule</th>
                  {vehicleCategories.map((vehicle) => (
                    <th key={vehicle.id} className="px-2.5 py-2.5 text-right">{vehicle.shortLabel}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {legacyFormulas.map((formula) => (
                  <tr key={formula.formulaId}>
                    <td className="px-4 py-2.5">
                      <p className="font-semibold text-slate-900">{formula.name}</p>
                      <p className="text-[0.625rem] text-slate-400">{formula.category ?? 'Lavage'} · {formula.enabled ? 'Active' : 'Inactive'}</p>
                    </td>
                    {vehicleCategories.map((vehicle) => {
                      const val = toIntegerFcfa(formula.vehiclePrices?.[vehicle.id] ?? formula.basePrice);
                      return (
                        <td key={vehicle.id} className="px-2.5 py-2.5 text-right">
                          <input
                            type="number"
                            min={0}
                            step={100}
                            disabled={!canManage}
                            aria-label={`${formula.name} ${vehicle.label}`}
                            value={val}
                            onChange={(event) =>
                              onUpdateLegacyFormula(formula.formulaId, {
                                vehiclePrices: {
                                  ...formula.vehiclePrices,
                                  [vehicle.id]: toIntegerFcfa(Number(event.target.value)),
                                },
                              })
                            }
                            className="w-20 rounded-lg border border-slate-300 px-2 py-1 text-right font-mono text-[0.6875rem] tabular-nums disabled:bg-slate-50"
                          />
                          <span className="mt-0.5 block text-[0.5625rem] text-slate-400">{formatFCFA(val)}</span>
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
}
