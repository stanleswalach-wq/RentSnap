import { useState, useRef, useEffect } from "react";
import axios from "axios";
import { useSearchParams } from "react-router-dom";
import { Zap } from "lucide-react";
import { Field, TextInput, SectionTitle } from "@/components/FormBits";
import { downloadPdf } from "@/lib/pdf";
import PropertyPicker from "@/components/PropertyPicker";
import { useSavedData, todayPl, hasValue } from "@/lib/useSavedData";
import SignatureCanvas from "react-signature-canvas";
import { isoToPl } from "@/lib/dates";

const API = `${process.env.REACT_APP_BACKEND_URL}/api`;
const fmtNum = (v) => String(Math.round(v * 10000) / 10000).replace(".", ",");

// Stany początkowe i końcowe z dwóch ostatnich odczytów (woda = suma zimnej i ciepłej, gdy są obie)
function fromReadings(readings) {
  if (!readings || readings.length < 2) return null;
  const [end, start] = readings;
  const has = (r, k) => r[k] !== null && r[k] !== undefined;
  const out = {};
  if (has(end, "elec") && has(start, "elec")) { out.elec_start = fmtNum(start.elec); out.elec_end = fmtNum(end.elec); }
  if (has(end, "gas") && has(start, "gas")) { out.gas_start = fmtNum(start.gas); out.gas_end = fmtNum(end.gas); }
  const water = ["water_cold", "water_hot"].filter((k) => has(end, k) && has(start, k));
  if (water.length) {
    out.water_start = fmtNum(water.reduce((s, k) => s + start[k], 0));
    out.water_end = fmtNum(water.reduce((s, k) => s + end[k], 0));
  }
  if (!Object.keys(out).length) return null;
  return { fields: out, from: start.date, to: end.date, summedWater: water.length === 2 };
}

const num = (v) => {
  const n = parseFloat(String(v).replace(",", "."));
  return Number.isFinite(n) ? n : 0;
};

const MeterRow = ({ label, startKey, endKey, rateKey, unit, cost, f, set }) => (
  <div>
    <div className="text-sm font-semibold text-accent mb-2">{label}</div>
    <div className="grid grid-cols-3 gap-3">
      <Field label="Stan początkowy"><TextInput testid={`util-${startKey}`} value={f[startKey]} onChange={set(startKey)} inputMode="decimal" /></Field>
      <Field label="Stan końcowy"><TextInput testid={`util-${endKey}`} value={f[endKey]} onChange={set(endKey)} inputMode="decimal" /></Field>
      <Field label={`Cena / ${unit}`}><TextInput testid={`util-${rateKey}`} value={f[rateKey]} onChange={set(rateKey)} inputMode="decimal" /></Field>
    </div>
    <div className="text-xs text-ink/60 font-mono-num mt-1.5" data-testid={`util-cost-${startKey}`}>Koszt: {cost.toFixed(2)} PLN</div>
  </div>
);

export default function UtilitiesPage() {
  const [f, setF] = useState({
    city: "", date: "", address: "", tenant_name: "",
    elec_start: "", elec_end: "", elec_rate: "1.20",
    water_start: "", water_end: "", water_rate: "15.50",
    gas_start: "", gas_end: "", gas_rate: "3.50",
  });
  const [busy, setBusy] = useState(false);
  const { profile, properties } = useSavedData();
  const [params] = useSearchParams();
  const [pickedId, setPickedId] = useState("");
  const [readingsInfo, setReadingsInfo] = useState(null);

  useEffect(() => {
    if (!profile) return;
    setF((prev) => ({ ...prev, city: prev.city || profile.city || "", date: prev.date || todayPl() }));
  }, [profile]);

  const pickProperty = (p) => {
    setPickedId(p.id);
    setReadingsInfo(null);
    setF((prev) => ({
      ...prev,
      address: p.address || prev.address,
      city: p.city || prev.city,
      tenant_name: hasValue(p.tenant) ? p.tenant : prev.tenant_name,
    }));
    axios.get(`${API}/properties/${p.id}/readings`, { withCredentials: true })
      .then((res) => {
        const r = fromReadings(res.data?.readings);
        if (!r) return;
        setF((prev) => ({ ...prev, ...r.fields }));
        setReadingsInfo(r);
      })
      .catch(() => {});
  };

  // Wejście z teczki lokalu: /panel/media?property=<id>
  const wanted = params.get("property");
  useEffect(() => {
    if (!wanted || pickedId) return;
    const p = properties.find((x) => x.id === wanted);
    if (p) pickProperty(p);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wanted, properties]);

  // Referencje do pól płótna podpisów
  const landlordPadRef = useRef(null);
  const tenantPadRef = useRef(null);

  const set = (k) => (e) => setF((prev) => ({ ...prev, [k]: e.target.value }));

  const elecCost = Math.max(0, num(f.elec_end) - num(f.elec_start)) * num(f.elec_rate);
  const waterCost = Math.max(0, num(f.water_end) - num(f.water_start)) * num(f.water_rate);
  const gasCost = Math.max(0, num(f.gas_end) - num(f.gas_start)) * num(f.gas_rate);
  const total = elecCost + waterCost + gasCost;

  const generate = async (e) => {
    e.preventDefault();
    setBusy(true);
    try {
      // Pobieramy narysowany podpis jako Base64 (png) z komponentu SignatureCanvas
      const landlordSig = landlordPadRef.current && !landlordPadRef.current.isEmpty() 
        ? landlordPadRef.current.toDataURL() 
        : "";
      
      const tenantSig = tenantPadRef.current && !tenantPadRef.current.isEmpty() 
        ? tenantPadRef.current.toDataURL() 
        : "";

      const payload = {
        ...f,
        landlord_signature: landlordSig,
        tenant_signature: tenantSig,
      };

      await downloadPdf("/documents/utilities", payload, "rozliczenie-mediow.pdf");
    } finally {
      setBusy(false);
    }
  };

  const clearSignatures = () => {
    if (landlordPadRef.current) landlordPadRef.current.clear();
    if (tenantPadRef.current) tenantPadRef.current.clear();
  };

  return (
    <form onSubmit={generate} data-testid="utilities-page">
      <SectionTitle>Kalkulator Rozliczenia Mediów</SectionTitle>
      <p className="text-sm text-ink/60 mb-8">Prąd, woda i gaz — pełne rozliczenie z eksportem do PDF.</p>

      <div className="bg-white border border-ink/10 rounded p-6 space-y-6">
        <PropertyPicker properties={properties} onPick={pickProperty} value={pickedId} />
        {readingsInfo && (
          <p className="text-sm bg-cream/60 border border-ink/10 rounded px-4 py-3" data-testid="util-from-readings">
            Stany uzupełniliśmy z odczytów z {isoToPl(readingsInfo.from)} i {isoToPl(readingsInfo.to)} zapisanych w teczce lokalu.
            {readingsInfo.summedWater ? " Woda to suma liczników zimnej i ciepłej." : ""} Sprawdź je przed wygenerowaniem.
          </p>
        )}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <Field label="Miejscowość"><TextInput testid="util-city" value={f.city} onChange={set("city")} /></Field>
          <Field label="Data"><TextInput testid="util-date" value={f.date} onChange={set("date")} placeholder="01.03.2026" /></Field>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <Field label="Adres lokalu"><TextInput testid="util-address" value={f.address} onChange={set("address")} /></Field>
          <Field label="Najemca"><TextInput testid="util-tenant" value={f.tenant_name} onChange={set("tenant_name")} /></Field>
        </div>

        <MeterRow label="Zużycie prądu" startKey="elec_start" endKey="elec_end" rateKey="elec_rate" unit="kWh" cost={elecCost} f={f} set={set} />
        <MeterRow label="Zużycie wody" startKey="water_start" endKey="water_end" rateKey="water_rate" unit="m³" cost={waterCost} f={f} set={set} />
        <MeterRow label="Zużycie gazu" startKey="gas_start" endKey="gas_end" rateKey="gas_rate" unit="m³" cost={gasCost} f={f} set={set} />

        <div className="bg-cream border border-ink/10 rounded p-5 text-center" data-testid="util-total">
          <span className="text-xs uppercase tracking-widest font-bold text-ink/60 block mb-1">Suma do zapłaty (prąd + woda + gaz)</span>
          <span className="font-display text-3xl font-mono-num">{total.toFixed(2)} PLN</span>
        </div>

        {/* Sekcja odręcznych podpisów */}
        <div className="border-t border-ink/10 pt-6 mt-6">
          <div className="flex justify-between items-center mb-4">
            <h3 className="text-sm font-semibold text-accent uppercase tracking-wider">Odręczne podpisy stron</h3>
            <button type="button" onClick={clearSignatures} className="text-xs text-red-600 hover:underline">
              Wyczyść podpisy
            </button>
          </div>

          <p className="text-xs text-ink/60 mb-4 leading-relaxed" data-testid="signature-note">
            Podpis narysowany na ekranie służy jako dowód potwierdzenia rozliczenia, ale nie jest kwalifikowanym podpisem elektronicznym.
            Dla pewności możesz wydrukować dokument i podpisać go odręcznie.
          </p>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div>
              <label className="block text-xs font-semibold text-ink/70 mb-2">Podpis Wynajmującego</label>
              <div className="border border-ink/20 rounded bg-gray-50 h-36">
                <SignatureCanvas
                  ref={landlordPadRef}
                  canvasProps={{ className: "w-full h-full cursor-crosshair rounded" }}
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-ink/70 mb-2">Podpis Najemcy</label>
              <div className="border border-ink/20 rounded bg-gray-50 h-36">
                <SignatureCanvas
                  ref={tenantPadRef}
                  canvasProps={{ className: "w-full h-full cursor-crosshair rounded" }}
                />
              </div>
            </div>
          </div>
        </div>
      </div>

      <button type="submit" disabled={busy} data-testid="util-generate-button" className="mt-8 inline-flex items-center gap-2 bg-accent text-white font-display uppercase tracking-wider text-base px-8 py-4 rounded hover:bg-accent-dark transition-colors disabled:opacity-50">
        <Zap size={18} /> {busy ? "Generowanie..." : "Generuj Rozliczenie PDF"}
      </button>
    </form>
  );
}