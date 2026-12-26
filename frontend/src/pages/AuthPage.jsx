import { useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { useAuth, formatApiError } from "@/context/AuthContext";
import PasswordChecklist from "@/components/PasswordChecklist";
import { emailProblem, passwordProblem } from "@/lib/validation";

// Odpowiedzi na pytanie „Skąd o nas wiesz?”. „Inne” odsłania pole na własną odpowiedź.
const OTHER = "Inne";
const HEARD_FROM = ["Google", "YouTube", "TikTok", "Facebook", "Instagram", "Od znajomego", "ChatGPT lub inne AI", OTHER];

export default function AuthPage() {
  const [params] = useSearchParams();
  const [mode, setMode] = useState(params.get("tryb") === "logowanie" ? "login" : "register");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [heardFrom, setHeardFrom] = useState("");
  const [heardFromOther, setHeardFromOther] = useState("");
  const [accepted, setAccepted] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [emailTouched, setEmailTouched] = useState(false);
  const { login, register } = useAuth();
  const navigate = useNavigate();

  const submit = async (e) => {
    e.preventDefault();
    setError("");
    if (mode === "register" && !accepted) {
      setError("Aby założyć konto, zaakceptuj regulamin i zapoznaj się z polityką prywatności.");
      return;
    }
    if (mode === "register") {
      const eProblem = emailProblem(email);
      if (eProblem) {
        setEmailTouched(true);
        setError(eProblem.message);
        return;
      }
      const pProblem = passwordProblem(password);
      if (pProblem) {
        setError(pProblem);
        return;
      }
    }
    setBusy(true);
    try {
      if (mode === "register") await register(name, email, password, {
        heard_from: heardFrom || null,
        heard_from_other: heardFrom === OTHER ? heardFromOther.trim() || null : null,
      });
      else await login(email, password);
      navigate("/panel");
    } catch (err) {
      setError(formatApiError(err.response?.data?.detail));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen bg-ground flex" data-testid="auth-page">
      <div className="hidden lg:flex lg:w-1/2 bg-ink text-ground flex-col justify-between p-12">
        <Link to="/" className="flex items-center gap-3" data-testid="auth-brand">
          <svg className="w-7 h-7" viewBox="0 0 28 28" fill="none">
            <rect x="2" y="2" width="24" height="24" rx="3" stroke="currentColor" strokeWidth="2.5" />
            <path d="M7 9h14M7 14h9M7 19h14" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" />
          </svg>
          <span className="font-display text-2xl tracking-tight uppercase">LOKUM.PDF</span>
        </Link>
        <div>
          <h1 className="font-display uppercase text-6xl leading-[0.92]">
            <span className="ln"><span>Najem bez</span></span>
            <span className="ln"><span>chaosu.</span></span>
          </h1>
          <p className="mt-6 text-ground/70 max-w-sm text-sm leading-relaxed">
            Pilnuj czynszów i terminów oraz twórz umowy, protokoły i rozliczenia w PDF.
          </p>
        </div>
        <div className="text-sm text-ground/60">Dla osób wynajmujących mieszkania</div>
      </div>

      <div className="flex-1 flex items-center justify-center p-6">
        <div className="w-full max-w-md">
          <div className="mb-8">
            <h2 className="font-display uppercase text-3xl" data-testid="auth-title">
              {mode === "register" ? "Załóż konto" : "Zaloguj się"}
            </h2>
            <p className="text-sm text-ink/60 mt-2">
              {mode === "register"
                ? "Darmowy dostęp testowy — wygeneruj pierwszy dokument w 3 minuty."
                : "Witaj z powrotem w panelu LOKUM.PDF."}
            </p>
          </div>

          <div className="flex bg-cream rounded p-1 mb-6">
            {["register", "login"].map((m) => (
              <button
                key={m}
                type="button"
                data-testid={`auth-mode-${m}`}
                onClick={() => { setMode(m); setError(""); }}
                className={`flex-1 text-xs uppercase tracking-wider font-bold py-2.5 rounded transition-colors ${mode === m ? "bg-ink text-ground" : "text-ink/60 hover:text-ink"}`}
              >
                {m === "register" ? "Rejestracja" : "Logowanie"}
              </button>
            ))}
          </div>

          <form onSubmit={submit} className="space-y-4" data-testid="auth-form">
            {mode === "register" && (
              <div>
                <label className="block text-xs uppercase tracking-wider font-semibold text-ink/70 mb-1.5">Imię i nazwisko</label>
                <input required data-testid="auth-name-input" value={name} onChange={(e) => setName(e.target.value)} placeholder="Jan Kowalski" className="w-full bg-white border border-ink/20 rounded px-4 py-3 text-sm focus:outline-none focus:border-accent transition-colors" />
              </div>
            )}
            <div>
              <label className="block text-xs uppercase tracking-wider font-semibold text-ink/70 mb-1.5">Adres e-mail</label>
              <input required type="email" data-testid="auth-email-input" value={email} onChange={(e) => setEmail(e.target.value)} onBlur={() => setEmailTouched(true)} placeholder="jan@domena.pl" className="w-full bg-white border border-ink/20 rounded px-4 py-3 text-sm focus:outline-none focus:border-accent transition-colors" />
              {mode === "register" && emailTouched && emailProblem(email) && (
                <div className="mt-1.5 text-xs text-accent font-medium" data-testid="auth-email-hint">
                  {emailProblem(email).message}
                  {emailProblem(email).suggestion && (
                    <button
                      type="button"
                      data-testid="auth-email-fix"
                      onClick={() => setEmail(email.trim().split("@")[0] + "@" + emailProblem(email).suggestion)}
                      className="ml-2 underline font-semibold"
                    >
                      Popraw na @{emailProblem(email).suggestion}
                    </button>
                  )}
                </div>
              )}
            </div>
            <div>
              <label className="block text-xs uppercase tracking-wider font-semibold text-ink/70 mb-1.5">Hasło</label>
              <input required type="password" data-testid="auth-password-input" value={password} onChange={(e) => setPassword(e.target.value)} placeholder={mode === "register" ? "min. 8 znaków" : "Twoje hasło"} autoComplete={mode === "register" ? "new-password" : "current-password"} className="w-full bg-white border border-ink/20 rounded px-4 py-3 text-sm focus:outline-none focus:border-accent transition-colors" />

              {mode === "register" && <PasswordChecklist password={password} />}

              {/* Link do resetowania hasła - widoczny tylko w trybie logowania */}
              {mode === "login" && (
                <div className="mt-1.5 text-right">
                  <Link
                    to="/forgot-password"
                    className="text-xs font-semibold text-ink/60 hover:text-accent transition-colors"
                  >
                    Zapomniałeś hasła?
                  </Link>
                </div>
              )}
            </div>

            {mode === "register" && (
              <div role="group" aria-labelledby="heard-from-label" data-testid="auth-heard-from">
                <div id="heard-from-label" className="block text-xs uppercase tracking-wider font-semibold text-ink/70 mb-1.5">
                  Skąd o nas wiesz? <span className="normal-case tracking-normal font-normal text-ink/60">(opcjonalnie)</span>
                </div>
                <div className="flex flex-wrap gap-2">
                  {HEARD_FROM.map((o) => (
                    <button
                      key={o}
                      type="button"
                      aria-pressed={heardFrom === o}
                      onClick={() => setHeardFrom(heardFrom === o ? "" : o)}
                      className={`text-sm border rounded px-3 py-2 transition-colors ${heardFrom === o ? "bg-ink text-ground border-ink" : "bg-white border-ink/20 text-ink hover:border-accent"}`}
                    >
                      {o}
                    </button>
                  ))}
                </div>
                {heardFrom === OTHER && (
                  <input autoFocus maxLength={120} aria-label="Napisz, skąd o nas wiesz" data-testid="auth-heard-from-other" value={heardFromOther} onChange={(e) => setHeardFromOther(e.target.value)} placeholder="Napisz, skąd o nas wiesz" className="mt-2 w-full bg-white border border-ink/20 rounded px-4 py-3 text-sm focus:outline-none focus:border-accent transition-colors" />
                )}
              </div>
            )}

            {/* Zgoda na regulamin i politykę prywatności - tylko przy rejestracji, domyślnie niezaznaczona */}
            {mode === "register" && (
              <label className="flex items-start gap-3 text-xs text-ink/70 leading-relaxed cursor-pointer" data-testid="auth-terms-label">
                <input
                  type="checkbox"
                  required
                  checked={accepted}
                  onChange={(e) => setAccepted(e.target.checked)}
                  data-testid="auth-terms-checkbox"
                  className="mt-0.5 h-4 w-4 shrink-0 accent-accent"
                />
                <span>
                  Oświadczam, że mam ukończone 18 lat, akceptuję{" "}
                  <Link to="/regulamin" target="_blank" rel="noopener noreferrer" className="underline hover:text-accent">regulamin</Link>{" "}
                  i zapoznałem(-am) się z{" "}
                  <Link to="/polityka-prywatnosci" target="_blank" rel="noopener noreferrer" className="underline hover:text-accent">polityką prywatności</Link>.
                </span>
              </label>
            )}

            {error && <div className="text-sm text-accent font-medium bg-accent/10 border border-accent/30 rounded px-4 py-2.5" data-testid="auth-error">{error}</div>}

            <button type="submit" disabled={busy} data-testid="auth-submit-button" className="w-full bg-accent text-white font-display uppercase tracking-wider text-base py-4 rounded hover:bg-accent-dark transition-colors disabled:opacity-50">
              {busy ? "Chwileczkę..." : mode === "register" ? "Utwórz konto i otwórz panel" : "Zaloguj się"}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}