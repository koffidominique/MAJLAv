import { captureMessage, type ErrorContext } from './monitoring';

export type WebVitalMetric = {
  name: string;
  value: number;
  rating: 'good' | 'needs-improvement' | 'poor';
  delta: number;
  id: string;
  navigationType: string;
};

type RatingThresholds = { good: number; needsImprovement: number };

const RATING_THRESHOLDS: Record<string, RatingThresholds> = {
  LCP: { good: 2500, needsImprovement: 4000 },
  CLS: { good: 0.1, needsImprovement: 0.25 },
  INP: { good: 200, needsImprovement: 500 },
  TTFB: { good: 800, needsImprovement: 1800 },
  FCP: { good: 1800, needsImprovement: 3000 },
};

function ratingFor(metric: string, value: number): WebVitalMetric['rating'] {
  const t = RATING_THRESHOLDS[metric];
  if (!t) return 'good';
  if (value <= t.good) return 'good';
  if (value <= t.needsImprovement) return 'needs-improvement';
  return 'poor';
}

let navigationType = 'unknown';
if (typeof performance !== 'undefined' && performance.navigation) {
  navigationType = String(performance.navigation.type);
} else if (typeof performance !== 'undefined') {
  const entries = performance.getEntriesByType('navigation');
  if (entries.length > 0) {
    navigationType = (entries[0] as NavigationEntry).type ?? 'unknown';
  }
}

interface NavigationEntry extends PerformanceEntry {
  type: string;
}

/**
 * Envoie une métrique Web Vital vers le monitoring (Sentry si configuré, sinon console).
 * Le contexte métier est vide côté client : on attache uniquement le type de navigation.
 */
function reportWebVital(metric: WebVitalMetric): void {
  const context: ErrorContext = {
    errorType: 'web_vital',
    severity: metric.rating === 'poor' ? 'high' : metric.rating === 'needs-improvement' ? 'medium' : 'low',
    extra: {
      metric: metric.name,
      value: metric.value,
      rating: metric.rating,
      delta: metric.delta,
      id: metric.id,
      navigation_type: metric.navigationType,
    },
  };
  captureMessage(`Web Vital ${metric.name}: ${Math.round(metric.value)}ms (${metric.rating})`, context);
}

/**
 * Initialise la collecte des Web Vitals (LCP, CLS, INP, TTFB, FCP).
 * À appeler une fois au démarrage de l'application.
 */
export function initWebVitals(): void {
  if (typeof window === 'undefined' || typeof PerformanceObserver === 'undefined') return;

  // Largest Contentful Paint
  new PerformanceObserver((list) => {
    for (const entry of list.getEntries()) {
      const e = entry as PerformanceEntry & { renderTime?: number; loadTime?: number };
      const value = e.renderTime ?? e.loadTime ?? entry.startTime;
      reportWebVital({
        name: 'LCP',
        value,
        rating: ratingFor('LCP', value),
        delta: value,
        id: entry.entryType,
        navigationType,
      });
    }
  }).observe({ entryTypes: ['largest-contentful-paint'], buffered: true });

  // Cumulative Layout Shift
  let clsValue = 0;
  let clsSessionId = '';
  new PerformanceObserver((list) => {
    for (const entry of list.getEntries()) {
      const e = entry as PerformanceEntry & { hadRecentInput?: boolean; value?: number };
      if (e.hadRecentInput) continue;
      clsValue += e.value ?? 0;
      clsSessionId = entry.entryType;
    }
    reportWebVital({
      name: 'CLS',
      value: clsValue,
      rating: ratingFor('CLS', clsValue),
      delta: clsValue,
      id: clsSessionId || 'cls',
      navigationType,
    });
  }).observe({ entryTypes: ['layout-shift'], buffered: true });

  // Interaction to Next Paint
  new PerformanceObserver((list) => {
    for (const entry of list.getEntries()) {
      const e = entry as PerformanceEntry & { processingStart?: number };
      const value = e.processingStart ?? entry.startTime;
      reportWebVital({
        name: 'INP',
        value,
        rating: ratingFor('INP', value),
        delta: value,
        id: entry.entryType,
        navigationType,
      });
    }
  }).observe({ entryTypes: ['event'], buffered: true });

  // Time to First Byte + First Contentful Paint (navigation timing)
  if (typeof performance !== 'undefined') {
    const observer = new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) {
        if (entry.entryType === 'first-contentful-paint') {
          reportWebVital({
            name: 'FCP',
            value: entry.startTime,
            rating: ratingFor('FCP', entry.startTime),
            delta: entry.startTime,
            id: entry.entryType,
            navigationType,
          });
        }
      }
    });
    observer.observe({ entryTypes: ['first-contentful-paint'], buffered: true });

    const navEntries = performance.getEntriesByType('navigation');
    if (navEntries.length > 0) {
      const nav = navEntries[0] as PerformanceNavigationTiming;
      const ttfb = nav.responseStart - nav.requestStart;
      reportWebVital({
        name: 'TTFB',
        value: Math.max(0, ttfb),
        rating: ratingFor('TTFB', Math.max(0, ttfb)),
        delta: Math.max(0, ttfb),
        id: 'navigation',
        navigationType,
      });
    }
  }
}

/**
 * Mesure la latence d'une exécution asynchrone (RPC critique) et la rapporte
 * au monitoring avec le contexte métier fourni.
 */
export async function measureRpcLatency<T>(
  name: string,
  fn: () => Promise<T>,
  context?: ErrorContext
): Promise<T> {
  const start = performance.now();
  try {
    const result = await fn();
    const elapsed = performance.now() - start;
    reportRpcMetric(name, elapsed, 'ok', context);
    return result;
  } catch (error) {
    const elapsed = performance.now() - start;
    reportRpcMetric(name, elapsed, 'error', context);
    throw error;
  }
}

function reportRpcMetric(
  name: string,
  elapsed: number,
  outcome: 'ok' | 'error',
  context?: ErrorContext
): void {
  const ctx: ErrorContext = {
    errorType: 'rpc_latency',
    severity: outcome === 'error' ? 'high' : elapsed > 2000 ? 'medium' : 'low',
    ...context,
    extra: {
      ...context?.extra,
      rpc: name,
      elapsed_ms: Math.round(elapsed),
      outcome,
    },
  };
  captureMessage(
    `RPC ${name} ${outcome} en ${Math.round(elapsed)}ms`,
    ctx
  );
}
