/**
 * Logger structuré pour les Edge Functions LavePro.
 *
 * Émet une ligne JSON par log, lisible par Loki / CloudWatch / tout agrégateur de logs.
 * Chaque requête porte un correlation_id (header `x-correlation-id` ou généré) qui
 * permet de suivre un bout en bout un événement de paiement (client -> edge function -> webhook).
 *
 * Usage:
 *   const log = makeLogger('wave-checkout', request);
 *   log.info('checkout.start', { plan, amount, user_id });
 *   log.error('wave.rejected', { status: waveResponse.status }, error);
 */

export interface LogContext {
  userId?: string | null;
  stationId?: string | null;
  entity?: string | null;
  action?: string | null;
  amount?: number | null;
  currency?: string | null;
  reference?: string | null;
  [key: string]: unknown;
}

export interface StructuredLog {
  level: 'info' | 'warn' | 'error' | 'debug';
  function: string;
  correlation_id: string;
  event: string;
  message: string;
  duration_ms?: number;
  http_status?: number;
  context?: LogContext;
  error?: {
    name?: string;
    message?: string;
    stack?: string;
  };
  timestamp: string;
}

function nowIso(): string {
  return new Date().toISOString();
}

function generateCorrelationId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `lav_${crypto.randomUUID().replace(/-/g, '')}`;
  }
  return `lav_${Date.now().toString(36)}${Math.random().toString(36).slice(2)}`;
}

function extractCorrelationId(headers: Headers): string {
  const incoming = headers.get('x-correlation-id') ?? headers.get('x-request-id');
  if (incoming && /^[A-Za-z0-9_-]{1,128}$/.test(incoming)) return incoming;
  return generateCorrelationId();
}

export function makeLogger(functionName: string, request: Request) {
  const correlationId = extractCorrelationId(request.headers);
  const startMs = performance.now();

  function emit(level: StructuredLog['level'], event: string, message: string, context?: LogContext, error?: unknown, httpStatus?: number): void {
    const durationMs = Math.round(performance.now() - startMs);
    const log: StructuredLog = {
      level,
      function: functionName,
      correlation_id: correlationId,
      event,
      message,
      duration_ms: durationMs,
      timestamp: nowIso(),
    };
    if (httpStatus !== undefined) log.http_status = httpStatus;
    if (context && Object.keys(context).length > 0) log.context = context;
    if (error !== undefined) {
      if (error instanceof Error) {
        log.error = { name: error.name, message: error.message, stack: error.stack };
      } else {
        log.error = { message: String(error) };
      }
    }
    // eslint-disable-next-line no-console
    console.log(JSON.stringify(log));
  }

  return {
    correlationId,
    startMs,
    info: (event: string, message: string, context?: LogContext) => emit('info', event, message, context),
    warn: (event: string, message: string, context?: LogContext) => emit('warn', event, message, context),
    error: (event: string, message: string, context?: LogContext, error?: unknown, httpStatus?: number) =>
      emit('error', event, message, context, error, httpStatus),
    debug: (event: string, message: string, context?: LogContext) => emit('debug', event, message, context),
    finish: (outcome: 'success' | 'error', message: string, context?: LogContext, error?: unknown, httpStatus?: number) =>
      emit(outcome === 'success' ? 'info' : 'error', `request.${outcome}`, message, context, error, httpStatus),
  };
}
