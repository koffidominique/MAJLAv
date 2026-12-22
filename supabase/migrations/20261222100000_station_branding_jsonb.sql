-- Persistance de l'identité visuelle (branding) de l'application par station.
-- La colonne est ajoutée de manière idempotente pour tolérer les rejeux.
alter table public.stations add column if not exists branding jsonb not null default '{}'::jsonb;

comment on column public.stations.branding is 'Identité de l''application (nom, slogan, logo data URL, couleur d''accent, options de reçu, expérience client) sous forme JSONB.';

-- L''entrée d''audit "branding_changed" est émise par le client lors de la
-- modification de l''identité visuelle ; elle doit passer la contrainte existante.
alter table public.audit_entries drop constraint if exists audit_entries_action_check;
alter table public.audit_entries add constraint audit_entries_action_check check (
  action = any(array[
    'ticket_created', 'ticket_cancelled', 'ticket_status_changed', 'ticket_paid',
    'ticket_price_changed', 'ticket_discount', 'pricing_changed', 'branding_changed',
    'fleet_invoice_issued', 'fleet_invoice_paid', 'plan_changed',
    'subscription_approved', 'subscription_rejected', 'subscription_activated', 'payment_verified', 'payment_failed',
    'payment_refunded', 'cash_opened', 'cash_closed', 'commission_calculated', 'commission_reversed',
    'cash_request_pending', 'cash_webmaster_notified', 'cash_payment_confirmed', 'cash_request_rejected',
    'cash_reference_issued', 'cash_reference_revealed', 'cash_reference_transmitted', 'cash_reference_revoked',
    'cash_reference_attempt', 'cash_reference_failed', 'cash_reference_expired', 'cash_subscription_activated',
    'team_permissions_changed'
  ]::text[])
);

-- Validation légère du JSONB branding : clé appName requise si l''objet n''est pas vide.
-- Les valeurs sont sanitizées côté client (sanitizeBranding) avant l''envoi.
alter table public.stations drop constraint if exists stations_branding_check;
alter table public.stations add constraint stations_branding_check check (
  branding = '{}'::jsonb or (branding ? 'appName')
);
