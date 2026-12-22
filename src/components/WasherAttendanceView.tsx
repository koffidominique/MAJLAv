import { useState } from 'react';
import { Clock, LogOut, AlertTriangle } from 'lucide-react';
import type { Washer, WasherAttendance } from '../types';
import { EmptyState } from './QueryState';

interface Props {
  stationId: string;
  washers: Washer[];
  attendances: WasherAttendance[];
  onCheckIn: (washerId: string) => void;
  onCheckOut: (washerId: string) => void;
  onRecordAbsence: (washerId: string, date: string, note?: string) => void;
}

function statusLabel(status: WasherAttendance['status']) {
  switch (status) {
    case 'present': return 'Présent';
    case 'absent': return 'Absent';
    case 'late': return 'En retard';
  }
}

function statusColor(status: WasherAttendance['status']) {
  switch (status) {
    case 'present': return 'text-emerald-700 bg-emerald-50 border-emerald-100';
    case 'absent': return 'text-rose-700 bg-rose-50 border-rose-100';
    case 'late': return 'text-amber-700 bg-amber-50 border-amber-100';
  }
}

export function WasherAttendanceView({
  stationId,
  washers,
  attendances,
  onCheckIn,
  onCheckOut,
  onRecordAbsence,
}: Props) {
  const today = new Date().toISOString().slice(0, 10);
  const todayAttendances = attendances.filter((a) => a.date === today && a.stationId === stationId);
  const [absenceDate, setAbsenceDate] = useState(today);
  const [absenceNote, setAbsenceNote] = useState('');

  const washerById = new Map(washers.map((w) => [w.id, w]));

  const presentToday = todayAttendances.filter((a) => a.status === 'present');
  const absentToday = todayAttendances.filter((a) => a.status === 'absent');
  const lateToday = todayAttendances.filter((a) => a.status === 'late');

  const handleMarkAbsent = (washerId: string) => {
    onRecordAbsence(washerId, absenceDate, absenceNote.trim() || undefined);
    setAbsenceNote('');
  };

  return (
    <section className="surface-elevated rounded-2xl p-5 space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-lg font-bold text-slate-900">Pointage & présences</h2>
          <p className="text-xs text-slate-500">
            Suivi des arrivées, départs et absences des laveurs de la station.
          </p>
        </div>
        <div className="flex rounded-lg bg-slate-100 p-1">
          {(['today', 'history'] as const).map(([id]) => (
            <button
              key={id}
              type="button"
              className="rounded-md px-3 py-1.5 text-xs font-semibold text-slate-600"
              onClick={() => {}}
            >
              {id === 'today' ? 'Aujourd’hui' : 'Historique'}
            </button>
          ))}
        </div>
      </div>

      {/* Today summary */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="rounded-xl bg-slate-50 p-3 border border-slate-100">
          <p className="text-[0.625rem] font-bold uppercase text-slate-700">Pointés aujourd’hui</p>
          <p className="mt-1 font-mono text-sm font-bold text-slate-900">{presentToday.length}</p>
        </div>
        <div className="rounded-xl bg-amber-50 p-3 border border-amber-100">
          <p className="text-[0.625rem] font-bold uppercase text-amber-700">En retard</p>
          <p className="mt-1 font-mono text-sm font-bold text-slate-900">{lateToday.length}</p>
        </div>
        <div className="rounded-xl bg-rose-50 p-3 border border-rose-100">
          <p className="text-[0.625rem] font-bold uppercase text-rose-700">Absents</p>
          <p className="mt-1 font-mono text-sm font-bold text-slate-900">{absentToday.length}</p>
        </div>
        <div className="rounded-xl bg-sky-50 p-3 border border-sky-100">
          <p className="text-[0.625rem] font-bold uppercase text-sky-700">Total équipe</p>
          <p className="mt-1 font-mono text-sm font-bold text-slate-900">{washers.length}</p>
        </div>
      </div>

      {/* Check-in / Check-out */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        {washers.map((washer) => {
          const att = todayAttendances.find((a) => a.washerId === washer.id);
          const checkedIn = Boolean(att && att.checkInAt);
          const checkedOut = Boolean(att && att.checkOutAt);
          return (
            <div key={washer.id} className="rounded-xl border border-slate-200 p-4 bg-white">
              <div className="flex items-start justify-between gap-2 mb-3">
                <div className="min-w-0">
                  <p className="font-semibold text-slate-900">{washer.fullName}</p>
                  <p className="text-xs text-slate-500">{washer.specialty}</p>
                </div>
                <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[0.625rem] font-bold ${statusColor(att?.status ?? 'absent')}`}>
                  {statusLabel(att?.status ?? 'absent')}
                </span>
              </div>
              {checkedIn && !checkedOut ? (
                <div className="space-y-2">
                  <p className="text-[0.6875rem] text-slate-600 font-mono">
                    Entrée : {new Date(att!.checkInAt!).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}
                  </p>
                  <button
                    type="button"
                    onClick={() => onCheckOut(washer.id)}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    <LogOut className="h-3.5 w-3.5 mr-1.5" /> Départ
                  </button>
                </div>
              ) : checkedOut ? (
                <div className="space-y-2">
                  <p className="text-[0.6875rem] text-emerald-700 font-mono">
                    Pointé · {att!.hoursWorked} h
                  </p>
                  <button
                    type="button"
                    disabled
                    className="w-full rounded-lg border border-slate-200 bg-slate-100 px-3 py-2 text-xs font-semibold text-slate-400"
                  >
                    Déjà clôturé
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => onCheckIn(washer.id)}
                  className="w-full rounded-lg bg-slate-900 px-3 py-2 text-xs font-semibold text-white hover:bg-slate-800 whitespace-nowrap"
                >
                  <Clock className="h-3.5 w-3.5 mr-1.5" /> Arrivée
                </button>
              )}
              {!checkedIn && (
                <button
                  type="button"
                  onClick={() => handleMarkAbsent(washer.id)}
                  className="mt-2 w-full rounded-lg border border-rose-200 px-3 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-50 whitespace-nowrap"
                >
                  <AlertTriangle className="h-3.5 w-3.5 mr-1.5" /> Marquer absent
                </button>
              )}
            </div>
          );
        })}
      </div>

      {/* Absence form */}
      <div className="rounded-xl border border-slate-200 bg-white p-4">
        <div className="flex items-center justify-between mb-3">
          <h3 className="text-sm font-bold text-slate-900">Marquer une absence</h3>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <input
            type="date"
            required
            value={absenceDate}
            onChange={(e) => setAbsenceDate(e.target.value)}
            className="min-h-[40px] rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs outline-none"
          />
          <input
            type="text"
            value={absenceNote}
            onChange={(e) => setAbsenceNote(e.target.value)}
            placeholder="Note (optionnel)"
            className="min-h-[40px] rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs outline-none"
          />
        </div>
        <div className="mt-3 flex flex-wrap gap-2">
          {washers.map((washer) => {
            const already = todayAttendances.some((a) => a.washerId === washer.id);
            return (
              <button
                key={washer.id}
                type="button"
                disabled={already}
                onClick={() => {
                  onRecordAbsence(washer.id, absenceDate, absenceNote.trim() || undefined);
                  setAbsenceNote('');
                }}
                className={`rounded-lg px-3 py-2 text-xs font-semibold ${
                  already
                    ? 'bg-slate-100 text-slate-400 border-slate-200'
                    : 'bg-rose-700 text-white border-rose-700 hover:bg-rose-800'
                }`}
              >
                {already ? 'Déjà marqué' : washer.fullName}
              </button>
            );
          })}
        </div>
      </div>

      {/* Attendance history */}
      <div className="rounded-xl border border-slate-200 overflow-hidden">
        <div className="bg-slate-50 px-4 py-3 border-b border-slate-200">
          <h3 className="text-sm font-bold text-slate-900">Historique des présences</h3>
        </div>
        <div className="divide-y divide-slate-100">
          {attendances.length === 0 ? (
            <EmptyState title="Aucune présence" message="Aucun pointage enregistré pour cette station." />
          ) : (
            attendances.slice(0, 30).map((a) => {
              const washer = washerById.get(a.washerId);
              if (!washer) return null;
              const checkIn = a.checkInAt ? new Date(a.checkInAt).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }) : '—';
              const checkOut = a.checkOutAt ? new Date(a.checkOutAt).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }) : '—';
              return (
                <div key={a.id} className="flex items-center justify-between gap-3 px-4 py-3">
                  <div className="min-w-0">
                    <p className="font-semibold text-slate-900">{washer.fullName}</p>
                    <p className="text-xs text-slate-500">{a.date}</p>
                  </div>
                  <div className="flex items-center gap-4 text-xs font-mono">
                    <span className="text-slate-600">{checkIn} → {checkOut}</span>
                    <span
                      className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[0.625rem] font-bold ${statusColor(a.status)}`}
                    >
                      {statusLabel(a.status)}
                    </span>
                    {a.hoursWorked && <span className="text-slate-500">{a.hoursWorked} h</span>}
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </section>
  );
}
