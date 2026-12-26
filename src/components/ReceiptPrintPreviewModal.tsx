import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type CSSProperties,
  type DragEvent,
} from 'react';
import { motion } from 'framer-motion';
import {
  Check,
  ChevronDown,
  ChevronUp,
  Contrast,
  Copy,
  Droplets,
  Eye,
  ImagePlus,
  Minus,
  Palette,
  Plus,
  Printer,
  RotateCcw,
  Save,
  Send,
  SlidersHorizontal,
  Trash2,
  X,
} from 'lucide-react';
import type {
  BrandAccentColor,
  ReceiptLogoShape,
  ReceiptLogoSize,
  ReceiptPaperFormat,
  ReceiptTemplate,
  Station,
  StationBranding,
  WashTicket,
} from '../types';
import {
  BRAND_ACCENT_LIST,
  DEFAULT_APP_NAME,
  DEFAULT_RECEIPT_FOOTER,
  getAccentPalette,
  processLogoFile,
  resolveStationBranding,
  sanitizeBranding,
} from '../lib/branding';
import { buildReadyMessage, buildReceiptMessage, whatsappLink } from '../utils/p1';
import { MOTION_SPRING } from './MotionPrimitives';
import { TicketReceipt } from './TicketReceipt';

export interface ReceiptPrintPreviewModalProps {
  ticket: WashTicket;
  station: Station;
  bayName?: string;
  washerNames?: string;
  /** Optional initial branding override (e.g. unsaved draft from Settings) */
  initialBranding?: StationBranding;
  /** Whether the user can persist branding changes to the station */
  canEditBranding?: boolean;
  /** Persists updated branding to the station store / backend */
  onSaveBranding?: (
    stationId: string,
    branding: StationBranding
  ) => Promise<{ ok: boolean; error?: string } | void> | { ok: boolean; error?: string } | void;
  /** Optional live sync callback (e.g. keep CustomerExperienceTab draft in sync) */
  onBrandingDraftChange?: (branding: StationBranding) => void;
  /** Hides WhatsApp ticket send buttons when previewing a sample ticket */
  isSamplePreview?: boolean;
  onClose: () => void;
}

const TEMPLATE_OPTIONS: Array<{ id: ReceiptTemplate; label: string; hint: string }> = [
  { id: 'modern', label: 'Moderne', hint: 'En-tête couleur' },
  { id: 'thermal', label: 'Thermique', hint: 'Ticket POS' },
  { id: 'elegant', label: 'Premium', hint: 'Épuré' },
];

const PAPER_OPTIONS: Array<{ id: ReceiptPaperFormat; label: string; dimension: string }> = [
  { id: '58mm', label: '58mm', dimension: '58 mm · Mini POS' },
  { id: '80mm', label: '80mm', dimension: '80 mm · Standard POS' },
  { id: 'a5', label: 'A5', dimension: '148 × 210 mm' },
  { id: 'a4', label: 'A4', dimension: '210 × 297 mm' },
];

const LOGO_SIZE_OPTIONS: Array<{ id: ReceiptLogoSize; label: string }> = [
  { id: 'sm', label: 'Petit' },
  { id: 'md', label: 'Moyen' },
  { id: 'lg', label: 'Grand' },
];

const LOGO_SHAPE_OPTIONS: Array<{ id: ReceiptLogoShape; label: string }> = [
  { id: 'rounded', label: 'Arrondi' },
  { id: 'square', label: 'Carré' },
  { id: 'circle', label: 'Rond' },
];

const ZOOM_STEPS = [0.75, 0.9, 1, 1.15, 1.25] as const;

export function ReceiptPrintPreviewModal({
  ticket,
  station,
  bayName,
  washerNames,
  initialBranding,
  canEditBranding = false,
  onSaveBranding,
  onBrandingDraftChange,
  isSamplePreview = false,
  onClose,
}: ReceiptPrintPreviewModalProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [baseline, setBaseline] = useState<StationBranding>(() => {
    const base = resolveStationBranding(station);
    return initialBranding
      ? { ...base, ...sanitizeBranding(initialBranding) }
      : base;
  });

  const [draft, setDraft] = useState<StationBranding>(baseline);
  const [template, setTemplate] = useState<ReceiptTemplate>(baseline.receiptTemplate ?? 'modern');
  const [paperFormat, setPaperFormat] = useState<ReceiptPaperFormat>('80mm');
  const [zoomIndex, setZoomIndex] = useState<number>(2); // 100%
  const [copies, setCopies] = useState<number>(1);
  const [grayscale, setGrayscale] = useState<boolean>(false);
  const [mobilePane, setMobilePane] = useState<'preview' | 'customize'>('preview');
  const [showExtras, setShowExtras] = useState<boolean>(false);
  const [isDraggingLogo, setIsDraggingLogo] = useState<boolean>(false);
  const [processingLogo, setProcessingLogo] = useState<boolean>(false);
  const [saving, setSaving] = useState<boolean>(false);
  const [saveMessage, setSaveMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [copiedReceipt, setCopiedReceipt] = useState<boolean>(false);

  const zoom = ZOOM_STEPS[zoomIndex] ?? 1;
  const accent = getAccentPalette(draft.accentColor);
  const displayBrandName = draft.appName?.trim() || station.name || DEFAULT_APP_NAME;

  const isDirty = useMemo(() => {
    const cleanBaseline = sanitizeBranding({ ...baseline, receiptTemplate: baseline.receiptTemplate ?? 'modern' });
    const current = sanitizeBranding({ ...draft, receiptTemplate: template });
    return JSON.stringify(cleanBaseline) !== JSON.stringify(current);
  }, [draft, baseline, template]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const updateDraft = (patch: Partial<StationBranding>) => {
    setErrorMessage(null);
    setSaveMessage(null);
    setDraft((prev) => {
      const next = { ...prev, ...patch };
      onBrandingDraftChange?.(next);
      return next;
    });
  };

  const handleTemplateChange = (nextTemplate: ReceiptTemplate) => {
    setTemplate(nextTemplate);
    updateDraft({ receiptTemplate: nextTemplate });
  };

  const handleLogoFile = async (file: File | undefined) => {
    if (!file) return;
    setErrorMessage(null);
    setSaveMessage(null);
    setProcessingLogo(true);
    try {
      const dataUrl = await processLogoFile(file);
      updateDraft({ logoDataUrl: dataUrl, showLogoOnReceipt: true });
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Erreur lors du chargement du logo.');
    } finally {
      setProcessingLogo(false);
    }
  };

  const handleFileInputChange = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    void handleLogoFile(file);
  };

  const handleDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setIsDraggingLogo(false);
    const file = event.dataTransfer.files?.[0];
    void handleLogoFile(file);
  };

  const handleReset = () => {
    setDraft(baseline);
    setTemplate(baseline.receiptTemplate ?? 'modern');
    setErrorMessage(null);
    setSaveMessage(null);
    onBrandingDraftChange?.(baseline);
  };

  const handleSave = async () => {
    if (!onSaveBranding || !canEditBranding) return;
    setSaving(true);
    setErrorMessage(null);
    setSaveMessage(null);
    try {
      const clean = sanitizeBranding({ ...draft, receiptTemplate: template });
      const result = await onSaveBranding(station.id, clean);
      if (result && typeof result === 'object' && 'ok' in result && !result.ok) {
        setErrorMessage(result.error ?? 'Impossible d’enregistrer la personnalisation.');
      } else {
        setBaseline(clean);
        setDraft(clean);
        setSaveMessage('Identité enregistrée pour cette station.');
        window.setTimeout(() => setSaveMessage(null), 2600);
      }
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Erreur lors de l’enregistrement.');
    } finally {
      setSaving(false);
    }
  };

  const handleCopyReceipt = async () => {
    const text = buildReceiptMessage(ticket, {
      ...station,
      branding: sanitizeBranding({ ...draft, receiptTemplate: template }),
    });
    try {
      await navigator.clipboard.writeText(text);
      setCopiedReceipt(true);
      window.setTimeout(() => setCopiedReceipt(false), 2000);
    } catch {
      // Clipboard API may be unavailable in restricted contexts
    }
  };

  const handlePrint = () => {
    window.print();
  };

  const paperMeta = PAPER_OPTIONS.find((opt) => opt.id === paperFormat) ?? PAPER_OPTIONS[1]!;
  const previewStation: Station = {
    ...station,
    branding: sanitizeBranding({ ...draft, receiptTemplate: template }),
  };

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/65 p-2 sm:p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="receipt-preview-modal-title"
    >
      <motion.div
        initial={{ opacity: 0, scale: 0.96, y: 14 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.96, y: 10 }}
        transition={MOTION_SPRING}
        className="flex h-[94dvh] w-full max-w-6xl flex-col overflow-hidden rounded-3xl surface-elevated"
      >
        {/* Top Header */}
        <header className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-4 py-3 sm:px-6 no-print">
          <div className="flex min-w-0 items-center gap-3">
            <span
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-white shadow-sm"
              style={{
                background: `linear-gradient(135deg, ${accent.gradientFrom}, ${accent.gradientTo})`,
              }}
            >
              <Printer className="h-5 w-5" />
            </span>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h2
                  id="receipt-preview-modal-title"
                  className="truncate font-display text-base font-extrabold text-slate-900"
                >
                  Aperçu d’impression du reçu
                </h2>
                {isSamplePreview && (
                  <span className="shrink-0 rounded-md border border-sky-200 bg-sky-50 px-2 py-0.5 text-[0.625rem] font-bold uppercase tracking-wide text-sky-700">
                    Exemple
                  </span>
                )}
                {isDirty && (
                  <span className="hidden shrink-0 rounded-md border border-amber-200 bg-amber-50 px-2 py-0.5 text-[0.625rem] font-bold text-amber-800 sm:inline-block">
                    Modifié
                  </span>
                )}
              </div>
              <p className="truncate text-xs text-slate-500 tabular-nums">
                Ticket {ticket.ticketNumber} · {ticket.plateNumber} · {displayBrandName}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {/* Mobile pane toggle */}
            <div className="flex rounded-xl border border-slate-200 bg-slate-100 p-0.5 lg:hidden">
              <button
                type="button"
                onClick={() => setMobilePane('preview')}
                className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-bold transition-colors ${
                  mobilePane === 'preview'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600'
                }`}
              >
                <Eye className="h-3.5 w-3.5" />
                Aperçu
              </button>
              <button
                type="button"
                onClick={() => setMobilePane('customize')}
                className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-bold transition-colors ${
                  mobilePane === 'customize'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600'
                }`}
              >
                <SlidersHorizontal className="h-3.5 w-3.5" />
                Marque &amp; logo
              </button>
            </div>

            <button
              type="button"
              onClick={onClose}
              aria-label="Fermer l’aperçu d’impression"
              className="flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-800"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </header>

        {/* Main Studio Body */}
        <div className="grid min-h-0 flex-1 lg:grid-cols-[minmax(0,1fr)_370px]">
          {/* LEFT: Preview Stage */}
          <section
            className={`${
              mobilePane === 'preview' ? 'flex' : 'hidden lg:flex'
            } min-h-0 min-w-0 flex-col border-slate-200 lg:border-r`}
          >
            {/* Print Controls Toolbar */}
            <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50/90 px-4 py-2.5 no-print">
              {/* Template Switcher */}
              <div className="flex items-center gap-1 rounded-xl border border-slate-200 bg-white p-0.5">
                {TEMPLATE_OPTIONS.map((opt) => {
                  const active = template === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => handleTemplateChange(opt.id)}
                      className={`rounded-lg px-2.5 py-1 text-[0.6875rem] font-bold transition-colors ${
                        active
                          ? 'bg-slate-900 text-white shadow-xs'
                          : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>

              {/* Paper Width + Copies + Zoom + Monochrome */}
              <div className="flex flex-wrap items-center gap-1.5">
                <div
                  className="flex items-center gap-0.5 rounded-xl border border-slate-200 bg-white p-0.5"
                  aria-label="Format papier"
                >
                  {PAPER_OPTIONS.map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setPaperFormat(opt.id)}
                      title={opt.dimension}
                      className={`rounded-lg px-2 py-1 text-[0.6875rem] font-bold transition-colors ${
                        paperFormat === opt.id
                          ? 'bg-sky-700 text-white'
                          : 'text-slate-600 hover:bg-slate-100'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>

                {/* Copies */}
                <div className="flex items-center rounded-xl border border-slate-200 bg-white px-1 py-0.5 text-[0.6875rem] font-bold text-slate-700">
                  <button
                    type="button"
                    aria-label="Réduire le nombre de copies"
                    disabled={copies <= 1}
                    onClick={() => setCopies((c) => Math.max(1, c - 1))}
                    className="rounded-md p-1 hover:bg-slate-100 disabled:opacity-35"
                  >
                    <Minus className="h-3 w-3" />
                  </button>
                  <span className="min-w-[3.25rem] text-center tabular-nums">
                    {copies} {copies > 1 ? 'copies' : 'copie'}
                  </span>
                  <button
                    type="button"
                    aria-label="Augmenter le nombre de copies"
                    disabled={copies >= 3}
                    onClick={() => setCopies((c) => Math.min(3, c + 1))}
                    className="rounded-md p-1 hover:bg-slate-100 disabled:opacity-35"
                  >
                    <Plus className="h-3 w-3" />
                  </button>
                </div>

                {/* Zoom */}
                <div className="hidden items-center rounded-xl border border-slate-200 bg-white px-1 py-0.5 text-[0.6875rem] font-bold text-slate-700 sm:flex">
                  <button
                    type="button"
                    aria-label="Dézoomer l’aperçu"
                    disabled={zoomIndex <= 0}
                    onClick={() => setZoomIndex((i) => Math.max(0, i - 1))}
                    className="rounded-md p-1 hover:bg-slate-100 disabled:opacity-35"
                  >
                    <Minus className="h-3 w-3" />
                  </button>
                  <span className="min-w-[2.75rem] text-center tabular-nums">
                    {Math.round(zoom * 100)}%
                  </span>
                  <button
                    type="button"
                    aria-label="Zoomer l’aperçu"
                    disabled={zoomIndex >= ZOOM_STEPS.length - 1}
                    onClick={() => setZoomIndex((i) => Math.min(ZOOM_STEPS.length - 1, i + 1))}
                    className="rounded-md p-1 hover:bg-slate-100 disabled:opacity-35"
                  >
                    <Plus className="h-3 w-3" />
                  </button>
                </div>

                {/* Grayscale Simulation */}
                <button
                  type="button"
                  aria-pressed={grayscale}
                  onClick={() => setGrayscale((prev) => !prev)}
                  title="Simuler une impression noir et blanc"
                  className={`inline-flex items-center gap-1 rounded-xl border px-2.5 py-1.5 text-[0.6875rem] font-bold transition-colors ${
                    grayscale
                      ? 'border-slate-900 bg-slate-900 text-white'
                      : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  <Contrast className="h-3.5 w-3.5" />
                  N&amp;B
                </button>
              </div>
            </div>

            {/* Paper Stage */}
            <div className="receipt-preview-stage min-h-0 flex-1 overflow-auto p-5 sm:p-8">
              <div
                className="flex min-h-full flex-col items-center justify-start"
                style={{
                  transform: `scale(${zoom})`,
                  transformOrigin: 'top center',
                }}
              >
                <div
                  className="receipt-print-bundle flex w-full flex-col items-center gap-5"
                  data-paper-format={paperFormat}
                >
                  {Array.from({ length: copies }).map((_, index) => (
                    <div key={index} className="receipt-copy-item w-full flex justify-center">
                      <TicketReceipt
                        ticket={ticket}
                        station={previewStation}
                        bayName={bayName}
                        washerNames={washerNames}
                        brandingOverride={{ ...draft, receiptTemplate: template }}
                        templateOverride={template}
                        paperFormat={paperFormat}
                        grayscale={grayscale}
                        embeddedInBundle
                      />
                    </div>
                  ))}
                </div>
                <p className="mt-4 text-center text-[0.6875rem] font-medium text-slate-500 no-print">
                  Format {paperMeta.dimension} · {copies} {copies > 1 ? 'exemplaires' : 'exemplaire'} ·{' '}
                  {grayscale ? 'Noir & blanc' : 'Couleur'}
                </p>
              </div>
            </div>
          </section>

          {/* RIGHT: Branding & Logo Customizer Sidebar */}
          <aside
            className={`${
              mobilePane === 'customize' ? 'flex' : 'hidden lg:flex'
            } min-h-0 flex-col bg-white no-print`}
          >
            <div className="shrink-0 flex items-center justify-between border-b border-slate-100 px-5 py-3">
              <div className="flex items-center gap-2">
                <Palette className="h-4 w-4 text-sky-700" />
                <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-800">
                  Identité &amp; logo du reçu
                </h3>
              </div>
              {isDirty && (
                <button
                  type="button"
                  onClick={handleReset}
                  className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[0.6875rem] font-semibold text-slate-500 hover:bg-slate-100 hover:text-slate-800"
                >
                  <RotateCcw className="h-3 w-3" />
                  Réinitialiser
                </button>
              )}
            </div>

            <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-5 py-4">
              {/* Logo Upload & Styling */}
              <section className="space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-slate-800">Logo de la station</span>
                  <label className="inline-flex cursor-pointer items-center gap-1.5 text-[0.6875rem] font-semibold text-slate-600">
                    <input
                      type="checkbox"
                      checked={draft.showLogoOnReceipt !== false}
                      onChange={(e) => updateDraft({ showLogoOnReceipt: e.target.checked })}
                      className="h-3.5 w-3.5 accent-sky-600"
                    />
                    Afficher
                  </label>
                </div>

                <div
                  onDragOver={(e) => {
                    e.preventDefault();
                    setIsDraggingLogo(true);
                  }}
                  onDragLeave={() => setIsDraggingLogo(false)}
                  onDrop={handleDrop}
                  className={`flex items-center gap-3 rounded-2xl border-2 border-dashed p-3 transition-colors ${
                    isDraggingLogo
                      ? 'border-sky-500 bg-sky-50/70'
                      : 'border-slate-200 bg-slate-50/70'
                  }`}
                >
                  <div
                    className={`flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden border border-slate-200 bg-white ${
                      draft.receiptLogoShape === 'circle'
                        ? 'rounded-full'
                        : draft.receiptLogoShape === 'square'
                          ? 'rounded-none'
                          : 'rounded-xl'
                    }`}
                  >
                    {draft.logoDataUrl ? (
                      <img
                        src={draft.logoDataUrl}
                        alt={displayBrandName}
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <Droplets className="h-7 w-7 text-slate-300" />
                    )}
                  </div>

                  <div className="min-w-0 flex-1 space-y-1.5">
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      onChange={handleFileInputChange}
                      className="hidden"
                    />
                    <div className="flex flex-wrap gap-1.5">
                      <button
                        type="button"
                        disabled={processingLogo}
                        onClick={() => fileInputRef.current?.click()}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-1.5 text-[0.6875rem] font-bold text-white hover:bg-slate-800 disabled:opacity-50"
                      >
                        <ImagePlus className="h-3.5 w-3.5" />
                        {processingLogo
                          ? 'Traitement…'
                          : draft.logoDataUrl
                            ? 'Changer'
                            : 'Importer'}
                      </button>
                      {draft.logoDataUrl && (
                        <button
                          type="button"
                          onClick={() => updateDraft({ logoDataUrl: '' })}
                          className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-[0.6875rem] font-semibold text-rose-700 hover:bg-rose-100"
                        >
                          <Trash2 className="h-3 w-3" />
                          Retirer
                        </button>
                      )}
                    </div>
                    <p className="text-[0.625rem] leading-tight text-slate-500">
                      PNG, JPG ou WebP (max 5 Mo). Glissez-déposez un fichier ici.
                    </p>
                  </div>
                </div>

                {/* Logo size & shape */}
                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <p className="mb-1 text-[0.625rem] font-bold uppercase tracking-wider text-slate-400">
                      Taille du logo
                    </p>
                    <div className="flex rounded-lg border border-slate-200 bg-slate-50 p-0.5">
                      {LOGO_SIZE_OPTIONS.map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => updateDraft({ receiptLogoSize: opt.id })}
                          className={`flex-1 rounded-md py-1 text-[0.6875rem] font-bold transition-colors ${
                            (draft.receiptLogoSize ?? 'md') === opt.id
                              ? 'bg-white text-slate-900 shadow-xs'
                              : 'text-slate-500 hover:text-slate-800'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div>
                    <p className="mb-1 text-[0.625rem] font-bold uppercase tracking-wider text-slate-400">
                      Forme
                    </p>
                    <div className="flex rounded-lg border border-slate-200 bg-slate-50 p-0.5">
                      {LOGO_SHAPE_OPTIONS.map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => updateDraft({ receiptLogoShape: opt.id })}
                          className={`flex-1 rounded-md py-1 text-[0.6875rem] font-bold transition-colors ${
                            (draft.receiptLogoShape ?? 'rounded') === opt.id
                              ? 'bg-white text-slate-900 shadow-xs'
                              : 'text-slate-500 hover:text-slate-800'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              </section>

              <hr className="border-slate-100" />

              {/* Brand Identity Fields */}
              <section className="space-y-3">
                <p className="text-xs font-bold text-slate-800">En-tête &amp; couleurs</p>

                <label className="block text-[0.6875rem] font-semibold text-slate-600">
                  Nom affiché sur le reçu
                  <input
                    type="text"
                    maxLength={60}
                    value={draft.appName ?? ''}
                    onChange={(e) => updateDraft({ appName: e.target.value })}
                    placeholder={station.name || DEFAULT_APP_NAME}
                    className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-normal text-slate-900 outline-none focus:border-sky-600"
                  />
                </label>

                <label className="block text-[0.6875rem] font-semibold text-slate-600">
                  Slogan
                  <input
                    type="text"
                    maxLength={90}
                    value={draft.tagline ?? ''}
                    onChange={(e) => updateDraft({ tagline: e.target.value })}
                    placeholder="Ex. Votre véhicule mérite l’éclat"
                    className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-normal text-slate-900 outline-none focus:border-sky-600"
                  />
                </label>

                <label className="block text-[0.6875rem] font-semibold text-slate-600">
                  Adresse / repère
                  <input
                    type="text"
                    maxLength={180}
                    value={draft.address ?? ''}
                    onChange={(e) => updateDraft({ address: e.target.value })}
                    placeholder={`${station.commune}, ${station.city}`}
                    className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-normal text-slate-900 outline-none focus:border-sky-600"
                  />
                </label>

                {/* Accent Swatches */}
                <div>
                  <p className="mb-1.5 text-[0.6875rem] font-semibold text-slate-600">
                    Couleur de la marque
                  </p>
                  <div className="flex flex-wrap items-center gap-2">
                    {BRAND_ACCENT_LIST.map((palette) => {
                      const selected = (draft.accentColor ?? 'sky') === palette.id;
                      return (
                        <button
                          key={palette.id}
                          type="button"
                          aria-label={palette.label}
                          aria-pressed={selected}
                          onClick={() => updateDraft({ accentColor: palette.id })}
                          className={`h-7 w-7 rounded-full border-2 transition-transform hover:scale-110 ${
                            selected ? 'scale-110 ring-2 ring-offset-1' : 'border-white shadow-xs'
                          }`}
                          style={{
                            background: `linear-gradient(135deg, ${palette.gradientFrom}, ${palette.gradientTo})`,
                            borderColor: selected ? '#ffffff' : undefined,
                            '--tw-ring-color': palette.swatch,
                          } as CSSProperties}
                        />
                      );
                    })}
                    <label
                      title="Couleur hex personnalisée"
                      className="inline-flex h-7 cursor-pointer items-center gap-1 rounded-full border border-slate-300 bg-slate-50 px-2 text-[0.625rem] font-mono font-bold text-slate-600"
                    >
                      <input
                        type="color"
                        value={accent.swatch}
                        onChange={(e) =>
                          updateDraft({ accentColor: e.target.value.toLowerCase() as BrandAccentColor })
                        }
                        className="h-4 w-4 cursor-pointer rounded-full border-0 bg-transparent p-0"
                      />
                      {accent.swatch.toUpperCase()}
                    </label>
                  </div>
                </div>
              </section>

              <hr className="border-slate-100" />

              {/* Receipt Content & Visibility */}
              <section className="space-y-3">
                <p className="text-xs font-bold text-slate-800">Contenu &amp; options</p>

                <label className="block text-[0.6875rem] font-semibold text-slate-600">
                  Note d’en-tête
                  <input
                    type="text"
                    maxLength={140}
                    value={draft.receiptHeaderNote ?? ''}
                    onChange={(e) => updateDraft({ receiptHeaderNote: e.target.value })}
                    placeholder="Ex. Lavage à la main & produits écologiques"
                    className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-normal text-slate-900 outline-none focus:border-sky-600"
                  />
                </label>

                <label className="block text-[0.6875rem] font-semibold text-slate-600">
                  Libellé du total
                  <input
                    type="text"
                    maxLength={30}
                    value={draft.taxLabel ?? 'Net à payer'}
                    onChange={(e) => updateDraft({ taxLabel: e.target.value })}
                    placeholder="Net à payer"
                    className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-normal text-slate-900 outline-none focus:border-sky-600"
                  />
                </label>

                <label className="block text-[0.6875rem] font-semibold text-slate-600">
                  Message de pied de reçu
                  <textarea
                    rows={2}
                    maxLength={200}
                    value={draft.receiptFooterNote ?? ''}
                    onChange={(e) => updateDraft({ receiptFooterNote: e.target.value })}
                    placeholder={DEFAULT_RECEIPT_FOOTER}
                    className="mt-1 w-full resize-none rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-normal text-slate-900 outline-none focus:border-sky-600"
                  />
                </label>

                <div className="grid grid-cols-1 gap-2">
                  {[
                    {
                      key: 'showQrOnReceipt' as const,
                      label: 'Afficher le QR code de suivi',
                      checked: draft.showQrOnReceipt !== false,
                    },
                    {
                      key: 'showWashersOnReceipt' as const,
                      label: 'Afficher baie et laveurs',
                      checked: draft.showWashersOnReceipt !== false,
                    },
                    {
                      key: 'showClientPhoneOnReceipt' as const,
                      label: 'Afficher le téléphone client',
                      checked: draft.showClientPhoneOnReceipt !== false,
                    },
                  ].map((item) => (
                    <label
                      key={item.key}
                      className="flex cursor-pointer items-center justify-between rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-700"
                    >
                      <span>{item.label}</span>
                      <input
                        type="checkbox"
                        checked={item.checked}
                        onChange={(e) => updateDraft({ [item.key]: e.target.checked })}
                        className="h-4 w-4 accent-sky-600"
                      />
                    </label>
                  ))}
                </div>
              </section>

              {/* Collapsible WiFi & Social */}
              <section className="rounded-2xl border border-slate-200 bg-slate-50/70">
                <button
                  type="button"
                  onClick={() => setShowExtras((prev) => !prev)}
                  className="flex w-full items-center justify-between px-3.5 py-2.5 text-xs font-bold text-slate-700"
                >
                  <span>WiFi invité &amp; réseaux</span>
                  {showExtras ? (
                    <ChevronUp className="h-4 w-4 text-slate-400" />
                  ) : (
                    <ChevronDown className="h-4 w-4 text-slate-400" />
                  )}
                </button>
                {showExtras && (
                  <div className="space-y-2.5 border-t border-slate-200 px-3.5 pb-3.5 pt-3">
                    <div className="grid grid-cols-2 gap-2">
                      <label className="text-[0.6875rem] font-semibold text-slate-600">
                        WiFi
                        <input
                          type="text"
                          maxLength={60}
                          value={draft.wifiName ?? ''}
                          onChange={(e) => updateDraft({ wifiName: e.target.value })}
                          placeholder="Nom réseau"
                          className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-normal text-slate-900 outline-none focus:border-sky-600"
                        />
                      </label>
                      <label className="text-[0.6875rem] font-semibold text-slate-600">
                        Mot de passe
                        <input
                          type="text"
                          maxLength={60}
                          value={draft.wifiPassword ?? ''}
                          onChange={(e) => updateDraft({ wifiPassword: e.target.value })}
                          placeholder="Optionnel"
                          className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-normal text-slate-900 outline-none focus:border-sky-600"
                        />
                      </label>
                    </div>
                    <label className="block text-[0.6875rem] font-semibold text-slate-600">
                      Instagram / Réseau social
                      <input
                        type="text"
                        maxLength={60}
                        value={draft.instagramHandle ?? ''}
                        onChange={(e) => updateDraft({ instagramHandle: e.target.value })}
                        placeholder="@mastationlavage"
                        className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-normal text-slate-900 outline-none focus:border-sky-600"
                      />
                    </label>
                  </div>
                )}
              </section>

              {errorMessage && (
                <p className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700">
                  {errorMessage}
                </p>
              )}
              {saveMessage && (
                <p className="flex items-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-700">
                  <Check className="h-3.5 w-3.5 shrink-0" />
                  {saveMessage}
                </p>
              )}
            </div>

            {/* Sidebar Save Footer */}
            <div className="shrink-0 border-t border-slate-100 bg-slate-50/70 px-5 py-3">
              {canEditBranding && onSaveBranding ? (
                <button
                  type="button"
                  disabled={saving || !isDirty}
                  onClick={() => void handleSave()}
                  className="inline-flex min-h-[40px] w-full items-center justify-center gap-2 rounded-xl px-4 py-2 text-xs font-bold text-white shadow-sm transition hover:brightness-105 disabled:opacity-45"
                  style={{
                    background: `linear-gradient(180deg, ${accent.gradientFrom}, ${accent.gradientTo})`,
                  }}
                >
                  <Save className="h-3.5 w-3.5" />
                  {saving ? 'Enregistrement…' : 'Enregistrer pour la station'}
                </button>
              ) : (
                <p className="text-center text-[0.6875rem] text-slate-500">
                  Aperçu temporaire pour cette impression — seul le propriétaire peut enregistrer le modèle station.
                </p>
              )}
            </div>
          </aside>
        </div>

        {/* Bottom Action Footer */}
        <footer className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-t border-slate-200 bg-white px-4 py-3 sm:px-6 no-print">
          <div className="flex flex-wrap items-center gap-2">
            {!isSamplePreview && (
              <>
                <a
                  href={whatsappLink(ticket.clientPhone, buildReceiptMessage(ticket, previewStation))}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-xl border border-emerald-300 bg-emerald-50 px-3 py-2 text-xs font-bold text-emerald-800 hover:bg-emerald-100"
                >
                  <Send className="h-3.5 w-3.5" />
                  Reçu WhatsApp
                </a>
                <a
                  href={whatsappLink(ticket.clientPhone, buildReadyMessage(ticket, previewStation))}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-xl border border-sky-300 bg-sky-50 px-3 py-2 text-xs font-bold text-sky-800 hover:bg-sky-100"
                >
                  <Send className="h-3.5 w-3.5" />
                  Véhicule prêt
                </a>
              </>
            )}
            <button
              type="button"
              onClick={() => void handleCopyReceipt()}
              className="inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              {copiedReceipt ? (
                <Check className="h-3.5 w-3.5 text-emerald-600" />
              ) : (
                <Copy className="h-3.5 w-3.5" />
              )}
              {copiedReceipt ? 'Copié' : 'Copier texte'}
            </button>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[40px] rounded-xl border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              Fermer
            </button>
            <button
              type="button"
              onClick={handlePrint}
              className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl bg-slate-900 px-5 py-2 text-xs font-bold text-white shadow-sm hover:bg-slate-800"
            >
              <Printer className="h-3.5 w-3.5" />
              {copies > 1 ? `Imprimer (${copies} copies)` : 'Imprimer le reçu'}
            </button>
          </div>
        </footer>
      </motion.div>
    </motion.div>
  );
}
