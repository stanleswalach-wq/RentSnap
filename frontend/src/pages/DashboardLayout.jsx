import { useState, useEffect } from "react";
import axios from "axios";
import { toast } from "sonner";
import { NavLink, Outlet, useNavigate, Link } from "react-router-dom";
import { Building2, FileText, HandCoins, ClipboardCheck, Zap, Mail, Calculator, Settings, LogOut, Bell, Stamp, Wallet } from "lucide-react";
import { useAuth, formatApiError } from "@/context/AuthContext";

const API = `${process.env.REACT_APP_BACKEND_URL}/api`;

const NAV = [
  { to: "/panel", end: true, label: "Moje lokale", icon: Building2, testid: "nav-properties" },
  { to: "/panel/czynsze", label: "Czynsze i zaległości", icon: Wallet, testid: "nav-rent" },
  { to: "/panel/umowa", label: "Umowa najmu", icon: FileText, testid: "nav-lease" },
  { to: "/panel/kaucja", label: "Potwierdzenie kaucji", icon: HandCoins, testid: "nav-deposit" },
  { to: "/panel/protokol", label: "Protokół zdawczy", icon: ClipboardCheck, testid: "nav-protocol" },
  { to: "/panel/rozliczenie-kaucji", label: "Rozliczenie kaucji", icon: Calculator, testid: "nav-deposit-settlement" },
  { to: "/panel/media", label: "Rozliczenie mediów", icon: Zap, testid: "nav-utilities" },
  { to: "/panel/pisma", label: "Pisma (aneks, wezwanie)", icon: Mail, testid: "nav-letters" },
  { to: "/panel/najem-okazjonalny", label: "Pakiet dla notariusza", icon: Stamp, testid: "nav-notary" },
  { to: "/panel/przypomnienia", label: "Przypomnienia", icon: Bell, testid: "nav-reminders" },
  { to: "/panel/konto", label: "Konto i dane", icon: Settings, testid: "nav-account" },
];

export default function DashboardLayout() {
  const { user, logout, refreshUser } = useAuth();
  const navigate = useNavigate();

  const [resending, setResending] = useState(false);

  // Gdy konto czeka na potwierdzenie, po powrocie do tej karty (np. po kliknięciu linku z maila) odświeżamy dane konta
  const unverified = user?.email_verified === false;
  useEffect(() => {
    if (!unverified) return undefined;
    const onFocus = () => refreshUser();
    window.addEventListener("focus", onFocus);
    document.addEventListener("visibilitychange", onFocus);
    return () => {
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("visibilitychange", onFocus);
    };
  }, [unverified, refreshUser]);

  const resendVerification = async () => {
    setResending(true);
    try {
      const { data } = await axios.post(`${API}/auth/resend-verification`, {}, { withCredentials: true });
      toast.success(data?.message || "Wysłaliśmy nowy link potwierdzający.");
    } catch (err) {
      toast.error(formatApiError(err.response?.data?.detail));
    } finally {
      setResending(false);
    }
  };

  const handleLogout = async () => {
    await logout();
    navigate("/");
  };

  return (
    <div className="min-h-screen bg-ground flex flex-col md:flex-row" data-testid="dashboard-layout">
      {/* Telefon: pasek u góry (logo + wylogowanie, pod spodem przewijane menu). Komputer: panel boczny. */}
      <aside className="md:w-64 bg-ink text-ground md:min-h-screen flex flex-col">
        <div className="p-5 border-b border-ground/10 flex items-center justify-between">
          <Link to="/" className="flex items-center gap-2.5" data-testid="dash-brand">
            <svg className="w-6 h-6" viewBox="0 0 28 28" fill="none">
              <rect x="2" y="2" width="24" height="24" rx="3" stroke="currentColor" strokeWidth="2.5" />
              <path d="M7 9h14M7 14h9M7 19h14" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" />
            </svg>
            <span className="font-display text-lg tracking-tight uppercase">LOKUM.PDF</span>
          </Link>

          {/* Wylogowanie widoczne tylko na telefonie */}
          <button
            onClick={handleLogout}
            data-testid="logout-button-mobile"
            className="md:hidden inline-flex items-center gap-1.5 text-xs text-ground/70 hover:text-ground transition-colors"
          >
            <LogOut size={14} /> Wyloguj
          </button>
        </div>

        <nav className="flex md:flex-col md:flex-1 overflow-x-auto md:overflow-visible">
          {NAV.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              data-testid={item.testid}
              className={({ isActive }) =>
                `flex items-center gap-3 px-5 py-3.5 text-xs uppercase tracking-wider font-semibold whitespace-nowrap shrink-0 transition-colors border-b-2 md:border-b-0 md:border-l-2 ${
                  isActive ? "bg-coal text-ground border-accent" : "text-ground/60 border-transparent hover:text-ground hover:bg-coal/60"
                }`
              }
            >
              <item.icon size={16} />
              {item.label}
            </NavLink>
          ))}
        </nav>

        <div className="hidden md:block p-5 border-t border-ground/10">
          <div className="text-xs text-ground/60 mb-1 truncate" data-testid="dash-user-email">{user?.email}</div>
          <div className="text-[10px] uppercase tracking-wider text-accent font-bold mb-3">Plan: {user?.plan === "trial" ? "Testowy" : user?.plan}</div>
          <button onClick={handleLogout} data-testid="logout-button" className="inline-flex items-center gap-2 text-xs text-ground/60 hover:text-ground transition-colors">
            <LogOut size={14} /> Wyloguj się
          </button>
        </div>
      </aside>
      <main className="flex-1 min-w-0 p-6 md:p-10 max-w-5xl">
        {user?.email_verified === false && (
          <div className="mb-8 border border-accent/40 bg-accent/10 rounded p-4 text-sm" data-testid="verify-banner">
            <strong>Potwierdź adres e-mail.</strong> Wysłaliśmy link na <span className="font-mono-num">{user.email}</span>.
            Dopóki go nie potwierdzisz, nie można generować dokumentów. Sprawdź też folder Spam.
            <button
              type="button"
              onClick={resendVerification}
              disabled={resending}
              data-testid="verify-resend-button"
              className="ml-2 underline font-semibold hover:text-accent disabled:opacity-50"
            >
              {resending ? "Wysyłanie..." : "Wyślij link ponownie"}
            </button>
          </div>
        )}
        <Outlet />
        <p className="mt-12 pt-4 border-t border-ink/10 text-xs text-ink/50 leading-relaxed" data-testid="legal-disclaimer">
          Dokumenty generowane w aplikacji są ogólnymi wzorami i nie stanowią porady prawnej. Przed użyciem sprawdź, czy
          odpowiadają Twojej sytuacji (w szczególności przy najmie okazjonalnym).{" "}
          <Link to="/regulamin" className="underline hover:text-ink">Regulamin</Link>
          {" · "}
          <Link to="/polityka-prywatnosci" className="underline hover:text-ink">Polityka prywatności</Link>
        </p>
      </main>
    </div>
  );
}