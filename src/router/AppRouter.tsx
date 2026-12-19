import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type AnchorHTMLAttributes,
  type MouseEvent,
  type ReactNode,
} from 'react';
import { parseRouterLocation, toHash, type RouterLocation } from './types';

interface NavigateOptions {
  replace?: boolean;
}

interface AppRouterValue {
  location: RouterLocation;
  navigate: (to: string, options?: NavigateOptions) => void;
  back: () => void;
}

const AppRouterContext = createContext<AppRouterValue | null>(null);

function browserLocation(): RouterLocation {
  return parseRouterLocation(typeof window === 'undefined' ? '' : window.location.hash);
}

export function AppRouterProvider({ children }: { children: ReactNode }) {
  const [location, setLocation] = useState<RouterLocation>(browserLocation);

  useEffect(() => {
    const synchronize = () => setLocation(browserLocation());
    window.addEventListener('popstate', synchronize);
    window.addEventListener('hashchange', synchronize);
    return () => {
      window.removeEventListener('popstate', synchronize);
      window.removeEventListener('hashchange', synchronize);
    };
  }, []);

  const navigate = useCallback((to: string, options: NavigateOptions = {}) => {
    if (typeof window === 'undefined') return;
    const hash = toHash(to);
    const href = `${window.location.pathname}${window.location.search}${hash}`;
    try {
      if (options.replace) window.history.replaceState(window.history.state, '', href);
      else window.history.pushState(window.history.state, '', href);
    } catch {
      // Embedded previews can restrict history API; hash navigation remains a safe fallback.
      window.location.hash = hash;
    }
    setLocation(parseRouterLocation(hash));
  }, []);

  const back = useCallback(() => {
    if (typeof window !== 'undefined') window.history.back();
  }, []);

  const value = useMemo(() => ({ location, navigate, back }), [location, navigate, back]);
  return <AppRouterContext.Provider value={value}>{children}</AppRouterContext.Provider>;
}

export function useAppRouter(): AppRouterValue {
  const value = useContext(AppRouterContext);
  if (!value) throw new Error('useAppRouter must be used inside AppRouterProvider');
  return value;
}

export function useOptionalAppRouter(): AppRouterValue | null {
  return useContext(AppRouterContext);
}

interface AppLinkProps extends Omit<AnchorHTMLAttributes<HTMLAnchorElement>, 'href'> {
  to: string;
  replace?: boolean;
}

/** Internal link with normal browser-history semantics and modified-click support. */
export function AppLink({ to, replace = false, onClick, children, ...props }: AppLinkProps) {
  const { navigate } = useAppRouter();
  const handleClick = (event: MouseEvent<HTMLAnchorElement>) => {
    onClick?.(event);
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    if (props.target && props.target !== '_self') return;
    event.preventDefault();
    navigate(to, { replace });
  };
  return <a {...props} href={toHash(to)} onClick={handleClick}>{children}</a>;
}
