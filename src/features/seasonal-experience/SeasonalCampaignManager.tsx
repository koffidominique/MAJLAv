import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Archive, Copy, Eye, EyeOff, Pause, Play, Plus, Save, Sparkles, Trash2, WandSparkles } from 'lucide-react';
import type { UserAccount } from '../../types';
import { supabase } from '../../lib/supabase';
import { Badge, Panel, PanelHeader } from '../../components/superadmin/ui';
import { getCampaignStatusLabel, isoToLocalDateTime, localDateTimeToIso } from './date-helpers';
import { SEASONAL_PRESETS } from './presets';
import { SeasonalExperience } from './components/SeasonalExperience';
import { useAlertDialog } from '../../components/ui/AlertDialogProvider';
import { normalizeCampaign, parseRpcCampaign } from './validation';
import type {
  SeasonalCampaign,
  SeasonalCampaignSettings,
  SeasonalEventType,
  SeasonalIntensity,
  SeasonalPreset,
  SeasonalSurface,
} from './types';

const QUERY_KEY = ['seasonal-experience', 'admin'] as const;
const TIMEZONES = ['Africa/Abidjan', 'UTC', 'Europe/Paris', 'America/New_York'];

interface AdminData {
  globalEnabled: boolean;
  suspendedUntil: string | null;
  campaigns: SeasonalCampaign[];
}

function campaignDefaults(eventType: SeasonalEventType): SeasonalCampaign {
  const preset = eventType === 'christmas' ? SEASONAL_PRESETS['christmas-premium']
    : eventType === 'new_year' ? SEASONAL_PRESETS['new-year-2027-premium']
      : SEASONAL_PRESETS['generic-premium'];
  const startAt = eventType === 'christmas' ? '2026-12-21T00:00:00.000Z'
    : eventType === 'new_year' ? '2026-12-28T00:00:00.000Z' : new Date().toISOString();
  const endAt = eventType === 'christmas' ? '2026-12-28T00:00:00.000Z' : null;
  const slug = `${eventType}-${Date.now().toString(36)}`;
  return {
    id: '', slug, name: eventType === 'christmas' ? 'Noël 2026' : eventType === 'new_year' ? 'Nouvel An 2027' : 'Nouvelle campagne',
    eventType, description: null, enabled: false, status: 'draft', startAt, endAt,
    timezone: 'Africa/Abidjan', priority: 0, animationPreset: preset.id, intensity: preset.defaultIntensity,
    targetSurfaces: [...preset.surfaces], deviceTargets: ['desktop', 'tablet', 'mobile'],
    settings: structuredClone(preset.settings), createdAt: undefined, updatedAt: undefined,
  };
}

function statusTone(status: string): 'slate' | 'sky' | 'emerald' | 'amber' | 'rose' | 'violet' {
  if (status === 'Active') return 'emerald';
  if (status === 'Programmée') return 'sky';
  if (status === 'Suspendue') return 'amber';
  if (status === 'Expirée' || status === 'Archivée') return 'slate';
  return 'violet';
}

function formatInZone(value: string | null, timeZone: string): string {
  if (!value) return 'Sans date de fin';
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return 'Date invalide';
  return new Intl.DateTimeFormat('fr-FR', { timeZone, dateStyle: 'medium', timeStyle: 'short' }).format(date);
}

function remainingLabel(endAt: string | null): string {
  if (!endAt) return 'Aucune expiration configurée';
  const remaining = Date.parse(endAt) - Date.now();
  if (!Number.isFinite(remaining) || remaining <= 0) return 'Campagne expirée';
  const days = Math.floor(remaining / 86_400_000);
  const hours = Math.floor((remaining % 86_400_000) / 3_600_000);
  const minutes = Math.floor((remaining % 3_600_000) / 60_000);
  return days ? `${days} j ${hours} h restantes` : hours ? `${hours} h ${minutes} min restantes` : `${minutes} min restantes`;
}

async function loadAdminData(): Promise<AdminData> {
  if (!supabase) throw new Error('Connexion Supabase non configurée.');
  const [settingsResult, campaignsResult] = await Promise.all([
    supabase.from('seasonal_experience_settings').select('global_enabled, suspended_until').eq('singleton', true).maybeSingle(),
    supabase.from('seasonal_campaigns').select('*').order('start_at', { ascending: true }),
  ]);
  if (settingsResult.error) throw settingsResult.error;
  if (campaignsResult.error) throw campaignsResult.error;
  if (!settingsResult.data) throw new Error('Configuration événementielle absente : appliquez la migration Supabase de l’Experience Engine.');
  return {
    globalEnabled: settingsResult.data.global_enabled,
    suspendedUntil: settingsResult.data.suspended_until,
    campaigns: (campaignsResult.data ?? []).map((row) => parseRpcCampaign(row)).filter((row): row is SeasonalCampaign => row !== null),
  };
}

function campaignToRow(campaign: SeasonalCampaign, actorId: string) {
  return {
    slug: campaign.slug,
    name: campaign.name,
    event_type: campaign.eventType,
    description: campaign.description,
    enabled: campaign.enabled,
    status: campaign.status,
    start_at: campaign.startAt,
    end_at: campaign.endAt,
    timezone: campaign.timezone,
    priority: campaign.priority,
    animation_preset: campaign.animationPreset,
    intensity: campaign.intensity,
    target_surfaces: campaign.targetSurfaces,
    device_targets: campaign.deviceTargets,
    settings: campaign.settings,
    updated_by: actorId,
  };
}

export function SeasonalCampaignManager({ currentUser }: { currentUser: UserAccount }) {
  const { confirm } = useAlertDialog();
  const queryClient = useQueryClient();
  const adminQuery = useQuery({ queryKey: QUERY_KEY, queryFn: loadAdminData, staleTime: 15_000, retry: false });
  const [draft, setDraft] = useState<SeasonalCampaign | null>(null);
  const [preview, setPreview] = useState<SeasonalCampaign | null>(null);
  const [startLocal, setStartLocal] = useState('');
  const [endLocal, setEndLocal] = useState('');
  const [sequenceLocal, setSequenceLocal] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [formNotice, setFormNotice] = useState<string | null>(null);
  const [now, setNow] = useState(Date.now());

  useEffect(() => {
    const intervalId = window.setInterval(() => setNow(Date.now()), 60_000);
    return () => window.clearInterval(intervalId);
  }, []);

  const refresh = () => queryClient.invalidateQueries({ queryKey: QUERY_KEY });
  const campaignMutation = useMutation({
    mutationFn: async ({ campaign, mode }: { campaign: SeasonalCampaign; mode: 'save' | 'publish' | 'suspend' | 'archive' | 'duplicate' | 'delete' }) => {
      if (!supabase) throw new Error('Connexion Supabase non configurée.');
      if (mode === 'delete') {
        const { error } = await supabase.from('seasonal_campaigns').delete().eq('id', campaign.id);
        if (error) throw error;
        return;
      }
      let next = campaign;
      if (mode === 'publish') next = { ...campaign, enabled: true, status: 'scheduled' };
      if (mode === 'suspend') next = { ...campaign, enabled: false, status: 'suspended' };
      if (mode === 'archive') next = { ...campaign, enabled: false, status: 'archived' };
      if (mode === 'duplicate') {
        next = { ...campaign, id: '', slug: `${campaign.slug}-copy-${Date.now().toString(36)}`.slice(0, 80), name: `${campaign.name} — copie`, enabled: false, status: 'draft' };
      }
      const row = campaignToRow(next, currentUser.id);
      if (mode === 'duplicate' || !campaign.id) {
        const { error } = await supabase.from('seasonal_campaigns').insert({ ...row, created_by: currentUser.id });
        if (error) throw error;
      } else {
        const { error } = await supabase.from('seasonal_campaigns').update(row).eq('id', campaign.id);
        if (error) throw error;
      }
    },
    onSuccess: async () => {
      setFormNotice('Modifications enregistrées dans Supabase.');
      setFormError(null);
      await refresh();
    },
    onError: (error) => setFormError(error instanceof Error ? error.message : 'Échec de l’opération. Vérifiez la connexion et les droits SuperAdmin.'),
  });

  const settingsMutation = useMutation({
    mutationFn: async (patch: { global_enabled?: boolean; suspended_until?: string | null }) => {
      if (!supabase) throw new Error('Connexion Supabase non configurée.');
      const { error } = await supabase.from('seasonal_experience_settings').update({ ...patch, updated_by: currentUser.id }).eq('singleton', true);
      if (error) throw error;
    },
    onSuccess: refresh,
    onError: (error) => setFormError(error instanceof Error ? error.message : 'Impossible de modifier la configuration générale.'),
  });

  const data = adminQuery.data;
  const campaigns = data?.campaigns ?? [];
  const pauseIsActive = Boolean(data?.suspendedUntil && Date.parse(data.suspendedUntil) > now);
  const activeCampaign = useMemo(() => data?.globalEnabled && !pauseIsActive
    ? campaigns.find((campaign) => getCampaignStatusLabel(campaign, now) === 'Active') ?? null
    : null, [campaigns, data?.globalEnabled, now, pauseIsActive]);
  const nextCampaign = useMemo(() => campaigns.filter((campaign) => getCampaignStatusLabel(campaign, now) === 'Programmée').sort((a, b) => Date.parse(a.startAt) - Date.parse(b.startAt))[0] ?? null, [campaigns, now]);

  const openEditor = (campaign: SeasonalCampaign) => {
    setDraft(campaign);
    setStartLocal(isoToLocalDateTime(campaign.startAt, campaign.timezone));
    setEndLocal(isoToLocalDateTime(campaign.endAt, campaign.timezone));
    setSequenceLocal(isoToLocalDateTime(campaign.settings.newYearSequence.startAt, campaign.timezone));
    setFormError(null);
    setFormNotice(null);
  };

  const newDraft = (eventType: SeasonalEventType) => openEditor(campaignDefaults(eventType));

  const updateDraft = (patch: Partial<SeasonalCampaign>) => setDraft((current) => current ? { ...current, ...patch } : current);
  const updateSettings = (patch: Partial<SeasonalCampaignSettings>) => setDraft((current) => current ? { ...current, settings: { ...current.settings, ...patch } } : current);

  const handleSave = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!draft) return;
    setFormError(null);
    setFormNotice(null);
    const startAt = localDateTimeToIso(startLocal, draft.timezone);
    const endAt = endLocal ? localDateTimeToIso(endLocal, draft.timezone) : null;
    const sequenceStartAt = localDateTimeToIso(sequenceLocal, draft.timezone) ?? draft.settings.newYearSequence.startAt;
    if (!startAt || (endLocal && !endAt)) {
      setFormError('Une date ne correspond pas à une heure valide dans le fuseau sélectionné.');
      return;
    }
    const normalized = normalizeCampaign({
      ...draft,
      startAt,
      endAt,
      settings: { ...draft.settings, newYearSequence: { ...draft.settings.newYearSequence, startAt: sequenceStartAt } },
    });
    if (!normalized.campaign) {
      setFormError(normalized.errors.join(' '));
      return;
    }
    const next = normalized.campaign.status === 'draft'
      ? { ...normalized.campaign, enabled: false, status: 'draft' as const }
      : normalized.campaign;
    try {
      await campaignMutation.mutateAsync({ campaign: next, mode: 'save' });
      setDraft(null);
    } catch {
      // Mutation error is displayed by its onError handler.
    }
  };

  const setCampaignState = async (campaign: SeasonalCampaign, mode: 'publish' | 'suspend' | 'archive' | 'duplicate' | 'delete') => {
    if (mode === 'delete' && !await confirm({
      title: `Supprimer la campagne « ${campaign.name} » ?`,
      description: 'La campagne sera supprimée définitivement et ne pourra plus être restaurée.',
      confirmLabel: 'Supprimer la campagne',
      variant: 'destructive',
    })) return;
    if (mode === 'publish' && !await confirm({
      title: `Publier la campagne « ${campaign.name} » ?`,
      description: 'Elle pourra s’afficher sur les surfaces et aux dates configurées dès sa publication.',
      confirmLabel: 'Publier la campagne',
    })) return;
    try {
      await campaignMutation.mutateAsync({ campaign, mode });
    } catch {
      // Error shown in panel.
    }
  };

  const setPreset = (preset: SeasonalPreset) => {
    if (!draft) return;
    const definition = SEASONAL_PRESETS[preset];
    setDraft({ ...draft, eventType: definition.eventType, animationPreset: preset, intensity: definition.defaultIntensity, settings: structuredClone(definition.settings) });
  };

  const globalPauseRemaining = data?.suspendedUntil ? Math.max(0, Date.parse(data.suspendedUntil) - now) : 0;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="mb-1 flex items-center gap-2 text-xs font-semibold text-amber-700"><Sparkles className="h-4 w-4" />Expérience utilisateur</div>
          <h1 className="font-display text-2xl font-extrabold tracking-tight text-slate-900 sm:text-3xl">Animations événementielles</h1>
          <p className="mt-1 max-w-2xl text-sm text-slate-500">Programmez les campagnes, prévisualisez leurs effets et publiez uniquement les versions validées.</p>
        </div>
        <Badge tone="violet">SuperAdmin · gestion sécurisée</Badge>
      </div>

      {formError && <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">{formError}</div>}
      {formNotice && <div role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">{formNotice}</div>}

      {adminQuery.isLoading && <Panel className="p-5 text-sm text-slate-500">Chargement de la configuration des campagnes…</Panel>}
      {adminQuery.error && (
        <Panel className="border-amber-200 bg-amber-50 p-5">
          <h2 className="font-semibold text-amber-900">Configuration Supabase indisponible</h2>
          <p className="mt-1 text-sm text-amber-800">{adminQuery.error instanceof Error ? adminQuery.error.message : 'Vérifiez la migration et vos droits SuperAdmin.'}</p>
          <button type="button" onClick={() => void adminQuery.refetch()} className="mt-3 rounded-lg border border-amber-300 px-3 py-2 text-xs font-bold text-amber-900">Réessayer</button>
        </Panel>
      )}

      {data && (
        <>
          <div className="grid gap-4 xl:grid-cols-[minmax(0,1.15fr)_minmax(300px,0.85fr)]">
            <Panel className="overflow-hidden">
              <PanelHeader title="État de l’expérience" description="L’arrêt global prévaut sur l’état individuel de chaque campagne." />
              <div className="grid gap-4 p-5 sm:grid-cols-2">
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
                  <div className="flex items-center justify-between gap-3">
                    <div>
                      <p className="text-xs font-bold uppercase tracking-wide text-slate-500">Moteur global</p>
                      <p className="mt-1 text-lg font-extrabold text-slate-900">{!data.globalEnabled ? 'Désactivé' : globalPauseRemaining > 0 ? 'En pause' : 'Activé'}</p>
                    </div>
                    <span className={`h-3 w-3 rounded-full ${data.globalEnabled && globalPauseRemaining === 0 ? 'bg-emerald-500' : 'bg-amber-500'}`} />
                  </div>
                  <div className="mt-4 flex flex-wrap gap-2">
                    <button
                      type="button"
                      disabled={settingsMutation.isPending}
                      onClick={async () => {
                        if (data.globalEnabled && !await confirm({
                          title: 'Désactiver toutes les animations ?',
                          description: 'Les campagnes événementielles cesseront de s’afficher sur les applications concernées.',
                          confirmLabel: 'Désactiver les animations',
                          variant: 'destructive',
                        })) return;
                        settingsMutation.mutate({ global_enabled: !data.globalEnabled, suspended_until: null });
                      }}
                      className={`inline-flex min-h-10 items-center gap-2 rounded-lg px-3 py-2 text-xs font-bold text-white disabled:opacity-50 ${data.globalEnabled ? 'bg-rose-700 hover:bg-rose-800' : 'bg-emerald-700 hover:bg-emerald-800'}`}
                    >
                      {data.globalEnabled ? <EyeOff size={15} /> : <Eye size={15} />}
                      {data.globalEnabled ? 'Désactiver tout' : 'Réactiver tout'}
                    </button>
                    {data.globalEnabled && (
                      <>
                        <button type="button" disabled={settingsMutation.isPending} onClick={() => settingsMutation.mutate({ suspended_until: new Date(Date.now() + 60 * 60_000).toISOString() })} className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-xs font-bold text-amber-900 disabled:opacity-50"><Pause size={14} />Pause 1 h</button>
                        {globalPauseRemaining > 0 && <button type="button" onClick={() => settingsMutation.mutate({ suspended_until: null })} className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-emerald-300 bg-emerald-50 px-3 py-2 text-xs font-bold text-emerald-900"><Play size={14} />Reprendre</button>}
                      </>
                    )}
                  </div>
                  {globalPauseRemaining > 0 && <p className="mt-2 text-xs text-amber-800">Reprise automatique dans {Math.ceil(globalPauseRemaining / 60_000)} min.</p>}
                </div>
                <div className="rounded-xl border border-slate-200 bg-white p-4">
                  <p className="text-xs font-bold uppercase tracking-wide text-slate-500">Campagne courante</p>
                  {activeCampaign ? (
                    <>
                      <div className="mt-2 flex flex-wrap items-center gap-2"><h3 className="font-display text-lg font-extrabold text-slate-900">{activeCampaign.name}</h3><Badge tone="emerald">Active</Badge></div>
                      <p className="mt-1 text-xs text-slate-500">{activeCampaign.eventType === 'christmas' ? 'Noël' : activeCampaign.eventType === 'new_year' ? 'Nouvel An' : 'Personnalisée'} · Intensité {activeCampaign.intensity}</p>
                      <p className="mt-2 text-xs text-slate-600">Fin : {formatInZone(activeCampaign.endAt, activeCampaign.timezone)}</p>
                      <p className="text-xs font-semibold text-emerald-800">{remainingLabel(activeCampaign.endAt)}</p>
                    </>
                  ) : <p className="mt-2 text-sm text-slate-500">Aucune campagne active à cet instant.</p>}
                  {nextCampaign && <p className="mt-3 border-t border-slate-100 pt-3 text-xs text-slate-600"><span className="font-bold">Prochaine :</span> {nextCampaign.name} · {formatInZone(nextCampaign.startAt, nextCampaign.timezone)}</p>}
                </div>
              </div>
            </Panel>

            <Panel className="overflow-hidden">
              <PanelHeader title="Prévisualisation indépendante" description="Aperçu local uniquement ; il ne publie ni ne modifie la campagne." action={preview && <button type="button" onClick={() => setPreview(null)} className="text-xs font-bold text-sky-700 hover:text-sky-900">Réinitialiser l’aperçu</button>} />
              <div className="p-4">
                <div className="seasonal-preview-stage">
                  <div className="absolute inset-0 z-[1] flex flex-col items-center justify-center p-6 text-center text-white/75">
                    {!preview && <><WandSparkles className="mb-2 h-8 w-8 text-amber-300" /><p className="text-sm font-semibold">Choisissez « Aperçu » sur une campagne pour tester ses effets.</p><p className="mt-1 text-xs">Les paramètres non publiés restent visibles uniquement ici.</p></>}
                  </div>
                  {preview && <SeasonalExperience surface="professional" previewCampaign={preview} previewMode />}
                </div>
                {preview && <p className="mt-2 truncate text-xs text-slate-500">Aperçu : {preview.name} · {preview.intensity}</p>}
              </div>
            </Panel>
          </div>

          <Panel className="overflow-hidden">
            <PanelHeader
              title="Campagnes"
              description={`${campaigns.length} campagne(s) · les conflits sont arbitrés par priorité puis date de début.`}
              action={<div className="flex flex-wrap gap-2"><button type="button" onClick={() => newDraft('christmas')} className="inline-flex min-h-10 items-center gap-2 rounded-lg bg-slate-900 px-3 py-2 text-xs font-bold text-white hover:bg-slate-800"><Plus size={15} />Noël</button><button type="button" onClick={() => newDraft('new_year')} className="inline-flex min-h-10 items-center gap-2 rounded-lg bg-slate-900 px-3 py-2 text-xs font-bold text-white hover:bg-slate-800"><Plus size={15} />Nouvel An</button><button type="button" onClick={() => newDraft('custom')} className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-slate-300 px-3 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50"><Plus size={15} />Personnalisée</button></div>}
            />
            <div className="divide-y divide-slate-100">
              {campaigns.length === 0 && <p className="p-6 text-sm text-slate-500">Aucune campagne. Utilisez les modèles pour créer un brouillon.</p>}
              {campaigns.map((campaign) => {
                const label = getCampaignStatusLabel(campaign);
                return (
                  <article key={campaign.id} className="flex flex-col gap-4 p-4 sm:flex-row sm:items-center sm:justify-between sm:px-5">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2"><h3 className="font-bold text-slate-900">{campaign.name}</h3><Badge tone={statusTone(label)}>{label}</Badge><Badge tone="slate">{campaign.intensity}</Badge></div>
                      <p className="mt-1 text-xs text-slate-500">{campaign.eventType} · {formatInZone(campaign.startAt, campaign.timezone)} → {formatInZone(campaign.endAt, campaign.timezone)}</p>
                      <p className="mt-1 text-xs text-slate-500">Surfaces : {campaign.targetSurfaces.join(', ') || 'aucune'} · Priorité {campaign.priority} · {remainingLabel(campaign.endAt)}</p>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      <button type="button" onClick={() => setPreview(campaign)} className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-sky-200 px-2.5 text-xs font-bold text-sky-800 hover:bg-sky-50"><Eye size={14} />Aperçu</button>
                      <button type="button" onClick={() => openEditor(campaign)} className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-slate-200 px-2.5 text-xs font-bold text-slate-700 hover:bg-slate-50">Modifier</button>
                      <button type="button" onClick={() => void setCampaignState(campaign, 'duplicate')} title="Dupliquer" aria-label={`Dupliquer ${campaign.name}`} className="grid min-h-9 min-w-9 place-items-center rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50"><Copy size={14} /></button>
                      {campaign.status === 'draft' || campaign.status === 'suspended' ? (
                        <button type="button" onClick={() => void setCampaignState(campaign, 'publish')} className="inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-emerald-700 px-2.5 text-xs font-bold text-white hover:bg-emerald-800"><Play size={14} />Publier</button>
                      ) : campaign.status !== 'archived' && (
                        <button type="button" onClick={() => void setCampaignState(campaign, 'suspend')} className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-amber-300 bg-amber-50 px-2.5 text-xs font-bold text-amber-900 hover:bg-amber-100"><Pause size={14} />Suspendre</button>
                      )}
                      {campaign.status !== 'archived' && <button type="button" onClick={() => void setCampaignState(campaign, 'archive')} title="Archiver" aria-label={`Archiver ${campaign.name}`} className="grid min-h-9 min-w-9 place-items-center rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50"><Archive size={14} /></button>}
                      {campaign.status === 'draft' && <button type="button" onClick={() => void setCampaignState(campaign, 'delete')} title="Supprimer le brouillon" aria-label={`Supprimer ${campaign.name}`} className="grid min-h-9 min-w-9 place-items-center rounded-lg border border-rose-200 text-rose-700 hover:bg-rose-50"><Trash2 size={14} /></button>}
                    </div>
                  </article>
                );
              })}
            </div>
          </Panel>

          {draft && (
            <Panel className="overflow-hidden">
              <PanelHeader title={draft.id ? `Modifier · ${draft.name}` : 'Nouveau brouillon'} description="Les dates sont stockées en UTC, puis comparées avec l’heure réelle du serveur. Les valeurs initiales peuvent être modifiées ici." action={<button type="button" onClick={() => setDraft(null)} className="text-xs font-bold text-slate-500 hover:text-slate-900">Fermer</button>} />
              <form onSubmit={handleSave} className="space-y-5 p-4 sm:p-6">
                <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
                  <label className="block text-xs font-semibold text-slate-700">Nom<input required maxLength={100} value={draft.name} onChange={(event) => updateDraft({ name: event.target.value })} className="mt-1.5 min-h-11 w-full rounded-lg border border-slate-300 px-3 text-sm" /></label>
                  <label className="block text-xs font-semibold text-slate-700">Type / preset<select value={draft.animationPreset} onChange={(event) => setPreset(event.target.value as SeasonalPreset)} className="mt-1.5 min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm"><option value="christmas-premium">Noël · Premium</option><option value="new-year-2027-premium">Nouvel An 2027 · Premium</option><option value="generic-premium">Personnalisée · Premium</option></select></label>
                  <label className="block text-xs font-semibold text-slate-700">Fuseau horaire<select value={draft.timezone} onChange={(event) => updateDraft({ timezone: event.target.value })} className="mt-1.5 min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm">{TIMEZONES.map((zone) => <option key={zone} value={zone}>{zone}</option>)}</select></label>
                  <label className="block text-xs font-semibold text-slate-700">Début<input required type="datetime-local" value={startLocal} onChange={(event) => setStartLocal(event.target.value)} className="mt-1.5 min-h-11 w-full rounded-lg border border-slate-300 px-3 text-sm" /></label>
                  <label className="block text-xs font-semibold text-slate-700">Fin (laisser vide pour aucune échéance)<input type="datetime-local" value={endLocal} onChange={(event) => setEndLocal(event.target.value)} className="mt-1.5 min-h-11 w-full rounded-lg border border-slate-300 px-3 text-sm" /></label>
                  <label className="block text-xs font-semibold text-slate-700">Intensité<select value={draft.intensity} onChange={(event) => updateDraft({ intensity: event.target.value as SeasonalIntensity })} className="mt-1.5 min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm"><option value="subtle">Subtil</option><option value="balanced">Équilibré</option><option value="spectacular">Spectaculaire (borné)</option></select></label>
                  <label className="block text-xs font-semibold text-slate-700">Priorité (-1000 à 1000)<input type="number" min={-1000} max={1000} value={draft.priority} onChange={(event) => updateDraft({ priority: Number(event.target.value) })} className="mt-1.5 min-h-11 w-full rounded-lg border border-slate-300 px-3 text-sm" /></label>
                  <label className="block text-xs font-semibold text-slate-700">Particules (maximum système 72)<input type="number" min={0} max={72} value={draft.settings.particleCount} onChange={(event) => updateSettings({ particleCount: Number(event.target.value) })} className="mt-1.5 min-h-11 w-full rounded-lg border border-slate-300 px-3 text-sm" /></label>
                  <label className="block text-xs font-semibold text-slate-700">Durée du message (secondes)<input type="number" min={3} max={30} value={draft.settings.welcomeDurationSeconds} onChange={(event) => updateSettings({ welcomeDurationSeconds: Number(event.target.value) })} className="mt-1.5 min-h-11 w-full rounded-lg border border-slate-300 px-3 text-sm" /></label>
                  <label className="block text-xs font-semibold text-slate-700 sm:col-span-2 xl:col-span-3">Message d’accueil (vide pour masquer)<textarea maxLength={240} rows={2} value={draft.settings.welcomeMessage} onChange={(event) => updateSettings({ welcomeMessage: event.target.value })} className="mt-1.5 w-full rounded-lg border border-slate-300 p-3 text-sm" /></label>
                  <label className="block text-xs font-semibold text-slate-700 xl:col-span-3">Description<textarea maxLength={500} rows={2} value={draft.description ?? ''} onChange={(event) => updateDraft({ description: event.target.value || null })} className="mt-1.5 w-full rounded-lg border border-slate-300 p-3 text-sm" /></label>
                </div>

                <fieldset className="rounded-xl border border-slate-200 p-4">
                  <legend className="px-1 text-xs font-bold text-slate-800">Effets autorisés · capacité limitée côté client</legend>
                  <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                    {([
                      ['snowEnabled', 'Neige'], ['lightsEnabled', 'Lueurs dorées'], ['fireworksEnabled', 'Feux d’artifice ponctuels'], ['confettiEnabled', 'Confettis'],
                    ] as const).map(([key, label]) => <label key={key} className="flex min-h-10 items-center gap-2 text-sm text-slate-700"><input type="checkbox" checked={draft.settings[key]} onChange={(event) => updateSettings({ [key]: event.target.checked })} />{label}</label>)}
                  </div>
                  {draft.eventType === 'new_year' && (
                    <div className="mt-4 grid gap-3 border-t border-slate-100 pt-4 sm:grid-cols-3">
                      <label className="flex items-center gap-2 text-sm font-semibold text-slate-700"><input type="checkbox" checked={draft.settings.newYearSequence.enabled} onChange={(event) => updateSettings({ newYearSequence: { ...draft.settings.newYearSequence, enabled: event.target.checked } })} />Séquence spéciale du 1er janvier</label>
                      <label className="block text-xs font-semibold text-slate-700">Début de séquence<input type="datetime-local" value={sequenceLocal} onChange={(event) => setSequenceLocal(event.target.value)} className="mt-1.5 min-h-11 w-full rounded-lg border border-slate-300 px-3 text-sm" /></label>
                      <label className="block text-xs font-semibold text-slate-700">Durée de séquence (max 30 s)<input type="number" min={3} max={30} value={draft.settings.newYearSequence.durationSeconds} onChange={(event) => updateSettings({ newYearSequence: { ...draft.settings.newYearSequence, durationSeconds: Number(event.target.value) } })} className="mt-1.5 min-h-11 w-full rounded-lg border border-slate-300 px-3 text-sm" /></label>
                      <label className="flex items-center gap-2 text-xs font-semibold text-slate-700"><input type="checkbox" checked={draft.settings.newYearSequence.oncePerSession} onChange={(event) => updateSettings({ newYearSequence: { ...draft.settings.newYearSequence, oncePerSession: event.target.checked } })} />Une seule fois par session</label>
                    </div>
                  )}
                </fieldset>

                <fieldset className="rounded-xl border border-slate-200 p-4">
                  <legend className="px-1 text-xs font-bold text-slate-800">Surfaces ciblées</legend>
                  <div className="flex flex-wrap gap-4">
                    {(['client', 'professional'] as SeasonalSurface[]).map((surface) => <label key={surface} className="flex min-h-9 items-center gap-2 text-sm capitalize text-slate-700"><input type="checkbox" checked={draft.targetSurfaces.includes(surface)} onChange={(event) => updateDraft({ targetSurfaces: event.target.checked ? [...draft.targetSurfaces, surface] : draft.targetSurfaces.filter((value) => value !== surface) })} />{surface}</label>)}
                  </div>
                </fieldset>

                {formError && <p role="alert" className="text-sm font-medium text-rose-700">{formError}</p>}
                <div className="flex flex-wrap gap-2">
                  <button type="submit" disabled={campaignMutation.isPending} className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-slate-900 px-4 text-sm font-bold text-white hover:bg-slate-800 disabled:opacity-50"><Save size={16} />{campaignMutation.isPending ? 'Enregistrement…' : 'Enregistrer le brouillon'}</button>
                  <button type="button" onClick={() => setPreview(draft)} className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-sky-200 px-4 text-sm font-bold text-sky-800 hover:bg-sky-50"><Eye size={16} />Prévisualiser sans publier</button>
                  {draft.id && draft.status !== 'published' && draft.status !== 'scheduled' && <button type="button" onClick={() => void setCampaignState(draft, 'publish')} className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-emerald-700 px-4 text-sm font-bold text-white hover:bg-emerald-800"><Play size={16} />Publier</button>}
                  <button type="button" onClick={() => setDraft(null)} className="inline-flex min-h-11 items-center rounded-lg px-4 text-sm font-bold text-slate-600 hover:bg-slate-100">Annuler</button>
                </div>
              </form>
            </Panel>
          )}
        </>
      )}
    </div>
  );
}
