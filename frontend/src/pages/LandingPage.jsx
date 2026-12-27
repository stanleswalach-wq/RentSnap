import { useState } from "react";
import { Link } from "react-router-dom";
import { Check, Minus, Plus } from "lucide-react";
import { useAuth } from "@/context/AuthContext";

const CONTACT = "kontakt@lokumpdf.pl";
const FOCUS = "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4";

// Kolejne momenty najmu i to, co aplikacja robi w każdym z nich
const MOMENTS = [
  {
    when: "Przed podpisaniem",
    title: "Umowa bez przepisywania danych",
    desc: "Wpisujesz lokal i najemcę raz, a dane podstawiają się do kolejnych dokumentów. Umowę zwykłą lub okazjonalną pobierasz jako PDF.",
    items: ["Umowa najmu", "Potwierdzenie kaucji", "Pakiet dla notariusza"],
    testid: "feature-lease",
  },
  {
    when: "W dniu wydania kluczy",
    title: "Protokół, do którego można wrócić",
    desc: "Stan mieszkania, liczniki i zdjęcia trafiają do jednego dokumentu, który obie strony podpisują na ekranie telefonu.",
    items: ["Protokół ze zdjęciami", "Stany liczników"],
    testid: "feature-protocol",
  },
  {
    when: "Co miesiąc",
    title: "Wiesz, kto zapłacił",
    desc: "Włączasz śledzenie czynszu, a dzień po terminie dostajesz pytanie na e-mail i odpowiadasz jednym kliknięciem. Zaległości widzisz na jednej liście. Najemca przez swój link zgłasza przelew i stany liczników, a Ty potwierdzasz je jednym kliknięciem. Rozliczenie mediów wypełnia się z dwóch ostatnich odczytów.",
    items: ["Czynsze i zaległości", "Zgłoszenia od najemcy", "Historia liczników", "Rozliczenie mediów", "Wezwanie do zapłaty"],
    testid: "feature-rent",
  },
  {
    when: "Raz w roku",
    title: "Podatek policzony z Twoich wpłat",
    desc: "Aplikacja sumuje otrzymany czynsz, szacuje ryczałt i przygotowuje raport roczny lokalu w PDF. Ustawisz też przypomnienie mailowe o PIT-28 albo o końcu umowy.",
    items: ["Szacunek ryczałtu", "Raport roczny w PDF", "Przypomnienia mailowe", "Aneks do umowy"],
    testid: "feature-tax",
  },
  {
    when: "Przy wyprowadzce",
    title: "Kaucja rozliczona co do złotówki",
    desc: "Wpisujesz potrącenia, aplikacja uwzględnia waloryzację, a Ty dajesz najemcy czytelne rozliczenie w PDF. Możesz też ustawić przypomnienie o terminie zwrotu.",
    items: ["Rozliczenie kaucji", "Protokół zdawczy"],
    testid: "feature-deposit",
  },
];

const START_ITEMS = [
  "1 lokal",
  "Umowy najmu PDF bez limitu",
  "Protokoły ze zdjęciami",
  "Kaucja i rozliczenia mediów",
  "2 aktywne przypomnienia mailowe",
  "Link dla najemcy: wpłaty, liczniki i usterki",
];

const PRO_ITEMS = [
  "Wszystko z planu Start i do 5 lokali",
  "Czynsze i zaległości z pytaniem mailowym",
  "Szacunek podatku od najmu",
  "Roczny raport lokalu w PDF",
  "Pisma i pakiet dla notariusza",
  "Do 100 przypomnień mailowych",
  "Pierwszeństwo w odpowiedziach na maile",
];

const FAQ = [
  {
    q: "Czy teraz muszę za coś zapłacić?",
    a: "Nie. Aplikacja działa w bezpłatnej wersji testowej i nie prosimy o dane karty. O wprowadzeniu opłat poinformujemy z wyprzedzeniem, a bez Twojej wyraźnej zgody niczego nie pobierzemy.",
  },
  {
    q: "Czy dokumenty zastępują prawnika?",
    a: "Nie. To ogólne wzory, a nie porada prawna. Przed podpisaniem sprawdź, czy treść pasuje do Twojej sytuacji. Jeśli masz wątpliwości, skonsultuj ją z prawnikiem.",
  },
  {
    q: "Czy najemca musi zakładać konto?",
    a: "Nie. Wysyłasz mu prywatny link, np. SMS-em. Przez niego zgłasza wpłatę, stany liczników albo usterkę, a Ty potwierdzasz to w teczce lokalu. Link możesz w każdej chwili wyłączyć.",
  },
  {
    q: "Czy muszę coś instalować?",
    a: "Nie. LOKUM.PDF działa w przeglądarce na telefonie i komputerze. Zakładasz konto, potwierdzasz e-mail i możesz tworzyć dokumenty.",
  },
  {
    q: "Czy mogę pobrać albo usunąć swoje dane?",
    a: "Tak. W zakładce „Konto i dane” pobierzesz kopię danych i usuniesz konto, kiedy zechcesz.",
  },
];

function RentDemo() {
  const [answer, setAnswer] = useState(null);

  return (
    <div className="bg-white text-ink rounded-lg p-6 sm:p-8 shadow-[0_24px_60px_-24px_rgba(18,17,16,0.55)]" data-testid="rent-demo">
      <p className="text-sm text-ink/70 pb-4 mb-5 border-b border-ink/10">Przykładowa wiadomość z LOKUM.PDF</p>
      <h2 className="font-display text-2xl sm:text-3xl">Czy czynsz wpłynął?</h2>
      <dl className="mt-5 space-y-2 text-[15px]">
        <div className="flex justify-between gap-4"><dt className="text-ink/70">Lokal</dt><dd className="font-semibold text-right">ul. Lipowa 4/12, Poznań</dd></div>
        <div className="flex justify-between gap-4"><dt className="text-ink/70">Najemca</dt><dd className="font-semibold text-right">Anna Kowalska</dd></div>
        <div className="flex justify-between gap-4"><dt className="text-ink/70">Termin</dt><dd className="font-semibold text-right">10 stycznia</dd></div>
        <div className="flex justify-between gap-4"><dt className="text-ink/70">Kwota</dt><dd className="font-semibold text-right">2400 zł</dd></div>
      </dl>
      <div className="mt-6 min-h-[132px]" aria-live="polite">
        {answer === null ? (
          <>
            <div className="grid grid-cols-2 gap-3">
              <button type="button" onClick={() => setAnswer("paid")} data-testid="demo-paid" className={`bg-green-700 text-white font-semibold py-3.5 rounded hover:bg-green-800 transition-colors focus-visible:outline-ink ${FOCUS}`}>Tak, wpłynął</button>
              <button type="button" onClick={() => setAnswer("unpaid")} data-testid="demo-unpaid" className={`bg-red-700 text-white font-semibold py-3.5 rounded hover:bg-red-800 transition-colors focus-visible:outline-ink ${FOCUS}`}>Nie wpłynął</button>
            </div>
            <p className="mt-4 text-sm text-ink/70">Kliknij i zobacz, co dzieje się dalej.</p>
          </>
        ) : (
          <div data-testid="demo-result">
            <p className={`font-semibold text-lg ${answer === "paid" ? "text-green-800" : "text-red-800"}`}>
              {answer === "paid" ? "Styczeń opłacony" : "Styczeń na liście zaległości"}
            </p>
            <p className="mt-1.5 text-[15px] text-ink/80 leading-relaxed">
              {answer === "paid"
                ? "Wpłata jest zapisana, a kwota trafia do rocznego podsumowania podatku."
                : "W panelu widzisz, kto i ile zalega, i możesz od razu przygotować wezwanie do zapłaty."}
            </p>
            <button type="button" onClick={() => setAnswer(null)} data-testid="demo-reset" className={`mt-3 text-sm font-semibold underline underline-offset-4 hover:text-accent focus-visible:outline-ink ${FOCUS}`}>Wróć do pytania</button>
          </div>
        )}
      </div>
    </div>
  );
}

function PlanItems({ items, dark }) {
  return (
    <ul className={`mt-7 pt-7 border-t space-y-3.5 text-[15px] ${dark ? "border-ground/20" : "border-ink/15"}`}>
      {items.map((item) => (
        <li key={item} className="flex gap-3">
          <Check size={18} strokeWidth={2.5} aria-hidden="true" className={`shrink-0 mt-0.5 ${dark ? "text-ground" : "text-accent"}`} />
          <span>{item}</span>
        </li>
      ))}
    </ul>
  );
}

export default function LandingPage() {
  const { user } = useAuth();
  const appLink = user ? "/panel" : "/logowanie";
  const ctaLabel = user ? "Otwórz panel" : "Załóż darmowe konto";

  return (
    <div className="bg-ground text-ink antialiased" data-testid="landing-page">
      <header className="bg-ground border-b border-ink/10 sticky top-0 z-40">
        <div className="max-w-6xl mx-auto px-5 sm:px-6 h-[72px] flex items-center justify-between gap-4">
          <Link to="/" className={`flex items-center gap-2.5 focus-visible:outline-accent ${FOCUS}`} data-testid="brand-logo">
            <svg className="w-7 h-7 text-ink" viewBox="0 0 28 28" fill="none" aria-hidden="true">
              <rect x="2" y="2" width="24" height="24" rx="3" stroke="currentColor" strokeWidth="2.5" />
              <path d="M7 9h14M7 14h9M7 19h14" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" />
            </svg>
            <span className="font-display text-xl sm:text-2xl">LOKUM.PDF</span>
          </Link>
          <nav className="flex items-center gap-7 text-[15px] font-semibold" aria-label="Główna">
            <a href="#funkcje" className={`hidden md:inline-block hover:text-accent transition-colors focus-visible:outline-accent ${FOCUS}`}>Jak to działa</a>
            <a href="#cennik" className={`hidden md:inline-block hover:text-accent transition-colors focus-visible:outline-accent ${FOCUS}`}>Cennik</a>
            <a href="#pytania" className={`hidden md:inline-block hover:text-accent transition-colors focus-visible:outline-accent ${FOCUS}`}>Pytania</a>
            <Link to={user ? "/panel" : "/logowanie?tryb=logowanie"} data-testid={user ? "nav-dashboard-link" : "nav-login-link"} className={`bg-ink text-ground px-5 py-2.5 rounded hover:bg-coal transition-colors focus-visible:outline-accent ${FOCUS}`}>
              {user ? "Otwórz panel" : "Zaloguj się"}
            </Link>
          </nav>
        </div>
      </header>

      <main>
        <section className="bg-accent text-ground">
          <div className="max-w-6xl mx-auto px-5 sm:px-6 py-14 sm:py-20 lg:py-24 grid grid-cols-1 lg:grid-cols-12 gap-12 lg:gap-14 items-center">
            <div className="lg:col-span-7">
              <h1 className="font-display text-[42px] sm:text-6xl lg:text-[62px] leading-[1.04]">Wynajmujesz mieszkanie? Przestań pilnować wszystkiego w głowie.</h1>
              <p className="mt-7 text-lg sm:text-xl leading-relaxed max-w-xl">
                LOKUM.PDF pyta, czy czynsz wpłynął, przypomina o terminach i przygotowuje umowy, protokoły oraz rozliczenia w PDF.
              </p>
              <div className="mt-9 flex flex-wrap items-center gap-x-7 gap-y-5">
                <Link to={appLink} data-testid="hero-cta" className={`bg-ink text-ground text-lg font-semibold px-7 py-4 rounded hover:bg-night transition-colors focus-visible:outline-ground ${FOCUS}`}>{ctaLabel}</Link>
                <a href="#funkcje" data-testid="hero-secondary-cta" className={`text-lg font-semibold underline underline-offset-[6px] decoration-2 decoration-ground/60 hover:decoration-ground focus-visible:outline-ground ${FOCUS}`}>Zobacz, jak to działa</a>
              </div>
              <p className="mt-6 text-[15px]">Wersja testowa jest bezpłatna. Nie podajesz karty.</p>
            </div>
            <div className="lg:col-span-5"><RentDemo /></div>
          </div>
        </section>

        <section id="funkcje" className="scroll-mt-[72px] py-20 sm:py-28">
          <div className="max-w-6xl mx-auto px-5 sm:px-6">
            <h2 className="font-display text-4xl sm:text-5xl leading-[1.05] max-w-3xl">Od pierwszej umowy do zwrotu kaucji</h2>
            <p className="mt-5 text-lg text-ink/80 max-w-2xl leading-relaxed">Najem ma swoje stałe momenty. W każdym z nich masz gotowy dokument albo przypomnienie.</p>
            <ol className="mt-14 border-t-2 border-ink">
              {MOMENTS.map((m) => (
                <li key={m.when} data-testid={m.testid} className="grid grid-cols-1 md:grid-cols-12 gap-x-8 gap-y-3 py-9 border-b border-ink/20">
                  <p className="md:col-span-3 text-lg font-semibold text-accent">{m.when}</p>
                  <div className="md:col-span-6">
                    <h3 className="font-display text-2xl leading-tight">{m.title}</h3>
                    <p className="mt-3 text-base text-ink/80 leading-relaxed max-w-[60ch]">{m.desc}</p>
                  </div>
                  <ul className="md:col-span-3 mt-2 md:mt-1 space-y-1.5 text-[15px] font-semibold">
                    {m.items.map((item) => <li key={item}>{item}</li>)}
                  </ul>
                </li>
              ))}
            </ol>
          </div>
        </section>

        <section id="cennik" className="scroll-mt-[72px] py-20 sm:py-28 bg-cream">
          <div className="max-w-6xl mx-auto px-5 sm:px-6">
            <h2 className="font-display text-4xl sm:text-5xl leading-[1.05]">Zacznij od jednego lokalu za darmo</h2>
            <p className="mt-5 text-lg text-ink/80 max-w-2xl leading-relaxed" data-testid="pricing-beta-notice">
              Teraz trwa <strong>bezpłatna wersja testowa</strong> i masz dostęp do wszystkich funkcji. Poniższe plany i ceny są planowane. Nie pobieramy jeszcze żadnych opłat.
            </p>
            <div className="mt-12 grid grid-cols-1 md:grid-cols-12 gap-6 items-stretch">
              <div className="md:col-span-5 p-7 sm:p-9 bg-ground rounded-lg flex flex-col" data-testid="plan-starter">
                <h3 className="text-xl font-bold">Start</h3>
                <p className="mt-1 text-[15px] text-ink/75">Dla osób z jednym mieszkaniem</p>
                <p className="mt-7 font-display text-5xl">0 zł</p>
                <p className="mt-2 text-[15px] text-ink/75">bez limitu czasu</p>
                <PlanItems items={START_ITEMS} />
                <div className="mt-auto pt-9">
                  <Link to={appLink} data-testid="plan-starter-cta" className={`block text-center border-2 border-ink font-semibold py-3.5 rounded hover:bg-ink hover:text-ground transition-colors focus-visible:outline-accent ${FOCUS}`}>{ctaLabel}</Link>
                </div>
              </div>
              <div className="md:col-span-7 p-7 sm:p-9 bg-ink text-ground rounded-lg flex flex-col" data-testid="plan-pro">
                <h3 className="text-xl font-bold">Wynajmujący</h3>
                <p className="mt-1 text-[15px] text-ground/80">Dla osób, które chcą mieć czynsze i terminy pod kontrolą</p>
                <p className="mt-7 font-display text-5xl">19 zł <span className="font-sans text-lg font-normal tracking-normal" style={{ fontFamily: "Archivo, sans-serif" }}>miesięcznie</span></p>
                <p className="mt-2 text-[15px] text-ground/80" data-testid="plan-pro-yearly">albo 149 zł za rok, czyli 79 zł taniej</p>
                <PlanItems items={PRO_ITEMS} dark />
                <div className="mt-auto pt-9">
                  <Link to={appLink} data-testid="plan-pro-cta" className={`block text-center bg-accent text-white font-semibold py-4 rounded hover:bg-accent-dark transition-colors focus-visible:outline-ground ${FOCUS}`}>{user ? "Otwórz panel" : "Wypróbuj teraz za darmo"}</Link>
                </div>
              </div>
            </div>
          </div>
        </section>

        <section id="pytania" className="scroll-mt-[72px] py-20 sm:py-28">
          <div className="max-w-6xl mx-auto px-5 sm:px-6 grid grid-cols-1 lg:grid-cols-12 gap-10">
            <div className="lg:col-span-4">
              <h2 className="font-display text-4xl leading-[1.05]">Zanim założysz konto</h2>
              <p className="mt-5 text-base text-ink/80 leading-relaxed">
                Nie ma tu Twojego pytania? Napisz na{" "}
                <a href={`mailto:${CONTACT}`} className={`font-semibold underline underline-offset-4 hover:text-accent focus-visible:outline-accent ${FOCUS}`}>{CONTACT}</a>.
              </p>
            </div>
            <div className="lg:col-span-8 border-t-2 border-ink" data-testid="faq">
              {FAQ.map((f) => (
                <details key={f.q} className="group border-b border-ink/20">
                  <summary className={`flex items-center justify-between gap-6 py-5 text-lg font-semibold cursor-pointer list-none [&::-webkit-details-marker]:hidden hover:text-accent focus-visible:outline-accent ${FOCUS}`}>
                    {f.q}
                    <Plus size={20} aria-hidden="true" className="shrink-0 group-open:hidden" />
                    <Minus size={20} aria-hidden="true" className="shrink-0 hidden group-open:block" />
                  </summary>
                  <p className="pb-6 text-base text-ink/80 leading-relaxed max-w-[65ch]">{f.a}</p>
                </details>
              ))}
            </div>
          </div>
        </section>

        <section id="kontakt" className="scroll-mt-[72px] bg-ink text-ground py-20 sm:py-24">
          <div className="max-w-6xl mx-auto px-5 sm:px-6 grid grid-cols-1 lg:grid-cols-12 gap-10 items-end">
            <div className="lg:col-span-8">
              <h2 className="font-display text-4xl sm:text-5xl leading-[1.05]">Dodaj pierwszy lokal i sprawdź na swoim najmie</h2>
              <p className="mt-5 text-lg text-ground/80 leading-relaxed max-w-2xl">
                Szukamy pierwszych użytkowników, którzy powiedzą nam wprost, co działa, a co trzeba poprawić. Opinie wysyłaj na{" "}
                <a href={`mailto:${CONTACT}`} className={`underline underline-offset-4 hover:text-white focus-visible:outline-ground ${FOCUS}`}>{CONTACT}</a>.
              </p>
            </div>
            <div className="lg:col-span-4 lg:text-right">
              <Link to={appLink} data-testid="final-cta" className={`inline-block bg-accent text-white text-lg font-semibold px-7 py-4 rounded hover:bg-accent-dark transition-colors focus-visible:outline-ground ${FOCUS}`}>{ctaLabel}</Link>
            </div>
          </div>
        </section>
      </main>

      <footer className="bg-night text-ground/75 text-sm">
        <div className="max-w-6xl mx-auto px-5 sm:px-6 py-10 flex flex-col md:flex-row md:items-center justify-between gap-5">
          <div className="font-display text-base text-ground">LOKUM.PDF</div>
          <div className="flex flex-wrap gap-x-7 gap-y-3" data-testid="footer-links">
            <Link to="/regulamin" className="hover:text-ground transition-colors">Regulamin</Link>
            <Link to="/polityka-prywatnosci" className="hover:text-ground transition-colors">Polityka prywatności</Link>
            <a href={`mailto:${CONTACT}`} className="hover:text-ground transition-colors">{CONTACT}</a>
          </div>
        </div>
      </footer>
    </div>
  );
}
