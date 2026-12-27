import { useCallback, useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import axios from "axios";
import { toast } from "sonner";
import { ArrowLeft, Gauge, Trash2, Zap, Wallet, Bell, AlertTriangle, FileDown } from "lucide-react";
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
