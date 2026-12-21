import type { AppAction, AppTheme, UiSliceState } from './types';

export const THEME_STORAGE_KEY = 'lavepro_theme';

export function getInitialTheme(): AppTheme {
  if (typeof window === 'undefined') return 'light';
  try {
    const saved = window.localStorage.getItem(THEME_STORAGE_KEY);
    if (saved === 'dark' || saved === 'light') return saved;
    if (window.matchMedia?.('(prefers-color-scheme: dark)').matches) return 'dark';
  } catch {
    // Ignore storage access errors in restricted previews
  }
  return 'light';
}

export const initialUiState: UiSliceState = {
  mobileMenuOpen: false,
  modal: null,
  modalTicketId: null,
  toast: null,
  nowMs: Date.now(),
  idbHydrated: false,
  notificationsOpen: false,
  theme: getInitialTheme(),
};

export function selectMobileMenu(state: { ui: UiSliceState }) {
  return state.ui.mobileMenuOpen;
}

export function selectModal(state: { ui: UiSliceState }) {
  return { modal: state.ui.modal, ticketId: state.ui.modalTicketId };
}

export function selectToast(state: { ui: UiSliceState }) {
  return state.ui.toast;
}

export function selectNotificationsOpen(state: { ui: UiSliceState }) {
  return state.ui.notificationsOpen;
}

export function selectTheme(state: { ui: UiSliceState }) {
  return state.ui.theme;
}

export function uiReducer(state: UiSliceState, action: AppAction): UiSliceState {
  switch (action.type) {
    case 'ui/setMobileMenu': return { ...state, mobileMenuOpen: action.open };
    case 'ui/setModal':
      return { ...state, modal: action.modal, modalTicketId: action.ticketId ?? null };
    case 'operations/setNewTicketOpen':
      return {
        ...state,
        modal: action.open ? 'new-ticket' : state.modal === 'new-ticket' ? null : state.modal,
      };
    case 'operations/setScannerOpen':
      return {
        ...state,
        modal: action.open ? 'scanner' : state.modal === 'scanner' ? null : state.modal,
      };
    case 'operations/setAuditTicket':
      return {
        ...state,
        modal: action.ticketId ? 'audit' : state.modal === 'audit' ? null : state.modal,
        modalTicketId: action.ticketId ?? (state.modal === 'audit' ? null : state.modalTicketId),
      };
    case 'ui/setToast': return { ...state, toast: action.toast };
    case 'ui/setNowMs': return { ...state, nowMs: action.nowMs };
    case 'ui/setIdbHydrated': return { ...state, idbHydrated: action.hydrated };
    case 'ui/setNotificationsOpen': return { ...state, notificationsOpen: action.open };
    case 'ui/setTheme': return { ...state, theme: action.theme };
    default: return state;
  }
}
