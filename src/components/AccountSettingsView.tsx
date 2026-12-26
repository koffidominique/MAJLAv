import { useEffect, useRef, useState, type FormEvent } from 'react';
import {
  Building2,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  Palette,
  Tags,
  Plus,
  Save,
  Settings2,
  ShieldCheck,
  Sparkles,
  UserRound,
} from 'lucide-react';
import type { ManagerPermissions, PlanDefinition, Station, StationBranding, StationPricing, UserAccount } from '../types';
import { TeamPermissionsPanel } from './settings/TeamPermissionsPanel';
import { CI_CITIES_COMMUNES } from '../constants';
import { resolveStationBranding } from '../lib/branding';
import { passwordChangeSchema, profileSchema, stationSchema } from '../lib/validation/schemas';
import { EmailAvatar } from './EmailAvatar';
import { BrandingSettingsTab } from './settings/BrandingSettingsTab';
import { CustomerExperienceTab } from './settings/CustomerExperienceTab';
import { PricingCatalogView } from './PricingCatalogView';

export interface StationSettingsInput {
  name: string;
  city: string;
  commune: string;
  phone: string;
  openingHours: string;
  managerName: string;
  managerPhone: string;
  commissionRate: number;
}

export interface SettingsResult {
  ok: boolean;
  error?: string;
  stationId?: string;
  cancelled?: boolean;
}

type SettingsTab = 'branding' | 'customer_xp' | 'services' | 'stations' | 'profile' | 'team_permissions';

interface Props {
  user: UserAccount;
  stations: Station[];
  plan: PlanDefinition;
  canManageStations?: boolean;
  employees?: UserAccount[];
  canEditPermissions?: boolean;
  canManagePricing?: boolean;
  onUpdatePricing?: (stationId: string, pricing: StationPricing) => void;
  onUpdateEmployeePermissions?: (employeeId: string, permissions: ManagerPermissions) => Promise<void> | void;
  onUpdateProfile: (input: { fullName: string; phone: string; city: string }) => Promise<SettingsResult> | SettingsResult;
  onUpdatePassword: (password: string) => Promise<SettingsResult>;
  onUpdateStation: (stationId: string, input: StationSettingsInput) => Promise<SettingsResult> | SettingsResult;
  onUpdateBranding?: (stationId: string, branding: StationBranding) => Promise<SettingsResult> | SettingsResult;
  onCreateStation: (input: StationSettingsInput) => Promise<SettingsResult> | SettingsResult;
  onDeleteStation?: (stationId: string) => Promise<SettingsResult> | SettingsResult;
  onSelectStation?: (stationId: string) => void;
  onUpgrade: () => void;
}

const emptyStation = (user: UserAccount): StationSettingsInput => ({
  name: '',
  city: user.city || 'Abidjan',
  commune: 'Cocody',
  phone: user.phone || '+225 ',
  openingHours: '07:00 - 20:00',
  managerName: user.fullName,
  managerPhone: user.phone || '+225 ',
  commissionRate: 20,
});

function stationInput(station: Station): StationSettingsInput {
  return {
    name: station.name,
    city: station.city,
    commune: station.commune,
    phone: station.phone,
    openingHours: station.openingHours,
    managerName: station.managerName,
    managerPhone: station.managerPhone,
    commissionRate: station.commissionRate,
  };
}

export function AccountSettingsView({
  user,
  stations,
  plan,
  canManageStations = true,
  employees = [],
  canEditPermissions = false,
  canManagePricing = false,
  onUpdatePricing,
  onUpdateEmployeePermissions = () => undefined,
  onUpdateProfile,
  onUpdatePassword,
  onUpdateStation,
  onUpdateBranding,
  onCreateStation,
  onDeleteStation,
  onSelectStation,
  onUpgrade,
}: Props) {
  const [activeSubTab, setActiveSubTab] = useState<SettingsTab>('branding');
  const [profile, setProfile] = useState({ fullName: user.fullName, phone: user.phone, city: user.city });
  const [password, setPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [selectedId, setSelectedId] = useState(stations[0]?.id ?? '');
  const [draft, setDraft] = useState<StationSettingsInput>(() => stations[0] ? stationInput(stations[0]) : emptyStation(user));
  const [brandingDraft, setBrandingDraft] = useState<StationBranding>(() => resolveStationBranding(stations[0]));
  const [creating, setCreating] = useState(stations.length === 0 && canManageStations);
  const [createDraft, setCreateDraft] = useState<StationSettingsInput>(() => emptyStation(user));
  const [submitting, setSubmitting] = useState('');
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const selectedStation = stations.find((station) => station.id === selectedId);
  // On ne suit que l'identité de la station sélectionnée (id) : les updates du
  // store (sync, autres champs) ne doivent pas écraser un brouillon en cours.
  const selectedStationRef = useRef(selectedId);

  useEffect(() => {
    setProfile({ fullName: user.fullName, phone: user.phone, city: user.city });
  }, [user.id, user.fullName, user.phone, user.city]);

  useEffect(() => {
    if (!stations.some((station) => station.id === selectedId)) {
      setSelectedId(stations[0]?.id ?? '');
    }
  }, [stations, selectedId]);

  useEffect(() => {
    if (selectedStationRef.current !== selectedId) {
      selectedStationRef.current = selectedId;
      if (selectedStation) {
        setDraft(stationInput(selectedStation));
        setBrandingDraft(resolveStationBranding(selectedStation));
      }
    }
  }, [selectedId, selectedStation]);

  const run = async (key: string, action: () => Promise<SettingsResult> | SettingsResult, success: string) => {
    setSubmitting(key);
    setError('');
    setMessage('');
    try {
      const result = await action();
      if (result.cancelled) return result;
      if (!result.ok) setError(result.error ?? 'Enregistrement impossible.');
      else setMessage(success);
      return result;
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Enregistrement impossible.');
      return { ok: false, error: caught instanceof Error ? caught.message : 'Enregistrement impossible.' };
    } finally {
      setSubmitting('');
    }
  };

  const saveProfile = (event: FormEvent) => {
    event.preventDefault();
    const validation = profileSchema.safeParse(profile);
    if (!validation.success) {
      setError(validation.error.issues[0]?.message ?? 'Informations invalides.');
      return;
    }
    void run('profile', () => onUpdateProfile(validation.data), 'Informations personnelles enregistrées.');
  };

  const savePassword = (event: FormEvent) => {
    event.preventDefault();
    setError('');
    setMessage('');
    const validation = passwordChangeSchema.safeParse({ password, confirmation });
    if (!validation.success) {
      setError(validation.error.issues[0]?.message ?? 'Mots de passe invalides.');
      return;
    }
    void run('password', async () => {
      const result = await onUpdatePassword(validation.data.password);
      if (result.ok) {
        setPassword('');
        setConfirmation('');
      }
      return result;
    }, 'Mot de passe mis à jour.');
  };

  const validateStation = (value: StationSettingsInput) => {
    const validation = stationSchema.safeParse(value);
    return validation.success ? '' : validation.error.issues[0]?.message ?? 'Informations de station invalides.';
  };

  const saveStation = (event: FormEvent) => {
    event.preventDefault();
    if (!selectedId) return;
    const validationError = validateStation(draft);
    if (validationError) {
      setError(validationError);
      return;
    }
    void run('station', () => onUpdateStation(selectedId, draft), 'Station enregistrée.');
  };

  const saveBranding = async (next: StationBranding, successText: string) => {
    if (!selectedId || !onUpdateBranding) {
      setError('Sélectionnez d’abord une station pour enregistrer la personnalisation.');
      return;
    }
    const result = await run('branding', () => onUpdateBranding(selectedId, next), successText);
    // Resynchronise le brouillon avec l'état persisté (sanitisation, cache) pour
    // que l'UI affiche exactement ce qui a été enregistré.
    if (result?.ok && selectedStation) {
      setBrandingDraft(resolveStationBranding(selectedStation));
    }
  };

  const addStation = (event: FormEvent) => {
    event.preventDefault();
    const validationError = validateStation(createDraft);
    if (validationError) {
      setError(validationError);
      return;
    }
    void run('create', async () => {
      const result = await onCreateStation(createDraft);
      if (result.ok) {
        setCreating(false);
        setCreateDraft(emptyStation(user));
        if (result.stationId) {
          setSelectedId(result.stationId);
          onSelectStation?.(result.stationId);
        }
      }
      return result;
    }, 'Nouvelle station créée.');
  };

  const canCreate = canManageStations && (plan.maxStations === -1 || stations.length < plan.maxStations);
  const cities = CI_CITIES_COMMUNES;

  const allTabs: Array<{ id: SettingsTab; label: string; icon: typeof Palette }> = [
    { id: 'branding', label: 'Identité & App', icon: Palette },
    { id: 'customer_xp', label: 'Expérience client', icon: Sparkles },
    { id: 'services', label: 'Prestations & tarifs', icon: Tags },
    { id: 'stations', label: 'Mes stations', icon: Building2 },
    { id: 'profile', label: 'Profil & Sécurité', icon: UserRound },
    { id: 'team_permissions', label: 'Permissions équipe', icon: ShieldCheck },
  ];
  const tabs = allTabs.filter((tab) => tab.id !== 'services' || (canManagePricing && Boolean(onUpdatePricing)));

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-extrabold text-slate-900">Paramètres & Personnalisation</h1>
          <p className="mt-1 text-sm text-slate-600">
            Adaptez l’identité visuelle, les reçus, les messages WhatsApp et la configuration de vos stations.
          </p>
        </div>

        {stations.length > 1 && (activeSubTab === 'branding' || activeSubTab === 'customer_xp' || activeSubTab === 'services' || activeSubTab === 'team_permissions') && (
          <select
            value={selectedId}
            onChange={(event) => {
              setSelectedId(event.target.value);
              onSelectStation?.(event.target.value);
            }}
            aria-label="Choisir la station à personnaliser"
            className="min-h-[40px] rounded-xl border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-700 outline-none focus:border-sky-600"
          >
            {stations.map((station) => (
              <option key={station.id} value={station.id}>
                {station.name} · {station.commune}
              </option>
            ))}
          </select>
        )}
      </div>

      {/* Sub-navigation */}
      <nav
        aria-label="Sections des paramètres"
        className="flex w-full min-w-0 max-w-full gap-2 overflow-x-auto overscroll-x-contain rounded-2xl border border-slate-200 bg-white p-2 shadow-sm"
      >
        {tabs.map((item) => {
          const Icon = item.icon;
          const active = activeSubTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setActiveSubTab(item.id);
                setError('');
                setMessage('');
              }}
              aria-current={active ? 'page' : undefined}
              className={`inline-flex min-h-[42px] shrink-0 items-center gap-2 rounded-xl px-4 py-2 text-xs font-bold transition-colors ${
                active
                  ? 'bg-slate-900 text-white shadow-sm'
                  : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
              }`}
            >
              <Icon className="h-4 w-4 shrink-0" />
              <span>{item.label}</span>
            </button>
          );
        })}
      </nav>

      {error && (
        <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-3 text-xs font-medium text-red-800">
          {error}
        </div>
      )}
      {message && (
        <div role="status" className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs font-medium text-emerald-800">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          {message}
        </div>
      )}
      {!canManageStations && (activeSubTab === 'branding' || activeSubTab === 'customer_xp' || activeSubTab === 'stations') && (
        <p className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800">
          Seul le propriétaire peut modifier l’identité visuelle, l’expérience client ou les stations.
        </p>
      )}

      {activeSubTab === 'branding' && (
        selectedStation ? (
          <BrandingSettingsTab
            value={brandingDraft}
            stationName={selectedStation.name}
            planName={plan.name}
            canEdit={canManageStations && Boolean(onUpdateBranding)}
            saving={submitting === 'branding'}
            onChange={setBrandingDraft}
            onSave={(next) => saveBranding(next, 'Identité et personnalisation enregistrées.')}
            onError={(msg) => setError(msg)}
          />
        ) : (
          <div className="rounded-3xl border border-dashed border-slate-300 bg-white p-8 text-center">
            <p className="text-sm font-semibold text-slate-700">Créez d’abord une station pour personnaliser l’application.</p>
            {canManageStations && (
              <button
                type="button"
                onClick={() => {
                  setCreating(true);
                  setActiveSubTab('stations');
                }}
                className="mt-4 inline-flex items-center gap-2 rounded-xl bg-sky-700 px-4 py-2.5 text-xs font-bold text-white"
              >
                <Plus className="h-4 w-4" />
                Créer ma station
              </button>
            )}
          </div>
        )
      )}

      {activeSubTab === 'customer_xp' && (
        selectedStation ? (
          <CustomerExperienceTab
            value={brandingDraft}
            station={selectedStation}
            canEdit={canManageStations && Boolean(onUpdateBranding)}
            saving={submitting === 'branding'}
            onChange={setBrandingDraft}
            onSave={(next) => saveBranding(next, 'Paramètres d’expérience client enregistrés.')}
            onError={(msg) => setError(msg)}
          />
        ) : (
          <div className="rounded-3xl border border-dashed border-slate-300 bg-white p-8 text-center">
            <p className="text-sm font-semibold text-slate-700">Créez d’abord une station pour configurer les reçus et WhatsApp.</p>
          </div>
        )
      )}

      {activeSubTab === 'services' && canManagePricing && onUpdatePricing && (
        selectedStation ? (
          <PricingCatalogView
            station={selectedStation}
            permissions={{ canManagePricing }}
            onUpdatePricing={(pricing) => onUpdatePricing(selectedStation.id, pricing)}
          />
        ) : (
          <div className="rounded-3xl border border-dashed border-slate-300 bg-white p-8 text-center">
            <p className="text-sm font-semibold text-slate-700">Créez d’abord une station pour définir vos prestations et tarifs.</p>
          </div>
        )
      )}

      {activeSubTab === 'stations' && (
        <section className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <Building2 className="h-5 w-5 text-sky-700" />
              <h2 className="font-display text-lg font-bold text-slate-900">Mes stations</h2>
            </div>
            {canManageStations && (
              <button
                type="button"
                onClick={() => canCreate ? setCreating(true) : onUpgrade()}
                className="inline-flex items-center gap-2 rounded-xl bg-sky-700 px-4 py-2.5 text-xs font-bold text-white hover:bg-sky-800"
              >
                <Plus className="h-4 w-4" />
                {canCreate ? 'Créer une station' : `Limite ${plan.name} atteinte · Voir Pro`}
              </button>
            )}
          </div>

          <div className="mt-4 flex flex-wrap gap-2">
            {stations.map((station) => (
              <button
                key={station.id}
                type="button"
                onClick={() => {
                  setSelectedId(station.id);
                  setCreating(false);
                  onSelectStation?.(station.id);
                }}
                className={`rounded-xl border px-3 py-2 text-xs font-semibold transition-colors ${
                  selectedId === station.id && !creating
                    ? 'border-sky-600 bg-sky-50 text-sky-800'
                    : 'border-slate-200 text-slate-600 hover:border-slate-300'
                }`}
              >
                {station.name}
              </button>
            ))}
          </div>

          {creating && canManageStations ? (
            <form onSubmit={addStation} className="mt-5 rounded-2xl bg-slate-50 p-4">
              <h3 className="text-sm font-bold text-slate-800">Nouvelle station</h3>
              <StationFields value={createDraft} onChange={setCreateDraft} cities={cities} />
              <div className="mt-4 flex gap-2">
                <button type="submit" disabled={submitting === 'create'} className="rounded-xl bg-sky-700 px-4 py-2.5 text-xs font-bold text-white disabled:opacity-50">
                  {submitting === 'create' ? 'Création…' : 'Créer la station'}
                </button>
                <button type="button" onClick={() => setCreating(false)} className="rounded-xl border border-slate-300 px-4 py-2.5 text-xs font-semibold text-slate-600">
                  Annuler
                </button>
              </div>
            </form>
          ) : selectedStation ? (
            <form onSubmit={saveStation} className="mt-5 rounded-2xl bg-slate-50 p-4">
              <div className="flex items-center justify-between gap-3">
                <h3 className="text-sm font-bold text-slate-800">{selectedStation.name}</h3>
                {onDeleteStation && canManageStations && (
                  <button
                    type="button"
                    onClick={() => { void run('delete', () => onDeleteStation(selectedStation.id), 'Station supprimée.'); }}
                    className="text-xs font-semibold text-red-600 hover:text-red-700"
                  >
                    Supprimer cette station
                  </button>
                )}
              </div>
              <fieldset disabled={!canManageStations || submitting === 'station'}>
                <StationFields value={draft} onChange={setDraft} cities={cities} />
              </fieldset>
              {canManageStations && (
                <button type="submit" disabled={submitting === 'station'} className="mt-4 inline-flex items-center gap-2 rounded-xl bg-sky-700 px-4 py-2.5 text-xs font-bold text-white disabled:opacity-50">
                  <Settings2 className="h-4 w-4" />
                  {submitting === 'station' ? 'Enregistrement…' : 'Enregistrer la station'}
                </button>
              )}
            </form>
          ) : (
            <p className="mt-5 rounded-xl border border-dashed border-slate-300 p-6 text-center text-sm text-slate-500">
              Aucune station configurée.
            </p>
          )}
        </section>
      )}

      {activeSubTab === 'team_permissions' && (
        selectedStation ? (
          <TeamPermissionsPanel employees={employees} canEdit={canEditPermissions} onUpdate={onUpdateEmployeePermissions} />
        ) : (
          <p className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-500">Créez d’abord une station pour gérer les permissions de l’équipe.</p>
        )
      )}

      {activeSubTab === 'profile' && (
        <div className="grid gap-6 xl:grid-cols-2">
          <section className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="flex items-center gap-3">
              <EmailAvatar
                email={user.email}
                name={user.fullName}
                size={96}
                className="h-10 w-10 shrink-0 rounded-full border border-slate-200 bg-slate-50 object-cover"
              />
              <div className="flex items-center gap-2">
                <UserRound className="h-5 w-5 text-sky-700" />
                <h2 className="font-display text-lg font-bold text-slate-900">Profil personnel</h2>
              </div>
            </div>
            <form onSubmit={saveProfile} className="mt-4 space-y-3">
              <label className="block text-xs font-semibold text-slate-600">
                Nom complet
                <input required minLength={2} value={profile.fullName} onChange={(event) => setProfile({ ...profile, fullName: event.target.value })} className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm font-normal" />
              </label>
              <label className="block text-xs font-semibold text-slate-600">
                E-mail
                <input value={user.email} readOnly className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-sm font-normal text-slate-500" />
                <span className="mt-1 block text-[0.625rem] font-normal text-slate-400">L’e-mail de connexion ne peut pas être modifié ici.</span>
              </label>
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="text-xs font-semibold text-slate-600">
                  Téléphone
                  <input required value={profile.phone} onChange={(event) => setProfile({ ...profile, phone: event.target.value })} className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm font-normal" />
                </label>
                <label className="text-xs font-semibold text-slate-600">
                  Ville
                  <select value={profile.city} onChange={(event) => setProfile({ ...profile, city: event.target.value })} className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm font-normal">
                    {cities.map((city) => <option key={city.city}>{city.city}</option>)}
                  </select>
                </label>
              </div>
              <button type="submit" disabled={submitting === 'profile'} className="inline-flex items-center gap-2 rounded-xl bg-sky-700 px-4 py-2.5 text-xs font-bold text-white disabled:opacity-50">
                <Save className="h-4 w-4" />
                {submitting === 'profile' ? 'Enregistrement…' : 'Enregistrer le profil'}
              </button>
            </form>
          </section>

          <section className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="flex items-center gap-2">
              <KeyRound className="h-5 w-5 text-sky-700" />
              <h2 className="font-display text-lg font-bold text-slate-900">Mot de passe</h2>
            </div>
            <form onSubmit={savePassword} className="mt-4 space-y-3">
              <label className="block text-xs font-semibold text-slate-600">
                Nouveau mot de passe
                <div className="relative mt-1">
                  <input
                    type={showPassword ? 'text' : 'password'}
                    required
                    minLength={6}
                    autoComplete="new-password"
                    value={password}
                    onChange={(event) => setPassword(event.target.value)}
                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 pr-10 text-sm font-normal"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={showPassword ? 'Masquer le mot de passe' : 'Afficher le mot de passe'}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </label>
              <label className="block text-xs font-semibold text-slate-600">
                Confirmation
                <input
                  type={showPassword ? 'text' : 'password'}
                  required
                  minLength={6}
                  autoComplete="new-password"
                  value={confirmation}
                  onChange={(event) => setConfirmation(event.target.value)}
                  className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm font-normal"
                />
              </label>
              {password.length > 0 && (
                <p className={`text-[0.6875rem] font-medium ${password.length >= 10 ? 'text-emerald-700' : password.length >= 6 ? 'text-amber-700' : 'text-rose-700'}`}>
                  Sécurité : {password.length >= 10 ? 'Forte' : password.length >= 6 ? 'Moyenne (ajoutez des caractères pour renforcer)' : 'Trop court (min. 6 caractères)'}
                </p>
              )}
              <button type="submit" disabled={submitting === 'password'} className="inline-flex items-center gap-2 rounded-xl bg-slate-900 px-4 py-2.5 text-xs font-bold text-white disabled:opacity-50">
                <Lock className="h-4 w-4" />
                {submitting === 'password' ? 'Mise à jour…' : 'Modifier le mot de passe'}
              </button>
            </form>
          </section>
        </div>
      )}
    </div>
  );
}

function StationFields({ value, onChange, cities }: { value: StationSettingsInput; onChange: (value: StationSettingsInput) => void; cities: typeof CI_CITIES_COMMUNES }) {
  const cityCommunes = cities.find((city) => city.city === value.city)?.communes ?? ['Centre'];
  return (
    <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
      <label className="text-xs font-semibold text-slate-600">
        Nom
        <input required minLength={2} value={value.name} onChange={(event) => onChange({ ...value, name: event.target.value })} className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm font-normal" />
      </label>
      <label className="text-xs font-semibold text-slate-600">
        Ville
        <select value={value.city} onChange={(event) => { const city = event.target.value; onChange({ ...value, city, commune: cities.find((item) => item.city === city)?.communes[0] ?? 'Centre' }); }} className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm font-normal">
          {cities.map((city) => <option key={city.city}>{city.city}</option>)}
        </select>
      </label>
      <label className="text-xs font-semibold text-slate-600">
        Commune
        <select value={value.commune} onChange={(event) => onChange({ ...value, commune: event.target.value })} className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm font-normal">
          {cityCommunes.map((commune) => <option key={commune}>{commune}</option>)}
        </select>
      </label>
      <label className="text-xs font-semibold text-slate-600">
        Téléphone
        <input required value={value.phone} onChange={(event) => onChange({ ...value, phone: event.target.value })} className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm font-normal" />
      </label>
      <label className="text-xs font-semibold text-slate-600">
        Horaires
        <input required value={value.openingHours} onChange={(event) => onChange({ ...value, openingHours: event.target.value })} placeholder="07:00 - 20:00" className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm font-normal" />
      </label>
      <label className="text-xs font-semibold text-slate-600">
        Gérant
        <input value={value.managerName} onChange={(event) => onChange({ ...value, managerName: event.target.value })} className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm font-normal" />
      </label>
      <label className="text-xs font-semibold text-slate-600">
        Téléphone gérant
        <input value={value.managerPhone} onChange={(event) => onChange({ ...value, managerPhone: event.target.value })} className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm font-normal" />
      </label>
      <label className="text-xs font-semibold text-slate-600">
        Commission par défaut (%)
        <input type="number" min="0" max="60" required value={value.commissionRate} onChange={(event) => onChange({ ...value, commissionRate: Number(event.target.value) })} className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm font-normal" />
      </label>
    </div>
  );
}
