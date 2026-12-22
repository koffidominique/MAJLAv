-- Alertes de réapprovisionnement et intégration fournisseurs sur le stock.
-- Les colonnes sont ajoutées de manière idempotente pour tolérer les rejeux.
alter table public.inventory_items add column if not exists supplier_name text;
alter table public.inventory_items add column if not exists supplier_phone text;
alter table public.inventory_items add column if not exists supplier_email text;
alter table public.inventory_items add column if not exists supplier_address text;
alter table public.inventory_items add column if not exists reorder_quantity numeric(10, 2) not null default 0 check (reorder_quantity >= 0);
alter table public.inventory_items add column if not exists last_ordered_at timestamptz;

comment on column public.inventory_items.supplier_name is 'Nom du fournisseur du produit.';
comment on column public.inventory_items.supplier_phone is 'Téléphone du fournisseur.';
comment on column public.inventory_items.supplier_email is 'E-mail du fournisseur.';
comment on column public.inventory_items.supplier_address is 'Adresse du fournisseur.';
comment on column public.inventory_items.reorder_quantity is 'Quantité suggérée à commander lorsque le stock est au ou sous le seuil.';
comment on column public.inventory_items.last_ordered_at is 'Date de la dernière commande fournisseur pour ce produit.';
