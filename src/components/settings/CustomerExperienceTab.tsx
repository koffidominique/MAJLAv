import { useState, type FormEvent } from 'react';
import { AnimatePresence } from 'framer-motion';
import {
  Award,
  Clock,
  LayoutTemplate,
  MapPin,
  MessageSquareText,
  Printer,
  ReceiptText,
  Save,
  Sparkles,
  Wifi,
} from 'lucide-react';
import type { ReceiptTemplate, Station, StationBranding, WashTicket } from '../../types';
import {
  DEFAULT_APP_NAME,
  DEFAULT_READY_MESSAGE_TEMPLATE,
  DEFAULT_RECEIPT_FOOTER,
  applyReadyMessageTemplate,
  getAccentPalette,
  isSafeHttpUrl,
} from '../../lib/branding';
import { ReceiptPrintPreviewModal } from '../ReceiptPrintPreviewModal';
import { TicketReceipt } from '../TicketReceipt';

interface Props {
  value: StationBranding;
  station: Station;
  canEdit: boolean;
  saving: boolean;
  onChange: (next: StationBranding) => void;
  onSave: (branding: StationBranding) => Promise<void> | void;
  onError: (message: string) => void;
}

const PLACEHOLDERS = [
  { token: '{plate}', label: 'Plaque' },
  { token: '{station}', label: 'Station' },
  { token: '{ticket}', label: 'N° Ticket' },
  { token: '{client}', label: 'Nom client' },
];

const RECEIPT_TEMPLATES: Array<{ id: ReceiptTemplate; title: string; subtitle: string }> = [
  { id: 'modern', title: 'Moderne', subtitle: 'En-tête couleur & grille claire' },
  { id: 'thermal', title: 'Thermique 80mm', subtitle: 'Format caisse ticket POS' },
  { id: 'elegant', title: 'Premium', subtitle: 'Minimaliste & épuré' },
];

export function CustomerExperienceTab({
  value,
  station,
  canEdit,
  saving,
  onChange,
  onSave,
  onError,
}: Props) {
  const [printPreviewOpen, setPrintPreviewOpen] = useState(false);
  const accent = getAccentPalette(value.accentColor);
  const displayName = value.appName?.trim() || station.name || DEFAULT_APP_NAME;
  const activeTemplate: ReceiptTemplate = value.receiptTemplate ?? 'modern';
  const readyTemplate = value.readyMessageTemplate ?? DEFAULT_READY_MESSAGE_TEMPLATE;
  const readyPreview = applyReadyMessageTemplate(readyTemplate, {
    plate: '4821 KY 01',
    station: station.name || displayName,
    ticket: 'LW-108',
    client: 'Konan Marc',
  });

  const sampleTicket: WashTicket = {
    id: 'preview_ticket',
    ticketNumber: 'LW-108',
    stationId: station.id,
    plateNumber: '4821 KY 01',
    clientName: 'Konan Marc',
    clientPhone: '+225 07 48 22 19 04',
    vehicleType: 'suv',
    formulaId: 'complet',
    formulaName: 'Lavage complet',
    price: 4500,
    discountAmount: 500,
    paymentMethod: 'wave',
    paid: true,
    status: 'ready',
    washerIds: [],
    createdAt: new Date().toISOString(),
    estimatedMinutes: value.estimatedWaitMinutes ?? 30,
  };

  const insertPlaceholder = (token: string) => {
    const current = value.readyMessageTemplate ?? DEFAULT_READY_MESSAGE_TEMPLATE;
    onChange({
      ...value,
      readyMessageTemplate: `${current}${current.endsWith(' ') ? '' : ' '}${token}`,
    });
  };

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    if (value.googleMapsUrl && !isSafeHttpUrl(value.googleMapsUrl)) {
      onError('Le lien Google Maps / Avis doit commencer par https:// ou http://');
      return;
    }
    void onSave(value);
  };

  return (
    <form onSubmit={handleSubmit} className="grid gap-6 xl:grid-cols-12">
      <div className="space-y-5 xl:col-span-7">
        {/* Receipt Template Selector */}
        <div className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex items-center gap-2">
            <LayoutTemplate className="h-5 w-5 text-sky-700" />
            <div>
              <h2 className="font-display text-base font-bold text-slate-900">Style des tickets &amp; reçus</h2>
              <p className="text-xs text-slate-500">Choisissez la mise en page utilisée pour l’aperçu client et l’impression.</p>
            </div>
          </div>

          <div className="mt-4 grid gap-2.5 sm:grid-cols-3">
            {RECEIPT_TEMPLATES.map((tpl) => {
              const selected = activeTemplate === tpl.id;
              return (
                <button
                  key={tpl.id}
                  type="button"
                  disabled={!canEdit}
                  onClick={() => onChange({ ...value, receiptTemplate: tpl.id })}
                  className={`rounded-2xl border px-3.5 py-3 text-left transition-all ${
                    selected
                      ? 'border-sky-600 bg-sky-50 shadow-sm'
                      : 'border-slate-200 bg-white hover:border-slate-300'
                  }`}
                >
                  <p className={`text-xs font-extrabold ${selected ? 'text-sky-800' : 'text-slate-900'}`}>
                    {tpl.title}
                  </p>
                  <p className="mt-0.5 text-[0.6875rem] text-slate-500">{tpl.subtitle}</p>
                </button>
              );
            })}
          </div>
        </div>

        {/* Receipt Customization */}
        <div className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex items-center gap-2">
            <ReceiptText className="h-5 w-5 text-sky-700" />
            <div>
              <h2 className="font-display text-base font-bold text-slate-900">Contenu &amp; éléments du reçu</h2>
              <p className="text-xs text-slate-500">Choisissez précisément les informations affichées pour vos clients.</p>
            </div>
          </div>

          <fieldset disabled={!canEdit || saving} className="mt-4 space-y-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="block text-xs font-semibold text-slate-600 sm:col-span-2">
                Note d’en-tête du reçu
                <input
                  type="text"
                  maxLength={140}
                  value={value.receiptHeaderNote ?? ''}
                  onChange={(event) => onChange({ ...value, receiptHeaderNote: event.target.value })}
                  placeholder="Ex. Lavage professionnel à la main & produits écologiques"
                  className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm font-normal outline-none focus:border-sky-600"
                />
              </label>

              <label className="block text-xs font-semibold text-slate-600 sm:col-span-2">
                Message de remerciement / Pied de reçu
                <textarea
                  rows={2}
                  maxLength={200}
                  value={value.receiptFooterNote ?? ''}
                  onChange={(event) => onChange({ ...value, receiptFooterNote: event.target.value })}
                  placeholder={DEFAULT_RECEIPT_FOOTER}
                  className="mt-1 w-full resize-none rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm font-normal outline-none focus:border-sky-600"
                />
              </label>

              <label className="block text-xs font-semibold text-slate-600 sm:col-span-2">
                Libellé du montant final
                <input
                  type="text"
                  maxLength={30}
                  value={value.taxLabel ?? 'Net à payer'}
                  onChange={(event) => onChange({ ...value, taxLabel: event.target.value })}
                  placeholder="Net à payer / Total TTC"
                  className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm font-normal outline-none focus:border-sky-600"
                />
              </label>
            </div>

            <div className="grid gap-2.5 sm:grid-cols-2">
              <label className="flex cursor-pointer items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-3 text-xs font-semibold text-slate-700">
                <span>Afficher le logo</span>
                <input
                  type="checkbox"
                  checked={value.showLogoOnReceipt !== false}
                  onChange={(event) => onChange({ ...value, showLogoOnReceipt: event.target.checked })}
                  className="h-4 w-4 accent-sky-600"
                />
              </label>

              <label className="flex cursor-pointer items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-3 text-xs font-semibold text-slate-700">
                <span>Afficher le QR code</span>
                <input
                  type="checkbox"
                  checked={value.showQrOnReceipt !== false}
                  onChange={(event) => onChange({ ...value, showQrOnReceipt: event.target.checked })}
                  className="h-4 w-4 accent-sky-600"
                />
              </label>

              <label className="flex cursor-pointer items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-3 text-xs font-semibold text-slate-700">
                <span>Afficher baie &amp; laveurs</span>
                <input
                  type="checkbox"
                  checked={value.showWashersOnReceipt !== false}
                  onChange={(event) => onChange({ ...value, showWashersOnReceipt: event.target.checked })}
                  className="h-4 w-4 accent-sky-600"
                />
              </label>

              <label className="flex cursor-pointer items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-3 text-xs font-semibold text-slate-700">
                <span>Afficher téléphone client</span>
                <input
                  type="checkbox"
                  checked={value.showClientPhoneOnReceipt !== false}
                  onChange={(event) => onChange({ ...value, showClientPhoneOnReceipt: event.target.checked })}
                  className="h-4 w-4 accent-sky-600"
                />
              </label>
            </div>
          </fieldset>
        </div>

        {/* WhatsApp Ready Template */}
        <div className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex items-center gap-2">
            <MessageSquareText className="h-5 w-5 text-emerald-600" />
            <div>
              <h2 className="font-display text-base font-bold text-slate-900">Message WhatsApp « Véhicule prêt »</h2>
              <p className="text-xs text-slate-500">Utilisez les balises ci-dessous pour personnaliser automatiquement chaque notification.</p>
            </div>
          </div>

          <fieldset disabled={!canEdit || saving} className="mt-4 space-y-3">
            <div className="flex flex-wrap gap-1.5">
              {PLACEHOLDERS.map((item) => (
                <button
                  key={item.token}
                  type="button"
                  onClick={() => insertPlaceholder(item.token)}
                  className="rounded-lg border border-sky-200 bg-sky-50 px-2.5 py-1 text-[0.6875rem] font-bold text-sky-700 transition-colors hover:bg-sky-100"
                >
                  + {item.label} <span className="font-mono opacity-80">{item.token}</span>
                </button>
              ))}
            </div>
            <textarea
              rows={3}
              maxLength={400}
              value={readyTemplate}
              onChange={(event) => onChange({ ...value, readyMessageTemplate: event.target.value })}
              className="w-full resize-none rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm font-normal outline-none focus:border-sky-600"
            />
            <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-800">
              <p className="mb-1 text-[0.625rem] font-bold uppercase tracking-wider text-emerald-700">Aperçu WhatsApp</p>
              <p className="leading-relaxed">{readyPreview}</p>
            </div>
          </fieldset>
        </div>

        {/* Comfort, Loyalty & Local Presence */}
        <div className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex items-center gap-2">
            <Wifi className="h-5 w-5 text-sky-700" />
            <div>
              <h2 className="font-display text-base font-bold text-slate-900">Confort client &amp; fidélité</h2>
              <p className="text-xs text-slate-500">Partagez votre WiFi invité sur les tickets et ajustez vos standards d’accueil.</p>
            </div>
          </div>

          <fieldset disabled={!canEdit || saving} className="mt-4 grid gap-3 sm:grid-cols-2">
            <label className="text-xs font-semibold text-slate-600">
              Nom du WiFi invité
              <input
                type="text"
                maxLength={60}
                value={value.wifiName ?? ''}
                onChange={(event) => onChange({ ...value, wifiName: event.target.value })}
                placeholder="Ex. LavageVIP-Guest"
                className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm font-normal outline-none focus:border-sky-600"
              />
            </label>
            <label className="text-xs font-semibold text-slate-600">
              Mot de passe WiFi
              <input
                type="text"
                maxLength={60}
                value={value.wifiPassword ?? ''}
                onChange={(event) => onChange({ ...value, wifiPassword: event.target.value })}
                placeholder="Optionnel"
                className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm font-normal outline-none focus:border-sky-600"
              />
            </label>
            <label className="text-xs font-semibold text-slate-600">
              <span className="inline-flex items-center gap-1"><Award className="h-3.5 w-3.5 text-amber-600" />Seuil fidélité (lavages gratuits)</span>
              <input
                type="number"
                min={2}
                max={50}
                value={value.loyaltyThreshold ?? 10}
                onChange={(event) => onChange({ ...value, loyaltyThreshold: Number(event.target.value) })}
                className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm font-normal outline-none focus:border-sky-600"
              />
            </label>
            <label className="text-xs font-semibold text-slate-600">
              <span className="inline-flex items-center gap-1"><Clock className="h-3.5 w-3.5 text-sky-600" />Durée moyenne estimée (min)</span>
              <input
                type="number"
                min={5}
                max={240}
                value={value.estimatedWaitMinutes ?? 30}
                onChange={(event) => onChange({ ...value, estimatedWaitMinutes: Number(event.target.value) })}
                className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm font-normal outline-none focus:border-sky-600"
              />
            </label>
          </fieldset>
        </div>

        <div className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex items-center gap-2">
            <MapPin className="h-5 w-5 text-sky-700" />
            <div>
              <h2 className="font-display text-base font-bold text-slate-900">Coordonnées &amp; avis clients</h2>
              <p className="text-xs text-slate-500">Facilitez le retour des clients grâce à votre adresse exacte et lien d’avis Google.</p>
            </div>
          </div>

          <fieldset disabled={!canEdit || saving} className="mt-4 grid gap-3 sm:grid-cols-2">
            <label className="text-xs font-semibold text-slate-600 sm:col-span-2">
              Adresse précise / Point de repère
              <input
                type="text"
                maxLength={180}
                value={value.address ?? ''}
                onChange={(event) => onChange({ ...value, address: event.target.value })}
                placeholder="Ex. Boulevard de la Riviera, face Pharmacie du Bonheur"
                className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm font-normal outline-none focus:border-sky-600"
              />
            </label>
            <label className="text-xs font-semibold text-slate-600">
              WhatsApp Business de la station
              <input
                type="tel"
                maxLength={30}
                value={value.whatsappNumber ?? ''}
                onChange={(event) => onChange({ ...value, whatsappNumber: event.target.value })}
                placeholder="+225 07 00 00 00 00"
                className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm font-normal outline-none focus:border-sky-600"
              />
            </label>
            <label className="text-xs font-semibold text-slate-600">
              Instagram / Réseau social
              <input
                type="text"
                maxLength={60}
                value={value.instagramHandle ?? ''}
                onChange={(event) => onChange({ ...value, instagramHandle: event.target.value })}
                placeholder="@mastationlavage"
                className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm font-normal outline-none focus:border-sky-600"
              />
            </label>
            <label className="text-xs font-semibold text-slate-600 sm:col-span-2">
              Lien Google Maps / Laisser un avis
              <input
                type="url"
                value={value.googleMapsUrl ?? ''}
                onChange={(event) => onChange({ ...value, googleMapsUrl: event.target.value })}
                placeholder="https://g.page/r/..."
                className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm font-normal outline-none focus:border-sky-600"
              />
            </label>
          </fieldset>
        </div>

        {canEdit && (
          <button
            type="submit"
            disabled={saving}
            className="inline-flex min-h-[44px] items-center gap-2 rounded-xl px-5 py-2.5 text-xs font-bold text-white shadow-sm transition-transform hover:brightness-105 disabled:opacity-50"
            style={{
              background: `linear-gradient(180deg, ${accent.gradientFrom}, ${accent.gradientTo})`,
            }}
          >
            <Save className="h-4 w-4" />
            {saving ? 'Enregistrement…' : 'Enregistrer l’expérience client'}
          </button>
        )}
      </div>

      {/* Live WYSIWYG Receipt Preview */}
      <aside className="xl:col-span-5">
        <div className="sticky top-24 rounded-3xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="mb-4 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-bold text-sky-700">
              <Sparkles className="h-4 w-4" />
              <span>Aperçu fidèle du reçu</span>
            </div>
            <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[0.625rem] font-bold text-slate-600">
              {RECEIPT_TEMPLATES.find((t) => t.id === activeTemplate)?.title}
            </span>
          </div>

          <div className="rounded-2xl bg-slate-100/75 p-4">
            <TicketReceipt
              ticket={sampleTicket}
              station={station}
              bayName="Baie 2"
              washerNames="Moussa, Yao"
              brandingOverride={value}
              templateOverride={activeTemplate}
            />
          </div>

          <button
            type="button"
            onClick={() => setPrintPreviewOpen(true)}
            className="mt-4 inline-flex min-h-[42px] w-full items-center justify-center gap-2 rounded-xl bg-slate-900 px-4 py-2.5 text-xs font-bold text-white shadow-sm transition-colors hover:bg-slate-800"
          >
            <Printer className="h-4 w-4" />
            Ouvrir l’aperçu d’impression &amp; logo
          </button>
        </div>
      </aside>

      <AnimatePresence>
        {printPreviewOpen && (
          <ReceiptPrintPreviewModal
            ticket={sampleTicket}
            station={station}
            bayName="Baie 2"
            washerNames="Moussa, Yao"
            initialBranding={value}
            canEditBranding={canEdit}
            isSamplePreview
            onBrandingDraftChange={onChange}
            onSaveBranding={async (_stationId, nextBranding) => {
              await onSave(nextBranding);
            }}
            onClose={() => setPrintPreviewOpen(false)}
          />
        )}
      </AnimatePresence>
    </form>
  );
}
