import type { UserAccount } from '../../types';
import type { AppAction, AuthSliceState } from './types';

export const initialAuthState: AuthSliceState = {
  users: [],
  currentUserId: null,
  sessionStatus: 'unauthenticated',
  session: null,
};

export function authReducer(state: AuthSliceState, action: AppAction): AuthSliceState {
  switch (action.type) {
    case 'auth/update':
      return action.updater(state);
    case 'auth/setUser': {
      const currentUserId = action.updater(state.currentUserId);
      return {
        ...state,
        currentUserId,
        session: currentUserId ? state.session : null,
        sessionStatus: currentUserId ? 'authenticated' : 'unauthenticated',
      };
    }
    case 'auth/setSession': {
      const currentUserId = action.session?.user.id ?? null;
      return {
        ...state,
        currentUserId,
        session: action.session,
        sessionStatus: action.session ? 'authenticated' : 'unauthenticated',
      };
    }
    case 'auth/signOut':
      return {
        ...state,
        currentUserId: null,
        session: null,
        sessionStatus: 'unauthenticated',
      };
    case 'auth/setStatus':
      return { ...state, sessionStatus: action.status };
    default:
      return state;
  }
}

export function selectAuthProfile(state: { auth: AuthSliceState }): UserAccount | null {
  return state.auth.users.find((user) => user.id === state.auth.currentUserId) ?? null;
}

export function selectAuthRole(state: { auth: AuthSliceState }) {
  return selectAuthProfile(state)?.role ?? null;
}

export function selectAuthStatus(state: { auth: AuthSliceState }) {
  return selectAuthProfile(state)?.status ?? null;
}

export function selectAuthSession(state: { auth: AuthSliceState }) {
  return state.auth.session;
}
