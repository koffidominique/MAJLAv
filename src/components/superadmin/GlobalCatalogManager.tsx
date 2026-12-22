import { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  History,
  Layers,
  ListChecks,
  PackagePlus,
  Plus,
  Search,
  Tag,
  UploadCloud,
  Wrench,
} from 'lucide-react';
import { VEHICLE_CATEGORIES } from '../../constants';
import type {
  GlobalCatalogSnapshot,
  ServiceDefinition,
  ServicePricingMode,
  ServiceTier,
} from '../../types';
import { formatDateShort, formatDuration, formatFCFA, generateId } from '../../utils/format';
import { ALL_VEHICLE_TYPES, cloneService } from '../../lib/serviceCatalog';
import {
  fetchGlobalCatalog,
  fetchGlobalCatalogHistory,
  loadGlobalCatalogHistoryLocal,
  loadGlobalCatalogLocal,
  publishGlobalCatalog,
  type GlobalCatalogVersionSummary,
} from '../../lib/globalCatalogStore';
import { toIntegerFcfa } from '../../lib/pricingEngine';
import { Badge, Panel } from './ui';

type CatalogSection = 'services' | 'packages' | 'equipments' | 'supplements';
type StatusState = { tone: 'success' | 'warning' | 'error'; message: string } | null;

const SECTION_TABS: Array<{ id: CatalogSection; label: string; icon: typeof ListChecks }> = [
  { id: 'services', label: 'Prestations', icon: ListChecks },
  { id: 'packages', label: 'Forfaits modèles', icon: Layers },
  { id: 'equipments', label: 'Équipements', icon: Wrench },
  { id: 'supplements', label: 'Suppléments', icon: Tag },
];

function vehiclePricesFromBase(base: number): ServiceDefinition['vehiclePrices'] {
  return Object.fromEntries(
    VEHICLE_CATEGORIES.map((v) => [v.id, Math.max(0, Math.round((base * v.multiplier) / 100) * 100)])
  );
}

export function GlobalCatalogManager() {
  const [catalog, setCatalog] = useState<GlobalCatalogSnapshot>(() => loadGlobalCatalogLocal());
  const [history, setHistory] = useState<GlobalCatalogVersionSummary[]>(() => loadGlobalCatalogHistoryLocal());
  const [section, setSection] = useState<CatalogSection>('services');
  const [hasDraftChanges, setHasDraftChanges] = useState(false);
  const [query, setQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [changelog, setChangelog] = useState('');
  const [publishing, setPublishing] = useState(false);
  const [status, setStatus] = useState<StatusState>(null);

  // New global service draft
  const [newName, setNewName] = useState('');
  const [newCategory, setNewCategory] = useState(catalog.categories[0] ?? 'Lavage extérieur');
  const [newMode, setNewMode] = useState<ServicePricingMode>('by_vehicle');
  const [newPrice, setNewPrice] = useState(2500);
  const [newTier, setNewTier] = useState<ServiceTier>('standard');

  // New global equipment draft
  const [eqName, setEqName] = useState('');
  const [eqDesc, setEqDesc] = useState('');

  // New global supplement draft
  const [supName, setSupName] = useState('');
  const [supAmount, setSupAmount] = useState(1500);
  const [supMode, setSupMode] = useState<'fixed' | 'by_vehicle'>('fixed');

  useEffect(() => {
    let active = true;
    void fetchGlobalCatalog().then((loaded) => {
      if (active) setCatalog(loaded);
    });
    void fetchGlobalCatalogHistory().then((rows) => {
      if (active) setHistory(rows);
    });
    return () => {
      active = false;
    };
  }, []);

  const filteredServices = useMemo(() => {
    const q = query.trim().toLocaleLowerCase('fr-FR');
    return catalog.services
      .filter((s) => categoryFilter === 'all' || s.category === categoryFilter)
      .filter((s) => !q || `${s.name} ${s.category} ${s.description}`.toLocaleLowerCase('fr-FR').includes(q));
  }, [catalog.services, query, categoryFilter]);

  const handleAddGlobalService = () => {
    const name = newName.trim();
    if (!name) return;
    if (catalog.services.some((s) => s.name.trim().toLocaleLowerCase('fr-FR') === name.toLocaleLowerCase('fr-FR'))) {
      setStatus({ tone: 'error', message: `Une prestation globale « ${name} » existe déjà.` });
      return;
    }
    const base = toIntegerFcfa(newPrice);
    const service: ServiceDefinition = {
      id: generateId('gsvc'),
      name,
      category: newCategory.trim() || 'Lavage extérieur',
      description: 'Prestation ajoutée au catalogue global de référence.',
      compatibleVehicles: [...ALL_VEHICLE_TYPES],
      recommendedTier: newTier,
      estimatedMinutes: 30,
      pricingMode: newMode,
      basePrice: base,
      indicativePrice: base,
      vehiclePrices: vehiclePricesFromBase(base),
      requiredEquipmentIds: [],
      enabled: true,
      isAddon: true,
      sourceVersion: catalog.version + 1,
    };
    const nextCategories = catalog.categories.includes(service.category)
      ? catalog.categories
      : [...catalog.categories, service.category];
    setCatalog((prev) => ({
      ...prev,
      categories: nextCategories,
      services: [service, ...prev.services],
    }));
    setHasDraftChanges(true);
    setNewName('');
    setStatus({ tone: 'warning', message: `Prestation « ${name} » ajoutée en brouillon. Publiez pour incrémenter la version.` });
  };

  const handleToggleGlobalService = (serviceId: string) => {
    setCatalog((prev) => ({
      ...prev,
      services: prev.services.map((svc) =>
        svc.id === serviceId ? { ...svc, enabled: !svc.enabled, sourceVersion: prev.version + 1 } : svc
      ),
    }));
    setHasDraftChanges(true);
  };

  const handleUpdateIndicativePrice = (serviceId: string, amount: number) => {
    const clean = toIntegerFcfa(amount);
    setCatalog((prev) => ({
      ...prev,
      services: prev.services.map((svc) => {
        if (svc.id !== serviceId) return svc;
        return {
          ...cloneService(svc),
          basePrice: clean,
          indicativePrice: clean,
          vehiclePrices: svc.pricingMode === 'by_vehicle' ? vehiclePricesFromBase(clean) : svc.vehiclePrices,
          sourceVersion: prev.version + 1,
        };
      }),
    }));
    setHasDraftChanges(true);
  };

  const handleToggleGlobalPackage = (pkgId: string) => {
    setCatalog((prev) => ({
      ...prev,
      packages: prev.packages.map((pkg) =>
        pkg.id === pkgId ? { ...pkg, enabled: !pkg.enabled, sourceVersion: prev.version + 1 } : pkg
      ),
    }));
    setHasDraftChanges(true);
  };

  const handleAddGlobalEquipment = () => {
    const name = eqName.trim();
    if (!name) return;
    if (catalog.equipments.some((eq) => eq.name.trim().toLocaleLowerCase('fr-FR') === name.toLocaleLowerCase('fr-FR'))) {
      setStatus({ tone: 'error', message: `Un équipement global « ${name} » existe déjà.` });
      return;
    }
    const id = generateId('geq');
    setCatalog((prev) => ({
      ...prev,
      equipments: [
        ...prev.equipments,
        {
          id,
          sourceGlobalId: id,
          name,
          description: eqDesc.trim(),
          quantity: 1,
          status: 'operational',
        },
      ],
    }));
    setEqName('');
    setEqDesc('');
    setHasDraftChanges(true);
    setStatus({ tone: 'warning', message: `Équipement modèle « ${name} » ajouté en brouillon.` });
  };

  const handleAddGlobalSupplement = () => {
    const name = supName.trim();
    if (!name) return;
    if (catalog.supplements.some((sup) => sup.name.trim().toLocaleLowerCase('fr-FR') === name.toLocaleLowerCase('fr-FR'))) {
      setStatus({ tone: 'error', message: `Un supplément global « ${name} » existe déjà.` });
      return;
    }
    const amount = toIntegerFcfa(supAmount);
    setCatalog((prev) => ({
      ...prev,
      supplements: [
        ...prev.supplements,
        {
          id: generateId('gsup'),
          name,
          pricingMode: supMode,
          amount,
          vehicleAmounts: supMode === 'by_vehicle' ? vehiclePricesFromBase(amount) : undefined,
          enabled: true,
          requiresClientApproval: true,
        },
      ],
    }));
    setSupName('');
    setHasDraftChanges(true);
    setStatus({ tone: 'warning', message: `Supplément modèle « ${name} » ajouté en brouillon.` });
  };

  const handleToggleGlobalSupplement = (supId: string) => {
    setCatalog((prev) => ({
      ...prev,
      supplements: prev.supplements.map((sup) =>
        sup.id === supId ? { ...sup, enabled: !sup.enabled } : sup
      ),
    }));
    setHasDraftChanges(true);
  };

  const handlePublish = async () => {
    setPublishing(true);
    setStatus(null);
    const result = await publishGlobalCatalog(
      {
        changelog: changelog.trim() || `Mise à jour du catalogue global (v${catalog.version + 1}).`,
        categories: catalog.categories,
        services: catalog.services,
        packages: catalog.packages,
        equipments: catalog.equipments,
        supplements: catalog.supplements,
      },
      catalog.version
    );
    if (!result.ok) {
      setPublishing(false);
      setStatus({ tone: 'error', message: result.error ?? 'Impossible de publier cette version du catalogue global.' });
      return;
    }
    setCatalog(result.snapshot);
    setHistory(loadGlobalCatalogHistoryLocal());
    setChangelog('');
    setHasDraftChanges(false);
    setPublishing(false);
    setStatus(
      result.remoteSaved
        ? {
            tone: 'success',
            message: `Catalogue global v${result.snapshot.version} publié sur Supabase. Les stations existantes conservent leurs personnalisations.`,
          }
        : {
            tone: 'warning',
            message: result.error || `Catalogue global v${result.snapshot.version} publié localement.`,
          }
    );
  };

  const statusStyles =
    status?.tone === 'error'
      ? 'border-rose-200 bg-rose-50 text-rose-800'
      : status?.tone === 'warning'
        ? 'border-amber-200 bg-amber-50 text-amber-900'
        : 'border-emerald-200 bg-emerald-50 text-emerald-800';
  const StatusIcon = status?.tone === 'error' ? AlertCircle : status?.tone === 'warning' ? AlertTriangle : CheckCircle2;

  return (
    <div className="min-w-0 space-y-5">
      <Panel className="p-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <Layers className="h-5 w-5 text-sky-700" />
              <h2 className="font-display text-lg font-bold text-slate-900">Catalogue global de référence</h2>
              <Badge tone="sky">v{catalog.version}</Badge>
              {hasDraftChanges && <Badge tone="amber">Brouillon non publié</Badge>}
            </div>
            <p className="mt-1 text-xs text-slate-500">
              {catalog.services.length} prestation(s) · {catalog.packages.length} forfait(s) · {catalog.equipments.length} équipement(s) · {catalog.supplements.length} supplément(s) · Publier n’écrase jamais les tarifs locaux des stations.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="text"
              value={changelog}
              onChange={(event) => setChangelog(event.target.value)}
              placeholder="Note de version (changelog)…"
              className="w-60 rounded-xl border border-slate-300 px-3 py-2 text-xs"
            />
            <button
              type="button"
              disabled={publishing}
              onClick={() => void handlePublish()}
              className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-bold text-white disabled:opacity-50 ${
                hasDraftChanges ? 'bg-sky-700 hover:bg-sky-800' : 'bg-slate-900 hover:bg-slate-800'
              }`}
            >
              <UploadCloud className="h-4 w-4" />
              {publishing ? 'Publication…' : `Publier v${catalog.version + 1}`}
            </button>
          </div>
        </div>
        {status && (
          <div
            role={status.tone === 'error' ? 'alert' : 'status'}
            className={`mt-3 flex items-center gap-2 rounded-xl border px-3 py-2 text-xs ${statusStyles}`}
          >
            <StatusIcon className="h-4 w-4 shrink-0" />
            <span>{status.message}</span>
          </div>
        )}
        {history.length > 0 && (
          <div className="mt-4 border-t border-slate-100 pt-3">
            <div className="mb-2 flex items-center gap-1.5 text-[0.6875rem] font-bold uppercase tracking-wide text-slate-500">
              <History className="h-3.5 w-3.5" />
              Historique des versions publiées ({history.length})
            </div>
            <div className="flex gap-2 overflow-x-auto pb-1">
              {history.slice(0, 6).map((entry) => (
                <div
                  key={entry.version}
                  className="shrink-0 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-[0.6875rem]"
                >
                  <div className="flex items-center gap-2">
                    <span className="font-mono font-bold text-slate-900">v{entry.version}</span>
                    <span className="text-slate-400">{formatDateShort(entry.publishedAt)}</span>
                  </div>
                  <p className="mt-0.5 max-w-[220px] truncate text-slate-600">{entry.changelog || 'Mise à jour'}</p>
                  <p className="text-[0.625rem] text-slate-400">{entry.serviceCount} prest. · {entry.packageCount} forfaits</p>
                </div>
              ))}
            </div>
          </div>
        )}
      </Panel>

      {/* Section tabs */}
      <nav
        aria-label="Sections du catalogue global"
        className="flex gap-1.5 overflow-x-auto rounded-2xl border border-slate-200 bg-white p-1.5 shadow-xs"
      >
        {SECTION_TABS.map((item) => {
          const Icon = item.icon;
          const active = section === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setSection(item.id)}
              aria-current={active ? 'page' : undefined}
              className={`inline-flex shrink-0 items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-bold transition-colors ${
                active ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-slate-100'
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              {item.label}
            </button>
          );
        })}
      </nav>

      {section === 'services' && (
        <>
          <Panel className="p-4">
            <div className="flex items-center gap-2 text-xs font-bold text-slate-700">
              <PackagePlus className="h-4 w-4 text-sky-700" />
              Ajouter une prestation modèle au catalogue global
            </div>
            <div className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-[2fr_1.4fr_1fr_1fr_110px_auto]">
              <input
                value={newName}
                onChange={(event) => setNewName(event.target.value)}
                placeholder="Nom de la prestation modèle"
                className="rounded-xl border border-slate-300 px-3 py-2 text-xs"
              />
              <select
                value={newCategory}
                onChange={(event) => setNewCategory(event.target.value)}
                className="rounded-xl border border-slate-300 bg-white px-2.5 py-2 text-xs"
              >
                {catalog.categories.map((cat) => <option key={cat} value={cat}>{cat}</option>)}
              </select>
              <select
                value={newMode}
                onChange={(event) => setNewMode(event.target.value as ServicePricingMode)}
                className="rounded-xl border border-slate-300 bg-white px-2.5 py-2 text-xs"
              >
                <option value="by_vehicle">Par véhicule</option>
                <option value="fixed">Prix fixe</option>
                <option value="by_quantity">Par quantité</option>
                <option value="on_quote">Sur devis</option>
              </select>
              <select
                value={newTier}
                onChange={(event) => setNewTier(event.target.value as ServiceTier)}
                className="rounded-xl border border-slate-300 bg-white px-2.5 py-2 text-xs"
              >
                <option value="standard">Standard</option>
                <option value="premium">Premium</option>
                <option value="prestige">Prestige</option>
              </select>
              <input
                type="number"
                min={0}
                step={100}
                value={newPrice}
                onChange={(event) => setNewPrice(Number(event.target.value))}
                aria-label="Prix indicatif FCFA"
                className="rounded-xl border border-slate-300 px-2.5 py-2 font-mono text-xs"
              />
              <button
                type="button"
                onClick={handleAddGlobalService}
                className="inline-flex items-center justify-center gap-1 rounded-xl bg-sky-700 px-4 py-2 text-xs font-bold text-white hover:bg-sky-800"
              >
                <Plus className="h-3.5 w-3.5" />
                Ajouter
              </button>
            </div>
          </Panel>

          <Panel className="overflow-hidden">
            <div className="flex flex-wrap items-center gap-2.5 border-b border-slate-100 p-4">
              <label className="relative block min-w-[200px] flex-1">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  type="search"
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  placeholder="Rechercher dans le catalogue global…"
                  className="w-full rounded-xl border border-slate-300 py-2 pl-9 pr-3 text-xs"
                />
              </label>
              <select
                value={categoryFilter}
                onChange={(event) => setCategoryFilter(event.target.value)}
                className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs"
              >
                <option value="all">Toutes les catégories ({catalog.services.length})</option>
                {catalog.categories.map((cat) => <option key={cat} value={cat}>{cat}</option>)}
              </select>
              <span className="text-[0.6875rem] font-semibold text-slate-400">
                {Math.min(filteredServices.length, 100)} / {filteredServices.length} affichée(s)
              </span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full min-w-[760px] text-left text-xs">
                <thead className="bg-slate-50 text-[0.6875rem] font-bold uppercase tracking-wide text-slate-500">
                  <tr>
                    <th className="px-4 py-2.5">Prestation</th>
                    <th className="px-3 py-2.5">Catégorie</th>
                    <th className="px-3 py-2.5">Gamme</th>
                    <th className="px-3 py-2.5">Durée</th>
                    <th className="px-3 py-2.5 text-right">Prix indicatif (FCFA)</th>
                    <th className="px-3 py-2.5 text-right">Statut</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredServices.slice(0, 100).map((svc) => (
                    <tr key={svc.id} className={svc.enabled ? 'bg-white' : 'bg-slate-50/70 opacity-65'}>
                      <td className="px-4 py-2.5">
                        <p className="font-semibold text-slate-900">{svc.name}</p>
                        <p className="line-clamp-1 text-[0.625rem] text-slate-500">{svc.description}</p>
                      </td>
                      <td className="px-3 py-2.5 text-slate-600">{svc.category}</td>
                      <td className="px-3 py-2.5">
                        <Badge tone={svc.recommendedTier === 'prestige' ? 'amber' : svc.recommendedTier === 'premium' ? 'sky' : 'slate'}>
                          {svc.recommendedTier}
                        </Badge>
                      </td>
                      <td className="px-3 py-2.5 tabular-nums text-slate-600">{formatDuration(svc.estimatedMinutes)}</td>
                      <td className="px-3 py-2.5 text-right">
                        {svc.pricingMode === 'on_quote' ? (
                          <span className="rounded bg-amber-50 px-2 py-0.5 text-[0.625rem] font-bold text-amber-800">Sur devis</span>
                        ) : (
                          <div className="inline-flex items-center gap-1.5">
                            <input
                              type="number"
                              min={0}
                              step={100}
                              aria-label={`Prix indicatif ${svc.name}`}
                              value={toIntegerFcfa(svc.basePrice)}
                              onChange={(event) => handleUpdateIndicativePrice(svc.id, Number(event.target.value))}
                              className="w-24 rounded-lg border border-slate-300 px-2 py-1 text-right font-mono text-xs"
                            />
                            <span className="hidden text-[0.625rem] text-slate-400 sm:inline">
                              {formatFCFA(svc.basePrice)}
                            </span>
                          </div>
                        )}
                      </td>
                      <td className="px-3 py-2.5 text-right">
                        <button
                          type="button"
                          onClick={() => handleToggleGlobalService(svc.id)}
                          className={`rounded-lg px-2.5 py-1 text-[0.625rem] font-bold ${
                            svc.enabled
                              ? 'bg-emerald-50 text-emerald-800 hover:bg-emerald-100'
                              : 'bg-slate-200 text-slate-600 hover:bg-slate-300'
                          }`}
                        >
                          {svc.enabled ? 'Actif' : 'Inactif'}
                        </button>
                      </td>
                    </tr>
                  ))}
                  {filteredServices.length === 0 && (
                    <tr>
                      <td colSpan={6} className="px-4 py-8 text-center text-xs text-slate-500">
                        Aucune prestation globale ne correspond à ce filtre.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </Panel>
        </>
      )}

      {section === 'packages' && (
        <div className="grid gap-4 md:grid-cols-3">
          {catalog.packages.map((pkg) => (
            <Panel key={pkg.id} className={`p-4 space-y-2 ${pkg.enabled ? '' : 'opacity-65'}`}>
              <div className="flex items-start justify-between gap-2">
                <div>
                  <Badge tone={pkg.tier === 'prestige' ? 'amber' : pkg.tier === 'premium' ? 'sky' : 'slate'}>
                    {pkg.tier}
                  </Badge>
                  <h3 className="mt-1.5 font-display text-base font-bold text-slate-900">{pkg.name}</h3>
                </div>
                <button
                  type="button"
                  onClick={() => handleToggleGlobalPackage(pkg.id)}
                  className={`rounded-lg px-2.5 py-1 text-[0.625rem] font-bold ${
                    pkg.enabled ? 'bg-emerald-50 text-emerald-800' : 'bg-slate-200 text-slate-600'
                  }`}
                >
                  {pkg.enabled ? 'Actif' : 'Inactif'}
                </button>
              </div>
              <p className="text-xs text-slate-600">{pkg.description}</p>
              <p className="text-[0.6875rem] font-semibold text-slate-500">
                {pkg.serviceIds.length} prestation(s) · ~{formatDuration(pkg.estimatedMinutes)} · {pkg.compatibleVehicles.length} véhicule(s)
              </p>
              <div className="grid grid-cols-2 gap-1.5 pt-1 text-[0.6875rem]">
                {VEHICLE_CATEGORIES.filter((v) => pkg.compatibleVehicles.includes(v.id)).map((v) => (
                  <div key={v.id} className="flex justify-between rounded-lg bg-slate-50 px-2 py-1">
                    <span className="text-slate-500">{v.shortLabel}</span>
                    <span className="font-mono font-bold text-slate-800">
                      {formatFCFA(pkg.vehiclePrices?.[v.id] ?? pkg.basePrice)}
                    </span>
                  </div>
                ))}
              </div>
            </Panel>
          ))}
        </div>
      )}

      {section === 'equipments' && (
        <div className="space-y-4">
          <Panel className="p-4">
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-[1.5fr_2fr_auto]">
              <input
                value={eqName}
                onChange={(event) => setEqName(event.target.value)}
                placeholder="Nom de l’équipement modèle (ex. Générateur d’ozone)"
                className="rounded-xl border border-slate-300 px-3 py-2 text-xs"
              />
              <input
                value={eqDesc}
                onChange={(event) => setEqDesc(event.target.value)}
                placeholder="Description courte"
                className="rounded-xl border border-slate-300 px-3 py-2 text-xs"
              />
              <button
                type="button"
                onClick={handleAddGlobalEquipment}
                className="inline-flex items-center justify-center gap-1 rounded-xl bg-sky-700 px-4 py-2 text-xs font-bold text-white hover:bg-sky-800"
              >
                <Plus className="h-3.5 w-3.5" />
                Ajouter
              </button>
            </div>
          </Panel>
          <div className="grid gap-3 md:grid-cols-2">
            {catalog.equipments.map((eq) => (
              <Panel key={eq.id} className="p-4">
                <p className="font-display text-sm font-bold text-slate-900">{eq.name}</p>
                {eq.description && <p className="mt-0.5 text-xs text-slate-500">{eq.description}</p>}
                <p className="mt-1 font-mono text-[0.625rem] text-slate-400">{eq.id}</p>
              </Panel>
            ))}
          </div>
        </div>
      )}

      {section === 'supplements' && (
        <div className="space-y-4">
          <Panel className="p-4">
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-[2fr_140px_120px_auto]">
              <input
                value={supName}
                onChange={(event) => setSupName(event.target.value)}
                placeholder="Nom du supplément modèle"
                className="rounded-xl border border-slate-300 px-3 py-2 text-xs"
              />
              <select
                value={supMode}
                onChange={(event) => setSupMode(event.target.value as 'fixed' | 'by_vehicle')}
                className="rounded-xl border border-slate-300 bg-white px-2.5 py-2 text-xs"
              >
                <option value="fixed">Prix fixe</option>
                <option value="by_vehicle">Par véhicule</option>
              </select>
              <input
                type="number"
                min={0}
                step={100}
                value={supAmount}
                onChange={(event) => setSupAmount(Number(event.target.value))}
                aria-label="Montant indicatif FCFA"
                className="rounded-xl border border-slate-300 px-2.5 py-2 font-mono text-xs"
              />
              <button
                type="button"
                onClick={handleAddGlobalSupplement}
                className="inline-flex items-center justify-center gap-1 rounded-xl bg-sky-700 px-4 py-2 text-xs font-bold text-white hover:bg-sky-800"
              >
                <Plus className="h-3.5 w-3.5" />
                Ajouter
              </button>
            </div>
          </Panel>
          <div className="grid gap-3 md:grid-cols-2">
            {catalog.supplements.map((sup) => (
              <Panel key={sup.id} className={`flex items-center justify-between gap-3 p-4 ${sup.enabled ? '' : 'opacity-65'}`}>
                <div>
                  <p className="font-display text-sm font-bold text-slate-900">{sup.name}</p>
                  <p className="text-xs text-slate-500">
                    {sup.pricingMode === 'by_vehicle' ? 'Par véhicule' : 'Prix fixe'} · {formatFCFA(sup.amount)}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => handleToggleGlobalSupplement(sup.id)}
                  className={`rounded-lg px-2.5 py-1 text-[0.625rem] font-bold ${
                    sup.enabled ? 'bg-emerald-50 text-emerald-800' : 'bg-slate-200 text-slate-600'
                  }`}
                >
                  {sup.enabled ? 'Actif' : 'Inactif'}
                </button>
              </Panel>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
