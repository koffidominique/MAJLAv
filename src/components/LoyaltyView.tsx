import { useState, type FormEvent } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Award,
  Gift,
  Plus,
  Search,
  Check,
  CarFront,
  Phone,
  Sparkles,
  Trash2,
} from 'lucide-react';
import type { Bay, FleetClient, Station, WashTicket, Washer } from '../types';
import { formatDateShort, formatFCFA } from '../utils/format';
import { ClientDetailDrawer } from './ClientDetailDrawer';
import {
  ElevatedCard,
  MOTION_EASE,
  MOTION_SPRING,
  StaggerGrid,
  StaggerItem,
} from './MotionPrimitives';
import { loyaltyClientSchema, normalizePlate } from '../lib/validation/schemas';
import { EmptyState } from './QueryState';

interface Props {
  clients: FleetClient[];
  station: Station;
  tickets: WashTicket[];
  bays?: Bay[];
  washers?: Washer[];
  onAddClient: (data: {
    plateNumber: string;
    name: string;
    phone: string;
    company?: string;
    initialWashes: number;
  }) => { ok: boolean; error?: string };
  onRecordWash: (clientId: string) => void;
  onRedeemFreeWash: (clientId: string) => void;
  onRemoveClient: (clientId: string) => void;
}

export function LoyaltyView({
  clients,
  station,
  tickets,
  bays = [],
  washers = [],
  onAddClient,
  onRecordWash,
  onRedeemFreeWash,
  onRemoveClient,
}: Props) {
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<'all' | 'ready' | 'progress'>('all');
  const [showAdd, setShowAdd] = useState(false);

  const [plateNumber, setPlateNumber] = useState('');
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('+225 ');
  const [company, setCompany] = useState('');
  const [initialWashes, setInitialWashes] = useState(1);
  const [formError, setFormError] = useState<string | null>(null);
  const [burstClientId, setBurstClientId] = useState<string | null>(null);
  const [detailClientId, setDetailClientId] = useState<string | null>(null);
  const detailClient = clients.find((client) => client.id === detailClientId) ?? null;

  const readyClients = clients.filter((c) => c.washesCount >= c.freeWashThreshold);
  const totalRedeemed = clients.reduce((s, c) => s + (c.freeWashesRedeemed ?? 0), 0);

  const filtered = [...clients]
    .filter((c) => {
      if (filter === 'ready') return c.washesCount >= c.freeWashThreshold;
      if (filter === 'progress') return c.washesCount < c.freeWashThreshold;
      return true;
    })
    .filter((c) => {
      if (!search.trim()) return true;
      const q = search.toLowerCase();
      return (
        c.plateNumber.toLowerCase().includes(q) ||
        c.name.toLowerCase().includes(q) ||
        c.phone.toLowerCase().includes(q) ||
        (c.company ?? '').toLowerCase().includes(q)
      );
    })
    .sort((a, b) => {
      const aReady = a.washesCount >= a.freeWashThreshold ? 1 : 0;
      const bReady = b.washesCount >= b.freeWashThreshold ? 1 : 0;
      if (aReady !== bReady) return bReady - aReady;
      return b.washesCount - a.washesCount;
    });

  const handleCreate = (e: FormEvent) => {
    e.preventDefault();
    setFormError(null);
    const candidate = {
      plateNumber: normalizePlate(plateNumber),
      name: name.trim() || 'Client fidèle',
      phone: phone.trim(),
      company: company.trim() || undefined,
      initialWashes,
    };
    const validation = loyaltyClientSchema.safeParse(candidate);
    if (!validation.success) {
      setFormError(validation.error.issues[0]?.message ?? 'Informations du client invalides.');
      return;
    }
    const res = onAddClient(candidate);
    if (!res.ok) {
      setFormError(res.error ?? 'Impossible d’enregistrer cette plaque.');
      return;
    }
    setPlateNumber('');
    setName('');
    setPhone('+225 ');
    setCompany('');
    setInitialWashes(1);
    setShowAdd(false);
  };

  const triggerBurst = (clientId: string) => {
    setBurstClientId(clientId);
    setTimeout(() => setBurstClientId((curr) => (curr === clientId ? null : curr)), 950);
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-xs font-semibold text-sky-700 mb-1">
            <Award className="h-4 w-4" />
            <span>Programme fidélité · 10 visites = 1 lavage offert</span>
          </div>
          <h1 className="font-display text-2xl sm:text-3xl font-extrabold tracking-tight text-slate-900">
            Fidélisation par plaque ou entreprise
          </h1>
          <p className="text-sm text-slate-600">
            Chaque véhicule cumule ses passages automatiquement. Ouvrez une fiche pour retrouver son historique, ou celui de toutes les plaques de son entreprise.
          </p>
        </div>
        <motion.button
          type="button"
          whileHover={{ scale: 1.03, y: -1 }}
          whileTap={{ scale: 0.96 }}
          transition={MOTION_SPRING}
          onClick={() => setShowAdd((v) => !v)}
          className="btn-primary-elevated inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold text-white whitespace-nowrap"
        >
          <Plus className="h-4 w-4" />
          Enregistrer une plaque
        </motion.button>
      </div>

      {/* KPI Strip */}
      <StaggerGrid className="grid grid-cols-1 sm:grid-cols-3 gap-5">
        <StaggerItem>
          <ElevatedCard className="rounded-2xl p-5">
            <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
              <span>Plaques enregistrées</span>
              <CarFront className="h-4 w-4 text-sky-700" />
            </div>
            <p className="mt-2 font-display text-2xl font-extrabold text-slate-900 tabular-nums">
              {clients.length}
            </p>
            <p className="mt-1 text-xs text-slate-500">Véhicules suivis sur cette station</p>
          </ElevatedCard>
        </StaggerItem>

        <StaggerItem>
          <ElevatedCard variant={readyClients.length > 0 ? 'amber' : 'default'} className="rounded-2xl p-5">
            <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
              <span>Lavages gratuits disponibles</span>
              <Gift className="h-4 w-4 text-amber-600" />
            </div>
            <p className="mt-2 font-display text-2xl font-extrabold text-slate-900 tabular-nums">
              {readyClients.length}
            </p>
            <p className="mt-1 text-xs font-medium text-amber-700">
              {readyClients.length > 0 ? 'Prêt(s) à être offerts dès la prochaine visite' : 'Aucune plaque à 10 visites'}
            </p>
          </ElevatedCard>
        </StaggerItem>

        <StaggerItem>
          <ElevatedCard variant="sky" className="rounded-2xl p-5">
            <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
              <span>Lavages gratuits offerts</span>
              <Sparkles className="h-4 w-4 text-emerald-700" />
            </div>
            <p className="mt-2 font-display text-2xl font-extrabold text-slate-900 tabular-nums">
              {totalRedeemed}
            </p>
            <p className="mt-1 text-xs text-slate-500">Récompenses déjà réclamées</p>
          </ElevatedCard>
        </StaggerItem>
      </StaggerGrid>

      {/* Register Form */}
      <AnimatePresence>
        {showAdd && (
          <motion.form
            initial={{ opacity: 0, y: -12, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -10, scale: 0.98 }}
            transition={{ duration: 0.25, ease: MOTION_EASE }}
            onSubmit={handleCreate}
            className="surface-elevated-sky rounded-2xl p-5 space-y-4"
          >
            <h2 className="font-display text-base font-bold text-slate-900">
              Nouvelle carte fidélité véhicule
            </h2>
            {formError && (
              <p className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
                {formError}
              </p>
            )}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Plaque CI *</label>
                <input
                  type="text"
                  required
                  value={plateNumber}
                  onChange={(e) => setPlateNumber(e.target.value)}
                  placeholder="Ex. 4512 AB 01"
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 font-mono text-sm uppercase outline-none focus:border-sky-600"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Nom du client *</label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Ex. Konan Serge"
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-sky-600"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Téléphone</label>
                <input
                  type="tel"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="+225 07..."
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-sky-600"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Entreprise / Flotte</label>
                <input
                  type="text"
                  value={company}
                  onChange={(e) => setCompany(e.target.value)}
                  placeholder="Optionnel (ex. Yango)"
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-sky-600"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Visites initiales</label>
                <input
                  type="number"
                  min={0}
                  max={20}
                  value={initialWashes}
                  onChange={(e) => setInitialWashes(Number(e.target.value))}
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm tabular-nums outline-none focus:border-sky-600"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowAdd(false)}
                className="btn-soft-elevated rounded-xl px-4 py-2 text-xs font-semibold text-slate-700"
              >
                Annuler
              </button>
              <button
                type="submit"
                className="btn-primary-elevated rounded-xl px-4 py-2 text-xs font-semibold text-white"
              >
                Créer la carte
              </button>
            </div>
          </motion.form>
        )}
      </AnimatePresence>

      {/* Filter & Search Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1 rounded-xl bg-slate-200/70 p-1">
          {(
            [
              { id: 'all', label: `Toutes (${clients.length})` },
              { id: 'ready', label: `Gratuit prêt (${readyClients.length})` },
              { id: 'progress', label: 'En cours' },
            ] as const
          ).map((tab) => {
            const active = filter === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFilter(tab.id)}
                className={`relative z-10 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                  active ? 'text-slate-900' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {active && (
                  <motion.span
                    layoutId="loyalty-filter-pill"
                    transition={MOTION_SPRING}
                    className="absolute inset-0 -z-10 rounded-lg bg-white shadow-sm border border-slate-200/80"
                  />
                )}
                {tab.label}
              </button>
            );
          })}
        </div>

        <div className="relative w-full sm:w-80">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Rechercher par plaque (ex. 4821 KY 01)..."
            className="w-full rounded-xl border border-slate-300 bg-white pl-9 pr-3 py-2 text-sm outline-none focus:border-sky-600 focus:ring-4 focus:ring-sky-500/15"
          />
        </div>
      </div>

      {/* Cards Grid */}
      {filtered.length === 0 ? (
        <EmptyState
          title="Aucune plaque trouvée"
          message="Enregistrez une nouvelle immatriculation pour démarrer le suivi fidélité."
        />
      ) : (
        <StaggerGrid className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {filtered.map((client) => {
            const threshold = client.freeWashThreshold || 10;
            const freeReady = client.washesCount >= threshold;
            const filledStamps = Math.min(threshold, client.washesCount);
            const remaining = Math.max(0, threshold - client.washesCount);
            const isBursting = burstClientId === client.id;

            return (
              <StaggerItem key={client.id} className="flex">
                <ElevatedCard
                  variant={freeReady ? 'amber' : 'default'}
                  className="relative flex flex-col w-full rounded-3xl p-6"
                >
                  {isBursting && (
                    <span className="pointer-events-none absolute right-6 top-3 z-20 inline-flex items-center gap-1 rounded-full bg-emerald-600 px-3 py-1 text-xs font-bold text-white shadow-lg animate-float-burst">
                      <Sparkles className="h-3.5 w-3.5" /> +1 visite !
                    </span>
                  )}

                  {/* Top Line */}
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-lg font-extrabold tracking-wide text-slate-900 tabular-nums">
                          {client.plateNumber || 'SANS PLAQUE'}
                        </span>
                        {freeReady && (
                          <span className="inline-flex items-center gap-1 text-xs font-bold text-amber-800">
                            <Gift className="h-3.5 w-3.5" />
                            Lavage gratuit prêt !
                          </span>
                        )}
                      </div>
                      <p className="mt-0.5 text-sm font-semibold text-slate-700 truncate">
                        {client.name}
                        {client.company ? ` · ${client.company}` : ''}
                      </p>
                      <p className="mt-0.5 inline-flex items-center gap-1.5 text-xs text-slate-500">
                        <Phone className="h-3 w-3" />
                        {client.phone || '—'} · Dernière visite : {formatDateShort(client.lastVisit)}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => onRemoveClient(client.id)}
                      title="Supprimer cette fiche"
                      className="rounded-lg p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600 shrink-0"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>

                  {/* 10-Stamp Visual Loyalty Card */}
                  <div className="mt-5">
                    <div className="flex items-center justify-between text-xs mb-2">
                      <span className="font-semibold text-slate-700 tabular-nums">
                        {client.washesCount} / {threshold} lavages
                      </span>
                      <span className={freeReady ? 'font-bold text-emerald-700' : 'text-slate-500'}>
                        {freeReady
                          ? '10e atteint · Offert !'
                          : `Plus que ${remaining} avant gratuit`}
                      </span>
                    </div>
                    <div className="grid grid-cols-5 sm:grid-cols-10 gap-2">
                      {Array.from({ length: threshold }).map((_, i) => {
                        const stamped = i < filledStamps;
                        const isGiftSlot = i === threshold - 1;
                        return (
                          <motion.div
                            key={i}
                            initial={false}
                            animate={stamped ? { scale: [1, 1.15, 1] } : { scale: 1 }}
                            transition={{ duration: 0.25 }}
                            className={`flex h-9 items-center justify-center rounded-xl border text-xs font-bold tabular-nums transition-colors ${
                              stamped
                                ? isGiftSlot
                                  ? 'bg-amber-500 border-amber-600 text-white shadow-md shadow-amber-500/35'
                                  : 'bg-sky-600 border-sky-700 text-white shadow-sm shadow-sky-600/25'
                                : isGiftSlot
                                  ? 'bg-amber-50/70 border-dashed border-amber-400 text-amber-700'
                                  : 'bg-slate-100/80 border-slate-200 text-slate-400'
                            }`}
                          >
                            {isGiftSlot ? (
                              <Gift className="h-4 w-4" />
                            ) : stamped ? (
                              <Check className="h-4 w-4" />
                            ) : (
                              i + 1
                            )}
                          </motion.div>
                        );
                      })}
                    </div>
                  </div>

                  {/* Footer Meta & Actions */}
                  <div className="mt-5 pt-4 border-t border-slate-200/70 flex flex-wrap items-center justify-between gap-3">
                    <div className="text-xs text-slate-500 tabular-nums">
                      Total : <span className="font-mono font-bold text-slate-900">{formatFCFA(client.totalSpent)}</span>
                      {' · '}
                      Offerts : <span className="font-semibold text-emerald-700">{client.freeWashesRedeemed ?? 0}</span>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setDetailClientId(client.id)}
                        className="rounded-xl border border-slate-300 px-3 py-2 text-xs font-semibold text-slate-700"
                      >
                        Voir la fiche
                      </button>
                      <motion.button
                        type="button"
                        whileHover={{ scale: 1.03 }}
                        whileTap={{ scale: 0.95 }}
                        transition={MOTION_SPRING}
                        onClick={() => {
                          onRecordWash(client.id);
                          triggerBurst(client.id);
                        }}
                        className="btn-soft-elevated inline-flex items-center gap-1 rounded-xl px-3 py-2 text-xs font-semibold text-slate-800 whitespace-nowrap"
                      >
                        <Plus className="h-3.5 w-3.5 text-sky-700" />
                        +1 lavage
                      </motion.button>
                      {freeReady && (
                        <motion.button
                          type="button"
                          whileHover={{ scale: 1.04, y: -1 }}
                          whileTap={{ scale: 0.96 }}
                          transition={MOTION_SPRING}
                          onClick={() => onRedeemFreeWash(client.id)}
                          className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white shadow-lg shadow-emerald-600/30 hover:bg-emerald-700 whitespace-nowrap"
                        >
                          <Gift className="h-3.5 w-3.5" />
                          Offrir le lavage
                        </motion.button>
                      )}
                    </div>
                  </div>
                </ElevatedCard>
              </StaggerItem>
            );
          })}
        </StaggerGrid>
      )}
      <ClientDetailDrawer
        client={detailClient}
        clients={clients}
        tickets={tickets}
        station={station}
        bays={bays}
        washers={washers}
        onClose={() => setDetailClientId(null)}
      />
    </div>
  );
}
