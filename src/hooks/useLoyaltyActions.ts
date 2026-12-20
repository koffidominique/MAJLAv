import { generateId, sanitizeText } from '../utils/format';
import { formatCleanPlate, normalizePlateKey } from '../utils/plate';
import type { ERPDatabase, Station } from '../types';
import type { AppActions, FireToast } from './appDeps';

/** Loyalty cards: plate registration, wash recording, free-wash redemption. */
export interface LoyaltyActionsDeps {
  db: ERPDatabase;
  activeStation: Station;
  updateLoyalty: AppActions['updateLoyalty'];
  fireToast: FireToast;
}

export function useLoyaltyActions(deps: LoyaltyActionsDeps) {
  const { db, activeStation, updateLoyalty, fireToast } = deps;
const handleAddClient = (data: { plateNumber: string; name: string; phone: string; company?: string; initialWashes: number }) => {
  const cleanPlate = formatCleanPlate(data.plateNumber);
  const plateKey = normalizePlateKey(cleanPlate);
  if (!plateKey) {
    return { ok: false, error: 'Veuillez saisir une plaque d’immatriculation valide.' };
  }
  const duplicate = db.clients.some(
    (c) => c.stationId === activeStation.id && normalizePlateKey(c.plateNumber) === plateKey
  );
  if (duplicate) {
    return { ok: false, error: 'Cette plaque est déjà enregistrée sur cette station.' };
  }
  const nowIso = new Date().toISOString();
  updateLoyalty((loyalty) => ({
    ...loyalty,
    clients: [
      {
        id: generateId('cli'),
        stationId: activeStation.id,
        plateNumber: cleanPlate,
        name: sanitizeText(data.name, 80),
        phone: sanitizeText(data.phone, 30),
        company: data.company ? sanitizeText(data.company, 80) : undefined,
        washesCount: Math.max(0, Math.min(20, data.initialWashes)),
        freeWashThreshold: 10,
        freeWashesRedeemed: 0,
        totalSpent: 0,
        lastVisit: nowIso,
      },
      ...loyalty.clients,
    ],
  }));
  fireToast('Plaque enregistrée !', `${cleanPlate} ajoutée à l’espace fidélité.`, 'success');
  return { ok: true };
};

const handleRecordWash = (clientId: string) => {
  const target = db.clients.find((c) => c.id === clientId);
  if (!target) return;
  const nextCount = target.washesCount + 1;
  const nowIso = new Date().toISOString();
  updateLoyalty((loyalty) => ({
    ...loyalty,
    clients: loyalty.clients.map((c) =>
      c.id === clientId
        ? { ...c, washesCount: nextCount, lastVisit: nowIso }
        : c
    ),
  }));
  if (nextCount >= target.freeWashThreshold) {
    fireToast(
      '10e lavage atteint !',
      `${target.plateNumber} peut bénéficier d’un lavage gratuit.`,
      'upgrade', 'wash'
    );
  } else {
    fireToast(
      `+1 lavage · ${target.plateNumber}`,
      `Progression : ${nextCount}/${target.freeWashThreshold} visites.`,
      'success', 'wash'
    );
  }
};

const handleRedeemFreeWash = (clientId: string) => {
  const target = db.clients.find((c) => c.id === clientId);
  if (!target || target.washesCount < target.freeWashThreshold) return;
  const nowIso = new Date().toISOString();
  const nextCount = Math.max(0, target.washesCount - target.freeWashThreshold);
  const nextRedeemed = (target.freeWashesRedeemed ?? 0) + 1;
  updateLoyalty((loyalty) => ({
    ...loyalty,
    clients: loyalty.clients.map((c) =>
      c.id === clientId
        ? {
            ...c,
            washesCount: nextCount,
            freeWashesRedeemed: nextRedeemed,
            lastVisit: nowIso,
          }
        : c
    ),
  }));
  fireToast(
    'Lavage gratuit offert !',
    `Carte de ${target.plateNumber} remise à zéro pour un nouveau cycle.`,
    'upgrade', 'wash'
  );
};

const handleRemoveClient = (clientId: string) => {
  const target = db.clients.find((c) => c.id === clientId);
  updateLoyalty((loyalty) => ({
    ...loyalty,
    clients: loyalty.clients.filter((c) => c.id !== clientId),
  }));
  fireToast('Plaque retirée', target ? `${target.plateNumber} supprimée.` : 'Fiche supprimée.', 'info');
};

  return {
    handleAddClient,
    handleRecordWash,
    handleRedeemFreeWash,
    handleRemoveClient,
  };
}
