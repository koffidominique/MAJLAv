import { PLANS } from '../../constants';
import type { UserAccount } from '../../types';
import type { AppAction, SaasSliceState } from './types';

export function selectUserSubscriptionRequests(state: { saas: SaasSliceState }, userId: string) {
  return state.saas.subscriptionRequests.filter((request) => request.userId === userId);
}

export function selectUserSupportTickets(state: { saas: SaasSliceState }, userId: string) {
  return state.saas.supportTickets.filter((ticket) => ticket.userId === userId);
}

export function selectUserPaymentIntents(state: { saas: SaasSliceState }, userId: string) {
  return state.saas.paymentIntents.filter((intent) => intent.userId === userId);
}

export function selectPlanQuotas(_state: { saas: SaasSliceState }, user: UserAccount | null) {
  if (!user) return null;
  const plan = PLANS[user.plan];
  return {
    plan,
    maxStations: plan.maxStations,
    maxWashers: plan.maxWashers,
    maxBays: plan.maxBays,
    canUpgrade: user.plan !== 'pro',
  };
}

export const initialSaasState: SaasSliceState = {
  subscriptionRequests: [],
  supportTickets: [],
  paymentIntents: [],
  selectedOffer: 'pro',
};

export function saasReducer(state: SaasSliceState, action: AppAction): SaasSliceState {
  switch (action.type) {
    case 'saas/update':
      return action.updater(state);
    case 'saas/setSelectedOffer':
      return state.selectedOffer === action.offer ? state : { ...state, selectedOffer: action.offer };
    default:
      return state;
  }
}
