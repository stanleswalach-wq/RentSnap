import { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import axios from "axios";
import { Banknote, Gauge, Wrench, CheckCircle2 } from "lucide-react";
import { formatApiError } from "@/context/AuthContext";
import { todayIso, isoToPl } from "@/lib/dates";

const API = `${process.env.REACT_APP_BACKEND_URL}/api`;
const MONTHS = ["styczeń", "luty", "marzec", "kwiecień", "maj", "czerwiec", "lipiec", "sierpień", "wrzesień", "październik", "listopad", "grudzień"];
const METER = {
  elec: { label: "Prąd", unit: "kWh" },
  water_cold: { label: "Woda zimna", unit: "m³" },
  water_hot: { label: "Woda ciepła", unit: "m³" },
  gas: { label: "Gaz", unit: "m³" },
};
const zl = (v) => `${Number(v || 0).toLocaleString("pl-PL", { maximumFractionDigits: 2 })} zł`;
const input = "w-full bg-white border border-ink/25 rounded-md px-4 py-3 text-base text-ink focus:outline-none focus:border-accent focus-visible:ring-2 focus-visible:ring-accent/30";
const label = "block text-sm font-semibold text-ink mb-1.5";

const ACTIONS = [
  { key: "payment", title: "Wpłata czynszu", hint: "Daj znać o przelewie", icon: Banknote },
  { key: "reading", title: "Stany liczników", hint: "Wpisz odczyty", icon: Gauge },
  { key: "issue", title: "Zgłoś usterkę", hint: "Coś się zepsuło", icon: Wrench },
];

function lastMonths(n) {
  const d = new Date();
  const out = [];
  for (let i = 0; i < n; i += 1) {
    const x = new Date(d.getFullYear(), d.getMonth() - i, 1);
    out.push({ period: `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, "0")}`, label: `${MONTHS[x.getMonth()]} ${x.getFullYear()}` });
  }
  return out;
}

function RentPill({ status }) {
  const map = {
    paid: ["bg-green-100 text-green-800", "Opłacony"],
    unpaid: ["bg-red-100 text-red-800", "Nie odnotowano wpłaty"],
    pending: ["bg-amber-100 text-amber-800", "Czeka na potwierdzenie"],
    waiting: ["bg-ink/10 text-ink/70", "Przed terminem"],
  };
  const [cls, text] = map[status] || map.waiting;
  return <span className={`text-xs font-semibold px-2.5 py-1 rounded-full whitespace-nowrap ${cls}`}>{text}</span>;
}

function ReportPill({ r }) {
  if (r.status === "accepted") return <span className="text-xs font-semibold px-2.5 py-1 rounded-full bg-green-100 text-green-800 whitespace-nowrap">{r.kind === "issue" ? "Przyjęte" : "Potwierdzone"}</span>;
  if (r.status === "dismissed") return <span className="text-xs font-semibold px-2.5 py-1 rounded-full bg-ink/10 text-ink/70 whitespace-nowrap">Nieprzyjęte</span>;
  return <span className="text-xs font-semibold px-2.5 py-1 rounded-full bg-amber-100 text-amber-800 whitespace-nowrap">Czeka na wynajmującego</span>;
}

// Strona dla najemcy otwierana z prywatnego linku od wynajmującego. Bez logowania.
export default function TenantPortalPage() {
  const token = useMemo(() => new URLSearchParams(window.location.search).get("t") || "", []);
  const [info, setInfo] = useState(null);
  const [error, setError] = useState(token ? "" : "Ten link jest niepełny. Poproś wynajmującego o nowy.");
  const [action, setAction] = useState("");
  const [form, setForm] = useState({});
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState("");
  const [sent, setSent] = useState("");

  const load = useCallback(() => {
    if (!token) return;
    axios.get(`${API}/tenant/portal`, { params: { t: token } })
      .then((r) => setInfo(r.data))
      .catch((err) => setError(formatApiError(err.response?.data?.detail, "Ten link jest nieprawidłowy. Poproś wynajmującego o nowy.")));
  }, [token]);

  useEffect(() => {
    document.title = "Portal najemcy – LOKUM.PDF";
    load();
  }, [load]);

  const periods = info?.periods?.length ? info.periods : lastMonths(3);

  const choose = (key) => {
    setSent("");
    setFormError("");
    setAction(key);
    const open = (info?.periods || []).find((p) => p.status !== "paid");
    setForm(
      key === "payment"
        ? { period: (open || periods[0]).period, paid_date: todayIso(), amount: info?.rent_amount ? String(info.rent_amount) : "", text: "" }
        : key === "reading"
          ? { date: todayIso(), text: "" }
          : { text: "" }
    );
  };

  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setFormError("");
    try {
      const { data } = await axios.post(`${API}/tenant/report`, { t: token, kind: action, ...form, website: e.target.website?.value || "" });
      setSent(data.summary || "Zgłoszenie");
      setAction("");
      load();
    } catch (err) {
      setFormError(formatApiError(err.response?.data?.detail, "Nie udało się wysłać. Spróbuj ponownie."));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen bg-ground text-ink" data-testid="tenant-portal-page">
      <header className="max-w-xl mx-auto px-5 pt-6 flex items-center justify-between">
        <span className="font-display text-lg">LOKUM.PDF</span>
        <span className="text-sm text-ink/60">Portal najemcy</span>
      </header>

      <main className="max-w-xl mx-auto px-5 pb-16">
        {error && (
          <div className="mt-10 bg-white rounded-lg p-6 border border-ink/10" data-testid="tenant-error">
            <h1 className="font-display text-2xl">Nie możemy otworzyć tego linku</h1>
            <p className="mt-3 text-base text-ink/75 leading-relaxed">{error}</p>
          </div>
        )}
        {!error && !info && <p className="mt-10 text-ink/60">Wczytywanie…</p>}

        {info && !error && (
          <>
            <section className="mt-8">
              <p className="text-sm text-ink/60">Twój lokal</p>
              <h1 className="font-display text-3xl leading-tight mt-1" data-testid="tenant-address">{info.address}</h1>
              {info.landlord && <p className="mt-2 text-base text-ink/75">Wynajmujący: {info.landlord}</p>}
              <p className="mt-4 text-base text-ink/80 leading-relaxed bg-white border border-ink/10 rounded-lg p-4" data-testid="tenant-intro">
                Tu dasz znać wynajmującemu o wpłacie czynszu, stanach liczników albo usterce. Nie musisz zakładać konta.
                Wynajmujący dostanie powiadomienie i potwierdzi zgłoszenie. Jego status zobaczysz niżej.
              </p>
            </section>

            {sent && (
              <div className="mt-6 bg-green-50 border border-green-200 rounded-lg p-5 flex gap-3" role="status" data-testid="tenant-sent">
                <CheckCircle2 className="text-green-700 shrink-0 mt-0.5" size={22} aria-hidden="true" />
                <div>
                  <p className="font-semibold text-green-900">Wysłane: {sent}</p>
                  <p className="text-sm text-green-900/80 mt-1">Wynajmujący dostanie powiadomienie i potwierdzi zgłoszenie. Status zobaczysz niżej.</p>
                </div>
              </div>
            )}

            <section className="mt-8" aria-label="Co chcesz zgłosić?">
              <h2 className="text-lg font-bold">Co chcesz zgłosić?</h2>
              <div className="mt-3 grid grid-cols-3 gap-2.5">
                {ACTIONS.map(({ key, title, hint, icon: Icon }) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => choose(key)}
                    aria-pressed={action === key}
                    data-testid={`tenant-action-${key}`}
                    className={`text-left rounded-lg p-3.5 border-2 transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${
                      action === key ? "border-accent bg-white" : "border-transparent bg-white hover:border-ink/20"
                    }`}
                  >
                    <Icon size={22} className="text-accent" aria-hidden="true" />
                    <span className="block mt-2 font-semibold text-[15px] leading-tight">{title}</span>
                    <span className="block mt-1 text-xs text-ink/60 leading-tight">{hint}</span>
                  </button>
                ))}
              </div>
            </section>

            {action && (
              <form onSubmit={submit} className="mt-4 bg-white rounded-lg p-5 border border-ink/10 space-y-4" data-testid={`tenant-form-${action}`}>
                <input type="text" name="website" tabIndex={-1} autoComplete="off" aria-hidden="true" className="hidden" />
                {action === "payment" && (
                  <>
                    <div>
                      <label className={label} htmlFor="t-period">Za który miesiąc?</label>
                      <select id="t-period" className={input} value={form.period} onChange={set("period")}>
                        {periods.map((p) => <option key={p.period} value={p.period}>{p.label}</option>)}
                      </select>
                    </div>
                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className={label} htmlFor="t-paid">Data przelewu</label>
                        <input id="t-paid" type="date" className={input} max={todayIso()} value={form.paid_date} onChange={set("paid_date")} required />
                      </div>
                      <div>
                        <label className={label} htmlFor="t-amount">Kwota (zł)</label>
                        <input id="t-amount" inputMode="decimal" className={input} value={form.amount} onChange={set("amount")} placeholder="np. 2400" />
                      </div>
                    </div>
                  </>
                )}
                {action === "reading" && (
                  <>
                    <div>
                      <label className={label} htmlFor="t-date">Data odczytu</label>
                      <input id="t-date" type="date" className={input} max={todayIso()} value={form.date} onChange={set("date")} required />
                    </div>
                    <div className="grid grid-cols-2 gap-3">
                      {info.meters.map((k) => (
                        <div key={k}>
                          <label className={label} htmlFor={`t-${k}`}>{METER[k].label} ({METER[k].unit})</label>
                          <input id={`t-${k}`} inputMode="decimal" className={input} value={form[k] || ""} onChange={set(k)} placeholder="stan z licznika" data-testid={`tenant-meter-${k}`} />
                        </div>
                      ))}
                    </div>
                  </>
                )}
                {action === "issue" && (
                  <p className="text-sm bg-amber-50 border border-amber-200 rounded-md p-3 text-amber-900">
                    Czujesz gaz, jest zalanie albo zagrożenie? Najpierw dzwoń na 112, a potem do wynajmującego. Ten formularz nie jest alarmowy.
                  </p>
                )}
                <div>
                  <label className={label} htmlFor="t-text">{action === "issue" ? "Co się stało?" : "Uwagi (opcjonalnie)"}</label>
                  <textarea
                    id="t-text"
                    rows={action === "issue" ? 4 : 2}
                    maxLength={action === "issue" ? 1000 : 300}
                    required={action === "issue"}
                    className={input}
                    value={form.text}
                    onChange={set("text")}
                    placeholder={action === "issue" ? "np. cieknie kran w łazience, od wczoraj" : ""}
                    data-testid="tenant-text"
                  />
                </div>
                {formError && <p className="text-sm text-red-700" role="alert" data-testid="tenant-form-error">{formError}</p>}
                <button type="submit" disabled={busy} data-testid="tenant-submit" className="w-full bg-ink text-ground text-base font-semibold py-3.5 rounded-md hover:bg-coal transition-colors disabled:opacity-50">
                  {busy ? "Wysyłanie…" : "Wyślij do wynajmującego"}
                </button>
              </form>
            )}

            {info.rent_tracking && info.periods.length > 0 && (
              <section className="mt-10" data-testid="tenant-rent">
                <h2 className="text-lg font-bold">Czynsz</h2>
                <ul className="mt-3 bg-white rounded-lg border border-ink/10 divide-y divide-ink/10">
                  {info.periods.map((p) => (
                    <li key={p.period} className="px-4 py-3 flex items-center justify-between gap-3">
                      <div>
                        <div className="font-semibold capitalize">{p.label}</div>
                        <div className="text-sm text-ink/60">{p.amount ? `${zl(p.amount)} · ` : ""}termin {isoToPl(p.due_date)}</div>
                      </div>
                      <RentPill status={p.status} />
                    </li>
                  ))}
                </ul>
              </section>
            )}

            <section className="mt-10" data-testid="tenant-reports">
              <h2 className="text-lg font-bold">Twoje zgłoszenia</h2>
              {info.reports.length === 0 ? (
                <p className="mt-2 text-ink/60">Nic jeszcze nie wysłano.</p>
              ) : (
                <ul className="mt-3 bg-white rounded-lg border border-ink/10 divide-y divide-ink/10">
                  {info.reports.map((r) => (
                    <li key={r.id} className="px-4 py-3 flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <div className="font-medium truncate">{r.summary}</div>
                        <div className="text-sm text-ink/60">{isoToPl(r.created_at.slice(0, 10))}</div>
                      </div>
                      <ReportPill r={r} />
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <footer className="mt-12 pt-6 border-t border-ink/15 text-sm text-ink/60 leading-relaxed">
              <p>To, co tu wpiszesz, zobaczy tylko wynajmujący tego lokalu. Szczegóły w <Link to="/polityka-prywatnosci" className="underline">polityce prywatności</Link>.</p>
              <p className="mt-3">Też wynajmujesz mieszkanie? <Link to="/" className="font-semibold text-ink underline">Zobacz, jak działa LOKUM.PDF</Link>. Jest bezpłatny.</p>
            </footer>
          </>
        )}
      </main>
    </div>
  );
}
