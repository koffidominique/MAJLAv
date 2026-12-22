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
      const session = currentUserId ? state.session : null;
      const sessionStatus = currentUserId ? 'authenticated' : 'unauthenticated';
      return currentUserId === state.currentUserId && session === state.session
        && sessionStatus === state.sessionStatus
        ? state
        : { ...state, currentUserId, session, sessionStatus };
    }
    case 'auth/setSession': {
      const currentUserId = action.session?.user.id ?? null;
      const sessionStatus = action.session ? 'authenticated' : 'unauthenticated';
      return currentUserId === state.currentUserId && action.session === state.session
        && sessionStatus === state.sessionStatus
        ? state
        : { ...state, currentUserId, session: action.session, sessionStatus };
    }
    case 'auth/signOut':
      return state.currentUserId === null && state.session === null
        && state.sessionStatus === 'unauthenticated'
        ? state
        : { ...state, currentUserId: null, session: null, sessionStatus: 'unauthenticated' };
    case 'auth/setStatus':
      return state.sessionStatus === action.status ? state : { ...state, sessionStatus: action.status };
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
