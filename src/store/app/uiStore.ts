import type { AppAction, AppTheme, UiSliceState } from './types';

export const THEME_STORAGE_KEY = 'lavepro_theme';

export function getInitialTheme(): AppTheme {
  if (typeof window === 'undefined') return 'light';
  try {
    const saved = window.localStorage.getItem(THEME_STORAGE_KEY);
    if (saved === 'dark' || saved === 'light' || saved === 'contrast') return saved;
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
    case 'ui/setMobileMenu':
      return state.mobileMenuOpen === action.open ? state : { ...state, mobileMenuOpen: action.open };
    case 'ui/setModal': {
      const modalTicketId = action.ticketId ?? null;
      return state.modal === action.modal && state.modalTicketId === modalTicketId
        ? state
        : { ...state, modal: action.modal, modalTicketId };
    }
    case 'ui/setNewTicketOpen':
      return action.open
        ? state.modal === 'new-ticket' && state.modalTicketId === null
          ? state
          : { ...state, modal: 'new-ticket', modalTicketId: null }
        : state.modal === 'new-ticket'
          ? { ...state, modal: null, modalTicketId: null }
          : state;
    case 'ui/setScannerOpen':
      return action.open
        ? state.modal === 'scanner' && state.modalTicketId === null
          ? state
          : { ...state, modal: 'scanner', modalTicketId: null }
        : state.modal === 'scanner'
          ? { ...state, modal: null, modalTicketId: null }
          : state;
    case 'ui/setAuditTicket':
      return action.ticketId
        ? state.modal === 'audit' && state.modalTicketId === action.ticketId
          ? state
          : { ...state, modal: 'audit', modalTicketId: action.ticketId }
        : state.modal === 'audit'
          ? { ...state, modal: null, modalTicketId: null }
          : state;
    case 'ui/setToast': return state.toast === action.toast ? state : { ...state, toast: action.toast };
    case 'ui/setNowMs': return state.nowMs === action.nowMs ? state : { ...state, nowMs: action.nowMs };
    case 'ui/setIdbHydrated': return state.idbHydrated === action.hydrated
      ? state
      : { ...state, idbHydrated: action.hydrated };
    case 'ui/setNotificationsOpen': return state.notificationsOpen === action.open
      ? state
      : { ...state, notificationsOpen: action.open };
    case 'ui/setTheme': return state.theme === action.theme ? state : { ...state, theme: action.theme };
    default: return state;
  }
}
