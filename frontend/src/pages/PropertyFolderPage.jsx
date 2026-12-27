import { useCallback, useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import axios from "axios";
import { toast } from "sonner";
import { ArrowLeft, Gauge, Trash2, Zap, Wallet, Bell, AlertTriangle, FileDown, Smartphone, Copy, Check, X, Inbox } from "lucide-react";
import { downloadPdf } from "@/lib/pdf";
import { Field, TextInput, SectionTitle } from "@/components/FormBits";
import { formatApiError } from "@/context/AuthContext";
import { todayIso, isoToPl } from "@/lib/dates";

const API = `${process.env.REACT_APP_BACKEND_URL}/api`;
const cfg = { withCredentials: true };

const METERS = [
  { key: "elec", label: "Prąd", unit: "kWh", numKey: "elec_num" },
  { key: "water_cold", label: "Woda zimna", unit: "m³", numKey: "water_cold_num" },
  { key: "water_hot", label: "Woda ciepła", unit: "m³", numKey: "water_hot_num" },
  { key: "gas", label: "Gaz", unit: "m³", numKey: "gas_num" },
];
const MONTHS = ["styczeń", "luty", "marzec", "kwiecień", "maj", "czerwiec", "lipiec", "sierpień", "wrzesień", "październik", "listopad", "grudzień"];
const periodLabel = (p) => {
  const [y, m] = (p || "").split("-").map(Number);
  return y && m ? `${MONTHS[m - 1]} ${y}` : p;
};
const nf = (v) => Number(v).toLocaleString("pl-PL", { maximumFractionDigits: 4 });
const zl = (v) => `${Number(v || 0).toLocaleString("pl-PL", { maximumFractionDigits: 2 })} zł`;
const hasValue = (v) => v && v !== "Brak najemcy" && v !== "0";
const EMPTY = { date: todayIso(), elec: "", water_cold: "", water_hot: "", gas: "", note: "" };

const REPORT_ACCEPT = { payment: "Potwierdź wpłatę", reading: "Zapisz odczyt", issue: "Przyjmij" };

function ReportDetails({ r }) {
  const d = r.data || {};
  if (r.kind === "payment") {
    return <span>Przelew z {isoToPl(d.paid_date)}{d.amount ? ` · ${zl(d.amount)}` : ""}{d.note ? ` · „${d.note}”` : ""}</span>;
  }
  if (r.kind === "reading") {
    const vals = METERS.filter((m) => d[m.key] !== null && d[m.key] !== undefined).map((m) => `${m.label}: ${nf(d[m.key])} ${m.unit}`);
    return <span>{vals.join(" · ")}{d.note ? ` · „${d.note}”` : ""}</span>;
  }
  return <span className="whitespace-pre-line">{d.text}</span>;
}

function LeaseEndInput({ value, onChange, testid }) {
  return (
    <label className="block text-sm">
      <span className="font-semibold">Koniec umowy najmu</span>
      <span className="text-ink/55"> (opcjonalnie)</span>
      <input type="date" value={value} min={todayIso()} onChange={(e) => onChange(e.target.value)} data-testid={testid}
        className="mt-1 block w-full sm:w-52 bg-cream/60 border border-ink/20 rounded px-3 py-2 text-sm font-mono-num" />
    </label>
  );
}

function PortalValidity({ portal }) {
  if (!portal.expires_at) return null;
  const soon = portal.days_left <= 14;
  const why = portal.lease_end
    ? `koniec umowy ${isoToPl(portal.lease_end)} i 30 dni na rozliczenie kaucji i mediów`
    : "bez daty końca umowy link działa rok. Podaj tę datę, żeby to zmienić";
  return (
    <p className={`text-sm ${soon ? "text-accent font-semibold" : "text-ink/75"}`} data-testid="portal-validity">
      Link działa do {isoToPl(portal.expires_at)} ({why}).
    </p>
  );
}

function TenantPortal({ id, data, reload }) {
  const [url, setUrl] = useState("");
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const [leaseEnd, setLeaseEnd] = useState("");
  const [created, setCreated] = useState(null);
  const [editing, setEditing] = useState(false);
  const portal = data.portal || {};
  const reports = data.tenant_reports || [];
  const fresh = reports.filter((r) => r.status === "new");
  const done = reports.filter((r) => r.status !== "new");

  const createLink = async () => {
    if (portal.active && !window.confirm("Utworzyć nowy link? Stary przestanie działać.")) return;
    setBusy(true);
    try {
      const { data: res } = await axios.post(`${API}/properties/${id}/tenant-link`, { lease_end: leaseEnd || (portal.lease_end && portal.lease_end >= todayIso() ? portal.lease_end : null) }, cfg);
      setUrl(res.url);
      setCreated(res);
      setCopied(false);
      setLeaseEnd("");
      reload();
    } catch (err) {
      toast.error(formatApiError(err.response?.data?.detail, "Nie udało się utworzyć linku."));
    } finally {
      setBusy(false);
    }
  };

  const changeDate = async () => {
    setBusy(true);
    try {
      const { data: res } = await axios.patch(`${API}/properties/${id}/tenant-link`, { lease_end: leaseEnd || null }, cfg);
      toast.success(`Link działa teraz do ${isoToPl(res.expires_at)}.`);
      setEditing(false);
      setLeaseEnd("");
      reload();
    } catch (err) {
      toast.error(formatApiError(err.response?.data?.detail, "Nie udało się zmienić daty."));
    } finally {
      setBusy(false);
    }
  };

  const disableLink = async () => {
    if (!window.confirm("Wyłączyć link? Najemca nie będzie mógł już wysyłać zgłoszeń, dopóki nie utworzysz nowego.")) return;
    try {
      await axios.delete(`${API}/properties/${id}/tenant-link`, cfg);
      setUrl("");
      toast.success("Link wyłączony.");
      reload();
    } catch (err) {
      toast.error(formatApiError(err.response?.data?.detail));
    }
  };

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
    } catch {
      toast.error("Nie udało się skopiować. Zaznacz link i skopiuj go ręcznie.");
    }
  };

  const resolve = async (r, action) => {
    try {
      await axios.post(`${API}/properties/${id}/tenant-reports/${r.id}/${action}`, {}, cfg);
      toast.success(action === "accept" ? "Zapisano." : "Odrzucono zgłoszenie.");
      reload();
    } catch (err) {
      toast.error(formatApiError(err.response?.data?.detail));
    }
  };

  const message = `Dzień dobry, tu możesz zgłaszać wpłaty czynszu, stany liczników i usterki w mieszkaniu: ${url}`;

  return (
    <section className="mt-8" data-testid="folder-portal">
      <div className="flex items-center gap-2">
        <Smartphone size={18} className="text-accent" />
        <h3 className="font-display uppercase text-lg text-accent tracking-tight">Najemca w aplikacji</h3>
        {fresh.length > 0 && <span className="ml-1 text-xs font-bold bg-accent text-white px-2 py-0.5 rounded-full" data-testid="portal-new-count">{fresh.length} nowe</span>}
      </div>

      <details className="mt-2 text-sm group" data-testid="portal-howto">
        <summary className="cursor-pointer font-semibold text-ink/75 hover:text-ink w-fit">Jak to działa?</summary>
        <ol className="mt-2 bg-white border border-ink/10 rounded p-4 pl-9 list-decimal space-y-2 text-ink/80 leading-relaxed">
          <li>Utwórz link i wyślij go najemcy SMS-em, przez WhatsApp albo mailem. Link pokazujemy tylko raz, więc wyślij go od razu.</li>
          <li>Najemca otwiera link w telefonie, bez zakładania konta. Może zgłosić wpłatę czynszu, podać stany liczników albo opisać usterkę.</li>
          <li>Dostajesz maila, a zgłoszenie pojawia się tutaj. Nic nie zapisuje się samo: wpłata trafi do czynszów, a odczyt do liczników dopiero po kliknięciu „Potwierdź wpłatę” albo „Zapisz odczyt”.</li>
          <li>Link działa tylko dla tego lokalu. Wyłącza się sam 30 dni po końcu umowy (bez daty po roku), a dwa tygodnie wcześniej wyślemy Ci przypomnienie.</li>
          <li>Zmieniasz najemcę albo link trafił do złej osoby? Kliknij „Nowy link”. Stary od razu przestaje działać.</li>
        </ol>
      </details>

      {fresh.length > 0 && (
        <ul className="mt-3 space-y-3" data-testid="portal-inbox">
          {fresh.map((r) => (
            <li key={r.id} className="bg-white border-2 border-accent/40 rounded p-4" data-testid={`report-${r.kind}`}>
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="font-semibold flex items-center gap-2"><Inbox size={15} className="text-accent shrink-0" /> {r.summary}</div>
                  <div className="text-sm text-ink/70 mt-1"><ReportDetails r={r} /></div>
                  <div className="text-xs text-ink/50 mt-1">Wysłane {isoToPl(r.created_at.slice(0, 10))}</div>
                </div>
                <div className="flex gap-2 shrink-0">
                  <button type="button" onClick={() => resolve(r, "accept")} data-testid={`report-accept-${r.kind}`} className="inline-flex items-center gap-1.5 bg-ink text-ground text-xs font-bold uppercase tracking-wider px-4 py-2.5 rounded hover:bg-coal">
                    <Check size={14} /> {REPORT_ACCEPT[r.kind]}
                  </button>
                  <button type="button" onClick={() => resolve(r, "dismiss")} data-testid={`report-dismiss-${r.kind}`} aria-label="Odrzuć zgłoszenie" className="inline-flex items-center gap-1.5 border border-ink/25 text-xs font-bold uppercase tracking-wider px-3 py-2.5 rounded hover:border-ink">
                    <X size={14} /> Odrzuć
                  </button>
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}

      <div className="mt-3 bg-white border border-ink/10 rounded p-5">
        {url ? (
          <div data-testid="portal-link-box">
            <p className="text-sm font-semibold">Link dla najemcy jest gotowy. Wyślij go teraz.</p>
            <div className="mt-3 flex gap-2">
              <input readOnly value={url} onFocus={(e) => e.target.select()} aria-label="Link dla najemcy" data-testid="portal-url" className="flex-1 min-w-0 bg-cream/60 border border-ink/20 rounded px-3 py-2.5 text-sm font-mono-num" />
              <button type="button" onClick={copy} data-testid="portal-copy" className="inline-flex items-center gap-1.5 bg-ink text-ground text-xs font-bold uppercase tracking-wider px-4 rounded hover:bg-coal">
                {copied ? <Check size={14} /> : <Copy size={14} />} {copied ? "Skopiowano" : "Kopiuj"}
              </button>
            </div>
            <div className="mt-3 flex flex-wrap gap-4 text-sm">
              <a className="underline font-semibold hover:text-accent" href={`sms:${p_phone(data)}?&body=${encodeURIComponent(message)}`}>Wyślij SMS-em</a>
              <a className="underline font-semibold hover:text-accent" href={`https://wa.me/?text=${encodeURIComponent(message)}`} target="_blank" rel="noreferrer">Wyślij przez WhatsApp</a>
              {data.property.tenant_email && <a className="underline font-semibold hover:text-accent" href={`mailto:${data.property.tenant_email}?subject=${encodeURIComponent("Zgłoszenia do mieszkania")}&body=${encodeURIComponent(message)}`}>Wyślij mailem</a>}
            </div>
            {created && <div className="mt-3"><PortalValidity portal={created} /></div>}
            <p className="mt-2 text-xs text-ink/55">Dla bezpieczeństwa nie pokażemy tego linku ponownie. Jeśli go zgubisz, utwórz nowy.</p>
          </div>
        ) : portal.active || portal.expired ? (
          <div className="space-y-3">
            {portal.expired ? (
              <p className="text-sm font-semibold text-accent" data-testid="portal-expired">
                Link wygasł {isoToPl(portal.expires_at)}. Najemca widzi już tylko informację, że link nie działa.
              </p>
            ) : (
              <div>
                <p className="text-sm text-ink/75">Najemca ma aktywny link od {isoToPl((portal.created_at || "").slice(0, 10))}. Może przez niego zgłaszać wpłaty, liczniki i usterki.</p>
                <div className="mt-1"><PortalValidity portal={portal} /></div>
              </div>
            )}
            {editing ? (
              <div className="flex flex-col sm:flex-row sm:items-end gap-3 bg-cream/40 rounded p-3">
                <LeaseEndInput value={leaseEnd} onChange={setLeaseEnd} testid="portal-lease-edit" />
                <div className="flex gap-2">
                  <button type="button" onClick={changeDate} disabled={busy} data-testid="portal-save-date" className="bg-ink text-ground text-xs font-bold uppercase tracking-wider px-4 py-2.5 rounded hover:bg-coal disabled:opacity-50">
                    {leaseEnd ? "Zapisz datę" : "Przedłuż o rok"}
                  </button>
                  <button type="button" onClick={() => setEditing(false)} className="text-xs font-bold uppercase tracking-wider px-3 py-2.5 hover:text-accent">Anuluj</button>
                </div>
              </div>
            ) : (
              <div className="flex flex-wrap gap-2">
                <button type="button" onClick={() => setEditing(true)} data-testid="portal-extend" className={`${portal.expired || portal.days_left <= 14 ? "bg-accent text-white border-accent hover:bg-accent-dark" : "border-ink/25 hover:border-ink"} border text-xs font-bold uppercase tracking-wider px-4 py-2.5 rounded`}>
                  {portal.expired ? "Przedłuż ten sam link" : "Zmień koniec umowy"}
                </button>
                <button type="button" onClick={createLink} disabled={busy} data-testid="portal-regenerate" className="border border-ink/25 text-xs font-bold uppercase tracking-wider px-4 py-2.5 rounded hover:border-ink disabled:opacity-50">Nowy link</button>
                <button type="button" onClick={disableLink} data-testid="portal-disable" className="border border-ink/25 text-xs font-bold uppercase tracking-wider px-4 py-2.5 rounded hover:border-accent hover:text-accent">Wyłącz</button>
              </div>
            )}
            {portal.expired && <p className="text-xs text-ink/55">Nowy najemca? Utwórz nowy link, żeby poprzedni nie miał dostępu.</p>}
          </div>
        ) : (
          <div className="space-y-4">
            <p className="text-sm text-ink/75">
              Wyślij najemcy prywatny link. Bez zakładania konta zgłosi przez niego wpłatę, poda stany liczników albo usterkę.
              Dostaniesz maila, a wpis zapisze się dopiero po Twoim potwierdzeniu.
            </p>
            <div className="flex flex-col sm:flex-row sm:items-end gap-4">
              <div className="flex-1">
                <LeaseEndInput value={leaseEnd} onChange={setLeaseEnd} testid="portal-lease-end" />
                <p className="mt-1 text-xs text-ink/55">Link wyłączy się sam 30 dni po końcu umowy. Bez daty: po roku. Dwa tygodnie wcześniej wyślemy Ci maila.</p>
              </div>
              <button type="button" onClick={createLink} disabled={busy} data-testid="portal-create" className="bg-accent text-white text-xs font-bold uppercase tracking-wider px-5 py-3 rounded hover:bg-accent-dark disabled:opacity-50 whitespace-nowrap">
                {busy ? "Tworzenie..." : "Utwórz link dla najemcy"}
              </button>
            </div>
          </div>
        )}
      </div>

      {done.length > 0 && (
        <details className="mt-3 text-sm">
          <summary className="cursor-pointer text-ink/70 hover:text-ink">Rozpatrzone zgłoszenia ({done.length})</summary>
          <ul className="mt-2 bg-white border border-ink/10 rounded divide-y divide-ink/10">
            {done.map((r) => (
              <li key={r.id} className="px-4 py-2.5 flex items-center justify-between gap-3">
                <span className="truncate">{r.summary}</span>
                <span className={`text-xs whitespace-nowrap ${r.status === "accepted" ? "text-green-800" : "text-ink/50"}`}>{r.status === "accepted" ? "Przyjęte" : "Odrzucone"} {isoToPl((r.resolved_at || "").slice(0, 10))}</span>
              </li>
            ))}
          </ul>
        </details>
      )}
    </section>
  );
}

const p_phone = (data) => (data.property.tenant_phone || "").replace(/[^\d+]/g, "");

function RentStatus({ r, today }) {
  if (r.status === "paid") return <span className="text-xs px-2 py-0.5 rounded bg-green-100 text-green-800">Opłacony</span>;
  if (r.status === "unpaid") return <span className="text-xs px-2 py-0.5 rounded bg-red-100 text-red-800">Nie wpłynął</span>;
  if (r.due_date < today) return <span className="text-xs px-2 py-0.5 rounded bg-amber-100 text-amber-800">Do potwierdzenia</span>;
  return <span className="text-xs px-2 py-0.5 rounded bg-ink/10 text-ink/70">Czeka na termin</span>;
}

export default function PropertyFolderPage() {
  const { id } = useParams();
  const [data, setData] = useState(null);
  const [missing, setMissing] = useState(false);
  const [form, setForm] = useState(EMPTY);
  const [saving, setSaving] = useState(false);
  const thisYear = new Date().getFullYear();
  // Od stycznia do kwietnia rozliczamy zwykle poprzedni rok (PIT-28 do 30 kwietnia)
  const [reportYear, setReportYear] = useState(new Date().getMonth() <= 3 ? thisYear - 1 : thisYear);
  const [reporting, setReporting] = useState(false);

  const downloadReport = async () => {
    setReporting(true);
    try {
      await downloadPdf(`/properties/${id}/report`, { year: Number(reportYear) }, `raport-lokalu-${reportYear}.pdf`);
    } catch { /* komunikat pokazuje downloadPdf */ } finally {
      setReporting(false);
    }
  };

  const load = useCallback(() => {
    axios.get(`${API}/properties/${id}/folder`, cfg)
      .then((res) => setData(res.data))
      .catch((err) => {
        if (err.response?.status === 404) setMissing(true);
        else toast.error(formatApiError(err.response?.data?.detail, "Nie udało się wczytać teczki lokalu."));
      });
  }, [id]);

  useEffect(() => { load(); }, [load]);

  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));

  const saveReading = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      const { data: res } = await axios.post(`${API}/properties/${id}/readings`, form, cfg);
      toast.success(res.replaced ? `Zaktualizowano odczyt z ${isoToPl(form.date)}.` : "Zapisano odczyt.");
      setForm({ ...EMPTY, date: todayIso() });
      load();
    } catch (err) {
      toast.error(formatApiError(err.response?.data?.detail, "Nie udało się zapisać odczytu."));
    } finally {
      setSaving(false);
    }
  };

  const removeReading = async (r) => {
    if (!window.confirm(`Usunąć odczyt z ${isoToPl(r.date)}? Tego nie da się cofnąć.`)) return;
    try {
      await axios.delete(`${API}/properties/${id}/readings/${r.id}`, cfg);
      toast.success("Usunięto odczyt.");
      load();
    } catch (err) {
      toast.error(formatApiError(err.response?.data?.detail, "Nie udało się usunąć odczytu."));
    }
  };

  if (missing) {
    return (
      <div data-testid="folder-missing">
        <SectionTitle>Nie znaleziono lokalu</SectionTitle>
        <p className="text-sm text-ink/70">Ten lokal nie istnieje albo został usunięty.</p>
        <Link to="/panel" className="mt-4 inline-block underline text-accent">Wróć do listy lokali</Link>
      </div>
    );
  }
  if (!data) return <div className="text-sm text-ink/50">Wczytywanie...</div>;

  const p = data.property;
  const readings = data.readings || [];
  const rent = data.rent;
  const shownMeters = METERS.filter((m) => p[m.numKey] || readings.some((r) => r[m.key] !== null && r[m.key] !== undefined));
  const tableMeters = shownMeters.length ? shownMeters : METERS;
  const facts = [
    hasValue(p.tenant) ? `Najemca: ${p.tenant}` : "Brak najemcy",
    hasValue(p.rent) ? `Czynsz: ${p.rent} zł` : null,
    p.deposit ? `Kaucja: ${p.deposit} zł` : null,
    p.area ? `${p.area} m²` : null,
  ].filter(Boolean);

  return (
    <div data-testid="property-folder-page">
      <Link to="/panel" className="inline-flex items-center gap-1.5 text-sm text-ink/60 hover:text-accent" data-testid="folder-back">
        <ArrowLeft size={15} /> Moje lokale
      </Link>
      <h2 className="font-display uppercase text-2xl md:text-3xl tracking-tight mt-4" data-testid="folder-title">
        {p.address}{p.city ? `, ${p.city}` : ""}
      </h2>
      <p className="text-sm text-ink/70 mt-1">{facts.join(" · ")}</p>

      <TenantPortal id={id} data={data} reload={load} />

      {/* Raport roczny */}
      <div className="mt-8 bg-cream border border-ink/10 rounded p-5 flex flex-col md:flex-row md:items-center gap-4" data-testid="folder-report">
        <div className="flex-1">
          <div className="font-semibold">Roczny raport lokalu w PDF</div>
          <p className="text-sm text-ink/70 mt-1">Czynsz miesiąc po miesiącu, zużycie mediów, przychód i szacunek ryczałtu. Przyda się przy PIT-28 albo dla księgowej.</p>
        </div>
        <div className="flex items-center gap-3">
          <select aria-label="Rok raportu" data-testid="report-year" value={reportYear} onChange={(e) => setReportYear(e.target.value)} className="bg-white border border-ink/20 rounded px-3 py-2.5 text-sm">
            {[thisYear, thisYear - 1, thisYear - 2].map((y) => <option key={y} value={y}>{y}</option>)}
          </select>
          <button type="button" onClick={downloadReport} disabled={reporting} data-testid="report-download" className="inline-flex items-center gap-2 bg-ink text-ground text-xs uppercase tracking-wider font-bold px-5 py-3 rounded hover:bg-coal transition-colors disabled:opacity-50 whitespace-nowrap">
            <FileDown size={15} /> {reporting ? "Generowanie..." : "Pobierz raport"}
          </button>
        </div>
      </div>

      {/* Liczniki */}
      <section className="mt-10" data-testid="folder-meters">
        <div className="flex items-center gap-2">
          <Gauge size={18} className="text-accent" />
          <h3 className="font-display uppercase text-lg text-accent tracking-tight">Stany liczników</h3>
        </div>
        <p className="text-sm text-ink/60 mt-1 mb-4">
          Wpisuj stany co miesiąc albo przy każdym rozliczeniu. Zużycie policzymy same, a rozliczenie mediów wypełni się z dwóch ostatnich odczytów.
        </p>

        <form onSubmit={saveReading} className="bg-white border border-ink/10 rounded p-5" data-testid="reading-form">
          <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
            <Field label="Data odczytu">
              <TextInput testid="reading-date" type="date" required max={todayIso()} value={form.date} onChange={set("date")} />
            </Field>
            {METERS.map((m) => (
              <Field key={m.key} label={`${m.label} (${m.unit})`}>
                <TextInput testid={`reading-${m.key}`} inputMode="decimal" placeholder="stan" value={form[m.key]} onChange={set(m.key)} />
                {p[m.numKey] && <div className="text-[11px] text-ink/50 mt-1 truncate">Licznik nr {p[m.numKey]}</div>}
              </Field>
            ))}
          </div>
          <div className="mt-3">
            <Field label="Notatka (opcjonalnie)">
              <TextInput testid="reading-note" maxLength={300} placeholder="np. odczyt przy najemcy, wymiana licznika" value={form.note} onChange={set("note")} />
            </Field>
          </div>
          <div className="mt-4 flex flex-wrap items-center gap-4">
            <button type="submit" disabled={saving} data-testid="reading-save" className="bg-ink text-ground text-xs uppercase tracking-wider font-bold px-6 py-3 rounded hover:bg-coal transition-colors disabled:opacity-50">
              {saving ? "Zapisywanie..." : "Zapisz odczyt"}
            </button>
            <span className="text-xs text-ink/55">Wpisz tylko liczniki, które masz. Drugi odczyt z tego samego dnia zastąpi pierwszy.</span>
          </div>
        </form>

        {readings.length === 0 ? (
          <p className="mt-4 text-sm text-ink/60 border border-dashed border-ink/25 rounded p-6 text-center" data-testid="readings-empty">
            Brak zapisanych odczytów. Dodaj pierwszy powyżej, np. stan z dnia wydania kluczy.
          </p>
        ) : (
          <>
            <div className="mt-4 overflow-x-auto bg-white border border-ink/10 rounded">
              <table className="w-full text-sm" data-testid="readings-table">
                <thead>
                  <tr className="bg-cream text-left text-xs uppercase tracking-wider text-ink/70">
                    <th className="px-4 py-3 font-semibold">Data</th>
                    {tableMeters.map((m) => <th key={m.key} className="px-4 py-3 font-semibold text-right">{m.label} ({m.unit})</th>)}
                    <th className="px-2 py-3"><span className="sr-only">Usuń</span></th>
                  </tr>
                </thead>
                <tbody>
                  {readings.map((r) => (
                    <tr key={r.id} className="border-t border-ink/10 align-top" data-testid={`reading-row-${r.date}`}>
                      <td className="px-4 py-3 whitespace-nowrap">
                        {isoToPl(r.date)}
                        {r.note && <div className="text-xs text-ink/55 mt-0.5 max-w-[220px]">{r.note}</div>}
                      </td>
                      {tableMeters.map((m) => {
                        const v = r[m.key];
                        const used = r.usage?.[m.key];
                        const dropped = r.decreased?.includes(m.key);
                        return (
                          <td key={m.key} className="px-4 py-3 text-right font-mono-num whitespace-nowrap">
                            {v === null || v === undefined ? <span className="text-ink/30">–</span> : nf(v)}
                            {used !== undefined && <div className="text-xs text-ink/55">+{nf(used)} zużycia</div>}
                            {dropped && (
                              <div className="text-xs text-amber-700 inline-flex items-center gap-1" title="Stan jest niższy niż w poprzednim odczycie. Sprawdź wpis albo czy licznik nie był wymieniony.">
                                <AlertTriangle size={12} /> mniej niż ostatnio
                              </div>
                            )}
                          </td>
                        );
                      })}
                      <td className="px-2 py-3 text-right">
                        <button type="button" onClick={() => removeReading(r)} data-testid={`reading-delete-${r.date}`} aria-label={`Usuń odczyt z ${isoToPl(r.date)}`} className="text-ink/40 hover:text-accent p-1.5">
                          <Trash2 size={15} />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {data.readings_count > readings.length && (
              <p className="text-xs text-ink/55 mt-2">Pokazujemy {readings.length} najnowszych z {data.readings_count} odczytów. Wszystkie znajdziesz w eksporcie danych.</p>
            )}
            {readings.length >= 2 ? (
              <Link to={`/panel/media?property=${p.id}`} data-testid="folder-utilities-link" className="mt-4 inline-flex items-center gap-2 bg-accent text-white text-xs uppercase tracking-wider font-bold px-6 py-3 rounded hover:bg-accent-dark transition-colors">
                <Zap size={15} /> Rozlicz media z dwóch ostatnich odczytów
              </Link>
            ) : (
              <p className="mt-3 text-xs text-ink/55">Po drugim odczycie rozliczysz media jednym kliknięciem.</p>
            )}
          </>
        )}
      </section>

      {/* Czynsze */}
      <section className="mt-12" data-testid="folder-rent">
        <div className="flex items-center gap-2">
          <Wallet size={18} className="text-accent" />
          <h3 className="font-display uppercase text-lg text-accent tracking-tight">Czynsz</h3>
        </div>
        {!rent ? (
          <p className="text-sm text-ink/70 mt-2">
            Śledzenie czynszu jest wyłączone dla tego lokalu.{" "}
            <Link to="/panel/czynsze" className="underline text-accent">Włącz je w zakładce Czynsze</Link>, a co miesiąc zapytamy Cię, czy wpłata dotarła.
          </p>
        ) : (
          <div className="mt-3 bg-white border border-ink/10 rounded p-5">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <div className="text-xs uppercase tracking-wider text-ink/60 font-semibold">Zaległości</div>
                <div className={`font-display text-2xl mt-1 ${rent.arrears.count ? "text-red-700" : ""}`} data-testid="folder-arrears">
                  {rent.arrears.count ? `${zl(rent.arrears.total)} (${rent.arrears.count} mies.)` : "Brak"}
                </div>
              </div>
              <div>
                <div className="text-xs uppercase tracking-wider text-ink/60 font-semibold">Otrzymane w {data.today.slice(0, 4)} roku</div>
                <div className="font-display text-2xl mt-1" data-testid="folder-paid-year">{zl(rent.paid_this_year)}</div>
              </div>
            </div>
            {rent.payments.length > 0 && (
              <ul className="mt-5 pt-4 border-t border-ink/10 space-y-2 text-sm">
                {rent.payments.slice(0, 6).map((r) => (
                  <li key={r.id} className="flex items-center justify-between gap-3">
                    <span className="capitalize">{periodLabel(r.period)}</span>
                    <RentStatus r={r} today={data.today} />
                  </li>
                ))}
              </ul>
            )}
            <Link to="/panel/czynsze" className="mt-4 inline-block text-sm font-semibold underline hover:text-accent">Wszystkie wpłaty i zaległości</Link>
          </div>
        )}
      </section>

      {/* Przypomnienia */}
      <section className="mt-12" data-testid="folder-reminders">
        <div className="flex items-center gap-2">
          <Bell size={18} className="text-accent" />
          <h3 className="font-display uppercase text-lg text-accent tracking-tight">Nadchodzące terminy</h3>
        </div>
        {data.reminders.length === 0 ? (
          <p className="text-sm text-ink/70 mt-2">
            Brak przypomnień dla tego lokalu.{" "}
            <Link to="/panel/przypomnienia" className="underline text-accent">Dodaj np. koniec umowy albo zwrot kaucji</Link>.
          </p>
        ) : (
          <ul className="mt-3 bg-white border border-ink/10 rounded divide-y divide-ink/10 text-sm">
            {data.reminders.map((r) => (
              <li key={r.id} className="px-5 py-3 flex items-center justify-between gap-4">
                <span>{r.title || "Przypomnienie"}</span>
                <span className="font-mono-num text-ink/70 whitespace-nowrap">{isoToPl(r.due_date)}</span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
