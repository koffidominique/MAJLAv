export type ErrorSeverity = 'low' | 'medium' | 'high' | 'critical';

export interface ErrorContext {
  stationId?: string | null;
  userId?: string | null;
  entity?: string | null;
  action?: string | null;
  errorType?: string;
  severity?: ErrorSeverity;
  extra?: Record<string, unknown>;
}

export interface MonitoringDriver {
  captureException(error: unknown, context?: ErrorContext): void;
  captureMessage(message: string, context?: ErrorContext): void;
  setUser(userId: string | null, stationId?: string | null): void;
  setContext(key: string, value: Record<string, unknown>): void;
  breadcrumb(message: string, context?: ErrorContext): void;
}

function defaultContext(context?: ErrorContext): ErrorContext {
  return {
    errorType: context?.errorType ?? 'unknown',
    severity: context?.severity ?? 'medium',
    stationId: context?.stationId ?? null,
    userId: context?.userId ?? null,
    entity: context?.entity ?? null,
    action: context?.action ?? null,
    extra: context?.extra ?? {},
  };
}

class ConsoleMonitoringDriver implements MonitoringDriver {
  private userId: string | null = null;
  private stationId: string | null = null;
  private globalContext: Record<string, unknown> = {};

  captureException(error: unknown, context?: ErrorContext): void {
    const ctx = {
      ...defaultContext(context),
      stationId: context?.stationId ?? this.stationId,
      userId: context?.userId ?? this.userId,
      extra: { ...this.globalContext, ...context?.extra },
    };
    if (error instanceof Error) {
      console.error('[LavePro Monitoring] Exception', { level: 'error', ...ctx }, {
        name: error.name,
        message: error.message,
        stack: error.stack,
      });
    } else {
      console.error('[LavePro Monitoring] Exception', { level: 'error', ...ctx }, { error });
    }
  }

  captureMessage(message: string, context?: ErrorContext): void {
    const ctx = {
      ...defaultContext(context),
      stationId: context?.stationId ?? this.stationId,
      userId: context?.userId ?? this.userId,
      extra: { ...this.globalContext, ...context?.extra },
    };
    console.warn('[LavePro Monitoring] Message', { level: 'message', ...ctx, message });
  }

  setUser(userId: string | null, stationId?: string | null): void {
    this.userId = userId;
    if (stationId !== undefined) this.stationId = stationId;
  }

  setContext(key: string, value: Record<string, unknown>): void {
    this.globalContext[key] = value;
  }

  breadcrumb(message: string, context?: ErrorContext): void {
    const ctx = {
      ...defaultContext(context),
      stationId: context?.stationId ?? this.stationId,
      userId: context?.userId ?? this.userId,
    };
    console.info('[LavePro Monitoring] Breadcrumb', { level: 'breadcrumb', ...ctx, message });
  }
}

const driver = { current: new ConsoleMonitoringDriver() as MonitoringDriver };

export function captureException(error: unknown, context?: ErrorContext): void {
  driver.current.captureException(error, context);
}

export function captureMessage(message: string, context?: ErrorContext): void {
  driver.current.captureMessage(message, context);
}

export function setMonitoringUser(userId: string | null, stationId?: string | null): void {
  driver.current.setUser(userId, stationId);
}

export function setMonitoringContext(key: string, value: Record<string, unknown>): void {
  driver.current.setContext(key, value);
}

export function monitoringBreadcrumb(message: string, context?: ErrorContext): void {
  driver.current.breadcrumb(message, context);
}

export function registerMonitoringDriver(next: MonitoringDriver): MonitoringDriver {
  const previous = driver.current;
  driver.current = next;
  return previous;
}
