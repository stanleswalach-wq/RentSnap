import { useEffect, useState, useCallback } from "react";
import { Link } from "react-router-dom";
import axios from "axios";
import { toast } from "sonner";
import { Wallet, Phone, Mail as MailIcon, Check, X, Undo2, AlertTriangle, ChevronRight } from "lucide-react";
import { Field, TextInput, SectionTitle } from "@/components/FormBits";
import { formatApiError } from "@/context/AuthContext";
import { todayIso, isoToPl } from "@/lib/dates";

const API = `${process.env.REACT_APP_BACKEND_URL}/api`;
const cfg = { withCredentials: true };

const MONTHS = ["styczeń", "luty", "marzec", "kwiecień", "maj", "czerwiec", "lipiec", "sierpień", "wrzesień", "październik", "listopad", "grudzień"];
const periodLabel = (p) => {
  const [y, m] = (p || "").split("-").map(Number);
  return y && m ? `${MONTHS[m - 1]} ${y}` : p;
};
const fmt = (v) => `${Number(v || 0).toLocaleString("pl-PL", { minimumFractionDigits: 0, maximumFractionDigits: 2 })} zł`;
const curPeriod = () => todayIso().slice(0, 7);

function StatusBadge({ r, today }) {
  if (r.status === "paid") return <span className="text-xs px-2 py-0.5 rounded bg-green-100 text-green-800">Opłacony{r.paid_date ? ` (${isoToPl(r.paid_date)})` : ""}</span>;
  if (r.status === "unpaid") return <span className="text-xs px-2 py-0.5 rounded bg-red-100 text-red-800">Nie wpłynął</span>;
  if (r.due_date < today) return <span className="text-xs px-2 py-0.5 rounded bg-amber-100 text-amber-800">Do potwierdzenia</span>;
  return <span className="text-xs px-2 py-0.5 rounded bg-ink/10 text-ink/70">Czeka na termin</span>;
}

// Drabinka kroków przy zaległości. To podpowiedź organizacyjna, nie porada prawna.
function ArrearsLadder({ prop }) {
  const a = prop.arrears;
  const labels = a.periods.map(periodLabel);
  const title = `zaległy czynsz za ${labels.join(", ")}`;
  const q = (o) => `/panel/pisma?${new URLSearchParams({ property: prop.id, ...o }).toString()}`;
  const current = a.count >= 3 ? 3 : a.count >= 2 || a.oldest_days >= 7 ? 2 : 1;
  const steps = [
    {
      n: 1, title: "Skontaktuj się z najemcą",
      text: "Często to zwykłe przeoczenie. Zadzwoń lub napisz i ustal termin wpłaty. Zachowaj wiadomości.",
      extra: (
        <div className="flex gap-4 flex-wrap mt-2 text-sm">
          {prop.tenant_phone && <a className="inline-flex items-center gap-1 underline" href={`tel:${prop.tenant_phone.replace(/\s/g, "")}`}><Phone size={13} /> {prop.tenant_phone}</a>}
          {prop.tenant_email && <a className="inline-flex items-center gap-1 underline" href={`mailto:${prop.tenant_email}`}><MailIcon size={13} /> {prop.tenant_email}</a>}
          {!prop.tenant_phone && !prop.tenant_email && <span className="text-ink/50">Dodaj telefon lub e-mail najemcy w karcie lokalu.</span>}
        </div>
      ),
    },
    {
      n: 2, title: "Wezwanie do zapłaty",
      text: "Pisemne wezwanie z terminem (najlepiej list polecony). Pismo wypełnimy za Ciebie: kwota, lokal, najemca.",
      link: q({ kind: "wezwanie", amount: String(a.total), title }),
      cta: "Przygotuj wezwanie",
    },
    {
      n: 3, title: "Wezwanie z uprzedzeniem o wypowiedzeniu",
      text: "Przy zaległości za co najmniej 3 pełne okresy płatności możesz uprzedzić najemcę o zamiarze wypowiedzenia i wyznaczyć dodatkowy miesięczny termin do zapłaty.",
      link: q({ kind: "wezwanie", amount: String(a.total), title, warn: "1" }),
      cta: "Przygotuj uprzedzenie",
      locked: a.count < 3 ? "Dostępne przy zaległości za co najmniej 3 miesiące." : "",
    },
    {
      n: 4, title: "Wypowiedzenie umowy",
      text: "Dopiero po upływie dodatkowego terminu z poprzedniego kroku, jeśli zaległość nie została spłacona.",
      link: q({ kind: "wypowiedzenie", reason: "arrears", info: title }),
      cta: "Przygotuj wypowiedzenie",
      locked: a.count < 3 ? "Dostępne przy zaległości za co najmniej 3 miesiące." : "",
    },
  ];
  if (prop.occasional) {
    steps.push({
      n: 5, title: "Najem okazjonalny: żądanie opróżnienia lokalu",
      text: "Gdy umowa wygasła lub została wypowiedziana, a najemca nie wyprowadza się, przygotuj żądanie opróżnienia (potrzebne do dalszych kroków u komornika).",
      link: "/panel/najem-okazjonalny", cta: "Otwórz pakiet najmu okazjonalnego",
    });
  }
  return (
    <div className="mt-4 border border-red-200 bg-red-50/60 rounded p-4" data-testid="arrears-ladder">
      <div className="flex items-center gap-2 font-semibold text-red-900"><AlertTriangle size={16} /> Zaległość: {fmt(a.total)} ({a.count} {a.count === 1 ? "miesiąc" : "mies."}, najstarsza od {a.oldest_days} dni)</div>
      <ol className="mt-3 space-y-3">
        {steps.map((s) => (
          <li key={s.n} className={`rounded border p-3 bg-white ${s.n === current ? "border-red-400 ring-1 ring-red-300" : "border-ink/10"} ${s.locked ? "opacity-60" : ""}`}>
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <div className="font-semibold text-sm">
                  {s.n}. {s.title} {s.n === current && <span className="ml-2 text-[10px] uppercase tracking-wider bg-red-600 text-white px-1.5 py-0.5 rounded">teraz</span>}
                </div>
                <p className="text-xs text-ink/70 mt-1 leading-relaxed">{s.text}</p>
                {s.locked && <p className="text-xs text-ink/50 mt-1">{s.locked}</p>}
                {s.extra}
              </div>
              {s.link && !s.locked && (
                <Link to={s.link} className="shrink-0 inline-flex items-center gap-1 bg-ink text-ground text-xs uppercase tracking-wider font-bold px-3 py-2 rounded hover:bg-coal">
                  {s.cta} <ChevronRight size={13} />
                </Link>
              )}
            </div>
          </li>
        ))}
      </ol>
      <p className="text-xs text-ink/60 mt-3 leading-relaxed">
        To podpowiedź organizacyjna, nie porada prawna. Terminy i skutki zależą od treści umowy i sytuacji, a przy większych zaległościach
        warto skonsultować się z prawnikiem. Kolejne kroki (sąd, komornik) wykraczają poza to, co robi aplikacja.
      </p>
    </div>
  );
}

function PropertyCard({ prop, today, reload }) {
  const t = prop.tracking;
  const [editing, setEditing] = useState(false);
  const [day, setDay] = useState(String(t.day || 10));
  const [amount, setAmount] = useState(t.amount ? String(t.amount).replace(".", ",") : "");
  const [busy, setBusy] = useState(false);
  const [paying, setPaying] = useState(null); // period, dla którego wybieramy datę wpłaty
  const [payDate, setPayDate] = useState(todayIso());
  const [payAmount, setPayAmount] = useState("");
  const noTenant = !prop.tenant || prop.tenant === "Brak najemcy";

  const saveTracking = async (enabled) => {
    setBusy(true);
    try {
      await axios.put(`${API}/rent/properties/${prop.id}`, { enabled, day: Number(day) || 10, amount }, cfg);
      toast.success(enabled ? "Śledzenie czynszu włączone." : "Śledzenie czynszu wyłączone.");
      setEditing(false);
      await reload();
    } catch (err) {
      toast.error(formatApiError(err.response?.data?.detail) || "Nie udało się zapisać.");
    } finally {
      setBusy(false);
    }
  };

  const mark = async (period, status, paid_date, paid_amount) => {
    try {
      await axios.post(`${API}/rent/payments/mark`, { property_id: prop.id, period, status, paid_date: paid_date || null, paid_amount: paid_amount || null }, cfg);
      setPaying(null);
      await reload();
    } catch (err) {
      toast.error(formatApiError(err.response?.data?.detail) || "Nie udało się zapisać.");
    }
  };

  const recent = prop.payments.slice(0, 6);

  return (
    <div className="border border-ink/15 rounded bg-white p-5" data-testid="rent-property-card">
      <div className="flex items-start justify-between gap-3 flex-wrap">
        <div className="min-w-0">
          <div className="font-semibold">{prop.address}</div>
          <div className="text-sm text-ink/60">{noTenant ? "Brak najemcy" : prop.tenant}</div>
        </div>
        {t.enabled && !editing && (
          <div className="text-right text-sm text-ink/70">
            Czynsz {fmt(t.amount)} · termin do {t.day}. dnia miesiąca
            <div className="mt-1 flex gap-3 justify-end text-xs">
              <button type="button" className="underline" onClick={() => setEditing(true)} data-testid="rent-edit">Zmień</button>
              <button type="button" className="underline" onClick={() => saveTracking(false)} disabled={busy} data-testid="rent-disable">Wyłącz</button>
            </div>
          </div>
        )}
      </div>

      {(!t.enabled || editing) && (
        <div className="mt-4 bg-cream/60 border border-ink/10 rounded p-4" data-testid="rent-setup">
          <p className="text-sm text-ink/70 leading-relaxed">
            {t.enabled ? "Zmień ustawienia czynszu dla przyszłych miesięcy." : (
              <>Włącz śledzenie, a dzień po terminie płatności wyślemy Ci e-mail z pytaniem <b>„Czy czynsz wpłynął?”</b> (dwa przyciski, bez logowania).
                Nie łączymy się z Twoim bankiem. Odpowiadasz sam(a).</>
            )}
          </p>
          <div className="grid grid-cols-2 gap-4 mt-3 max-w-md">
            <Field label="Termin płatności (dzień miesiąca)"><TextInput testid="rent-day" value={day} onChange={(e) => setDay(e.target.value.replace(/\D/g, "").slice(0, 2))} placeholder="10" /></Field>
            <Field label="Czynsz miesięcznie (PLN)"><TextInput testid="rent-amount" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="2400" /></Field>
          </div>
          <p className="text-xs text-ink/50 mt-2">Wpisz sam czynsz najmu (bez opłat, które najemca płaci osobno, np. mediów rozliczanych bezpośrednio).</p>
          <div className="mt-3 flex gap-3">
            <button type="button" disabled={busy} onClick={() => saveTracking(true)} data-testid="rent-enable"
              className="bg-accent text-white text-xs uppercase tracking-wider font-bold px-5 py-2.5 rounded hover:bg-accent-dark disabled:opacity-50">
              {t.enabled ? "Zapisz" : "Włącz śledzenie czynszu"}
            </button>
            {editing && <button type="button" onClick={() => setEditing(false)} className="text-sm underline">Anuluj</button>}
          </div>
        </div>
      )}

      {t.enabled && prop.arrears.count > 0 && <ArrearsLadder prop={prop} />}

      {t.enabled && prop.arrears.unconfirmed_count > 0 && (
        <p className="mt-3 text-sm text-amber-800 bg-amber-50 border border-amber-200 rounded px-3 py-2">
          Czekamy na Twoją odpowiedź w sprawie {prop.arrears.unconfirmed_count} {prop.arrears.unconfirmed_count === 1 ? "miesiąca" : "miesięcy"} po terminie. Oznacz poniżej, czy czynsz wpłynął.
        </p>
      )}

      {t.enabled && recent.length > 0 && (
        <ul className="mt-4 divide-y divide-ink/10" data-testid="rent-payments">
          {recent.map((r) => (
            <li key={r.id} className="py-2.5 flex items-center justify-between gap-3 flex-wrap" data-testid="rent-payment-row">
              <div className="min-w-0">
                <div className="text-sm font-medium capitalize">{periodLabel(r.period)}</div>
                <div className="text-xs text-ink/50">termin {isoToPl(r.due_date)} · {fmt(r.amount)}</div>
              </div>
              <div className="flex items-center gap-2 flex-wrap justify-end">
                <StatusBadge r={r} today={today} />
                {paying === r.period ? (
                  <>
                    <input type="date" value={payDate} max={todayIso()} onChange={(e) => setPayDate(e.target.value)} className="border border-ink/25 rounded px-2 py-1 text-xs" data-testid="rent-paid-date" />
                    <input type="text" value={payAmount} onChange={(e) => setPayAmount(e.target.value)} className="border border-ink/25 rounded px-2 py-1 text-xs w-24" placeholder="kwota zł" data-testid="rent-paid-amount" />
                    <button type="button" className="text-xs bg-green-700 text-white px-2.5 py-1.5 rounded" onClick={() => mark(r.period, "paid", payDate, payAmount)} data-testid="rent-paid-save">Zapisz</button>
                    <button type="button" className="text-xs underline" onClick={() => setPaying(null)}>Anuluj</button>
                  </>
                ) : (
                  <>
                    <button type="button" className="inline-flex items-center gap-1 text-xs border border-green-700 text-green-800 px-2.5 py-1.5 rounded hover:bg-green-50" data-testid="rent-mark-paid"
                      onClick={() => { setPayDate(r.paid_date || todayIso()); setPayAmount(String(r.paid_amount || r.amount || "").replace(".", ",")); setPaying(r.period); }}>
                      <Check size={12} /> {r.status === "paid" ? "Popraw" : "Wpłynął"}
                    </button>
                    {r.status === "pending" && (
                      <button type="button" className="inline-flex items-center gap-1 text-xs border border-red-700 text-red-800 px-2.5 py-1.5 rounded hover:bg-red-50" data-testid="rent-mark-unpaid"
                        onClick={() => mark(r.period, "unpaid")}><X size={12} /> Nie wpłynął</button>
                    )}
                    {r.status !== "pending" && (
                      <button type="button" className="inline-flex items-center gap-1 text-xs underline text-ink/60" onClick={() => mark(r.period, "pending")} data-testid="rent-undo"><Undo2 size={12} /> Cofnij</button>
                    )}
                  </>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function BackfillForm({ properties, reload }) {
  const tracked = properties;
  const [pid, setPid] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState(curPeriod());
  const [amount, setAmount] = useState("");
  const [busy, setBusy] = useState(false);
  if (tracked.length === 0) return null;
  const submit = async (e) => {
    e.preventDefault();
    if (!pid || !from || !to) return toast.error("Wybierz lokal oraz miesiące.");
    setBusy(true);
    try {
      const res = await axios.post(`${API}/rent/payments/bulk-paid`, { property_id: pid, from_period: from, to_period: to, amount }, cfg);
      toast.success(`Oznaczono ${res.data.count} mies. jako opłacone.`);
      await reload();
    } catch (err) {
      toast.error(formatApiError(err.response?.data?.detail) || "Nie udało się zapisać.");
    } finally {
      setBusy(false);
    }
  };
  const removeRange = async () => {
    if (!pid || !from || !to) return toast.error("Wybierz lokal oraz miesiące.");
    if (!window.confirm(`Usunąć wszystkie wpisy o czynszu od ${from} do ${to} dla tego lokalu? Tego nie da się cofnąć.`)) return;
    setBusy(true);
    try {
      const res = await axios.post(`${API}/rent/payments/delete-range`, { property_id: pid, from_period: from, to_period: to }, cfg);
      toast.success(`Usunięto wpisów: ${res.data.deleted}.`);
      await reload();
    } catch (err) {
      toast.error(formatApiError(err.response?.data?.detail) || "Nie udało się usunąć.");
    } finally {
      setBusy(false);
    }
  };
  return (
    <details className="mt-8 border border-ink/15 rounded bg-white" data-testid="rent-backfill">
      <summary className="cursor-pointer px-5 py-3 text-sm font-semibold">Uzupełnij lub usuń wcześniejsze wpisy (też po pomyłce)</summary>
      <form onSubmit={submit} className="px-5 pb-5 space-y-4">
        <p className="text-xs text-ink/60 leading-relaxed">Jeśli wynajmujesz od dawna, oznacz miesiące, w których czynsz już wpłynął. Pomyliłeś(aś) się? Wybierz lokal i zakres miesięcy i usuń wpisy. Przy uzupełnianiu zapiszemy je jako opłacone w terminie płatności (lub dziś, jeśli termin jeszcze nie minął).</p>
        <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
          <Field label="Lokal">
            <select value={pid} onChange={(e) => setPid(e.target.value)} className="w-full border border-ink/25 rounded px-3 py-2 bg-white" data-testid="backfill-property">
              <option value="">— wybierz —</option>
              {tracked.map((p) => <option key={p.id} value={p.id}>{p.address}</option>)}
            </select>
          </Field>
          <Field label="Od miesiąca"><input type="month" value={from} max={curPeriod()} onChange={(e) => setFrom(e.target.value)} className="w-full border border-ink/25 rounded px-3 py-2 bg-white" data-testid="backfill-from" /></Field>
          <Field label="Do miesiąca"><input type="month" value={to} max={curPeriod()} onChange={(e) => setTo(e.target.value)} className="w-full border border-ink/25 rounded px-3 py-2 bg-white" data-testid="backfill-to" /></Field>
          <Field label="Kwota miesięcznie (PLN)"><TextInput testid="backfill-amount" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="z ustawień lokalu" /></Field>
        </div>
        <div className="flex gap-3 flex-wrap">
          <button type="submit" disabled={busy} data-testid="backfill-submit" className="border border-ink text-xs uppercase tracking-wider font-bold px-5 py-2.5 rounded hover:bg-ink hover:text-ground disabled:opacity-50">Oznacz jako opłacone</button>
          <button type="button" disabled={busy} onClick={removeRange} data-testid="backfill-delete" className="border border-red-700 text-red-800 text-xs uppercase tracking-wider font-bold px-5 py-2.5 rounded hover:bg-red-50 disabled:opacity-50">Usuń wpisy z tego zakresu</button>
        </div>
      </form>
    </details>
  );
}

function TaxSummary() {
  const thisYear = new Date().getFullYear();
  const [year, setYear] = useState(thisYear);
  const [tax, setTax] = useState(null);
  const [adding, setAdding] = useState(false);

  useEffect(() => {
    setTax(null);
    axios.get(`${API}/rent/tax`, { ...cfg, params: { year } })
      .then((r) => setTax(r.data))
      .catch((err) => { setTax(false); toast.error(formatApiError(err.response?.data?.detail, "Nie udało się wczytać podsumowania.")); });
  }, [year]);

  const deadlineFuture = tax && tax.pit28_deadline >= todayIso();
  const addReminder = async () => {
    setAdding(true);
    try {
      const existing = await axios.get(`${API}/reminders`, cfg);
      const title = `Złożyć PIT-28 za ${year}`;
      if ((existing.data || []).some((r) => r.title === title && !r.done)) {
        toast.info("Masz już takie przypomnienie w zakładce Przypomnienia.");
        return;
      }
      await axios.post(`${API}/reminders`, {
        kind: "wlasne", title, due_date: tax.pit28_deadline, offsets: [30, 7, 1],
        note: "Ryczałt od najmu prywatnego. Kwoty sprawdź w zakładce Czynsze. Zaliczki wpłaca się zwykle do 20. dnia następnego miesiąca.",
      }, cfg);
      toast.success(`Dodano przypomnienie o PIT-28 (termin ${isoToPl(tax.pit28_deadline)}).`);
    } catch (err) {
      toast.error(formatApiError(err.response?.data?.detail) || "Nie udało się dodać przypomnienia.");
    } finally {
      setAdding(false);
    }
  };

  return (
    <div className="mt-10" data-testid="rent-tax">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <SectionTitle>Podsumowanie podatkowe (ryczałt od najmu prywatnego)</SectionTitle>
        <select value={year} onChange={(e) => setYear(Number(e.target.value))} className="border border-ink/25 rounded px-3 py-1.5 bg-white text-sm" data-testid="tax-year">
          {[thisYear, thisYear - 1, thisYear - 2].map((y) => <option key={y} value={y}>{y}</option>)}
        </select>
      </div>
      {tax === null && <p className="text-sm text-ink/50 mt-3">Wczytywanie…</p>}
      {tax && (
        <div className="mt-3 border border-ink/15 rounded bg-white p-5">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div><div className="text-xs uppercase tracking-wider text-ink/50">Czynsz otrzymany w {tax.year}</div><div className="text-2xl font-display mt-1" data-testid="tax-total">{fmt(tax.total)}</div></div>
            <div><div className="text-xs uppercase tracking-wider text-ink/50">Szacunkowy ryczałt</div><div className="text-2xl font-display mt-1" data-testid="tax-estimate">{fmt(tax.tax_estimate)}</div></div>
            <div><div className="text-xs uppercase tracking-wider text-ink/50">PIT-28 do</div><div className="text-2xl font-display mt-1">{isoToPl(tax.pit28_deadline)}</div></div>
          </div>
          {tax.payments_count === 0 && <p className="text-sm text-ink/60 mt-4">Brak wpłat oznaczonych jako opłacone w tym roku. Oznaczaj wpłaty powyżej albo uzupełnij wcześniejsze miesiące.</p>}
          {tax.by_property.length > 1 && (
            <ul className="mt-4 text-sm text-ink/70 space-y-1">
              {tax.by_property.map((b) => <li key={b.property_id}>{b.address}: {fmt(b.total)}</li>)}
            </ul>
          )}
          {tax.payments_count > 0 && (
            <div className="mt-4 overflow-x-auto">
              <table className="text-sm w-full" data-testid="tax-monthly">
                <thead><tr className="text-left text-xs uppercase tracking-wider text-ink/50"><th className="py-1 pr-4">Miesiąc</th><th className="py-1 pr-4">Przychód</th><th className="py-1">Zaliczka (szacunek)</th></tr></thead>
                <tbody>
                  {tax.monthly.filter((m) => m.revenue > 0).map((m) => (
                    <tr key={m.month} className="border-t border-ink/10"><td className="py-1 pr-4 capitalize">{m.label}</td><td className="py-1 pr-4">{fmt(m.revenue)}</td><td className="py-1">{fmt(m.tax)}</td></tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {tax.over_limit && <p className="mt-3 text-sm text-amber-800 bg-amber-50 border border-amber-200 rounded px-3 py-2">Przychód przekroczył 100 000 zł, więc nadwyżka jest opodatkowana stawką 12,5% (pierwsze 100 000 zł: 8,5%).</p>}
          {deadlineFuture && (
            <button type="button" onClick={addReminder} disabled={adding} data-testid="tax-pit-reminder"
              className="mt-4 inline-flex items-center gap-2 bg-accent text-white text-xs uppercase tracking-wider font-bold px-5 py-2.5 rounded hover:bg-accent-dark disabled:opacity-50">
              Przypomnij mi o PIT-28 e-mailem
            </button>
          )}
          <div className="mt-4 text-xs text-ink/60 leading-relaxed space-y-1">
            <p><b>To szacunek informacyjny, nie doradztwo podatkowe.</b> Liczymy tylko wpłaty oznaczone w LOKUM.PDF jako opłacone (według daty wpływu), stawki 8,5% do 100 000 zł i 12,5% od nadwyżki.</p>
            <p>Nie uwzględniamy innych Twoich przychodów z najmu spoza aplikacji, ani szczególnych sytuacji (np. małżonkowie z limitem 200 000 zł po złożeniu oświadczenia, najem w firmie, opłaty przekazywane najemcy do wspólnoty lub dostawców mediów, które nie są Twoim przychodem). Zaliczki wpłaca się zwykle do 20. dnia następnego miesiąca (lub kwartału, jeśli rozliczasz kwartalnie), a roczne zeznanie PIT-28 składa się do 30 kwietnia. W razie wątpliwości zapytaj urząd skarbowy lub doradcę podatkowego.</p>
          </div>
        </div>
      )}
    </div>
  );
}

export default function RentPage() {
  const [data, setData] = useState(null);

  const load = useCallback(async () => {
    try {
      const res = await axios.get(`${API}/rent/overview`, cfg);
      setData(res.data);
    } catch (err) {
      setData({ today: todayIso(), properties: [] });
      toast.error("Nie udało się wczytać czynszów.");
    }
  }, []);
  useEffect(() => { load(); }, [load]);

  const props = data?.properties || [];
  const totalArrears = props.reduce((s, p) => s + (p.tracking.enabled ? p.arrears.total : 0), 0);
  const lateCount = props.filter((p) => p.tracking.enabled && p.arrears.count > 0).length;

  return (
    <div data-testid="rent-page">
      <h1 className="font-display uppercase text-3xl tracking-wide flex items-center gap-3"><Wallet size={26} /> Czynsze i zaległości</h1>
      <p className="text-sm text-ink/60 mt-2 max-w-2xl leading-relaxed">
        Sprawdzaj, który najemca zapłacił, a w razie zaległości przejdź przez gotowe kroki. Dzień po terminie płatności wyślemy Ci e-mail z pytaniem „Czy czynsz wpłynął?”,
        na które odpowiesz jednym kliknięciem. Dane o wpłatach wpisujesz Ty. Nie łączymy się z bankiem.
      </p>

      {data && props.some((p) => p.tracking.enabled) && (
        <div className={`mt-6 rounded border px-4 py-3 text-sm ${lateCount ? "bg-red-50 border-red-200 text-red-900" : "bg-green-50 border-green-200 text-green-900"}`} data-testid="rent-summary">
          {lateCount ? <>Zaległości: <b>{fmt(totalArrears)}</b> w {lateCount} {lateCount === 1 ? "lokalu" : "lokalach"}.</> : <>Brak potwierdzonych zaległości.</>}
        </div>
      )}

      {data === null && <p className="text-sm text-ink/50 mt-6">Wczytywanie…</p>}
      {data && props.length === 0 && (
        <p className="text-sm text-ink/60 mt-6" data-testid="rent-empty">Nie masz jeszcze zapisanych lokali. Dodaj je w zakładce <Link to="/panel" className="underline text-accent">Moje lokale</Link>.</p>
      )}
      <div className="mt-6 space-y-5">
        {props.map((p) => <PropertyCard key={p.id} prop={p} today={data.today} reload={load} />)}
      </div>

      {data && <BackfillForm properties={props} reload={load} />}
      {data && <TaxSummary />}
    </div>
  );
}