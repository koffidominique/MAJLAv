import type { FleetClient } from '../../types';
import type { AppAction, LoyaltySliceState } from './types';

export function selectStationClients(state: { loyalty: LoyaltySliceState }, stationId: string) {
  return state.loyalty.clients.filter((client) => client.stationId === stationId);
}

export function selectStationFleetAccounts(state: { loyalty: LoyaltySliceState }, stationId: string) {
  return state.loyalty.fleetAccounts.filter((account) => account.stationId === stationId);
}

export function selectStationFleetInvoices(state: { loyalty: LoyaltySliceState }, stationId: string) {
  return state.loyalty.fleetInvoices.filter((invoice) => invoice.stationId === stationId);
}

/** The existing loyalty rule: one free wash for each completed threshold. */
export function selectLoyaltyProgress(client: FleetClient) {
  const threshold = Math.max(1, client.freeWashThreshold || 10);
  return {
    threshold,
    visits: client.washesCount,
    remaining: Math.max(0, threshold - client.washesCount),
    ready: client.washesCount >= threshold,
    redeemed: client.freeWashesRedeemed ?? 0,
  };
}

export const initialLoyaltyState: LoyaltySliceState = {
  clients: [],
  fleetAccounts: [],
  fleetInvoices: [],
  selectedClientId: null,
};

export function loyaltyReducer(state: LoyaltySliceState, action: AppAction): LoyaltySliceState {
  switch (action.type) {
    case 'loyalty/update':
      return action.updater(state);
    case 'loyalty/setSelectedClient':
      return state.selectedClientId === action.clientId
        ? state
        : { ...state, selectedClientId: action.clientId };
    default:
      return state;
  }
}
