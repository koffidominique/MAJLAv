import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import type { WashTicket } from '../types';
import { ticketQrPayload } from '../lib/p2';

export function TicketQrCode({ ticket, size = 180 }: { ticket: WashTicket; size?: number }) {
  const [source, setSource] = useState('');
  useEffect(() => {
    let active = true;
    void QRCode.toDataURL(ticketQrPayload(ticket), {
      width: size,
      margin: 2,
      color: { dark: '#0f172a', light: '#ffffff' },
    }).then((url) => {
      if (active) setSource(url);
    });
    return () => {
      active = false;
    };
  }, [ticket.id, size]);
  return source ? <img src={source} width={size} height={size} alt={`QR du ticket ${ticket.ticketNumber}`} /> : null;
}
