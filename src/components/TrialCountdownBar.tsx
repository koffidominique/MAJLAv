import { Clock, ArrowUpRight, AlertTriangle } from 'lucide-react';
import { formatTrialCountdown } from '../utils/format';

interface Props {
  trialEndsAt?: string;
  nowMs: number;
  onUpgrade: () => void;
}

export function TrialCountdownBar({ trialEndsAt, nowMs, onUpgrade }: Props) {
  const countdown = formatTrialCountdown(trialEndsAt, nowMs);
  const urgent = countdown.expired || countdown.days < 1;

  return (
    <div
      className={`border-b px-4 py-2.5 sm:px-6 no-print ${
        urgent ? 'border-amber-200 bg-amber-50/90' : 'border-sky-200/80 bg-sky-50/70'
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div
            className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${
              urgent ? 'bg-amber-100 text-amber-700' : 'bg-sky-100 text-sky-700'
            }`}
          >
            {urgent ? <AlertTriangle className="h-4 w-4" /> : <Clock className="h-4 w-4" />}
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-sm">
              <span className="font-semibold text-slate-900">Essai gratuit 5 jours</span>
              <span className="text-slate-400" aria-hidden="true">·</span>
              <span className={`font-mono text-xs font-semibold tabular-nums ${urgent ? 'text-amber-800' : 'text-sky-800'}`}>
                {countdown.expired ? 'Temps écoulé' : `Reste ${countdown.label}`}
              </span>
            </div>
            <div className="mt-1 h-1.5 w-48 max-w-full overflow-hidden rounded-full bg-white/80">
              <div
                className={`h-full rounded-full transition-transform origin-left duration-500 ${
                  urgent ? 'bg-amber-500' : 'bg-sky-600'
                }`}
                style={{ width: `${countdown.percentRemaining}%` }}
              />
            </div>
          </div>
        </div>
        <button
          type="button"
          onClick={onUpgrade}
          className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 rounded-xl bg-slate-900 px-3.5 py-2 min-h-[40px] text-xs font-semibold text-white transition-colors hover:bg-slate-800 whitespace-nowrap shrink-0"
        >
          Passer à Starter ou Pro
          <ArrowUpRight className="h-3.5 w-3.5" />
        </button>
      </div>
    </div>
  );
}
