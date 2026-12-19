import { QueryClient, onlineManager } from '@tanstack/react-query';

const MAX_RETRY_DELAY_MS = 10_000;

/** Supabase permission and validation errors should not be retried blindly. */
export function isRetryableRequestError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return true;
  const candidate = error as { status?: unknown; code?: unknown; message?: unknown };
  if (typeof candidate.status === 'number' && candidate.status >= 400 && candidate.status < 500) {
    return false;
  }
  const message = typeof candidate.message === 'string' ? candidate.message : '';
  return !/unauthorized|forbidden|row.level security|permission denied|invalid input/i.test(message);
}

export function retryDelay(attempt: number): number {
  return Math.min(1_000 * 2 ** attempt, MAX_RETRY_DELAY_MS);
}

export function createQueryClient(): QueryClient {
  return new QueryClient({
    defaultOptions: {
      queries: {
        staleTime: 30_000,
        gcTime: 5 * 60_000,
        retry: (failureCount, error) => failureCount < 3 && isRetryableRequestError(error),
        retryDelay,
        refetchOnWindowFocus: true,
        refetchOnReconnect: true,
        networkMode: 'online',
      },
      mutations: {
        retry: (failureCount, error) => failureCount < 2 && isRetryableRequestError(error),
        retryDelay,
        networkMode: 'online',
      },
    },
  });
}

/** Shared client used by the application; tests can create an isolated client. */
export const queryClient = createQueryClient();

if (typeof window !== 'undefined') {
  onlineManager.setOnline(window.navigator.onLine);
  window.addEventListener('online', () => onlineManager.setOnline(true));
  window.addEventListener('offline', () => onlineManager.setOnline(false));
}
