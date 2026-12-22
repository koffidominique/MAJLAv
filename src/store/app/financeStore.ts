import type { AppAction, FinanceSliceState } from './types';

export function selectStationCashSessions(state: { finance: FinanceSliceState }, stationId: string) {
  return state.finance.cashSessions.filter((session) => session.stationId === stationId);
}

export function selectOpenCashSession(state: { finance: FinanceSliceState }, stationId: string) {
  return state.finance.cashSessions.find((session) =>
    session.stationId === stationId && session.status === 'open'
  ) ?? null;
}

export function selectDailyCashSessions(
  state: { finance: FinanceSliceState },
  stationId: string,
  day = new Date().toISOString().slice(0, 10)
) {
  return state.finance.cashSessions.filter((session) =>
    session.stationId === stationId && session.openedAt.slice(0, 10) === day
  );
}

export function selectStationExpenses(state: { finance: FinanceSliceState }, stationId: string) {
  return state.finance.expenses.filter((expense) => expense.stationId === stationId);
}

export function selectStationPayroll(state: { finance: FinanceSliceState }, stationId: string) {
  return state.finance.payrollEntries.filter((entry) => entry.stationId === stationId);
}

export function selectStationInventory(state: { finance: FinanceSliceState }, stationId: string) {
  return state.finance.inventory.filter((item) => item.stationId === stationId);
}

export function selectStationAttendances(state: { finance: FinanceSliceState }, stationId: string) {
  return state.finance.attendances.filter((a) => a.stationId === stationId);
}

export function selectStationWasherPerformances(state: { finance: FinanceSliceState }, stationId: string) {
  return state.finance.washerPerformances.filter((p) => p.stationId === stationId);
}

export const initialFinanceState: FinanceSliceState = {
  inventory: [],
  cashSessions: [],
  expenses: [],
  payrollEntries: [],
  attendances: [],
  washerPerformances: [],
};

/** Finance updates are isolated when an operation touches only finance data. */
export function financeReducer(state: FinanceSliceState, action: AppAction): FinanceSliceState {
  if (action.type === 'finance/update') return action.updater(state);
  return state;
}
