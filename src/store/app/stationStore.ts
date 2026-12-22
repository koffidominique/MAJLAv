import type { Station, UserAccount } from '../../types';
import type { AppAction, StationSliceState } from './types';

export const initialStationState: StationSliceState = {
  stations: [],
  activeStationId: '',
  bays: [],
  washers: [],
  managerInvites: [],
};

export function stationReducer(state: StationSliceState, action: AppAction): StationSliceState {
  switch (action.type) {
    case 'station/update':
      return action.updater(state);
    case 'station/setActive': {
      const activeStationId = action.updater(state.activeStationId);
      return activeStationId === state.activeStationId ? state : { ...state, activeStationId };
    }
    default:
      return state;
  }
}

export function selectActiveStation(state: { station: StationSliceState }) {
  return state.station.stations.find((station) => station.id === state.station.activeStationId)
    ?? state.station.stations[0]
    ?? null;
}

export function selectUserStations(
  state: { station: StationSliceState },
  user: UserAccount | null
): Station[] {
  if (!user) return [];
  return state.station.stations.filter((station) =>
    user.role === 'super_admin'
    || station.ownerId === user.id
    || (Boolean(user.ownerId) && station.ownerId === user.ownerId)
  );
}

export function selectActiveStationForUser(
  state: { station: StationSliceState },
  user: UserAccount | null,
  stationId = state.station.activeStationId
) {
  const stations = selectUserStations(state, user);
  return stations.find((station) => station.id === stationId) ?? stations[0] ?? null;
}

export function selectStationBays(state: { station: StationSliceState }, stationId: string) {
  return state.station.bays.filter((bay) => bay.stationId === stationId);
}

export function selectStationWashers(state: { station: StationSliceState }, stationId: string) {
  return state.station.washers.filter((washer) => washer.stationId === stationId);
}

export function selectStationPricing(state: { station: StationSliceState }, stationId: string) {
  return state.station.stations.find((station) => station.id === stationId)?.pricing ?? null;
}

export function selectStationManagerInvites(state: { station: StationSliceState }, stationId: string) {
  return state.station.managerInvites.filter((invite) => invite.stationId === stationId);
}
