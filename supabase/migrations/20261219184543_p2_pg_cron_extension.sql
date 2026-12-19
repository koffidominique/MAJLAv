-- Activation isolée de pg_cron : les tables et fonctions P2 sont dans la migration précédente.
-- Si le projet ou le rôle ne permet pas cette extension, cette migration est annulée
-- sans affecter les autres objets P2 ; les jobs seront alors à planifier manuellement.
create extension if not exists pg_cron with schema extensions;
