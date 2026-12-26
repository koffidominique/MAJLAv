import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, BookOpen, CheckCircle2, X } from 'lucide-react';
import { getPracticalGuide, type GuideId } from './practicalGuideContent';

interface PracticalGuideButtonProps {
  guideId: GuideId;
  className?: string;
  label?: string;
  compact?: boolean;
}

export function PracticalGuideButton({
  guideId,
  className,
  label = 'Guide',
  compact = false,
}: PracticalGuideButtonProps) {
  const guide = getPracticalGuide(guideId);
  const [open, setOpen] = useState(false);
  const [stepIndex, setStepIndex] = useState(0);
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const currentStep = guide.steps[stepIndex] ?? guide.steps[0];
  if (!currentStep) return null;
  const isLastStep = stepIndex === guide.steps.length - 1;
  const progress = ((stepIndex + 1) / guide.steps.length) * 100;

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  const close = () => {
    setOpen(false);
    setStepIndex(0);
  };

  const next = () => {
    if (isLastStep) {
      close();
      return;
    }
    setStepIndex((current) => Math.min(guide.steps.length - 1, current + 1));
  };

  const previous = () => {
    setStepIndex((current) => Math.max(0, current - 1));
  };

  return (
    <>
      <button
        type="button"
        onClick={() => {
          setStepIndex(0);
          setOpen(true);
        }}
        aria-haspopup="dialog"
        aria-label={`Ouvrir le guide : ${guide.title}`}
        title={`Guide : ${guide.title}`}
        className={className ?? 'inline-flex min-h-10 items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 text-xs font-bold text-slate-700 transition hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-600'}
      >
        <BookOpen className="h-4 w-4 shrink-0" />
        <span className={compact ? 'sr-only' : undefined}>{label}</span>
      </button>

      <dialog
        ref={dialogRef}
        aria-modal="true"
        aria-labelledby="practical-guide-title"
        aria-describedby="practical-guide-description"
        onCancel={(event) => {
          event.preventDefault();
          close();
        }}
        onClose={() => {
          if (open) setOpen(false);
        }}
        onClick={(event) => {
          if (event.target === event.currentTarget) close();
        }}
        className="fixed inset-0 m-auto w-[calc(100%-1.5rem)] max-w-xl rounded-3xl border border-slate-200 bg-white p-0 text-slate-900 shadow-2xl backdrop:bg-slate-950/60 backdrop:backdrop-blur-sm"
      >
        <div className="overflow-hidden rounded-3xl">
          <div className="flex items-start justify-between gap-4 border-b border-slate-100 px-5 py-4 sm:px-7">
            <div className="flex min-w-0 items-start gap-3">
              <span className="mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-sky-50 text-sky-700">
                <BookOpen className="h-5 w-5" />
              </span>
              <div className="min-w-0">
                <p className="text-[0.65rem] font-extrabold uppercase tracking-[0.14em] text-sky-700">
                  Guide pratique
                </p>
                <h2 id="practical-guide-title" className="mt-1 font-display text-lg font-extrabold tracking-tight text-slate-950">
                  {guide.title}
                </h2>
                <p id="practical-guide-description" className="mt-1 text-xs leading-5 text-slate-500">
                  {guide.introduction}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={close}
              aria-label="Fermer le guide"
              className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-slate-400 transition hover:bg-slate-100 hover:text-slate-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-600"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="h-1.5 bg-slate-100" aria-hidden="true">
            <div
              className="h-full rounded-r-full bg-sky-600 transition-[width] duration-300"
              style={{ width: `${progress}%` }}
            />
          </div>

          <section key={`${guideId}-${stepIndex}`} aria-live="polite" className="min-h-56 px-5 py-7 sm:px-7">
            <div className="flex items-center justify-between gap-3">
              <span className="text-[0.7rem] font-bold uppercase tracking-[0.12em] text-slate-500">
                Étape {stepIndex + 1} sur {guide.steps.length}
              </span>
              <span className="rounded-full bg-slate-100 px-2.5 py-1 text-[0.65rem] font-bold text-slate-600">
                {Math.round(progress)} %
              </span>
            </div>
            <h3 className="mt-4 font-display text-xl font-extrabold tracking-tight text-slate-950">
              {currentStep.title}
            </h3>
            <p className="mt-3 text-sm leading-7 text-slate-600">
              {currentStep.description}
            </p>
            {currentStep.tip && (
              <div className="mt-5 rounded-2xl border border-sky-100 bg-sky-50/80 p-3.5">
                <p className="text-[0.65rem] font-extrabold uppercase tracking-[0.12em] text-sky-800">Conseil pratique</p>
                <p className="mt-1 text-xs leading-5 text-sky-950">{currentStep.tip}</p>
              </div>
            )}
          </section>

          <div className="flex items-center justify-between gap-3 border-t border-slate-100 bg-slate-50/70 px-5 py-4 sm:px-7">
            <button
              type="button"
              onClick={previous}
              disabled={stepIndex === 0}
              className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-slate-300 bg-white px-4 text-xs font-bold text-slate-700 transition hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-40"
            >
              <ArrowLeft className="h-4 w-4" />
              Précédent
            </button>
            <button
              type="button"
              onClick={next}
              className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-slate-950 px-5 text-xs font-bold text-white transition hover:bg-slate-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-600 focus-visible:ring-offset-2"
            >
              {isLastStep ? (
                <>
                  <CheckCircle2 className="h-4 w-4" />
                  Terminer
                </>
              ) : (
                <>
                  Suivant
                  <ArrowRight className="h-4 w-4" />
                </>
              )}
            </button>
          </div>
        </div>
      </dialog>
    </>
  );
}
