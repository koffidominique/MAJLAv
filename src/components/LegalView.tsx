import { useEffect, useState } from 'react';
import { AlertTriangle, ArrowLeft, Droplets, FileText, Scale, ShieldCheck } from 'lucide-react';
import type { LegalSection } from '../lib/publicRoutes';

interface Props {
  initialSection?: LegalSection;
  onBack?: () => void;
}

const SECTIONS: { id: LegalSection; label: string; description: string }[] = [
  { id: 'cgu', label: 'Conditions d’utilisation', description: 'CGU de LavePro CI' },
  { id: 'privacy', label: 'Confidentialité', description: 'Données et vie privée' },
  { id: 'legal', label: 'Mentions légales', description: 'Éditeur et hébergement' },
];

function LegalParagraph({ children }: { children: React.ReactNode }) {
  return <p className="text-sm leading-7 text-slate-600">{children}</p>;
}

function LegalList({ items }: { items: string[] }) {
  return (
    <ul className="mt-3 space-y-2">
      {items.map((item) => (
        <li key={item} className="flex items-start gap-2.5 text-sm leading-6 text-slate-600">
          <span className="mt-2.5 h-1.5 w-1.5 shrink-0 rounded-full bg-sky-500" />
          <span>{item}</span>
        </li>
      ))}
    </ul>
  );
}

function LegalBlock({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="border-b border-slate-100 pb-6 last:border-0 last:pb-0">
      <h3 className="font-display text-base font-extrabold text-slate-900">{title}</h3>
      <div className="mt-3 space-y-3">{children}</div>
    </section>
  );
}

export function LegalView({ initialSection = 'legal', onBack }: Props) {
  const [activeSection, setActiveSection] = useState<LegalSection>(initialSection);

  useEffect(() => setActiveSection(initialSection), [initialSection]);

  const navigate = (section: LegalSection) => {
    setActiveSection(section);
    if (typeof window !== 'undefined') window.location.hash = `#/legal?section=${section}`;
  };

  const goBack = () => {
    if (onBack) onBack();
    else if (typeof window !== 'undefined') window.location.hash = '#/';
  };

  return (
    <div className="min-h-screen canvas-futuristic text-slate-900">
      <header className="sticky top-0 z-30 surface-glass pt-safe">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-3 sm:px-6">
          <a href="#/" className="flex items-center gap-2.5" aria-label="Retour à la vitrine LavePro CI">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-slate-900 text-sky-300"><Droplets className="h-4 w-4" /></span>
            <span className="font-display text-lg font-extrabold">LavePro CI</span>
          </a>
          <button type="button" onClick={goBack} className="inline-flex min-h-[40px] items-center gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-bold text-slate-600 hover:border-sky-300 hover:text-sky-700">
            <ArrowLeft className="h-4 w-4" />
            Retour
          </button>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6 sm:py-12">
        <div className="max-w-3xl">
          <div className="inline-flex items-center gap-2 rounded-full bg-sky-100 px-3 py-1.5 text-[0.6875rem] font-bold text-sky-800"><FileText className="h-3.5 w-3.5" />Informations légales</div>
          <h1 className="mt-4 font-display text-3xl font-extrabold tracking-tight text-slate-950 sm:text-4xl">Conditions, confidentialité & mentions légales</h1>
          <p className="mt-3 text-sm leading-relaxed text-slate-600"> Consultez les documents associés à l’utilisation de LavePro CI. Les liens ci-dessous sont accessibles sans connexion.</p>
        </div>

        <div className="mt-6 flex items-start gap-3 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-amber-900">
          <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" />
          <div>
            <p className="text-sm font-bold">Version de travail à faire valider avant publication</p>
            <p className="mt-1 text-xs leading-relaxed">Les informations d’éditeur, d’hébergement et de contact sont marquées <strong>À COMPLÉTER</strong>. Elles ne doivent pas être publiées tant que ces champs ne sont pas renseignés.</p>
          </div>
        </div>

        <div className="mt-8 grid grid-cols-1 items-start gap-6 lg:grid-cols-12">
          <aside className="surface-elevated rounded-3xl p-3 lg:col-span-4 lg:sticky lg:top-24">
            <nav className="space-y-1" aria-label="Documents légaux">
              {SECTIONS.map((section) => {
                const Icon = section.id === 'cgu' ? Scale : section.id === 'privacy' ? ShieldCheck : FileText;
                const active = activeSection === section.id;
                return (
                  <a
                    key={section.id}
                    href={`#/legal?section=${section.id}`}
                    onClick={(event) => { event.preventDefault(); navigate(section.id); }}
                    aria-current={active ? 'page' : undefined}
                    className={`flex items-start gap-3 rounded-2xl p-3.5 transition-colors ${active ? 'bg-slate-900 text-white shadow-md' : 'text-slate-600 hover:bg-slate-100'}`}
                  >
                    <Icon className={`mt-0.5 h-4 w-4 shrink-0 ${active ? 'text-sky-300' : 'text-slate-400'}`} />
                    <span>
                      <span className="block text-sm font-bold">{section.label}</span>
                      <span className={`mt-0.5 block text-[0.6875rem] ${active ? 'text-slate-300' : 'text-slate-400'}`}>{section.description}</span>
                    </span>
                  </a>
                );
              })}
            </nav>
            <div className="mt-3 border-t border-slate-100 px-3 pb-1 pt-4 text-[0.6875rem] leading-relaxed text-slate-400">Version de travail · 19 décembre 2026</div>
          </aside>

          <article className="surface-elevated rounded-3xl p-5 sm:p-8 lg:col-span-8">
            {activeSection === 'cgu' && (
              <div className="space-y-6">
                <div>
                  <p className="text-xs font-bold uppercase tracking-[0.16em] text-sky-700">Document 01</p>
                  <h2 className="mt-2 font-display text-2xl font-extrabold text-slate-950">Conditions générales d’utilisation</h2>
                  <p className="mt-2 text-sm text-slate-500">Conditions d’accès et d’utilisation du service LavePro CI.</p>
                </div>
                <LegalBlock title="1. Objet et acceptation">
                  <LegalParagraph>Les présentes conditions encadrent l’accès et l’utilisation de LavePro CI, application de gestion de stations de lavage. L’utilisation du service suppose l’acceptation des conditions applicables au moment de la création du compte.</LegalParagraph>
                </LegalBlock>
                <LegalBlock title="2. Compte et station">
                  <LegalParagraph>Le propriétaire crée son compte, renseigne les informations de sa station et configure les permissions de son équipe. Il est responsable de l’exactitude des informations transmises et de la protection de ses identifiants.</LegalParagraph>
                  <LegalList items={['Conserver la confidentialité du mot de passe et des liens d’invitation.', 'Vérifier les droits accordés aux gérants et caissiers.', 'Signaler tout accès ou activité anormal au contact du service à compléter.']} />
                </LegalBlock>
                <LegalBlock title="3. Essai et offres">
                  <LegalParagraph>La vitrine présente un essai gratuit de 5 jours ainsi que les offres Starter et Professionnel avec leurs tarifs mensuels en FCFA. Les modalités de facturation, de renouvellement et de résiliation doivent être confirmées avant la publication définitive.</LegalParagraph>
                </LegalBlock>
                <LegalBlock title="4. Utilisation du service">
                  <LegalParagraph>L’utilisateur s’engage à utiliser l’application de manière licite, à ne pas tenter d’accéder sans autorisation aux données d’une autre station et à ne pas perturber le fonctionnement du service.</LegalParagraph>
                </LegalBlock>
                <LegalBlock title="5. Disponibilité et support">
                  <LegalParagraph>Des interruptions peuvent survenir pour maintenance ou incident technique. Les modalités de support et les coordonnées du service seront précisées dans les mentions légales avant publication.</LegalParagraph>
                </LegalBlock>
              </div>
            )}

            {activeSection === 'privacy' && (
              <div className="space-y-6">
                <div>
                  <p className="text-xs font-bold uppercase tracking-[0.16em] text-sky-700">Document 02</p>
                  <h2 className="mt-2 font-display text-2xl font-extrabold text-slate-950">Politique de confidentialité</h2>
                  <p className="mt-2 text-sm text-slate-500">Les données nécessaires au fonctionnement du service et à la sécurité des comptes.</p>
                </div>
                <LegalBlock title="1. Données collectées">
                  <LegalList items={['Identité, adresse e-mail, téléphone et ville du propriétaire.', 'Informations de la station et de son équipe.', 'Tickets, plaques, formules, montants et opérations de caisse enregistrés.', 'Dates, auteurs et motifs des entrées du journal d’audit.']} />
                </LegalBlock>
                <LegalBlock title="2. Finalités">
                  <LegalParagraph>Ces données servent à fournir le service, identifier les utilisateurs, suivre l’activité des stations, assurer le support et conserver une trace des actions sensibles. Le mode de paiement actuellement proposé est l’encaissement en espèces.</LegalParagraph>
                </LegalBlock>
                <LegalBlock title="3. Stockage et accès">
                  <LegalParagraph>L’accès aux comptes est protégé par un service de connexion sécurisé. L’application utilise également le stockage local du navigateur et IndexedDB pour conserver une copie de travail et permettre l’accès hors ligne. L’écran du journal global est réservé au propriétaire des stations concernées et au webmaster.</LegalParagraph>
                  <LegalParagraph>Les prestataires techniques, leur localisation et les mesures de sous-traitance doivent être documentés dans la version finale de cette politique.</LegalParagraph>
                </LegalBlock>
                <LegalBlock title="4. Conservation et sécurité">
                  <LegalParagraph>Les données sont conservées pendant la durée nécessaire aux finalités du service et aux obligations applicables. Les durées de conservation, les mesures de sécurité et les procédures de sauvegarde seront à confirmer avant publication.</LegalParagraph>
                </LegalBlock>
                <LegalBlock title="5. Droits des utilisateurs">
                  <LegalParagraph>Vous pouvez demander l’accès, la correction ou la suppression de vos données, dans les limites légales et techniques du service. Les coordonnées du responsable de traitement sont à compléter ; aucune adresse de contact n’est inventée dans cette version.</LegalParagraph>
                </LegalBlock>
                <LegalBlock title="6. Application PWA et stores">
                  <LegalParagraph>Cette politique peut servir de base à la publication de la PWA et des fiches stores. Les mentions de l’éditeur, les coordonnées du responsable de traitement et les informations propres à chaque store restent à compléter avant soumission.</LegalParagraph>
                </LegalBlock>
              </div>
            )}

            {activeSection === 'legal' && (
              <div className="space-y-6">
                <div>
                  <p className="text-xs font-bold uppercase tracking-[0.16em] text-sky-700">Document 03</p>
                  <h2 className="mt-2 font-display text-2xl font-extrabold text-slate-950">Mentions légales</h2>
                  <p className="mt-2 text-sm text-slate-500">Informations à renseigner par l’éditeur avant la mise en ligne définitive.</p>
                </div>
                <LegalBlock title="1. Éditeur du service">
                  <div className="grid gap-3 sm:grid-cols-2">
                    {[
                      ['Raison sociale', 'À COMPLÉTER'],
                      ['Forme juridique', 'À COMPLÉTER'],
                      ['Adresse du siège', 'À COMPLÉTER'],
                      ['Ville / pays', 'À COMPLÉTER'],
                      ['E-mail de contact', 'À COMPLÉTER'],
                      ['Téléphone', 'À COMPLÉTER'],
                      ['Immatriculation', 'À COMPLÉTER, si applicable'],
                      ['Directeur de la publication', 'À COMPLÉTER'],
                    ].map(([label, value]) => (
                      <div key={label} className="rounded-xl border border-amber-200 bg-amber-50/60 p-3">
                        <p className="text-[0.6875rem] font-semibold text-amber-800">{label}</p>
                        <p className="mt-1 text-xs font-bold text-amber-950">{value}</p>
                      </div>
                    ))}
                  </div>
                </LegalBlock>
                <LegalBlock title="2. Hébergement">
                  <LegalParagraph>Nom du prestataire, adresse, pays et coordonnées : <strong className="text-amber-800">À COMPLÉTER</strong>.</LegalParagraph>
                  <LegalParagraph>Les informations techniques du service d’accès ne remplacent pas les mentions légales de l’hébergeur du site.</LegalParagraph>
                </LegalBlock>
                <LegalBlock title="3. Propriété intellectuelle">
                  <LegalParagraph>La marque LavePro CI, l’interface et les contenus propres au service sont protégés. Toute reproduction ou utilisation sans autorisation devra être examinée par l’éditeur.</LegalParagraph>
                </LegalBlock>
                <LegalBlock title="4. Droit applicable et contact">
                  <LegalParagraph>Juridiction compétente, langue du contrat et coordonnées du support : <strong className="text-amber-800">À COMPLÉTER</strong>.</LegalParagraph>
                </LegalBlock>
              </div>
            )}
          </article>
        </div>
      </main>

      <footer className="border-t border-slate-200 bg-white/80">
        <div className="mx-auto flex max-w-6xl flex-col gap-3 px-4 py-6 text-xs text-slate-500 sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <span>LavePro CI · Documents légaux</span>
          <div className="flex flex-wrap gap-4"><a href="#/" className="font-semibold hover:text-sky-700">Vitrine</a><a href="#/login" className="font-semibold hover:text-sky-700">Connexion</a><a href="#/register" className="font-semibold hover:text-sky-700">Inscription</a></div>
        </div>
      </footer>
    </div>
  );
}
