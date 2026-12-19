-- LavePro CI · P1 advanced pricing catalog.
-- Idempotent migration for installations that already ran schema.sql/p1_schema.sql.
-- This file is provided for a deliberate deployment; it is not applied by the UI.

alter table public.wash_tickets drop constraint if exists wash_tickets_formula_id_check;
alter table public.wash_tickets drop constraint if exists wash_tickets_formula_id_format_check;

-- Keep the five historical IDs valid and allow station-specific formula IDs such
-- as custom_m4k2p8. Ticket formula names and prices remain snapshot fields.
alter table public.wash_tickets
  add constraint wash_tickets_formula_id_format_check check (
    char_length(formula_id) between 1 and 120
    and formula_id ~ '^[A-Za-z0-9][A-Za-z0-9_.:-]*$'
  );
