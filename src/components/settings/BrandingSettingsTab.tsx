import { useRef, useState, type ChangeEvent, type CSSProperties, type FormEvent } from 'react';
import {
  Droplets,
  ImagePlus,
  Palette,
  RotateCcw,
  Save,
  Sparkles,
  Trash2,
  Type,
} from 'lucide-react';
import type { BrandAccentColor, StationBranding } from '../../types';
import {
  BRAND_ACCENT_LIST,
  DEFAULT_APP_NAME,
  getAccentPalette,
  getDefaultBranding,
  processLogoFile,
} from '../../lib/branding';

interface Props {
  value: StationBranding;
  stationName: string;
  planName: string;
  canEdit: boolean;
  saving: boolean;
  onChange: (next: StationBranding) => void;
  onSave: (branding: StationBranding) => Promise<void> | void;
  onError: (message: string) => void;
}

export function BrandingSettingsTab({
  value,
  stationName,
  planName,
  canEdit,
  saving,
  onChange,
  onSave,
  onError,
}: Props) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [processingLogo, setProcessingLogo] = useState(false);

  const appName = value.appName?.trim() || DEFAULT_APP_NAME;
  const tagline = value.tagline?.trim() || `Plan ${planName}`;
  const accent = getAccentPalette(value.accentColor);

  const handleFileChange = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    setProcessingLogo(true);
    try {
      const dataUrl = await processLogoFile(file);
      onChange({ ...value, logoDataUrl: dataUrl });
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Erreur lors du chargement du logo.');
    } finally {
      setProcessingLogo(false);
    }
  };

  const handleReset = () => {
    const defaults = getDefaultBranding();
    onChange({
      ...value,
      appName: defaults.appName,
      tagline: '',
      logoDataUrl: '',
      accentColor: defaults.accentColor,
      welcomeBanner: '',
    });
  };

  const saveCurrentBranding = () => onSave({
    ...value,
    appName: value.appName?.trim() || DEFAULT_APP_NAME,
  });

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    void saveCurrentBranding();
  };

  return (
    <form onSubmit={handleSubmit} className="grid gap-6 xl:grid-cols-12">
      {/* Configuration Form */}
      <div className="space-y-5 xl:col-span-7">
        {/* Logo Upload */}
        <div className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex items-center gap-2">
            <ImagePlus className="h-5 w-5 text-sky-700" />
            <div>
              <h2 className="font-display text-base font-bold text-slate-900">Logo de l’application</h2>
              <p className="text-xs text-slate-500">Affiché dans le menu latéral, l’en-tête et sur les reçus clients.</p>
            </div>
          </div>

          <div className="mt-4 flex flex-wrap items-center gap-4">
            <div className="flex h-20 w-20 shrink-0 items-center justify-center overflow-hidden rounded-2xl border-2 border-dashed border-slate-300 bg-slate-50">
              {value.logoDataUrl ? (
                <img
                  src={value.logoDataUrl}
                  alt={`Logo ${appName}`}
                  className="h-full w-full object-cover"
                />
              ) : (
                <Droplets className="h-8 w-8 text-slate-400" />
              )}
            </div>

            <div className="min-w-0 flex-1 space-y-2">
              <div className="flex flex-wrap gap-2">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  disabled={!canEdit || processingLogo}
                  onChange={(event) => void handleFileChange(event)}
                  className="hidden"
                />
                <button
                  type="button"
                  disabled={!canEdit || processingLogo}
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex min-h-[40px] items-center gap-2 rounded-xl bg-sky-700 px-3.5 py-2 text-xs font-bold text-white transition-colors hover:bg-sky-800 disabled:opacity-50"
                >
                  <ImagePlus className="h-4 w-4" />
                  {processingLogo
                    ? 'Optimisation…'
                    : value.logoDataUrl
                      ? 'Changer le logo'
                      : 'Importer un logo'}
                </button>
                {value.logoDataUrl && canEdit && (
                  <button
                    type="button"
                    onClick={() => onChange({ ...value, logoDataUrl: '' })}
                    className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-100"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Retirer
                  </button>
                )}
              </div>
              <p className="text-[0.6875rem] text-slate-500">
                Formats acceptés : PNG, JPG ou WebP (max 5 Mo). Redimensionné automatiquement pour un chargement rapide hors ligne.
              </p>
            </div>
          </div>
        </div>

        {/* App Name & Tagline */}
        <div className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex items-center gap-2">
            <Type className="h-5 w-5 text-sky-700" />
            <div>
              <h2 className="font-display text-base font-bold text-slate-900">Nom & identité de l’application</h2>
              <p className="text-xs text-slate-500">Personnalisez le nom affiché dans votre espace et dans l’onglet du navigateur.</p>
            </div>
          </div>

          <fieldset disabled={!canEdit || saving} className="mt-4 space-y-4">
            <label className="block text-xs font-semibold text-slate-600">
              Nom de l’application
              <input
                type="text"
                maxLength={60}
                value={value.appName ?? ''}
                onChange={(event) => onChange({ ...value, appName: event.target.value })}
                placeholder={DEFAULT_APP_NAME}
                className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm font-normal outline-none focus:border-sky-600"
              />
            </label>

            <label className="block text-xs font-semibold text-slate-600">
              Slogan / Sous-titre
              <input
                type="text"
                maxLength={90}
                value={value.tagline ?? ''}
                onChange={(event) => onChange({ ...value, tagline: event.target.value })}
                placeholder="Ex. Votre voiture mérite l’éclat"
                className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm font-normal outline-none focus:border-sky-600"
              />
            </label>

            <label className="block text-xs font-semibold text-slate-600">
              Message / Bandeau de bienvenue (tableau de bord & promotion)
              <textarea
                rows={2}
                maxLength={160}
                value={value.welcomeBanner ?? ''}
                onChange={(event) => onChange({ ...value, welcomeBanner: event.target.value })}
                placeholder="Ex. Offre week-end : -15% sur le lavage complet et polish !"
                className="mt-1 w-full resize-none rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm font-normal outline-none focus:border-sky-600"
              />
            </label>
          </fieldset>
        </div>

        {/* Accent Color */}
        <div className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex items-center gap-2">
            <Palette className="h-5 w-5 text-sky-700" />
            <div>
              <h2 className="font-display text-base font-bold text-slate-900">Couleur d’accentuation</h2>
              <p className="text-xs text-slate-500">Appliquée aux boutons actifs de navigation et aux éléments clés de votre marque.</p>
            </div>
          </div>

          <div className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-3">
            {BRAND_ACCENT_LIST.map((palette) => {
              const selected = (value.accentColor ?? 'sky') === palette.id;
              return (
                <button
                  key={palette.id}
                  type="button"
                  disabled={!canEdit}
                  aria-pressed={selected}
                  onClick={() => onChange({ ...value, accentColor: palette.id })}
                  className={`flex items-center gap-2.5 rounded-xl border px-3 py-2.5 text-left text-xs font-semibold transition-all ${
                    selected
                      ? 'text-slate-900 shadow-sm ring-1 ring-inset'
                      : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300'
                  }`}
                  style={selected ? {
                    borderColor: palette.swatch,
                    backgroundColor: `color-mix(in srgb, ${palette.swatch} 9%, white)`,
                    '--tw-ring-color': palette.swatch,
                  } as CSSProperties : undefined}
                >
                  <span
                    className="h-5 w-5 shrink-0 rounded-full border border-white/60 shadow-sm"
                    style={{
                      background: `linear-gradient(135deg, ${palette.gradientFrom}, ${palette.gradientTo})`,
                    }}
                  />
                  <span className="truncate">{palette.label}</span>
                </button>
              );
            })}
          </div>

          <label
            htmlFor="branding-accent-color"
            className={`mt-4 flex items-center justify-between gap-4 rounded-2xl border border-slate-200 bg-slate-50 p-3 ${canEdit ? 'cursor-pointer' : 'cursor-not-allowed opacity-60'}`}
          >
            <span className="min-w-0">
              <span className="block text-sm font-semibold text-slate-800">Choisir une couleur personnalisée</span>
              <span className="block text-xs text-slate-500">Sélectionnez la teinte exacte de votre marque.</span>
            </span>
            <span className="flex shrink-0 items-center gap-2">
              <span className="font-mono text-xs font-semibold uppercase text-slate-600">{accent.swatch}</span>
              <input
                id="branding-accent-color"
                aria-label="Choisir une couleur personnalisée"
                type="color"
                value={accent.swatch}
                disabled={!canEdit || saving}
                onChange={(event) => onChange({
                  ...value,
                  accentColor: event.target.value.toLowerCase() as BrandAccentColor,
                })}
                className="h-11 w-12 cursor-pointer rounded-lg border-0 bg-transparent p-0 disabled:cursor-not-allowed"
              />
            </span>
          </label>

          {canEdit && (
            <div className="mt-4 flex flex-wrap items-center gap-3 border-t border-slate-100 pt-4">
              <button
                type="button"
                disabled={saving}
                onClick={() => void saveCurrentBranding()}
                className="inline-flex min-h-[44px] items-center gap-2 rounded-xl px-4 py-2.5 text-xs font-bold text-white shadow-sm transition hover:brightness-105 disabled:opacity-50"
                style={{ background: `linear-gradient(180deg, ${accent.gradientFrom}, ${accent.gradientTo})` }}
              >
                <Save className="h-4 w-4" />
                {saving ? 'Enregistrement…' : 'Enregistrer la couleur'}
              </button>
              <p className="text-xs text-slate-500">La couleur sera appliquée à cette station après enregistrement.</p>
            </div>
          )}
        </div>

        {/* Save Actions */}
        {canEdit && (
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="submit"
              disabled={saving}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-xl px-5 py-2.5 text-xs font-bold text-white shadow-sm transition-transform hover:brightness-105 disabled:opacity-50"
              style={{
                background: `linear-gradient(180deg, ${accent.gradientFrom}, ${accent.gradientTo})`,
              }}
            >
              <Save className="h-4 w-4" />
              {saving ? 'Enregistrement…' : 'Enregistrer la personnalisation'}
            </button>
            <button
              type="button"
              onClick={handleReset}
              disabled={saving}
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-xs font-semibold text-slate-600 hover:bg-slate-50"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Réinitialiser par défaut
            </button>
          </div>
        )}
      </div>

      {/* Live Preview Panel */}
      <aside className="space-y-4 xl:col-span-5">
        <div className="sticky top-24 rounded-3xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="mb-4 flex items-center gap-2 text-xs font-bold text-sky-700">
            <Sparkles className="h-4 w-4" />
            <span>Aperçu en temps réel</span>
          </div>

          {/* Sidebar Preview */}
          <div className="overflow-hidden rounded-2xl border border-white/10 sidebar-obsidian text-white shadow-lg">
            <div className="flex items-center gap-3 border-b border-white/10 px-4 py-4">
              {value.logoDataUrl ? (
                <img
                  src={value.logoDataUrl}
                  alt={appName}
                  className="h-10 w-10 shrink-0 rounded-xl border border-white/20 object-cover bg-white/10"
                />
              ) : (
                <span
                  className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-white shadow-md"
                  style={{
                    background: `linear-gradient(135deg, ${accent.gradientFrom}, ${accent.gradientTo})`,
                  }}
                >
                  <Droplets className="h-5 w-5" />
                </span>
              )}
              <div className="min-w-0">
                <p className="truncate font-display text-base font-extrabold tracking-tight">{appName}</p>
                <p className="truncate text-[0.6875rem] text-sky-300">{tagline}</p>
              </div>
            </div>
            <div className="space-y-1.5 p-3">
              <div
                className="flex items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-semibold text-white"
                style={{
                  background: `linear-gradient(90deg, ${accent.gradientFrom}, ${accent.gradientTo})`,
                  boxShadow: `0 6px 16px -6px ${accent.shadow}`,
                }}
              >
                <span className="h-2 w-2 rounded-full bg-white" />
                Tableau de bord
              </div>
              <div className="flex items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-medium text-slate-300">
                <span className="h-2 w-2 rounded-full bg-slate-500" />
                Tickets &amp; Reçus
              </div>
              <div className="flex items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-medium text-slate-300">
                <span className="h-2 w-2 rounded-full bg-slate-500" />
                Fidélité client
              </div>
            </div>
          </div>

          {/* Mobile / Top Bar Preview */}
          <div className="mt-4 rounded-2xl border border-slate-200 bg-slate-50 p-3.5">
            <p className="mb-2 text-[0.625rem] font-bold uppercase tracking-wider text-slate-400">
              En-tête mobile &amp; navigateur
            </p>
            <div className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2.5">
              <div className="flex min-w-0 items-center gap-2.5">
                {value.logoDataUrl ? (
                  <img
                    src={value.logoDataUrl}
                    alt={appName}
                    className="h-7 w-7 shrink-0 rounded-lg object-cover"
                  />
                ) : (
                  <span
                    className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-white"
                    style={{ backgroundColor: accent.swatch }}
                  >
                    <Droplets className="h-3.5 w-3.5" />
                  </span>
                )}
                <div className="min-w-0">
                  <p className="truncate text-[0.625rem] font-medium text-slate-500">{stationName || appName}</p>
                  <p className="truncate text-xs font-extrabold text-slate-900">{appName}</p>
                </div>
              </div>
              <span
                className="shrink-0 rounded-lg px-2.5 py-1 text-[0.625rem] font-bold text-white"
                style={{ backgroundColor: accent.swatch }}
              >
                + Ticket
              </span>
            </div>
          </div>

          {value.welcomeBanner?.trim() && (
            <div
              className="mt-4 rounded-2xl border px-3.5 py-2.5 text-xs font-medium text-slate-800"
              style={{
                borderColor: accent.border,
                backgroundColor: `${accent.swatch}14`,
              }}
            >
              <span className="font-bold" style={{ color: accent.swatch }}>Annonce active :</span>{' '}
              {value.welcomeBanner}
            </div>
          )}
        </div>
      </aside>
    </form>
  );
}
