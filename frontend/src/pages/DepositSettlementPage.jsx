import { useState, useEffect, useMemo } from "react";
import { Calculator, Plus, Trash2 } from "lucide-react";
import { Field, TextInput, SectionTitle } from "@/components/FormBits";
import SignatureField from "@/components/SignatureField";
import { downloadPdf } from "@/lib/pdf";
import PropertyPicker from "@/components/PropertyPicker";
import { useSavedData, todayPl, hasValue } from "@/lib/useSavedData";
import axios from "axios";
import { toast } from "sonner";
import { plToIso, addMonthIso, todayIso } from "@/lib/dates";

const API = `${process.env.REACT_APP_BACKEND_URL}/api`;

const PRESETS = [
  "Zaległy czynsz",
  "Rozliczenie mediów (prąd, woda, gaz)",
  "Naprawa szkód w lokalu",
  "Sprzątanie lokalu",
  "Brakujące wyposażenie lub klucze",
];

const toCents = (v) => {
  const n = parseFloat(String(v || "").replace(/\s/g, "").replace(",", "."));
  return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) : 0;
};

const money = (cents) => {
  const sign = cents < 0 ? "-" : "";
  const abs = Math.abs(cents);
  const whole = String(Math.floor(abs / 100)).replace(/\B(?=(\d{3})+(?!\d))/g, " ");
  return `${sign}${whole},${String(abs % 100).padStart(2, "0")} PLN`;
};

// Dodaje miesiąc do daty DD.MM.RRRR (dzień przycięty do długości miesiąca)
function addMonth(dateStr) {
  const m = /^(\d{1,2})\.(\d{1,2})\.(\d{4})$/.exec((dateStr || "").trim());
  if (!m) return "";
  let day = Number(m[1]);
  let month = Number(m[2]) + 1;
  let year = Number(m[3]);
  if (month > 12) { month = 1; year += 1; }
  const last = new Date(year, month, 0).getDate();
  day = Math.min(day, last);
  const pad = (n) => String(n).padStart(2, "0");
  return `${pad(day)}.${pad(month)}.${year}`;
}

// Te same zasady co na serwerze (art. 6 ust. 3 ustawy): zwrot = obecny czynsz x krotność z dnia wpłaty, nie mniej niż wpłacona kaucja
function calculate(f, rows) {
  const paid = toCents(f.deposit_paid);
  const rs = toCents(f.rent_start);
  const rn = toCents(f.rent_now);
  let base = paid;
  let multiple = null;
  if (f.valorize && rs > 0 && rn > 0) {
    multiple = paid / rs;
    base = Math.max(paid, Math.round((rn * paid) / rs));
  }
  const total = rows.reduce((sum, r) => sum + toCents(r.amount), 0);
  const result = base - total;
  return {
    paid, base, multiple, total, result,
    refund: result > 0 ? result : 0,
    shortfall: result < 0 ? -result : 0,
    deadline: addMonth(f.vacated_date),
  };
}

export default function DepositSettlementPage() {
  const [f, setF] = useState({
    city: "", date: "", address: "", lease_date: "", landlord_name: "", tenant_name: "",
    deposit_paid: "", rent_start: "", rent_now: "", valorize: true,
    vacated_date: "", protocol_date: "", refund_account: "", notes: "",
  });
  const [rows, setRows] = useState([]);
  const [landlordSig, setLandlordSig] = useState(null);
  const [tenantSig, setTenantSig] = useState(null);
  const [busy, setBusy] = useState(false);
  const { profile, properties } = useSavedData();
  const set = (k) => (e) => setF((prev) => ({ ...prev, [k]: e.target.value }));

  useEffect(() => {
    if (!profile) return;
    setF((prev) => ({
      ...prev,
      landlord_name: prev.landlord_name || profile.name || "",
      city: prev.city || profile.city || "",
      date: prev.date || todayPl(),
    }));
  }, [profile]);

  const pickProperty = (p) => {
    setPropertyId(p.id);
    setF((prev) => ({
      ...prev,
      address: p.address || prev.address,
      tenant_name: hasValue(p.tenant) ? p.tenant : prev.tenant_name,
      deposit_paid: p.deposit || prev.deposit_paid,
      rent_now: hasValue(p.rent) ? p.rent : prev.rent_now,
      rent_start: prev.rent_start || (hasValue(p.rent) ? p.rent : ""),
      refund_account: p.tenant_account || prev.refund_account,
    }));
  };

  const addRow = (label = "") => setRows((prev) => [...prev, { id: Date.now() + Math.random(), label, amount: "" }]);
  const updateRow = (id, key, value) => setRows((prev) => prev.map((r) => (r.id === id ? { ...r, [key]: value } : r)));
  const removeRow = (id) => setRows((prev) => prev.filter((r) => r.id !== id));

  const [addReminder, setAddReminder] = useState(true);
  const [propertyId, setPropertyId] = useState(null);

  const calc = useMemo(() => calculate(f, rows), [f, rows]);

  const generate = async (e) => {
    e.preventDefault();
    setBusy(true);
    try {
      if (addReminder) {
        const vac = plToIso(f.vacated_date);
        const due = vac ? addMonthIso(vac) : "";
        if (due && due >= todayIso()) {
          try {
            await axios.post(`${API}/reminders`, {
              kind: "zwrot_kaucji",
              title: `Zwrot kaucji${f.address ? ` (${f.address})` : ""}`.slice(0, 120),
              due_date: due,
              property_id: propertyId || null,
            }, { withCredentials: true });
            toast.success("Dodano przypomnienie e-mail o terminie zwrotu kaucji.");
          } catch (err) {
            console.error(err);
          }
        }
      }
      await downloadPdf(
        "/documents/deposit-settlement",
        {
          ...f,
          deductions: rows.map((r) => ({ label: r.label, amount: r.amount })),
          landlord_signature: landlordSig,
          tenant_signature: tenantSig,
        },
        "rozliczenie-kaucji.pdf",
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={generate} data-testid="deposit-settlement-page">
      <SectionTitle>Rozliczenie Kaucji</SectionTitle>
      <p className="text-sm text-ink/60 mb-8">
        Wyliczenie kwoty do zwrotu po zakończeniu najmu: waloryzacja kaucji, potrącenia i termin zwrotu. Gotowy PDF dla najemcy.
      </p>

      <div className="bg-white border border-ink/10 rounded p-6 space-y-5">
        <PropertyPicker properties={properties} onPick={pickProperty} />

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <Field label="Miejscowość"><TextInput required testid="ds-city" value={f.city} onChange={set("city")} /></Field>
          <Field label="Data rozliczenia"><TextInput required testid="ds-date" value={f.date} onChange={set("date")} placeholder="01.03.2027" /></Field>
        </div>
        <Field label="Adres lokalu"><TextInput required testid="ds-address" value={f.address} onChange={set("address")} /></Field>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <Field label="Wynajmujący"><TextInput required testid="ds-landlord" value={f.landlord_name} onChange={set("landlord_name")} /></Field>
          <Field label="Najemca"><TextInput required testid="ds-tenant" value={f.tenant_name} onChange={set("tenant_name")} /></Field>
          <Field label="Data umowy najmu"><TextInput testid="ds-lease-date" value={f.lease_date} onChange={set("lease_date")} placeholder="01.03.2026" /></Field>
        </div>

        <h4 className="font-display uppercase text-base pt-2">Kaucja i waloryzacja</h4>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <Field label="Wpłacona kaucja (PLN)"><TextInput required testid="ds-deposit" value={f.deposit_paid} onChange={set("deposit_paid")} placeholder="2500" /></Field>
          <Field label="Czynsz przy zawarciu umowy (PLN)"><TextInput testid="ds-rent-start" value={f.rent_start} onChange={set("rent_start")} placeholder="2500" /></Field>
          <Field label="Czynsz w dniu zwrotu (PLN)"><TextInput testid="ds-rent-now" value={f.rent_now} onChange={set("rent_now")} placeholder="2700" /></Field>
        </div>
        <label className="flex items-start gap-3 text-sm cursor-pointer">
          <input type="checkbox" data-testid="ds-valorize" checked={f.valorize} onChange={(e) => setF((prev) => ({ ...prev, valorize: e.target.checked }))} className="mt-1" />
          <span>
            Zastosuj waloryzację. Zgodnie z ustawą zwracasz kwotę równą obecnemu czynszowi pomnożonemu przez krotność czynszu z dnia
            pobrania kaucji, ale nie mniej niż wpłacona kaucja. Jeśli czynsz nie rósł, waloryzacja nic nie zmienia.
          </span>
        </label>

        <h4 className="font-display uppercase text-base pt-2">Zakończenie najmu</h4>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <Field label="Data opróżnienia i wydania lokalu"><TextInput required testid="ds-vacated" value={f.vacated_date} onChange={set("vacated_date")} placeholder="28.02.2027" /></Field>
          <Field label="Data protokołu zdawczo-odbiorczego"><TextInput testid="ds-protocol-date" value={f.protocol_date} onChange={set("protocol_date")} placeholder="28.02.2027" /></Field>
        </div>

        <h4 className="font-display uppercase text-base pt-2">Potrącenia z kaucji</h4>
        <div className="flex flex-wrap gap-2">
          {PRESETS.map((p) => (
            <button
              key={p}
              type="button"
              onClick={() => addRow(p)}
              className="text-xs border border-ink/25 rounded px-3 py-1.5 hover:border-ink transition-colors"
              data-testid="ds-add-preset"
            >
              + {p}
            </button>
          ))}
          <button type="button" onClick={() => addRow("")} className="inline-flex items-center gap-1 text-xs border border-ink/25 rounded px-3 py-1.5 hover:border-ink transition-colors" data-testid="ds-add-custom">
            <Plus size={13} /> Inna pozycja
          </button>
        </div>
        {rows.length === 0 && <p className="text-xs text-ink/55">Brak potrąceń. Cała zwaloryzowana kaucja wróci do najemcy.</p>}
        <div className="space-y-3">
          {rows.map((r) => (
            <div key={r.id} className="grid grid-cols-[1fr_9rem_auto] gap-3 items-end" data-testid="ds-row">
              <Field label="Opis (za co)"><TextInput testid="ds-row-label" value={r.label} onChange={(e) => updateRow(r.id, "label", e.target.value)} placeholder="np. malowanie ścian w salonie, faktura z dnia..." /></Field>
              <Field label="Kwota (PLN)"><TextInput testid="ds-row-amount" value={r.amount} onChange={(e) => updateRow(r.id, "amount", e.target.value)} placeholder="300" /></Field>
              <button type="button" onClick={() => removeRow(r.id)} className="text-ink/40 hover:text-accent p-2 mb-1" aria-label="Usuń pozycję">
                <Trash2 size={17} />
              </button>
            </div>
          ))}
        </div>
        <p className="text-xs text-ink/60 leading-relaxed">
          Potrącasz tylko należności z tytułu najmu, które możesz udokumentować (protokół, faktury, rozliczenia mediów). Normalne zużycie
          lokalu wynikające z prawidłowego używania zwykle nie podlega potrąceniu. Najlepiej dołącz kopie dokumentów do rozliczenia.
        </p>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <Field label="Rachunek najemcy do zwrotu (opcjonalnie)"><TextInput testid="ds-refund-account" value={f.refund_account} onChange={set("refund_account")} /></Field>
        </div>
        <Field label="Uwagi (opcjonalnie)">
          <textarea data-testid="ds-notes" rows={2} value={f.notes} onChange={set("notes")} className="w-full bg-white border border-ink/20 rounded px-4 py-2.5 text-sm focus:outline-none focus:border-accent transition-colors" />
        </Field>

        <div className="bg-cream/60 border border-ink/15 rounded p-5" data-testid="ds-summary">
          <div className="flex items-center gap-2 mb-3 text-xs uppercase tracking-wider font-bold text-ink/70">
            <Calculator size={15} /> Wyliczenie na żywo
          </div>
          <dl className="text-sm space-y-1.5">
            <div className="flex justify-between"><dt>Wpłacona kaucja</dt><dd className="font-mono-num">{money(calc.paid)}</dd></div>
            {calc.multiple !== null && (
              <div className="flex justify-between"><dt>Po waloryzacji (krotność {calc.multiple.toFixed(2).replace(".", ",")})</dt><dd className="font-mono-num">{money(calc.base)}</dd></div>
            )}
            <div className="flex justify-between"><dt>Suma potrąceń</dt><dd className="font-mono-num">- {money(calc.total)}</dd></div>
            <div className="flex justify-between border-t border-ink/15 pt-2 mt-2 font-bold text-base">
              {calc.shortfall > 0 ? (
                <><dt>Najemca dopłaca</dt><dd className="font-mono-num text-red-700" data-testid="ds-result">{money(calc.shortfall)}</dd></>
              ) : (
                <><dt>Do zwrotu najemcy</dt><dd className="font-mono-num" data-testid="ds-result">{money(calc.refund)}</dd></>
              )}
            </div>
          </dl>
          {calc.shortfall === 0 && (
            <p className="text-xs text-ink/65 mt-3">
              Termin zwrotu: {calc.deadline ? <b>do {calc.deadline}</b> : "w ciągu miesiąca od opróżnienia lokalu (wpisz datę opróżnienia)"}.
              Po tym terminie najemca może żądać odsetek ustawowych za opóźnienie.
            </p>
          )}
        </div>

        <h4 className="font-display uppercase text-base pt-2">Podpisy (opcjonalne)</h4>
        <div className="text-xs text-ink/85 bg-amber-50 border border-amber-300 rounded px-4 py-3 leading-relaxed">
          Podpis narysowany na ekranie służy jako dowód potwierdzenia, ale nie jest kwalifikowanym podpisem elektronicznym. Wydrukuj rozliczenie
          i poproś najemcę o odręczny podpis (potwierdza, że zapoznał się z rozliczeniem), albo wyślij je listem poleconym.
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <SignatureField label="Podpis wynajmującego" testid="ds-landlord-signature" onChange={setLandlordSig} />
          <SignatureField label="Najemca (zapoznałem się z rozliczeniem)" testid="ds-tenant-signature" onChange={setTenantSig} />
        </div>
      </div>

      <label className="flex items-start gap-3 text-xs text-ink/70 cursor-pointer mt-8">
        <input type="checkbox" data-testid="ds-add-reminder" checked={addReminder} onChange={(e) => setAddReminder(e.target.checked)} className="mt-0.5" />
        <span>Dodaj przypomnienie e-mail o terminie zwrotu kaucji (miesiąc od opróżnienia lokalu).</span>
      </label>

      <button type="submit" disabled={busy} data-testid="ds-generate-button" className="mt-4 inline-flex items-center gap-2 bg-accent text-white font-display uppercase tracking-wider text-base px-8 py-4 rounded hover:bg-accent-dark transition-colors disabled:opacity-50">
        <Calculator size={18} /> {busy ? "Generowanie..." : "Generuj rozliczenie PDF"}
      </button>
    </form>
  );
}