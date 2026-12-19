import { useEffect, useState, type FormEvent } from 'react';
import { Building2, CheckCircle2, KeyRound, Lock, Plus, Save, Settings2, UserRound } from 'lucide-react';
import type { PlanDefinition, Station, UserAccount } from '../types';
import { CI_CITIES_COMMUNES } from '../constants';
import { passwordChangeSchema, profileSchema, stationSchema } from '../lib/validation/schemas';
import { EmailAvatar } from './EmailAvatar';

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

interface Props {
  user: UserAccount;
  stations: Station[];
  plan: PlanDefinition;
  canManageStations?: boolean;
  onUpdateProfile: (input: { fullName: string; phone: string; city: string }) => Promise<SettingsResult> | SettingsResult;
  onUpdatePassword: (password: string) => Promise<SettingsResult>;
  onUpdateStation: (stationId: string, input: StationSettingsInput) => Promise<SettingsResult> | SettingsResult;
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
  onUpdateProfile,
  onUpdatePassword,
  onUpdateStation,
  onCreateStation,
  onDeleteStation,
  onSelectStation,
  onUpgrade,
}: Props) {
  const [profile, setProfile] = useState({ fullName: user.fullName, phone: user.phone, city: user.city });
  const [password, setPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [selectedId, setSelectedId] = useState(stations[0]?.id ?? '');
  const [draft, setDraft] = useState<StationSettingsInput>(() => stations[0] ? stationInput(stations[0]) : emptyStation(user));
  const [creating, setCreating] = useState(stations.length === 0 && canManageStations);
  const [createDraft, setCreateDraft] = useState<StationSettingsInput>(() => emptyStation(user));
  const [submitting, setSubmitting] = useState('');
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  useEffect(() => {
    setProfile({ fullName: user.fullName, phone: user.phone, city: user.city });
  }, [user.id, user.fullName, user.phone, user.city]);

  useEffect(() => {
    if (!stations.some((station) => station.id === selectedId)) {
      setSelectedId(stations[0]?.id ?? '');
    }
  }, [stations, selectedId]);

  useEffect(() => {
    const station = stations.find((item) => item.id === selectedId);
    if (station) setDraft(stationInput(station));
  }, [selectedId, stations]);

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

  const selectedStation = stations.find((station) => station.id === selectedId);
  const canCreate = canManageStations && (plan.maxStations === -1 || stations.length < plan.maxStations);
  const cities = CI_CITIES_COMMUNES;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-extrabold text-slate-900">Paramètres · Profil & Station</h1>
        <p className="mt-1 text-sm text-slate-600">Informations personnelles, sécurité, horaires et commission par défaut.</p>
      </div>
      {error && <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-800">{error}</div>}
      {message && <div role="status" className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-800"><CheckCircle2 className="h-4 w-4" />{message}</div>}

      <div className="grid gap-6 xl:grid-cols-2">
        <section className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex items-center gap-3">
            <EmailAvatar
              email={user.email}
              name={user.fullName}
              size={96}
              className="h-10 w-10 shrink-0 rounded-full border border-slate-200 bg-slate-50 object-cover"
            />
            <div className="flex items-center gap-2"><UserRound className="h-5 w-5 text-sky-700" /><h2 className="font-display text-lg font-bold">Profil personnel</h2></div>
          </div>
          <form onSubmit={saveProfile} className="mt-4 space-y-3">
            <label className="block text-xs font-semibold text-slate-600">Nom complet<input required minLength={2} value={profile.fullName} onChange={(event) => setProfile({ ...profile, fullName: event.target.value })} className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm font-normal" /></label>
            <label className="block text-xs font-semibold text-slate-600">E-mail<input value={user.email} readOnly className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-sm font-normal text-slate-500" /><span className="mt-1 block text-[10px] font-normal text-slate-400">L’e-mail de connexion est géré par Supabase Auth.</span></label>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="text-xs font-semibold text-slate-600">Téléphone<input required value={profile.phone} onChange={(event) => setProfile({ ...profile, phone: event.target.value })} className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm font-normal" /></label>
              <label className="text-xs font-semibold text-slate-600">Ville<select value={profile.city} onChange={(event) => setProfile({ ...profile, city: event.target.value })} className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm font-normal">{cities.map((city) => <option key={city.city}>{city.city}</option>)}</select></label>
            </div>
            <button type="submit" disabled={submitting === 'profile'} className="inline-flex items-center gap-2 rounded-xl bg-sky-700 px-4 py-2.5 text-xs font-bold text-white disabled:opacity-50"><Save className="h-4 w-4" />{submitting === 'profile' ? 'Enregistrement…' : 'Enregistrer le profil'}</button>
          </form>
        </section>

        <section className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex items-center gap-2"><KeyRound className="h-5 w-5 text-sky-700" /><h2 className="font-display text-lg font-bold">Mot de passe</h2></div>
          <form onSubmit={savePassword} className="mt-4 space-y-3">
            <label className="block text-xs font-semibold text-slate-600">Nouveau mot de passe<input type="password" required minLength={6} autoComplete="new-password" value={password} onChange={(event) => setPassword(event.target.value)} className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm font-normal" /></label>
            <label className="block text-xs font-semibold text-slate-600">Confirmation<input type="password" required minLength={6} autoComplete="new-password" value={confirmation} onChange={(event) => setConfirmation(event.target.value)} className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm font-normal" /></label>
            <button type="submit" disabled={submitting === 'password'} className="inline-flex items-center gap-2 rounded-xl bg-slate-900 px-4 py-2.5 text-xs font-bold text-white disabled:opacity-50"><Lock className="h-4 w-4" />{submitting === 'password' ? 'Mise à jour…' : 'Modifier le mot de passe'}</button>
          </form>
        </section>
      </div>

      <section className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2"><Building2 className="h-5 w-5 text-sky-700" /><h2 className="font-display text-lg font-bold">Mes stations</h2></div>
          {canManageStations && <button type="button" onClick={() => canCreate ? setCreating(true) : onUpgrade()} className="inline-flex items-center gap-2 rounded-xl bg-sky-700 px-4 py-2.5 text-xs font-bold text-white"><Plus className="h-4 w-4" />{canCreate ? 'Créer une station' : `Limite ${plan.name} atteinte · Voir Pro`}</button>}
        </div>
        {!canManageStations && <p className="mt-3 rounded-xl bg-amber-50 p-3 text-xs text-amber-800">Seul le propriétaire peut modifier ou créer les stations.</p>}
        <div className="mt-4 flex flex-wrap gap-2">{stations.map((station) => <button key={station.id} type="button" onClick={() => { setSelectedId(station.id); setCreating(false); onSelectStation?.(station.id); }} className={`rounded-xl border px-3 py-2 text-xs font-semibold ${selectedId === station.id && !creating ? 'border-sky-600 bg-sky-50 text-sky-800' : 'border-slate-200 text-slate-600'}`}>{station.name}</button>)}</div>

        {creating && canManageStations ? (
          <form onSubmit={addStation} className="mt-5 rounded-2xl bg-slate-50 p-4">
            <h3 className="text-sm font-bold text-slate-800">Nouvelle station</h3>
            <StationFields value={createDraft} onChange={setCreateDraft} cities={cities} />
            <div className="mt-4 flex gap-2"><button type="submit" disabled={submitting === 'create'} className="rounded-xl bg-sky-700 px-4 py-2.5 text-xs font-bold text-white disabled:opacity-50">{submitting === 'create' ? 'Création…' : 'Créer la station'}</button><button type="button" onClick={() => setCreating(false)} className="rounded-xl border border-slate-300 px-4 py-2.5 text-xs font-semibold text-slate-600">Annuler</button></div>
          </form>
        ) : selectedStation ? (
          <form onSubmit={saveStation} className="mt-5 rounded-2xl bg-slate-50 p-4">
            <div className="flex items-center justify-between gap-3"><h3 className="text-sm font-bold text-slate-800">{selectedStation.name}</h3>{onDeleteStation && canManageStations && <button type="button" onClick={() => { void run('delete', () => onDeleteStation(selectedStation.id), 'Station supprimée.'); }} className="text-xs font-semibold text-red-600">Supprimer cette station</button>}</div>
            <fieldset disabled={!canManageStations || submitting === 'station'}><StationFields value={draft} onChange={setDraft} cities={cities} /></fieldset>
            {canManageStations && <button type="submit" disabled={submitting === 'station'} className="mt-4 inline-flex items-center gap-2 rounded-xl bg-sky-700 px-4 py-2.5 text-xs font-bold text-white disabled:opacity-50"><Settings2 className="h-4 w-4" />{submitting === 'station' ? 'Enregistrement…' : 'Enregistrer la station'}</button>}
          </form>
        ) : <p className="mt-5 rounded-xl border border-dashed border-slate-300 p-6 text-center text-sm text-slate-500">Aucune station configurée.</p>}
      </section>
    </div>
  );
}

function StationFields({ value, onChange, cities }: { value: StationSettingsInput; onChange: (value: StationSettingsInput) => void; cities: typeof CI_CITIES_COMMUNES }) {
  const cityCommunes = cities.find((city) => city.city === value.city)?.communes ?? ['Centre'];
  return <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
    <label className="text-xs font-semibold text-slate-600">Nom<input required minLength={2} value={value.name} onChange={(event) => onChange({ ...value, name: event.target.value })} className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm font-normal" /></label>
    <label className="text-xs font-semibold text-slate-600">Ville<select value={value.city} onChange={(event) => { const city = event.target.value; onChange({ ...value, city, commune: cities.find((item) => item.city === city)?.communes[0] ?? 'Centre' }); }} className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm font-normal">{cities.map((city) => <option key={city.city}>{city.city}</option>)}</select></label>
    <label className="text-xs font-semibold text-slate-600">Commune<select value={value.commune} onChange={(event) => onChange({ ...value, commune: event.target.value })} className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm font-normal">{cityCommunes.map((commune) => <option key={commune}>{commune}</option>)}</select></label>
    <label className="text-xs font-semibold text-slate-600">Téléphone<input required value={value.phone} onChange={(event) => onChange({ ...value, phone: event.target.value })} className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm font-normal" /></label>
    <label className="text-xs font-semibold text-slate-600">Horaires<input required value={value.openingHours} onChange={(event) => onChange({ ...value, openingHours: event.target.value })} placeholder="07:00 - 20:00" className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm font-normal" /></label>
    <label className="text-xs font-semibold text-slate-600">Gérant<input value={value.managerName} onChange={(event) => onChange({ ...value, managerName: event.target.value })} className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm font-normal" /></label>
    <label className="text-xs font-semibold text-slate-600">Téléphone gérant<input value={value.managerPhone} onChange={(event) => onChange({ ...value, managerPhone: event.target.value })} className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm font-normal" /></label>
    <label className="text-xs font-semibold text-slate-600">Commission par défaut (%)<input type="number" min="0" max="60" required value={value.commissionRate} onChange={(event) => onChange({ ...value, commissionRate: Number(event.target.value) })} className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm font-normal" /></label>
  </div>;
}
