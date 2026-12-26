-- Allow station-defined vehicle IDs in wash tickets while retaining the six built-ins.
-- Match vehicleTypeSchema in src/lib/validation/schemas.ts (2–40 ASCII characters).
do $$
begin
  alter table public.wash_tickets
    drop constraint if exists wash_tickets_vehicle_type_check;

  alter table public.wash_tickets
    add constraint wash_tickets_vehicle_type_check
    check (
      vehicle_type in ('berline', 'suv', 'pickup', 'moto', 'minibus', 'truck')
      or (
        char_length(vehicle_type) between 2 and 40
        and vehicle_type collate "C" ~ '^[a-z0-9][a-z0-9_-]{1,39}$'
      )
    );
end
$$;
