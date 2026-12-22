import { registerMonitoringDriver, setMonitoringContext, type ErrorContext, type MonitoringDriver } from './monitoring';

/** Sous-ensemble de l'API @sentry/react utilisé par ce projet. */
interface SentryClient {
  init(options: unknown): void;
  captureException(error: unknown, options?: unknown): void;
  captureMessage(message: string, options?: unknown): void;
  setUser(user: { id?: string; [key: string]: unknown } | null): void;
  setContext(key: string, value: Record<string, unknown>): void;
  addBreadcrumb(breadcrumb: unknown): void;
  replayIntegration?(): unknown;
}

/**
 * Initialise l'observabilité au démarrage de l'application.
 *
 * - Si VITE_SENTRY_DSN est défini, le chunk Sentry est chargé dynamiquement et
 *   un driver Sentry est enregistré, remplaçant le driver console par défaut.
 * - Sans DSN, ou si le chargement/initialisation échoue, le driver console
 *   reste actif (logs structurés). Aucune requête réseau n'est émise sans DSN.
 */
export function initMonitoring(): void {
  const dsn = import.meta.env.VITE_SENTRY_DSN;
  if (!dsn) return;

  void import('@sentry/react')
    .then((SentryModule) => {
      const Sentry = SentryModule as unknown as SentryClient;
      if (!Sentry || typeof Sentry.init !== 'function') return;

      const integrations: unknown[] = [];
      if (typeof Sentry.replayIntegration === 'function') {
        integrations.push(Sentry.replayIntegration());
      }
      Sentry.init({
        dsn,
        environment: import.meta.env.VITE_SENTRY_ENVIRONMENT ?? 'production',
        release: import.meta.env.VITE_SENTRY_RELEASE,
        tracesSampleRate: 0.1,
        integrations,
        // Capture 10% des sessions, et 100% des sessions avec erreur.
        replaysSessionSampleRate: 0.1,
        replaysOnErrorSampleRate: 1.0,
      });

      const sentryDriver: MonitoringDriver = {
        captureException(error: unknown, context?: ErrorContext): void {
          Sentry.captureException(error, {
            tags: {
              station_id: context?.stationId ?? 'unknown',
              user_id: context?.userId ?? 'unknown',
              entity: context?.entity ?? 'unknown',
              action: context?.action ?? 'unknown',
              error_type: context?.errorType ?? 'unknown',
              severity: context?.severity ?? 'medium',
              ...(context?.extra ? { extra: JSON.stringify(context.extra) } : {}),
            },
            contexts: {
              business: {
                station_id: context?.stationId ?? null,
                user_id: context?.userId ?? null,
                entity: context?.entity ?? null,
                action: context?.action ?? null,
                severity: context?.severity ?? 'medium',
              },
            },
            extra: context?.extra,
          });
        },
        captureMessage(message: string, context?: ErrorContext): void {
          Sentry.captureMessage(message, {
            tags: {
              station_id: context?.stationId ?? 'unknown',
              user_id: context?.userId ?? 'unknown',
              entity: context?.entity ?? 'unknown',
              action: context?.action ?? 'unknown',
              error_type: context?.errorType ?? 'unknown',
            },
            contexts: { business: { station_id: context?.stationId ?? null, user_id: context?.userId ?? null } },
            extra: context?.extra,
          });
        },
        setUser(userId: string | null, stationId?: string | null): void {
          Sentry.setUser({ id: userId ?? undefined, ...(stationId ? { station_id: stationId } : {}) });
        },
        setContext(key: string, value: Record<string, unknown>): void {
          Sentry.setContext(key, value);
        },
        breadcrumb(message: string, context?: ErrorContext): void {
          Sentry.addBreadcrumb({
            message,
            level: 'info',
            ...(context?.stationId ? { tag: { station_id: context.stationId } } : {}),
            ...(context?.entity ? { tag: { entity: context.entity } } : {}),
          });
        },
      };
      registerMonitoringDriver(sentryDriver);

      setMonitoringContext('app', {
        name: 'LavePro CI',
        environment: import.meta.env.VITE_SENTRY_ENVIRONMENT ?? 'production',
      });
    })
    .catch(() => {
      // Sentry indisponible (offline, package absent, DSN invalide) : le driver
      // console par défaut reste actif et aucune erreur ne doit remonter ici.
    });
}