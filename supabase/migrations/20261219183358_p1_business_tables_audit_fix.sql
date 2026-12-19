-- Correctif P1 : conserver la transition ON DELETE SET NULL de l'audit.
-- Le trigger P2 historique est remplacé par le trigger P1 qui autorise uniquement
-- cette transition technique et bloque toute modification métier.
drop trigger if exists trg_audit_entries_immutable on public.audit_entries;
