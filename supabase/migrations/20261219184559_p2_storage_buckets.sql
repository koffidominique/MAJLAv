-- Quatre buckets privés P2. Les policies storage.objects sont dans la migration suivante.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values
  ('station-logos', 'station-logos', false, 5242880, array['image/png', 'image/jpeg', 'image/webp']),
  ('subscription-proofs', 'subscription-proofs', false, 10485760, array['image/png', 'image/jpeg', 'image/webp', 'application/pdf']),
  ('expense-receipts', 'expense-receipts', false, 10485760, array['image/png', 'image/jpeg', 'image/webp', 'application/pdf']),
  ('exports', 'exports', false, 52428800, array['application/pdf'])
on conflict (id) do update set
  public = false,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;
