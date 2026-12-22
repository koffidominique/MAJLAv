import {
  ArrowRight,
  BarChart3,
  Building2,
  Check,
  CheckCircle2,
  Clock,
  CreditCard,
  Droplets,
  ReceiptText,
  ShieldCheck,
  Smartphone,
  Users,
} from 'lucide-react';
import { HERO_STATION_IMAGE, PLANS } from '../constants';
import { formatFCFA } from '../utils/format';
import { ThemeToggle } from './ThemeToggle';
import { SeasonalExperience } from '../features/seasonal-experience/components/SeasonalExperience';

const features = [
  {
    icon: ReceiptText,
    title: 'Tickets & plaques CI',
    text: 'Créez un ticket en quelques secondes, suivez son statut et gardez une trace claire de chaque opération.',
    accent: 'bg-sky-100 text-sky-700',
  },
  {
    icon: Building2,
    title: 'Baies & équipe',
    text: 'Organisez les baies, attribuez les laveurs et visualisez l’activité de votre station en temps réel.',
    accent: 'bg-emerald-100 text-emerald-700',
  },
  {
    icon: CreditCard,
    title: 'Caisse en espèces',
    text: 'Enregistrez les encaissements en espèces et gardez vos opérations de caisse lisibles au quotidien.',
    accent: 'bg-amber-100 text-amber-700',
  },
  {
    icon: BarChart3,
    title: 'Rapports utiles',
    text: 'Retrouvez les revenus, les dépenses et les indicateurs dont vous avez besoin pour piloter votre station.',
    accent: 'bg-violet-100 text-violet-700',
  },
  {
    icon: Users,
    title: 'Droits par rôle',
    text: 'Donnez à chaque gérant ou caissier uniquement les permissions nécessaires à ses missions.',
    accent: 'bg-rose-100 text-rose-700',
  },
  {
    icon: ShieldCheck,
    title: 'Journal d’audit',
    text: 'Consultez les actions sensibles avec leur auteur, leur date et, lorsque utile, leur motif.',
    accent: 'bg-slate-200 text-slate-700',
  },
];

function scrollToSection(id: string) {
  if (typeof document === 'undefined') return;
  document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

export function LandingPage() {
  const paidPlans = [PLANS.starter, PLANS.pro];

  return (
    <div className="min-h-screen canvas-futuristic text-slate-900">
      <SeasonalExperience surface="client" />
      <header className="sticky top-0 z-40 surface-glass pt-safe">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-4 py-3 sm:px-6 lg:px-8">
          <a href="#/" className="flex shrink-0 items-center gap-2.5" aria-label="LavePro CI — accueil">
            <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-gradient-to-br from-slate-900 to-sky-700 text-sky-300 shadow-lg">
              <Droplets className="h-5 w-5" />
            </span>
            <span>
              <span className="block font-display text-lg font-extrabold tracking-tight">LavePro CI</span>
              <span className="block text-[0.625rem] font-semibold uppercase tracking-[0.16em] text-slate-500">Station, simplifiée</span>
            </span>
          </a>

          <nav className="hidden items-center gap-7 text-sm font-semibold text-slate-600 md:flex" aria-label="Navigation publique">
            <button type="button" onClick={() => scrollToSection('fonctionnalites')} className="transition-colors hover:text-sky-700">
              Fonctionnalités
            </button>
            <button type="button" onClick={() => scrollToSection('tarifs')} className="transition-colors hover:text-sky-700">
              Tarifs
            </button>
            <a href="#/legal?section=legal" className="transition-colors hover:text-sky-700">
              Mentions légales
            </a>
          </nav>

          <div className="flex items-center gap-2">
            <ThemeToggle variant="icon" />
            <a href="#/login" className="hidden min-h-[40px] items-center rounded-xl px-3 text-xs font-bold text-slate-700 transition-colors hover:bg-white hover:text-sky-700 sm:inline-flex">
              Connexion
            </a>
            <a href="#/register?plan=free_trial" className="btn-primary-elevated inline-flex min-h-[40px] items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-bold text-white">
              Essai gratuit
              <ArrowRight className="h-3.5 w-3.5" />
            </a>
          </div>
        </div>
      </header>

      <main>
        <section className="mx-auto grid max-w-7xl grid-cols-1 items-center gap-10 px-4 py-10 sm:px-6 sm:py-16 lg:grid-cols-12 lg:px-8 lg:py-20">
          <div className="lg:col-span-6">
            <div className="inline-flex items-center gap-2 rounded-full border border-sky-200 bg-sky-50 px-3 py-1.5 text-[0.6875rem] font-bold text-sky-800">
              <span className="h-2 w-2 rounded-full bg-emerald-500" />
              Conçu pour les stations de lavage en Côte d’Ivoire
            </div>
            <h1 className="mt-5 max-w-2xl font-display text-4xl font-extrabold leading-[1.08] tracking-tight text-slate-950 sm:text-5xl lg:text-6xl [text-wrap:balance]">
              Votre station de lavage, pilotée en un coup d’œil.
            </h1>
            <p className="mt-5 max-w-xl text-base leading-relaxed text-slate-600 sm:text-lg">
              Tickets, baies, équipe et caisse réunis dans une application simple, rapide et utilisable depuis votre téléphone.
            </p>
            <div className="mt-7 flex flex-col gap-3 sm:flex-row">
              <a href="#/register?plan=free_trial" className="btn-primary-elevated inline-flex min-h-[50px] items-center justify-center gap-2 rounded-xl px-5 py-3 text-sm font-bold text-white">
                Commencer l’essai de 5 jours
                <ArrowRight className="h-4 w-4" />
              </a>
              <button type="button" onClick={() => scrollToSection('tarifs')} className="btn-soft-elevated inline-flex min-h-[50px] items-center justify-center rounded-xl px-5 py-3 text-sm font-bold text-slate-700">
                Découvrir les tarifs
              </button>
            </div>
            <p className="mt-4 text-xs text-slate-500">Déjà un compte ? <a href="#/login" className="font-bold text-sky-700 hover:underline">Se connecter</a></p>
            <div className="mt-4 flex flex-wrap gap-x-5 gap-y-2 text-xs font-medium text-slate-500">
              <span className="inline-flex items-center gap-1.5"><CheckCircle2 className="h-4 w-4 text-emerald-600" />Essai gratuit de 5 jours</span>
              <span className="inline-flex items-center gap-1.5"><CheckCircle2 className="h-4 w-4 text-emerald-600" />Inscription en ligne</span>
              <span className="inline-flex items-center gap-1.5"><CheckCircle2 className="h-4 w-4 text-emerald-600" />Accès mobile & PWA</span>
            </div>
          </div>

          <div className="relative lg:col-span-6">
            <div className="absolute -inset-4 -z-10 rounded-[2rem] bg-gradient-to-br from-sky-200/60 via-transparent to-amber-100/70 blur-2xl" />
            <div className="overflow-hidden rounded-[2rem] border border-white/70 bg-slate-900 shadow-2xl shadow-slate-900/20">
              <img
                src={HERO_STATION_IMAGE}
                alt="Station de lavage moderne en Côte d’Ivoire"
                className="h-72 w-full object-cover sm:h-96 lg:h-[440px]"
              />
              <div className="grid grid-cols-2 gap-px bg-white/10">
                <div className="bg-slate-900/95 p-4 text-white sm:p-5">
                  <p className="text-[0.6875rem] font-medium text-slate-400">Opérations</p>
                  <p className="mt-1 font-display text-lg font-extrabold">Tickets & statut</p>
                </div>
                <div className="bg-slate-900/95 p-4 text-white sm:p-5">
                  <p className="text-[0.6875rem] font-medium text-slate-400">Pilotage</p>
                  <p className="mt-1 font-display text-lg font-extrabold">Baies & équipe</p>
                </div>
              </div>
            </div>
            <div className="absolute -bottom-5 -left-3 flex items-center gap-3 rounded-2xl border border-white/80 bg-white/95 p-3.5 shadow-xl backdrop-blur sm:-left-6 sm:p-4">
              <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-100 text-emerald-700">
                <Clock className="h-5 w-5" />
              </span>
              <div>
                <p className="text-xs font-bold text-slate-900">Prêt en 5 jours</p>
                <p className="mt-0.5 text-[0.6875rem] text-slate-500">Pour tester votre station</p>
              </div>
            </div>
          </div>
        </section>

        <section className="border-y border-slate-200/80 bg-white/70">
          <div className="mx-auto grid max-w-7xl grid-cols-1 gap-5 px-4 py-6 sm:grid-cols-3 sm:px-6 lg:px-8">
            <div className="flex items-center gap-3"><Smartphone className="h-5 w-5 shrink-0 text-sky-700" /><p className="text-xs font-semibold text-slate-700">Pensé mobile-first</p></div>
            <div className="flex items-center gap-3"><ShieldCheck className="h-5 w-5 shrink-0 text-sky-700" /><p className="text-xs font-semibold text-slate-700">Supabase Auth pour l’identité</p></div>
            <div className="flex items-center gap-3"><CreditCard className="h-5 w-5 shrink-0 text-sky-700" /><p className="text-xs font-semibold text-slate-700">Mode espèces conservé</p></div>
          </div>
        </section>

        <section id="fonctionnalites" className="mx-auto max-w-7xl scroll-mt-24 px-4 py-14 sm:px-6 sm:py-20 lg:px-8">
          <div className="max-w-2xl">
            <p className="text-xs font-bold uppercase tracking-[0.18em] text-sky-700">Une vision claire de l’exploitation</p>
            <h2 className="mt-3 font-display text-3xl font-extrabold tracking-tight text-slate-950 sm:text-4xl">Moins de paperasse. Plus de contrôle.</h2>
            <p className="mt-4 text-sm leading-relaxed text-slate-600 sm:text-base">
              LavePro CI rassemble les opérations essentielles pour que vous et votre équipe sachiez ce qui se passe, sans multiplier les outils.
            </p>
          </div>
          <div className="mt-9 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {features.map((feature) => {
              const Icon = feature.icon;
              return (
                <article key={feature.title} className="surface-elevated rounded-3xl p-6">
                  <span className={`flex h-11 w-11 items-center justify-center rounded-2xl ${feature.accent}`}>
                    <Icon className="h-5 w-5" />
                  </span>
                  <h3 className="mt-5 font-display text-lg font-extrabold text-slate-900">{feature.title}</h3>
                  <p className="mt-2 text-sm leading-relaxed text-slate-600">{feature.text}</p>
                </article>
              );
            })}
          </div>
        </section>

        <section id="tarifs" className="scroll-mt-24 border-y border-slate-200 bg-slate-950 py-14 text-white sm:py-20">
          <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
            <div className="flex flex-col justify-between gap-5 md:flex-row md:items-end">
              <div className="max-w-2xl">
                <p className="text-xs font-bold uppercase tracking-[0.18em] text-sky-300">Des offres lisibles</p>
                <h2 className="mt-3 font-display text-3xl font-extrabold tracking-tight sm:text-4xl">Choisissez le plan qui grandit avec vous.</h2>
                <p className="mt-4 text-sm leading-relaxed text-slate-300">
                  Testez pendant 5 jours, puis choisissez Starter ou Professionnel lors de votre inscription.
                </p>
              </div>
              <a href="#/register?plan=free_trial" className="inline-flex min-h-[46px] items-center justify-center gap-2 self-start rounded-xl bg-white px-4 py-2.5 text-xs font-bold text-slate-900 transition-colors hover:bg-sky-50 md:self-auto">
                Starter mon essai <ArrowRight className="h-4 w-4" />
              </a>
            </div>

            <div className="mt-10 grid grid-cols-1 gap-6 lg:grid-cols-2">
              {paidPlans.map((plan) => {
                const isPro = plan.id === 'pro';
                return (
                  <article key={plan.id} className={`relative flex flex-col rounded-3xl border p-6 sm:p-8 ${isPro ? 'border-sky-400/60 bg-gradient-to-br from-slate-900 to-slate-800 shadow-2xl shadow-sky-950/30' : 'border-white/15 bg-white/10'}`}>
                    {isPro && <span className="absolute right-6 top-6 rounded-full bg-amber-300 px-3 py-1 text-[0.625rem] font-extrabold uppercase tracking-wide text-slate-900">Recommandé</span>}
                    <p className="text-xs font-bold uppercase tracking-[0.16em] text-sky-300">{isPro ? 'Pour les réseaux de stations' : 'Pour une station indépendante'}</p>
                    <h3 className="mt-3 font-display text-2xl font-extrabold">{plan.name}</h3>
                    <p className="mt-2 min-h-10 text-sm leading-relaxed text-slate-300">{plan.tagline}</p>
                    <div className="mt-6 border-b border-white/15 pb-6">
                      <span className="font-display text-4xl font-extrabold tabular-nums">{formatFCFA(plan.priceMonthly)}</span>
                      <span className="ml-2 text-sm text-slate-400">/ mois</span>
                    </div>
                    <ul className="mt-6 flex-1 space-y-3">
                      {plan.features.map((feature) => (
                        <li key={feature} className="flex items-start gap-2.5 text-sm text-slate-200">
                          <Check className="mt-0.5 h-4 w-4 shrink-0 text-emerald-300" />
                          <span>{feature}</span>
                        </li>
                      ))}
                    </ul>
                    <a href={`#/register?plan=${plan.id}`} className={`mt-8 inline-flex min-h-[48px] items-center justify-center gap-2 rounded-xl px-4 py-3 text-sm font-bold transition-colors ${isPro ? 'bg-white text-slate-900 hover:bg-sky-50' : 'btn-primary-elevated text-white'}`}>
                      Choisir {plan.name}
                      <ArrowRight className="h-4 w-4" />
                    </a>
                  </article>
                );
              })}
            </div>
            <p className="mt-6 text-center text-xs text-slate-400">Tarifs mensuels en FCFA · L’essai gratuit dure 5 jours.</p>
          </div>
        </section>

        <section className="mx-auto max-w-7xl px-4 py-14 sm:px-6 sm:py-20 lg:px-8">
          <div className="surface-obsidian relative overflow-hidden rounded-[2rem] p-7 text-white sm:p-10 lg:p-12">
            <div className="absolute -right-16 -top-16 h-56 w-56 rounded-full bg-sky-500/20 blur-3xl" />
            <div className="relative grid gap-8 lg:grid-cols-10 lg:items-center">
              <div className="lg:col-span-7">
                <p className="text-xs font-bold uppercase tracking-[0.18em] text-sky-300">Prêt à simplifier votre station ?</p>
                <h2 className="mt-3 font-display text-3xl font-extrabold tracking-tight sm:text-4xl">Créez votre compte et configurez votre première station.</h2>
                <p className="mt-4 max-w-xl text-sm leading-relaxed text-slate-300">L’assistant vous guide pas à pas. Vous pourrez ensuite inviter votre équipe et adapter les permissions.</p>
              </div>
              <div className="flex flex-col gap-3 lg:col-span-3">
                <a href="#/register?plan=free_trial" className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-xl bg-white px-4 py-3 text-sm font-bold text-slate-900 hover:bg-sky-50">Créer mon compte <ArrowRight className="h-4 w-4" /></a>
                <a href="#/login" className="inline-flex min-h-[48px] items-center justify-center rounded-xl border border-white/20 px-4 py-3 text-sm font-bold text-white hover:bg-white/10">J’ai déjà un compte</a>
              </div>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-slate-200 bg-white/80">
        <div className="mx-auto flex max-w-7xl flex-col gap-5 px-4 py-7 sm:px-6 md:flex-row md:items-center md:justify-between lg:px-8">
          <div className="flex items-center gap-2 text-sm font-extrabold text-slate-900"><Droplets className="h-4 w-4 text-sky-700" />LavePro CI</div>
          <nav className="flex flex-wrap gap-x-5 gap-y-2 text-xs font-semibold text-slate-500" aria-label="Liens légaux">
            <a href="#/legal?section=cgu" className="hover:text-sky-700">Conditions d’utilisation</a>
            <a href="#/legal?section=privacy" className="hover:text-sky-700">Confidentialité</a>
            <a href="#/legal?section=legal" className="hover:text-sky-700">Mentions légales</a>
          </nav>
          <p className="text-[0.6875rem] text-slate-400">Gestion de station · Côte d’Ivoire</p>
        </div>
      </footer>
    </div>
  );
}
