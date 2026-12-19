import type { FleetClient, WashTicket } from '../types';
import { netTicketAmount } from './reports';

export function normalizeClientKey(value: string): string {
  return value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().replace(/[^A-Z0-9]/g, '');
}

/**
 * Tickets already contain the plate and customer name. Company history is
 * derived from the real fleet-client plates; no company field is added to tickets.
 */
export function ticketsForClient(
  client: FleetClient,
  clients: FleetClient[],
  tickets: WashTicket[]
): WashTicket[] {
  const plates = new Set<string>([normalizeClientKey(client.plateNumber)]);
  if (client.company?.trim()) {
    const company = normalizeClientKey(client.company);
    clients
      .filter((item) => item.stationId === client.stationId && normalizeClientKey(item.company ?? '') === company)
      .forEach((item) => plates.add(normalizeClientKey(item.plateNumber)));
  }
  return tickets
    .filter((ticket) =>
      ticket.stationId === client.stationId && plates.has(normalizeClientKey(ticket.plateNumber))
    )
    .sort((a, b) => (b.completedAt || b.createdAt).localeCompare(a.completedAt || a.createdAt));
}

export function clientHistoryRevenue(tickets: WashTicket[]): number {
  return tickets
    .filter((ticket) => ticket.paid && ticket.status !== 'cancelled')
    .reduce((sum, ticket) => sum + netTicketAmount(ticket), 0);
}
