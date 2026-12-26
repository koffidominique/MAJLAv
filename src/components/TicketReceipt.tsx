import {
  Calendar,
  CarFront,
  CheckCircle2,
  Clock,
  Droplets,
  MapPin,
  Phone,
  Sparkles,
  UserRound,
  Users,
  Wallet,
  Wifi,
} from 'lucide-react';
import type {
  ReceiptLogoShape,
  ReceiptLogoSize,
  ReceiptPaperFormat,
  ReceiptTemplate,
  Station,
  StationBranding,
  WashTicket,
} from '../types';
import {
  DEFAULT_APP_NAME,
  DEFAULT_RECEIPT_FOOTER,
  getAccentPalette,
  resolveStationBranding,
  sanitizeBranding,
} from '../lib/branding';
import { ticketNetAmount } from '../lib/p2';
import { getTicketBalanceDue, getTicketLineItems, toIntegerFcfa } from '../lib/pricingEngine';
import {
  formatDateShort,
  formatFCFA,
  formatTimeShort,
  getPaymentLabel,
  getTicketStatusLabel,
  getVehicleLabel,
} from '../utils/format';
import { TicketQrCode } from './TicketQrCode';

export interface TicketReceiptProps {
  ticket: WashTicket;
  station: Station;
  bayName?: string;
  washerNames?: string;
  brandingOverride?: StationBranding;
  templateOverride?: ReceiptTemplate;
  paperFormat?: ReceiptPaperFormat;
  grayscale?: boolean;
  /** Disable fixed-position print class when nested inside a multi-copy print bundle */
  embeddedInBundle?: boolean;
}

const LOGO_SIZE_CLASS: Record<ReceiptLogoSize, string> = {
  sm: 'h-9 w-9',
  md: 'h-11 w-11',
  lg: 'h-14 w-14',
};

const LOGO_ICON_SIZE_CLASS: Record<ReceiptLogoSize, string> = {
  sm: 'h-4 w-4',
  md: 'h-5 w-5',
  lg: 'h-6 w-6',
};

const LOGO_SHAPE_CLASS: Record<ReceiptLogoShape, string> = {
  rounded: 'rounded-xl',
  square: 'rounded-none',
  circle: 'rounded-full',
};

const PAPER_WIDTH_CLASS: Record<ReceiptPaperFormat, string> = {
  '58mm': 'max-w-[235px]',
  '80mm': 'max-w-[320px]',
  a5: 'max-w-[440px]',
  a4: 'max-w-[480px]',
};

export function TicketReceipt({
  ticket,
  station,
  bayName,
  washerNames,
  brandingOverride,
  templateOverride,
  paperFormat,
  grayscale = false,
  embeddedInBundle = false,
}: TicketReceiptProps) {
  const baseBranding = resolveStationBranding(station);
  const branding = brandingOverride
    ? { ...baseBranding, ...sanitizeBranding(brandingOverride) }
    : baseBranding;

  const template: ReceiptTemplate = templateOverride ?? branding.receiptTemplate ?? 'modern';
  const accent = getAccentPalette(branding.accentColor);
  const customAppName = branding.appName?.trim();
  const displayName =
    brandingOverride?.appName?.trim() ||
    (customAppName && customAppName !== DEFAULT_APP_NAME ? customAppName : '') ||
    station.name ||
    customAppName ||
    DEFAULT_APP_NAME;
  const logoSize: ReceiptLogoSize = branding.receiptLogoSize ?? 'md';
  const logoShape: ReceiptLogoShape = branding.receiptLogoShape ?? 'rounded';
  const logoSizeClass = LOGO_SIZE_CLASS[logoSize];
  const logoIconClass = LOGO_ICON_SIZE_CLASS[logoSize];
  const logoShapeClass = LOGO_SHAPE_CLASS[logoShape];
  const thermalWidthClass = paperFormat ? PAPER_WIDTH_CLASS[paperFormat] : 'max-w-[320px]';
  const cardWidthClass = paperFormat ? PAPER_WIDTH_CLASS[paperFormat] : 'max-w-sm';
  const printSheetClass = embeddedInBundle ? 'receipt-paper-surface' : 'receipt-print-sheet receipt-paper-surface';
  const grayscaleClass = grayscale ? 'grayscale contrast-110' : '';
  const discount = Math.max(0, Math.round(ticket.discountAmount ?? 0));
  const netAmount = ticketNetAmount(ticket);
  const lineItems = getTicketLineItems(ticket);
  const hasSnapshot = Array.isArray(ticket.serviceItems) && ticket.serviceItems.length > 0;
  const billedLines = lineItems.filter((item) => item.kind !== 'included_service');
  const includedLines = lineItems.filter((item) => item.kind === 'included_service');
  const amountPaid = toIntegerFcfa(ticket.amountPaid);
  const balanceDue = getTicketBalanceDue(ticket);
  const showPartial = !ticket.paid && amountPaid > 0 && balanceDue > 0;
  const vehicleMetaLabel = [ticket.vehicleMeta?.brand, ticket.vehicleMeta?.model]
    .filter(Boolean)
    .join(' ');
  const taxLabel = branding.taxLabel?.trim() || 'Net à payer';
  const footerText = branding.receiptFooterNote?.trim() || DEFAULT_RECEIPT_FOOTER;

  const isPaid = ticket.paid;
  const isCancelled = ticket.status === 'cancelled';
  const statusLabel = isCancelled ? 'ANNULÉ' : isPaid ? 'PAYÉ' : showPartial ? 'PARTIEL' : 'À RÉGLER';
  const statusClass = isCancelled
    ? 'border-rose-200 bg-rose-50 text-rose-700'
    : isPaid
      ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
      : 'border-amber-200 bg-amber-50 text-amber-800';

  const showLogo = branding.showLogoOnReceipt !== false;
  const showQr = branding.showQrOnReceipt !== false;
  const showWashers = branding.showWashersOnReceipt !== false;
  const showClientPhone =
    branding.showClientPhoneOnReceipt !== false &&
    Boolean(ticket.clientPhone && ticket.clientPhone.replace(/\D/g, '').length > 3);

  /* --------------------------------------------------------------------------
     THERMAL 80mm POS TEMPLATE
     -------------------------------------------------------------------------- */
  if (template === 'thermal') {
    return (
      <article
        className={`${printSheetClass} ${grayscaleClass} mx-auto w-full ${thermalWidthClass} rounded-xl border border-slate-300 bg-white px-5 py-5 font-mono text-[0.6875rem] leading-relaxed text-slate-900 shadow-sm`}
      >
        {/* Header */}
        <div className="text-center">
          {showLogo && branding.logoDataUrl && (
            <img
              src={branding.logoDataUrl}
              alt={displayName}
              className={`mx-auto mb-2 ${logoSizeClass} ${logoShapeClass} border border-slate-200 object-cover grayscale contrast-125`}
            />
          )}
          <p className="text-sm font-extrabold uppercase tracking-wider text-slate-950">
            {displayName}
          </p>
          {branding.tagline && (
            <p className="mt-0.5 text-[0.625rem] text-slate-600">{branding.tagline}</p>
          )}
          <p className="mt-1 text-[0.625rem] text-slate-600">
            {station.commune}, {station.city}
          </p>
          {branding.address && (
            <p className="text-[0.625rem] text-slate-500">{branding.address}</p>
          )}
          <p className="text-[0.625rem] text-slate-600">Tél : {station.phone}</p>
          {branding.receiptHeaderNote && (
            <p className="mt-1.5 text-[0.625rem] italic text-slate-500">
              « {branding.receiptHeaderNote} »
            </p>
          )}
        </div>

        <div className="my-3 border-t border-dashed border-slate-400" />

        {/* Ticket number & plate */}
        <div className="flex items-center justify-between">
          <span className="font-bold">TICKET</span>
          <span className="text-sm font-extrabold tabular-nums">{ticket.ticketNumber}</span>
        </div>
        <div className="flex items-center justify-between">
          <span>DATE / HEURE</span>
          <span className="tabular-nums">
            {formatDateShort(ticket.createdAt)} {formatTimeShort(ticket.createdAt)}
          </span>
        </div>
        <div className="flex items-center justify-between">
          <span>STATUT</span>
          <span className="font-bold">{statusLabel}</span>
        </div>

        <div className="my-3 border-y border-dashed border-slate-400 py-2 text-center">
          <p className="text-[0.625rem] uppercase tracking-widest text-slate-500">Immatriculation</p>
          <p className="text-base font-extrabold tracking-widest text-slate-950 tabular-nums">
            {ticket.plateNumber}
          </p>
        </div>

        {/* Client & assignment */}
        <div className="space-y-1">
          <div className="flex justify-between gap-2">
            <span className="text-slate-500">CLIENT</span>
            <span className="truncate font-bold text-right">{ticket.clientName}</span>
          </div>
          {showClientPhone && (
            <div className="flex justify-between gap-2">
              <span className="text-slate-500">TÉL</span>
              <span className="tabular-nums text-right">{ticket.clientPhone}</span>
            </div>
          )}
          <div className="flex justify-between gap-2">
            <span className="text-slate-500">VÉHICULE</span>
            <span className="text-right">
              {getVehicleLabel(ticket.vehicleType, station?.pricing?.vehicleCategories)}
              {vehicleMetaLabel ? ` (${vehicleMetaLabel})` : ''}
            </span>
          </div>
          {showWashers && (bayName || washerNames) && (
            <div className="flex justify-between gap-2">
              <span className="text-slate-500">POSTE</span>
              <span className="truncate text-right">
                {[bayName, washerNames].filter(Boolean).join(' · ')}
              </span>
            </div>
          )}
        </div>

        <div className="my-3 border-t border-dashed border-slate-400" />

        {/* Amounts */}
        <div className="space-y-1">
          {hasSnapshot ? (
            <>
              {billedLines.map((item) => (
                <div key={item.id} className="flex justify-between gap-2 font-bold">
                  <span className="truncate">
                    {item.quantity > 1 ? `${item.quantity}x ` : ''}
                    {item.name}
                    {item.tier && item.kind === 'package' ? ` [${item.tier.toUpperCase()}]` : ''}
                    {item.quoteApproved ? ' (Devis)' : ''}
                  </span>
                  <span className="shrink-0 tabular-nums">{formatFCFA(item.totalPrice)}</span>
                </div>
              ))}
              {includedLines.length > 0 && (
                <div className="pl-2 text-[0.625rem] text-slate-500">
                  {includedLines.map((item) => (
                    <div key={item.id} className="flex justify-between gap-2">
                      <span className="truncate">• {item.name}</span>
                      <span className="shrink-0 font-semibold">Inclus</span>
                    </div>
                  ))}
                </div>
              )}
            </>
          ) : (
            <div className="flex justify-between gap-2 font-bold">
              <span className="truncate">1x {ticket.formulaName}</span>
              <span className="shrink-0 tabular-nums">{formatFCFA(ticket.price)}</span>
            </div>
          )}
          {discount > 0 && (
            <>
              <div className="flex justify-between gap-2 border-t border-dotted border-slate-300 pt-1 text-slate-600">
                <span>SOUS-TOTAL</span>
                <span className="shrink-0 tabular-nums">{formatFCFA(ticket.price)}</span>
              </div>
              <div className="flex justify-between gap-2 text-slate-600">
                <span>REMISE</span>
                <span className="shrink-0 tabular-nums">-{formatFCFA(discount)}</span>
              </div>
            </>
          )}
          <div className="mt-1.5 flex items-baseline justify-between border-t border-double border-slate-500 pt-2 text-sm font-extrabold">
            <span className="uppercase">{taxLabel}</span>
            <span className="tabular-nums">{formatFCFA(netAmount)}</span>
          </div>
          {showPartial && (
            <>
              <div className="flex justify-between gap-2 text-[0.625rem] text-slate-700">
                <span>ACOMPTE VERSÉ</span>
                <span className="tabular-nums">{formatFCFA(amountPaid)}</span>
              </div>
              <div className="flex justify-between gap-2 text-[0.625rem] font-bold text-slate-900">
                <span>RESTE À PAYER</span>
                <span className="tabular-nums">{formatFCFA(balanceDue)}</span>
              </div>
            </>
          )}
          <div className="flex justify-between gap-2 text-[0.625rem] text-slate-600">
            <span>PAIEMENT</span>
            <span>{getPaymentLabel(ticket.paymentMethod).toUpperCase()}</span>
          </div>
          {ticket.notes?.trim() && (
            <p className="mt-1.5 border-t border-dotted border-slate-300 pt-1.5 text-[0.625rem] italic text-slate-600">
              Note : {ticket.notes.trim()}
            </p>
          )}
        </div>

        {showQr && (
          <div className="mt-3 flex flex-col items-center border-t border-dashed border-slate-400 pt-3">
            <div className="rounded-md bg-white p-1.5 border border-slate-200">
              <TicketQrCode ticket={ticket} size={112} />
            </div>
            <p className="mt-1 text-[0.5625rem] uppercase tracking-wider text-slate-500">
              Code de vérification ticket
            </p>
          </div>
        )}

        {branding.wifiName && (
          <div className="mt-3 border-t border-dashed border-slate-400 pt-2 text-center text-[0.625rem]">
            <p className="font-bold">WIFI : {branding.wifiName}</p>
            {branding.wifiPassword && <p>CODE : {branding.wifiPassword}</p>}
          </div>
        )}

        <div className="mt-3 border-t border-dashed border-slate-400 pt-2.5 text-center text-[0.625rem] text-slate-600">
          <p className="font-semibold text-slate-800">{footerText}</p>
          {branding.instagramHandle && <p className="mt-0.5">{branding.instagramHandle}</p>}
          <p className="mt-1 text-[0.5625rem] text-slate-400">
            *** {displayName} ***
          </p>
        </div>
      </article>
    );
  }

  /* --------------------------------------------------------------------------
     ELEGANT / BOUTIQUE TEMPLATE
     -------------------------------------------------------------------------- */
  if (template === 'elegant') {
    return (
      <article
        className={`${printSheetClass} ${grayscaleClass} mx-auto w-full ${cardWidthClass} overflow-hidden rounded-2xl border border-slate-200 bg-white text-slate-900 shadow-sm`}
      >
        <div className="h-1.5 w-full" style={{ background: `linear-gradient(90deg, ${accent.gradientFrom}, ${accent.gradientTo})` }} />
        <div className="p-6 space-y-5">
          {/* Header */}
          <div className="flex items-start justify-between gap-3">
            <div className="flex min-w-0 items-center gap-3">
              {showLogo && (
                branding.logoDataUrl ? (
                  <img
                    src={branding.logoDataUrl}
                    alt={displayName}
                    className={`${logoSizeClass} ${logoShapeClass} shrink-0 border border-slate-200 object-cover`}
                  />
                ) : (
                  <span
                    className={`flex ${logoSizeClass} ${logoShapeClass} shrink-0 items-center justify-center text-white`}
                    style={{ background: `linear-gradient(135deg, ${accent.gradientFrom}, ${accent.gradientTo})` }}
                  >
                    <Droplets className={logoIconClass} />
                  </span>
                )
              )}
              <div className="min-w-0">
                <h3 className="truncate font-display text-base font-extrabold tracking-tight text-slate-950">
                  {displayName}
                </h3>
                {branding.tagline && (
                  <p className="truncate text-[0.6875rem] font-medium text-slate-500">{branding.tagline}</p>
                )}
              </div>
            </div>
            <span className={`shrink-0 rounded-full border px-2.5 py-1 text-[0.625rem] font-extrabold tracking-wider ${statusClass}`}>
              {statusLabel}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[0.6875rem] text-slate-500">
            <span className="inline-flex items-center gap-1">
              <MapPin className="h-3 w-3 shrink-0" />
              {branding.address || `${station.commune}, ${station.city}`}
            </span>
            <span className="inline-flex items-center gap-1">
              <Phone className="h-3 w-3 shrink-0" />
              {station.phone}
            </span>
          </div>

          {branding.receiptHeaderNote && (
            <p className="rounded-xl bg-slate-50 px-3 py-2 text-[0.6875rem] italic text-slate-600">
              {branding.receiptHeaderNote}
            </p>
          )}

          {/* Reference strip */}
          <div className="flex items-center justify-between border-y border-slate-100 py-3.5">
            <div>
              <p className="text-[0.625rem] font-semibold uppercase tracking-wider text-slate-400">Reçu N°</p>
              <p className="font-mono text-lg font-extrabold tabular-nums text-slate-950">{ticket.ticketNumber}</p>
            </div>
            <div className="text-right">
              <p className="text-[0.625rem] font-semibold uppercase tracking-wider text-slate-400">Plaque</p>
              <p className="font-mono text-base font-extrabold tabular-nums" style={{ color: accent.swatch }}>
                {ticket.plateNumber}
              </p>
            </div>
          </div>

          {/* Structured Details */}
          <div className="grid grid-cols-2 gap-x-4 gap-y-3 text-xs">
            <div>
              <p className="text-[0.625rem] font-semibold uppercase tracking-wider text-slate-400">Client</p>
              <p className="mt-0.5 truncate font-semibold text-slate-900">{ticket.clientName}</p>
              {showClientPhone && <p className="text-[0.6875rem] text-slate-500 tabular-nums">{ticket.clientPhone}</p>}
            </div>
            <div>
              <p className="text-[0.625rem] font-semibold uppercase tracking-wider text-slate-400">Véhicule</p>
              <p className="mt-0.5 font-semibold text-slate-900">{getVehicleLabel(ticket.vehicleType, station?.pricing?.vehicleCategories)}</p>
              <p className="text-[0.6875rem] text-slate-500">{getTicketStatusLabel(ticket.status)}</p>
            </div>
            <div>
              <p className="text-[0.625rem] font-semibold uppercase tracking-wider text-slate-400">Date &amp; heure</p>
              <p className="mt-0.5 font-medium text-slate-800 tabular-nums">
                {formatDateShort(ticket.createdAt)} · {formatTimeShort(ticket.createdAt)}
              </p>
            </div>
            {showWashers && (
              <div>
                <p className="text-[0.625rem] font-semibold uppercase tracking-wider text-slate-400">Baie &amp; équipe</p>
                <p className="mt-0.5 truncate font-medium text-slate-800">
                  {bayName || 'File d’attente'}{washerNames ? ` · ${washerNames}` : ''}
                </p>
              </div>
            )}
          </div>

          {/* Summary Card */}
          <div className="rounded-2xl border border-slate-200 bg-slate-50/80 p-4 space-y-2 text-xs">
            {hasSnapshot ? (
              <div className="space-y-1.5">
                {billedLines.map((item) => (
                  <div key={item.id} className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="font-bold text-slate-900">
                        {item.quantity > 1 ? `${item.quantity}× ` : ''}
                        {item.name}
                        {item.tier && item.kind === 'package' && (
                          <span className="ml-1.5 rounded bg-sky-100 px-1.5 py-0.5 text-[0.5625rem] font-bold uppercase text-sky-800">
                            {item.tier}
                          </span>
                        )}
                        {item.quoteApproved && (
                          <span className="ml-1.5 rounded bg-amber-100 px-1.5 py-0.5 text-[0.5625rem] font-bold uppercase text-amber-800">
                            Devis
                          </span>
                        )}
                      </p>
                      {item.quantity > 1 && (
                        <p className="text-[0.625rem] text-slate-500">{formatFCFA(item.unitPrice)} / unité</p>
                      )}
                    </div>
                    <span className="shrink-0 font-mono font-semibold tabular-nums text-slate-800">
                      {formatFCFA(item.totalPrice)}
                    </span>
                  </div>
                ))}
                {includedLines.length > 0 && (
                  <div className="rounded-lg bg-white/80 px-2.5 py-1.5 text-[0.625rem] text-slate-500">
                    <p className="font-semibold text-slate-600">Inclus dans le forfait :</p>
                    <p className="mt-0.5">{includedLines.map((item) => item.name).join(' · ')}</p>
                  </div>
                )}
                <p className="text-[0.6875rem] text-slate-500">
                  Durée est. ~{ticket.estimatedMinutes || branding.estimatedWaitMinutes || 30} min · {getPaymentLabel(ticket.paymentMethod)}
                  {vehicleMetaLabel ? ` · ${vehicleMetaLabel}` : ''}
                </p>
              </div>
            ) : (
              <div className="flex items-center justify-between gap-2">
                <div>
                  <p className="font-bold text-slate-900">{ticket.formulaName}</p>
                  <p className="text-[0.6875rem] text-slate-500">
                    Durée est. ~{ticket.estimatedMinutes || branding.estimatedWaitMinutes || 30} min · {getPaymentLabel(ticket.paymentMethod)}
                  </p>
                </div>
                <span className="font-mono font-semibold tabular-nums text-slate-800">
                  {formatFCFA(ticket.price)}
                </span>
              </div>
            )}
            {discount > 0 && (
              <>
                <div className="flex justify-between border-t border-slate-200/80 pt-1.5 text-slate-600">
                  <span>Sous-total</span>
                  <span className="font-mono font-semibold tabular-nums">{formatFCFA(ticket.price)}</span>
                </div>
                <div className="flex justify-between text-indigo-700">
                  <span>Remise</span>
                  <span className="font-mono font-semibold tabular-nums">-{formatFCFA(discount)}</span>
                </div>
              </>
            )}
            <div className="flex items-baseline justify-between border-t border-slate-200 pt-2.5">
              <span className="text-xs font-bold uppercase tracking-wider text-slate-600">{taxLabel}</span>
              <span className="font-display text-2xl font-extrabold tabular-nums text-slate-950">
                {formatFCFA(netAmount)}
              </span>
            </div>
            {showPartial && (
              <div className="flex items-center justify-between border-t border-dashed border-slate-200 pt-2 text-[0.6875rem] text-amber-800">
                <span>Acompte : {formatFCFA(amountPaid)}</span>
                <span className="font-bold">Reste : {formatFCFA(balanceDue)}</span>
              </div>
            )}
            {ticket.notes?.trim() && (
              <p className="border-t border-slate-200/80 pt-2 text-[0.6875rem] italic text-slate-600">
                Note : {ticket.notes.trim()}
              </p>
            )}
          </div>

          {/* QR + Footer */}
          {showQr && (
            <div className="flex items-center gap-3.5 rounded-2xl border border-slate-200 bg-white p-3">
              <div className="shrink-0 rounded-lg border border-slate-200 bg-white p-1">
                <TicketQrCode ticket={ticket} size={74} />
              </div>
              <div className="min-w-0 text-left">
                <p className="text-xs font-bold text-slate-800">Suivi rapide QR</p>
                <p className="mt-0.5 text-[0.6875rem] leading-snug text-slate-500">
                  Présentez ce code au comptoir pour ouvrir ou clôturer le ticket.
                </p>
              </div>
            </div>
          )}

          {branding.wifiName && (
            <div className="flex items-center justify-center gap-2 rounded-xl border border-sky-200 bg-sky-50 px-3 py-2 text-[0.6875rem] text-sky-800">
              <Wifi className="h-3.5 w-3.5 shrink-0" />
              <span>
                <strong>{branding.wifiName}</strong>
                {branding.wifiPassword ? ` · ${branding.wifiPassword}` : ''}
              </span>
            </div>
          )}

          <div className="text-center space-y-1">
            <p className="text-xs font-medium text-slate-600">{footerText}</p>
            {(branding.instagramHandle || branding.googleMapsUrl) && (
              <p className="text-[0.6875rem] text-slate-400">
                {branding.instagramHandle && <span>{branding.instagramHandle}</span>}
                {branding.instagramHandle && branding.googleMapsUrl && ' · '}
                {branding.googleMapsUrl && (
                  <a
                    href={branding.googleMapsUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="font-semibold text-sky-700 hover:underline no-print"
                  >
                    Laisser un avis Google
                  </a>
                )}
              </p>
            )}
          </div>
        </div>
      </article>
    );
  }

  /* --------------------------------------------------------------------------
     MODERN CARD TEMPLATE (Default)
     -------------------------------------------------------------------------- */
  return (
    <article
      className={`${printSheetClass} ${grayscaleClass} mx-auto w-full ${cardWidthClass} overflow-hidden rounded-2xl border border-slate-200 bg-white text-slate-900 shadow-sm`}
    >
      {/* Branded Top Band */}
      <div
        className="px-5 py-4 text-white"
        style={{
          background: `linear-gradient(135deg, ${accent.gradientFrom}, ${accent.gradientTo})`,
        }}
      >
        <div className="flex items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-3">
            {showLogo && (
              branding.logoDataUrl ? (
                <img
                  src={branding.logoDataUrl}
                  alt={displayName}
                  className={`${logoSizeClass} ${logoShapeClass} shrink-0 border border-white/30 bg-white/15 object-cover`}
                />
              ) : (
                <span className={`flex ${logoSizeClass} ${logoShapeClass} shrink-0 items-center justify-center border border-white/25 bg-white/15 text-white`}>
                  <Droplets className={logoIconClass} />
                </span>
              )
            )}
            <div className="min-w-0">
              <h3 className="truncate font-display text-base font-extrabold leading-tight">
                {displayName}
              </h3>
              {branding.tagline && (
                <p className="truncate text-[0.6875rem] text-white/85">{branding.tagline}</p>
              )}
              <p className="mt-0.5 truncate text-[0.625rem] text-white/80">
                {station.commune}, {station.city} · {station.phone}
              </p>
            </div>
          </div>

          <span className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2.5 py-1 text-[0.625rem] font-extrabold tracking-wide shadow-sm ${
            isCancelled
              ? 'bg-rose-600 text-white'
              : isPaid
                ? 'bg-white text-emerald-700'
                : 'bg-amber-300 text-amber-950'
          }`}>
            {isPaid && !isCancelled && <CheckCircle2 className="h-3 w-3" />}
            {statusLabel}
          </span>
        </div>

        {branding.address && (
          <p className="mt-2.5 flex items-center gap-1 text-[0.625rem] text-white/85">
            <MapPin className="h-3 w-3 shrink-0" />
            <span className="truncate">{branding.address}</span>
          </p>
        )}
      </div>

      {/* Body */}
      <div className="p-5 space-y-4">
        {branding.receiptHeaderNote && (
          <p className="flex items-center justify-center gap-1.5 rounded-xl bg-slate-50 px-3 py-1.5 text-center text-[0.6875rem] italic text-slate-600">
            <Sparkles className="h-3 w-3 shrink-0" style={{ color: accent.swatch }} />
            <span>{branding.receiptHeaderNote}</span>
          </p>
        )}

        {/* Prominent Ticket & Plate Pair */}
        <div className="grid grid-cols-2 divide-x divide-slate-200 rounded-2xl border border-slate-200 bg-slate-50/80 py-3">
          <div className="px-3 text-center">
            <p className="text-[0.625rem] font-semibold uppercase tracking-wider text-slate-400">N° Ticket</p>
            <p className="mt-0.5 font-mono text-lg font-extrabold tabular-nums text-slate-900">
              {ticket.ticketNumber}
            </p>
          </div>
          <div className="px-3 text-center">
            <p className="text-[0.625rem] font-semibold uppercase tracking-wider text-slate-400">Plaque CI</p>
            <p className="mt-0.5 font-mono text-base font-extrabold tabular-nums" style={{ color: accent.swatch }}>
              {ticket.plateNumber}
            </p>
          </div>
        </div>

        {/* Organized Metadata Grid */}
        <div className="grid grid-cols-2 gap-x-3 gap-y-2.5 rounded-2xl border border-slate-100 bg-slate-50/40 p-3.5 text-xs">
          <div className="flex items-start gap-2 min-w-0">
            <UserRound className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-400" />
            <div className="min-w-0">
              <p className="text-[0.625rem] font-medium text-slate-400">Client</p>
              <p className="truncate font-semibold text-slate-800">{ticket.clientName}</p>
              {showClientPhone && (
                <p className="truncate text-[0.625rem] text-slate-500 tabular-nums">{ticket.clientPhone}</p>
              )}
            </div>
          </div>

          <div className="flex items-start gap-2 min-w-0">
            <CarFront className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-400" />
            <div className="min-w-0">
              <p className="text-[0.625rem] font-medium text-slate-400">Véhicule</p>
              <p className="truncate font-semibold text-slate-800">{getVehicleLabel(ticket.vehicleType, station?.pricing?.vehicleCategories)}</p>
              <p className="text-[0.625rem] text-slate-500">{getTicketStatusLabel(ticket.status)}</p>
            </div>
          </div>

          <div className="flex items-start gap-2 min-w-0">
            <Calendar className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-400" />
            <div className="min-w-0">
              <p className="text-[0.625rem] font-medium text-slate-400">Date &amp; heure</p>
              <p className="font-semibold text-slate-800 tabular-nums">
                {formatDateShort(ticket.createdAt)} · {formatTimeShort(ticket.createdAt)}
              </p>
            </div>
          </div>

          {showWashers ? (
            <div className="flex items-start gap-2 min-w-0">
              <Users className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-400" />
              <div className="min-w-0">
                <p className="text-[0.625rem] font-medium text-slate-400">Poste / Équipe</p>
                <p className="truncate font-semibold text-slate-800">{bayName || 'File d’attente'}</p>
                {washerNames && <p className="truncate text-[0.625rem] text-slate-500">{washerNames}</p>}
              </div>
            </div>
          ) : (
            <div className="flex items-start gap-2 min-w-0">
              <Clock className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-400" />
              <div className="min-w-0">
                <p className="text-[0.625rem] font-medium text-slate-400">Durée estimée</p>
                <p className="font-semibold text-slate-800">
                  ~{ticket.estimatedMinutes || branding.estimatedWaitMinutes || 30} min
                </p>
              </div>
            </div>
          )}
        </div>

        {/* Service & Payment Summary */}
        <div className="space-y-2 border-t border-dashed border-slate-300 pt-3.5 text-xs">
          {hasSnapshot ? (
            <div className="space-y-1.5">
              {billedLines.map((item) => (
                <div key={item.id} className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <span className="font-bold text-slate-900">
                      {item.quantity > 1 ? `${item.quantity}× ` : ''}
                      {item.name}
                    </span>
                    {item.tier && item.kind === 'package' && (
                      <span className="ml-1.5 rounded bg-sky-100 px-1.5 py-0.5 text-[0.5625rem] font-bold uppercase text-sky-800">
                        {item.tier}
                      </span>
                    )}
                    {item.quoteApproved && (
                      <span className="ml-1.5 rounded bg-amber-100 px-1.5 py-0.5 text-[0.5625rem] font-bold uppercase text-amber-800">
                        Devis
                      </span>
                    )}
                    {item.quantity > 1 && (
                      <p className="text-[0.625rem] text-slate-500">{formatFCFA(item.unitPrice)} / unité</p>
                    )}
                  </div>
                  <span className="shrink-0 font-mono font-semibold tabular-nums text-slate-800">
                    {formatFCFA(item.totalPrice)}
                  </span>
                </div>
              ))}
              {includedLines.length > 0 && (
                <div className="rounded-lg bg-slate-50 px-2.5 py-1.5 text-[0.625rem] text-slate-500">
                  <span className="font-semibold text-slate-600">Inclus : </span>
                  {includedLines.map((item) => item.name).join(' · ')}
                </div>
              )}
            </div>
          ) : (
            <div className="flex items-center justify-between gap-2">
              <span className="font-bold text-slate-900">{ticket.formulaName}</span>
              <span className="font-mono font-semibold tabular-nums text-slate-800">
                {formatFCFA(ticket.price)}
              </span>
            </div>
          )}
          {discount > 0 && (
            <>
              <div className="flex items-center justify-between gap-2 border-t border-slate-100 pt-1.5 text-slate-600">
                <span>Sous-total</span>
                <span className="font-mono font-semibold tabular-nums">{formatFCFA(ticket.price)}</span>
              </div>
              <div className="flex items-center justify-between gap-2 text-indigo-700">
                <span>Remise</span>
                <span className="font-mono font-semibold tabular-nums">-{formatFCFA(discount)}</span>
              </div>
            </>
          )}
          {showPartial && (
            <div className="flex items-center justify-between gap-2 text-amber-800">
              <span>Acompte versé : {formatFCFA(amountPaid)}</span>
              <span className="font-mono font-bold tabular-nums">Reste : {formatFCFA(balanceDue)}</span>
            </div>
          )}
          <div className="flex items-center justify-between gap-2 text-slate-500">
            <span className="inline-flex items-center gap-1">
              <Wallet className="h-3.5 w-3.5" />
              Mode de paiement
            </span>
            <span className="font-semibold text-slate-800">
              {getPaymentLabel(ticket.paymentMethod)}
            </span>
          </div>
          {ticket.notes?.trim() && (
            <p className="rounded-lg bg-slate-50 px-2.5 py-1.5 text-[0.6875rem] italic text-slate-600">
              Note : {ticket.notes.trim()}
            </p>
          )}

          <div
            className="mt-2 flex items-center justify-between rounded-xl px-3.5 py-2.5"
            style={{ backgroundColor: `${accent.swatch}12` }}
          >
            <span className="text-xs font-extrabold uppercase tracking-wide" style={{ color: accent.text }}>
              {taxLabel}
            </span>
            <span className="font-display text-xl font-extrabold tabular-nums text-slate-950">
              {formatFCFA(netAmount)}
            </span>
          </div>
        </div>

        {/* QR Code */}
        {showQr && (
          <div className="flex flex-col items-center pt-1">
            <div className="rounded-xl border border-slate-200 bg-white p-2 shadow-xs">
              <TicketQrCode ticket={ticket} size={116} />
            </div>
            <p className="mt-1.5 text-[0.625rem] font-medium text-slate-500">
              Scannez ce QR code pour ouvrir ou clôturer le ticket
            </p>
          </div>
        )}

        {/* Guest WiFi & Footer */}
        {branding.wifiName && (
          <div className="flex items-center justify-center gap-2 rounded-xl border border-sky-200 bg-sky-50 px-3 py-2 text-[0.6875rem] text-sky-800">
            <Wifi className="h-3.5 w-3.5 shrink-0" />
            <span>
              WiFi : <strong>{branding.wifiName}</strong>
              {branding.wifiPassword ? ` · ${branding.wifiPassword}` : ''}
            </span>
          </div>
        )}

        <div className="border-t border-slate-100 pt-3 text-center space-y-1">
          <p className="text-[0.6875rem] font-semibold text-slate-700">{footerText}</p>
          {(branding.instagramHandle || branding.googleMapsUrl) && (
            <p className="text-[0.625rem] text-slate-500">
              {branding.instagramHandle && <span>{branding.instagramHandle}</span>}
              {branding.instagramHandle && branding.googleMapsUrl && ' · '}
              {branding.googleMapsUrl && (
                <a
                  href={branding.googleMapsUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="font-semibold text-sky-700 hover:underline no-print"
                >
                  Laisser un avis Google
                </a>
              )}
            </p>
          )}
        </div>
      </div>
    </article>
  );
}
