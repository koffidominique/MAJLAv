import { useMemo } from 'react';
import type { ERPDatabase } from '../../types';
import type { AppState } from './types';

/** Rebuild the persistence snapshot without duplicating it in another store. */
export function selectErpDatabase(state: AppState): ERPDatabase {
  return {
    users: state.auth.users,
    stations: state.station.stations,
    bays: state.station.bays,
    washers: state.station.washers,
    tickets: state.operations.tickets,
    inventory: state.finance.inventory,
    clients: state.loyalty.clients,
    tasks: state.operations.tasks,
    subscriptionRequests: state.saas.subscriptionRequests,
    cashSessions: state.finance.cashSessions,
    expenses: state.finance.expenses,
    payrollEntries: state.finance.payrollEntries,
    attendances: state.finance.attendances,
    washerPerformances: state.finance.washerPerformances,
    managerInvites: state.station.managerInvites,
    paymentIntents: state.saas.paymentIntents,
    supportTickets: state.saas.supportTickets,
    fleetAccounts: state.loyalty.fleetAccounts,
    fleetInvoices: state.loyalty.fleetInvoices,
    auditEntries: state.operations.auditEntries,
  };
}

/**
 * Keep the snapshot referentially stable while only UI state changes. The
 * offline diff and IndexedDB effects depend on this object identity.
 */
export function useErpDatabase(state: AppState): ERPDatabase {
  const users = state.auth.users;
  const stations = state.station.stations;
  const bays = state.station.bays;
  const washers = state.station.washers;
  const managerInvites = state.station.managerInvites;
  const tickets = state.operations.tickets;
  const tasks = state.operations.tasks;
  const auditEntries = state.operations.auditEntries;
  const inventory = state.finance.inventory;
  const cashSessions = state.finance.cashSessions;
  const expenses = state.finance.expenses;
  const payrollEntries = state.finance.payrollEntries;
  const attendances = state.finance.attendances;
  const washerPerformances = state.finance.washerPerformances;
  const clients = state.loyalty.clients;
  const fleetAccounts = state.loyalty.fleetAccounts;
  const fleetInvoices = state.loyalty.fleetInvoices;
  const subscriptionRequests = state.saas.subscriptionRequests;
  const supportTickets = state.saas.supportTickets;
  const paymentIntents = state.saas.paymentIntents;

  return useMemo(() => ({
    users,
    stations,
    bays,
    washers,
    tickets,
    inventory,
    clients,
    tasks,
    subscriptionRequests,
    cashSessions,
    expenses,
    payrollEntries,
    attendances,
    washerPerformances,
    managerInvites,
    paymentIntents,
    supportTickets,
    fleetAccounts,
    fleetInvoices,
    auditEntries,
  }), [
    users, stations, bays, washers, managerInvites, tickets, tasks, auditEntries,
    inventory, cashSessions, expenses, payrollEntries, attendances, washerPerformances, clients, fleetAccounts,
    fleetInvoices, subscriptionRequests, supportTickets, paymentIntents,
  ]);
}
