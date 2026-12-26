import type { BrandAccentColor, Station, StationBranding } from '../types';
import { sanitizeText } from '../utils/format';

export const DEFAULT_APP_NAME = 'LavePro CI';
export const DEFAULT_TAGLINE = 'Station, simplifiée';
export const DEFAULT_RECEIPT_FOOTER = 'Merci de votre confiance ! À très bientôt.';
export const DEFAULT_READY_MESSAGE_TEMPLATE =
  'Votre véhicule est prêt ! {plate} a été lavé à {station}. Présentez le ticket {ticket} au comptoir. Merci !';

export interface AccentPalette {
  id: BrandAccentColor;
  label: string;
  swatch: string;
  gradientFrom: string;
  gradientTo: string;
  shadow: string;
  border: string;
  text: string;
}

export const BRAND_ACCENTS: Record<BrandAccentColor, AccentPalette> = {
  sky: {
    id: 'sky',
    label: 'Bleu azur',
    swatch: '#0284c7',
    gradientFrom: '#0284c7',
    gradientTo: '#0ea5e9',
    shadow: 'rgba(2, 132, 199, 0.35)',
    border: 'rgba(56, 189, 248, 0.45)',
    text: '#0369a1',
  },
  emerald: {
    id: 'emerald',
    label: 'Émeraude',
    swatch: '#059669',
    gradientFrom: '#059669',
    gradientTo: '#10b981',
    shadow: 'rgba(5, 150, 105, 0.35)',
    border: 'rgba(52, 211, 153, 0.45)',
    text: '#047857',
  },
  amber: {
    id: 'amber',
    label: 'Ambre or',
    swatch: '#d97706',
    gradientFrom: '#d97706',
    gradientTo: '#f59e0b',
    shadow: 'rgba(217, 119, 6, 0.35)',
    border: 'rgba(251, 191, 36, 0.45)',
    text: '#b45309',
  },
  violet: {
    id: 'violet',
    label: 'Violet royal',
    swatch: '#7c3aed',
    gradientFrom: '#7c3aed',
    gradientTo: '#8b5cf6',
    shadow: 'rgba(124, 58, 237, 0.35)',
    border: 'rgba(167, 139, 250, 0.45)',
    text: '#6d28d9',
  },
  rose: {
    id: 'rose',
    label: 'Corail',
    swatch: '#e11d48',
    gradientFrom: '#e11d48',
    gradientTo: '#f43f5e',
    shadow: 'rgba(225, 29, 72, 0.35)',
    border: 'rgba(251, 113, 133, 0.45)',
    text: '#be123c',
  },
  indigo: {
    id: 'indigo',
    label: 'Indigo',
    swatch: '#4f46e5',
    gradientFrom: '#4f46e5',
    gradientTo: '#6366f1',
    shadow: 'rgba(79, 70, 229, 0.35)',
    border: 'rgba(129, 140, 248, 0.45)',
    text: '#4338ca',
  },
};

export const BRAND_ACCENT_LIST: AccentPalette[] = Object.values(BRAND_ACCENTS);

export const BRANDING_STORAGE_PREFIX = 'lavepro_branding_';
const GLOBAL_BRANDING_KEY = 'lavepro_branding_active';

export function getDefaultBranding(): Required<Pick<
  StationBranding,
  | 'appName'
  | 'tagline'
  | 'accentColor'
  | 'receiptTemplate'
  | 'receiptFooterNote'
  | 'taxLabel'
  | 'readyMessageTemplate'
  | 'showQrOnReceipt'
  | 'showLogoOnReceipt'
  | 'showWashersOnReceipt'
  | 'showClientPhoneOnReceipt'
  | 'receiptLogoSize'
  | 'receiptLogoShape'
  | 'loyaltyThreshold'
  | 'estimatedWaitMinutes'
>> & StationBranding {
  return {
    appName: DEFAULT_APP_NAME,
    tagline: '',
    logoDataUrl: '',
    accentColor: 'sky',
    address: '',
    whatsappNumber: '',
    receiptTemplate: 'modern',
    receiptHeaderNote: '',
    receiptFooterNote: DEFAULT_RECEIPT_FOOTER,
    taxLabel: 'Net à payer',
    readyMessageTemplate: DEFAULT_READY_MESSAGE_TEMPLATE,
    showQrOnReceipt: true,
    showLogoOnReceipt: true,
    showWashersOnReceipt: true,
    showClientPhoneOnReceipt: true,
    receiptLogoSize: 'md',
    receiptLogoShape: 'rounded',
    wifiName: '',
    wifiPassword: '',
    googleMapsUrl: '',
    instagramHandle: '',
    loyaltyThreshold: 10,
    estimatedWaitMinutes: 30,
    welcomeBanner: '',
  };
}

export function isSafeHttpUrl(value: string): boolean {
  const trimmed = value.trim();
  if (!trimmed) return true;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function isSafeLogoDataUrl(value?: string): boolean {
  if (!value) return true;
  return /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(value);
}

export function sanitizeBranding(input: StationBranding): StationBranding {
  const requestedAccent = typeof input.accentColor === 'string' ? input.accentColor.trim() : '';
  const normalized = normalizeHex(requestedAccent);
  const accent = requestedAccent && Object.hasOwn(BRAND_ACCENTS, requestedAccent)
    ? requestedAccent as BrandAccentColor
    : normalized
      ? normalized as BrandAccentColor
      : 'sky';
  const safeLogo = isSafeLogoDataUrl(input.logoDataUrl) ? (input.logoDataUrl ?? '') : '';
  const safeMapsUrl = isSafeHttpUrl(input.googleMapsUrl ?? '') ? (input.googleMapsUrl?.trim() ?? '') : '';
  const loyalty = Number.isFinite(input.loyaltyThreshold)
    ? Math.min(50, Math.max(2, Math.round(input.loyaltyThreshold ?? 10)))
    : 10;
  const wait = Number.isFinite(input.estimatedWaitMinutes)
    ? Math.min(240, Math.max(5, Math.round(input.estimatedWaitMinutes ?? 30)))
    : 30;

  const receiptTemplate = input.receiptTemplate === 'thermal' || input.receiptTemplate === 'elegant'
    ? input.receiptTemplate
    : 'modern';
  const receiptLogoSize = input.receiptLogoSize === 'sm' || input.receiptLogoSize === 'lg'
    ? input.receiptLogoSize
    : 'md';
  const receiptLogoShape = input.receiptLogoShape === 'square' || input.receiptLogoShape === 'circle'
    ? input.receiptLogoShape
    : 'rounded';

  return {
    appName: sanitizeText(input.appName ?? DEFAULT_APP_NAME, 60) || DEFAULT_APP_NAME,
    tagline: sanitizeText(input.tagline ?? '', 90),
    logoDataUrl: safeLogo,
    accentColor: accent,
    address: sanitizeText(input.address ?? '', 180),
    whatsappNumber: sanitizeText(input.whatsappNumber ?? '', 30),
    receiptTemplate,
    receiptHeaderNote: sanitizeText(input.receiptHeaderNote ?? '', 140),
    receiptFooterNote: sanitizeText(input.receiptFooterNote ?? DEFAULT_RECEIPT_FOOTER, 200),
    taxLabel: sanitizeText(input.taxLabel ?? 'Net à payer', 30) || 'Net à payer',
    readyMessageTemplate: sanitizeText(input.readyMessageTemplate ?? DEFAULT_READY_MESSAGE_TEMPLATE, 400)
      || DEFAULT_READY_MESSAGE_TEMPLATE,
    showQrOnReceipt: input.showQrOnReceipt !== false,
    showLogoOnReceipt: input.showLogoOnReceipt !== false,
    showWashersOnReceipt: input.showWashersOnReceipt !== false,
    showClientPhoneOnReceipt: input.showClientPhoneOnReceipt !== false,
    receiptLogoSize,
    receiptLogoShape,
    wifiName: sanitizeText(input.wifiName ?? '', 60),
    wifiPassword: sanitizeText(input.wifiPassword ?? '', 60),
    googleMapsUrl: safeMapsUrl,
    instagramHandle: sanitizeText(input.instagramHandle ?? '', 60),
    loyaltyThreshold: loyalty,
    estimatedWaitMinutes: wait,
    welcomeBanner: sanitizeText(input.welcomeBanner ?? '', 160),
  };
}

export function loadStoredBranding(stationId?: string | null): StationBranding | null {
  if (typeof window === 'undefined') return null;
  try {
    // Sans station connue on retombe sur la clé globale ; avec un stationId on
    // ne lit QUE le cache de cette station pour éviter toute fuite entre
    // stations (le cache global correspond à la dernière station modifiée).
    const key = stationId ? `${BRANDING_STORAGE_PREFIX}${stationId}` : GLOBAL_BRANDING_KEY;
    const raw = window.localStorage.getItem(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as StationBranding;
    return parsed && typeof parsed === 'object' ? sanitizeBranding(parsed) : null;
  } catch {
    return null;
  }
}

export function saveStoredBranding(stationId: string, branding: StationBranding): StationBranding {
  const clean = sanitizeBranding(branding);
  if (typeof window !== 'undefined') {
    try {
      const json = JSON.stringify(clean);
      window.localStorage.setItem(`${BRANDING_STORAGE_PREFIX}${stationId}`, json);
      window.localStorage.setItem(GLOBAL_BRANDING_KEY, json);
    } catch {
      // Ignore storage quota errors gracefully
    }
  }
  return clean;
}

export function clearStoredBranding(stationId?: string): void {
  if (typeof window === 'undefined') return;
  try {
    if (stationId) window.localStorage.removeItem(`${BRANDING_STORAGE_PREFIX}${stationId}`);
    window.localStorage.removeItem(GLOBAL_BRANDING_KEY);
  } catch {
    // Ignore storage errors
  }
}

export function resolveStationBranding(station?: Station | null) {
  const stored = loadStoredBranding(station?.id);
  const merged = {
    ...getDefaultBranding(),
    ...(station?.branding ?? {}),
    ...(stored ?? {}),
  };
  return sanitizeBranding(merged) as ReturnType<typeof getDefaultBranding>;
}

function normalizeHex(value: string): string | null {
  const trimmed = value.trim();
  if (!/^#([0-9a-f]{3}){1,2}$/i.test(trimmed)) return null;
  const hex = trimmed.toLowerCase();
  if (hex.length === 4) {
    return `#${hex[1]}${hex[1]}${hex[2]}${hex[2]}${hex[3]}${hex[3]}`;
  }
  return hex;
}

function hexToRgb(hex: string): [number, number, number] {
  const value = hex.replace('#', '');
  return [0, 2, 4].map((offset) => Number.parseInt(value.slice(offset, offset + 2), 16)) as [number, number, number];
}

function rgbToHex([red, green, blue]: [number, number, number]): string {
  return `#${[red, green, blue].map((channel) => Math.round(channel).toString(16).padStart(2, '0')).join('')}`;
}

function blendHex(hex: string, target: number, amount: number): string {
  return rgbToHex(hexToRgb(hex).map((channel) => channel + (target - channel) * amount) as [number, number, number]);
}

export function getAccentPalette(accent?: BrandAccentColor): AccentPalette {
  if (accent && Object.hasOwn(BRAND_ACCENTS, accent)) return BRAND_ACCENTS[accent as keyof typeof BRAND_ACCENTS]!;
  const normalized = normalizeHex(accent ?? '');
  if (normalized) {
    const swatch = normalized;
    const [red, green, blue] = hexToRgb(swatch);
    return {
      id: swatch as BrandAccentColor,
      label: 'Personnalisée',
      swatch,
      gradientFrom: blendHex(swatch, 255, 0.04),
      gradientTo: blendHex(swatch, 255, 0.2),
      shadow: `rgba(${red}, ${green}, ${blue}, 0.35)`,
      border: `rgba(${red}, ${green}, ${blue}, 0.45)`,
      text: blendHex(swatch, 0, 0.22),
    };
  }
  return BRAND_ACCENTS.sky;
}

/**
 * Resize and sanitize an uploaded raster image client-side (PNG/JPEG/WebP -> PNG <= 256x256).
 * Rejects SVG to avoid embedded script injection risks.
 */
export function processLogoFile(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const allowed = ['image/png', 'image/jpeg', 'image/webp'];
    if (!allowed.includes(file.type)) {
      reject(new Error('Format non supporté. Utilisez un fichier PNG, JPG ou WebP.'));
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      reject(new Error('Le logo ne doit pas dépasser 5 Mo.'));
      return;
    }

    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Impossible de lire le fichier image.'));
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const img = new Image();
      img.onerror = () => reject(new Error('Image invalide ou corrompue.'));
      img.onload = () => {
        const maxSize = 256;
        const ratio = Math.min(maxSize / img.width, maxSize / img.height, 1);
        const width = Math.max(1, Math.round(img.width * ratio));
        const height = Math.max(1, Math.round(img.height * ratio));
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Traitement image indisponible sur ce navigateur.'));
          return;
        }
        ctx.clearRect(0, 0, width, height);
        ctx.drawImage(img, 0, 0, width, height);
        try {
          const dataUrl = canvas.toDataURL('image/png', 0.92);
          resolve(dataUrl);
        } catch {
          reject(new Error('Impossible de convertir le logo.'));
        }
      };
      img.src = result;
    };
    reader.readAsDataURL(file);
  });
}

export function applyReadyMessageTemplate(
  template: string | undefined,
  vars: { plate: string; station: string; ticket: string; client: string }
): string {
  const base = template?.trim() || DEFAULT_READY_MESSAGE_TEMPLATE;
  return base
    .replaceAll('{plate}', vars.plate)
    .replaceAll('{station}', vars.station)
    .replaceAll('{ticket}', vars.ticket)
    .replaceAll('{client}', vars.client);
}
