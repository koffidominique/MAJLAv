import { useQuery, type QueryKey } from '@tanstack/react-query';
import { isRetryableRequestError, retryDelay } from '../lib/queryClient';

export type QueryViewState = 'idle' | 'loading' | 'error' | 'empty' | 'success';

export interface ServerQueryOptions<T> {
  queryKey: QueryKey;
  queryFn: () => Promise<T>;
  enabled?: boolean;
  staleTime?: number;
  retry?: boolean | number;
}

export interface QueryView<T> {
  state: QueryViewState;
  isEmpty: boolean;
  errorMessage: string | null;
}

export function getQueryView<T>(
  query: { data?: T; isLoading: boolean; isError: boolean; error: unknown; isPending: boolean; fetchStatus: string },
  isEmpty?: (data: T) => boolean
): QueryView<T> {
  if (query.fetchStatus === 'idle' && query.isPending) {
    return { state: 'idle', isEmpty: false, errorMessage: null };
  }
  if (query.isError) {
    return {
      state: 'error',
      isEmpty: false,
      errorMessage: query.error instanceof Error ? query.error.message : 'Une erreur est survenue.',
    };
  }
  if (query.isLoading) return { state: 'loading', isEmpty: false, errorMessage: null };
  const empty = query.data === undefined || query.data === null
    || (Array.isArray(query.data) && query.data.length === 0)
    || (isEmpty ? isEmpty(query.data) : false);
  return { state: empty ? 'empty' : 'success', isEmpty: empty, errorMessage: null };
}

/**
 * Typed server-query facade. It keeps TanStack Query's cache and retry behavior
 * while exposing the same view state to every screen.
 */
export function useServerQuery<T>(options: ServerQueryOptions<T>) {
  const query = useQuery<T>({
    queryKey: options.queryKey,
    queryFn: options.queryFn,
    enabled: options.enabled ?? true,
    staleTime: options.staleTime,
    retry: options.retry ?? ((failureCount, error) => failureCount < 3 && isRetryableRequestError(error)),
    retryDelay,
  });
  const view = getQueryView(query);
  return { ...query, ...view, query };
}
