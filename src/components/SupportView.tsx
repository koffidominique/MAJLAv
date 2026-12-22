import { useState, type FormEvent } from 'react';
import { Send, Plus, MessageSquare, Trash2 } from 'lucide-react';
import type { SupportPriority, SupportTicket } from '../types';
import { formatDateShort, formatTimeShort } from '../utils/format';
import { supportMessageSchema, supportTicketSchema } from '../lib/validation/schemas';
import { EmptyState } from './QueryState';

interface Props {
  tickets: SupportTicket[];
  onCreateTicket: (subject: string, priority: SupportPriority, body: string) => void;
  onReplyTicket: (ticketId: string, body: string) => void;
  onDeleteTicket: (ticketId: string) => void;
  onDeleteMessage: (ticketId: string, messageId: string) => void;
}

export function SupportView({
  tickets,
  onCreateTicket,
  onReplyTicket,
  onDeleteTicket,
  onDeleteMessage,
}: Props) {
  const [selectedId, setSelectedId] = useState<string>(tickets[0]?.id ?? '');
  const [showNew, setShowNew] = useState(false);
  const [subject, setSubject] = useState('');
  const [priority, setPriority] = useState<SupportPriority>('normal');
  const [body, setBody] = useState('');
  const [reply, setReply] = useState('');
  const [formError, setFormError] = useState('');

  const selected = tickets.find((t) => t.id === selectedId) ?? tickets[0];

  const handleCreate = (e: FormEvent) => {
    e.preventDefault();
    setFormError('');
    const validation = supportTicketSchema.safeParse({ subject, body, priority });
    if (!validation.success) {
      setFormError(validation.error.issues[0]?.message ?? 'Demande invalide.');
      return;
    }
    onCreateTicket(validation.data.subject, validation.data.priority, validation.data.body);
    setSubject('');
    setBody('');
    setShowNew(false);
  };

  const handleReply = (e: FormEvent) => {
    e.preventDefault();
    setFormError('');
    if (!selected) return;
    const validation = supportMessageSchema.safeParse({ body: reply });
    if (!validation.success) {
      setFormError(validation.error.issues[0]?.message ?? 'Réponse invalide.');
      return;
    }
    onReplyTicket(selected.id, validation.data.body);
    setReply('');
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-extrabold tracking-tight text-slate-900">
            Support technique
          </h1>
          <p className="text-sm text-slate-600">
            Échangez directement avec l’administrateur de la plateforme
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowNew((v) => !v)}
          className="inline-flex items-center gap-2 rounded-lg bg-sky-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-sky-800 whitespace-nowrap"
        >
          <Plus className="h-4 w-4" />
          Nouvelle demande
        </button>
      </div>

      <p className="text-xs text-slate-500">Les chats Owner ↔ Super admin sont privés. Aucun code de validation n’y est stocké.</p>
      {formError && <p role="alert" className="rounded-xl bg-rose-50 p-3 text-xs text-rose-700">{formError}</p>}

      {showNew && (
        <form onSubmit={handleCreate} className="bg-white border border-sky-200 rounded-xl p-5 space-y-3 animate-slide-up">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <input
              type="text"
              required
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              placeholder="Sujet de votre demande..."
              className="sm:col-span-2 rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-sky-600"
            />
            <select
              value={priority}
              onChange={(e) => setPriority(e.target.value as SupportPriority)}
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm outline-none"
            >
              <option value="normal">Priorité normale</option>
              <option value="urgent">Priorité urgente</option>
            </select>
          </div>
          <textarea
            required
            rows={3}
            value={body}
            onChange={(e) => setBody(e.target.value)}
            placeholder="Expliquez brièvement votre besoin ou souci technique..."
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-sky-600"
          />
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowNew(false)}
              className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700"
            >
              Annuler
            </button>
            <button
              type="submit"
              className="rounded-lg bg-sky-700 px-4 py-2 text-xs font-semibold text-white hover:bg-sky-800"
            >
              Envoyer la demande
            </button>
          </div>
        </form>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        <div className="lg:col-span-4 surface-elevated rounded-2xl overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-100 text-xs font-semibold text-slate-600">
            Vos conversations ({tickets.length})
          </div>
          <div className="divide-y divide-slate-100">
            {tickets.length === 0 ? (
              <EmptyState title="Aucune demande de support" message="Créez une demande pour échanger avec l’administrateur." />
            ) : (
              tickets.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setSelectedId(t.id)}
                  className={`w-full px-4 py-3.5 text-left transition-colors ${
                    selected?.id === t.id ? 'bg-sky-50' : 'hover:bg-slate-50'
                  }`}
                >
                  <p className="text-sm font-semibold text-slate-900 truncate">{t.subject}</p>
                  {t.subscriptionRequestId && (
                    <p className="mt-1 text-[0.6875rem] font-semibold text-sky-700">Chat cash privé · Owner ↔ Super admin</p>
                  )}
                  <p className="mt-1 text-xs text-slate-500">
                    {t.status === 'resolved'
                      ? 'Résolu'
                      : t.status === 'in_progress'
                        ? 'En cours'
                        : 'Ouvert'}
                    {' · '}
                    {t.priority === 'urgent' ? 'Urgent' : 'Normal'}
                    {' · '}
                    {formatDateShort(t.updatedAt)}
                  </p>
                </button>
              ))
            )}
          </div>
        </div>

        <div className="lg:col-span-8 surface-elevated rounded-2xl flex flex-col min-h-[380px]">
          {selected ? (
            <>
              <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between gap-2">
                <div>
                  <h2 className="font-display text-base font-bold text-slate-900">{selected.subject}</h2>
                  {selected.subscriptionRequestId && (
                    <p className="mt-1 text-[0.6875rem] font-semibold text-sky-700">Chat privé Owner ↔ Super admin · demande cash liée</p>
                  )}
                  <p className="text-xs text-slate-500">
                    {selected.status === 'resolved'
                      ? 'Résolu'
                      : selected.status === 'in_progress'
                        ? 'Pris en charge'
                        : 'En attente de réponse'}
                  </p>
                </div>
                {!selected.subscriptionRequestId && (
                  <button
                    type="button"
                    onClick={() => onDeleteTicket(selected.id)}
                    aria-label="Supprimer la conversation"
                    className="rounded-lg border border-rose-200 p-2 text-rose-600 hover:bg-rose-50"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                )}
              </div>
              <div className="flex-1 p-5 space-y-3 overflow-y-auto">
                {selected.messages.map((m) => {
                  const isAdmin = m.senderRole === 'super_admin';
                  return (
                    <div
                      key={m.id}
                      className={`max-w-[85%] rounded-xl px-4 py-3 text-sm ${
                        isAdmin
                          ? 'bg-slate-900 text-white'
                          : 'ml-auto bg-sky-50 text-slate-900 border border-sky-200'
                      }`}
                    >
                      <div className={`text-[0.6875rem] font-semibold mb-1 ${isAdmin ? 'text-sky-300' : 'text-sky-700'}`}>
                        {m.senderName} · {formatTimeShort(m.createdAt)}
                      </div>
                      <p className="leading-relaxed">{m.body}</p>
                      {!selected.subscriptionRequestId && (
                        <button
                          type="button"
                          onClick={() => onDeleteMessage(selected.id, m.id)}
                          className="mt-2 inline-flex items-center gap-1 text-[0.6875rem] font-semibold text-slate-500 hover:text-rose-600"
                        >
                          <Trash2 className="h-3 w-3" />
                          Supprimer le message
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
              <form onSubmit={handleReply} className="p-4 border-t border-slate-100 flex gap-2">
                <input
                  type="text"
                  value={reply}
                  onChange={(e) => setReply(e.target.value)}
                  placeholder={selected.subscriptionRequestId ? 'Réponse dans le chat privé...' : 'Écrire un message au support...'}
                  className="flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-sky-600"
                />
                <button
                  type="submit"
                  className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 whitespace-nowrap"
                >
                  <Send className="h-3.5 w-3.5" />
                  Envoyer
                </button>
              </form>
            </>
          ) : (
            <div className="flex-1 flex flex-col items-center justify-center p-8 text-center text-slate-500">
              <MessageSquare className="h-8 w-8 text-slate-300 mb-2" />
              <p className="text-sm font-medium">Sélectionnez une conversation ou créez une demande.</p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
