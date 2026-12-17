import { useState, useEffect } from "react";
import { Stamp } from "lucide-react";
import { Field, TextInput, SectionTitle } from "@/components/FormBits";
import { downloadPdf } from "@/lib/pdf";
import PropertyPicker from "@/components/PropertyPicker";
import { useSavedData, todayPl, hasValue } from "@/lib/useSavedData";

const SELECT_CLASS = "w-full bg-white border border-ink/20 rounded px-4 py-2.5 text-sm focus:outline-none focus:border-accent transition-colors";

const INITIAL_PACK = {
  city: "", date: "", address: "", lease_date: "", start_date: "", end_date: "",
  landlord_name: "", tenant_name: "", tenant_id: "", tenant_address: "", persons: "",
  alt_address: "", alt_owner_name: "", alt_owner_id: "", alt_owner_address: "", alt_owner_title: "",
};

const INITIAL_DEMAND = {
  city: "", date: "", address: "", lease_date: "", end_date: "", basis: "expired", days: "7",
  landlord_name: "", landlord_address: "", tenant_name: "", tenant_address: "",
};

export default function NotaryPackPage() {
  const { profile, properties } = useSavedData();
  const [pack, setPack] = useState(INITIAL_PACK);
  const [demand, setDemand] = useState(INITIAL_DEMAND);
  const [busy, setBusy] = useState("");

  const setP = (k) => (e) => setPack((prev) => ({ ...prev, [k]: e.target.value }));
  const setD = (k) => (e) => setDemand((prev) => ({ ...prev, [k]: e.target.value }));

  useEffect(() => {
    if (!profile) return;
    setPack((prev) => ({
      ...prev,
      landlord_name: prev.landlord_name || profile.name || "",
      city: prev.city || profile.city || "",
      date: prev.date || todayPl(),
    }));
    setDemand((prev) => ({
      ...prev,
      landlord_name: prev.landlord_name || profile.name || "",
      landlord_address: prev.landlord_address || profile.address || "",
      city: prev.city || profile.city || "",
      date: prev.date || todayPl(),
    }));
  }, [profile]);

  const pickProperty = (p) => {
    const tenant = hasValue(p.tenant) ? p.tenant : "";
    setPack((prev) => ({
      ...prev,
      address: p.address || prev.address,
      tenant_name: tenant || prev.tenant_name,
      tenant_address: p.tenant_address || prev.tenant_address,
    }));
    setDemand((prev) => ({
      ...prev,
      address: p.address || prev.address,
      tenant_name: tenant || prev.tenant_name,
      tenant_address: p.tenant_address || prev.tenant_address,
    }));
  };

  const generatePack = async (e) => {
    e.preventDefault();
    setBusy("pack");
    try {
      await downloadPdf("/documents/notary-pack", pack, "najem-okazjonalny-pakiet-notarialny.pdf");
    } finally {
      setBusy("");
    }
  };

  const generateDemand = async (e) => {
    e.preventDefault();
    setBusy("demand");
    try {
      await downloadPdf("/documents/vacate-demand", demand, "zadanie-oproznienia-lokalu.pdf");
    } finally {
      setBusy("");
    }
  };

  const btn = "inline-flex items-center gap-2 bg-accent text-white font-display uppercase tracking-wider text-base px-8 py-4 rounded hover:bg-accent-dark transition-colors disabled:opacity-50";

  return (
    <div data-testid="notary-pack-page">
      <SectionTitle>Pakiet dla notariusza (najem okazjonalny)</SectionTitle>
      <p className="text-sm text-ink/60 mb-4 max-w-2xl leading-relaxed">
        Gotowa lista kroków i projekty dokumentów do najmu okazjonalnego: oświadczenie najemcy do aktu notarialnego, wskazanie lokalu
        zastępczego i zgoda jego właściciela. Pola, których nie znasz, możesz zostawić puste. W PDF zostaną kropki do uzupełnienia długopisem.
      </p>
      <div className="text-xs text-ink/80 bg-yellow-50 border border-yellow-300 rounded px-4 py-3 leading-relaxed mb-6" data-testid="notary-warning">
        To projekty pomocnicze, a nie porada prawna. Akt notarialny sporządza notariusz w swojej formie, więc treść oświadczeń uzgodnij z kancelarią
        przed wizytą. Numerów dokumentów tożsamości, które wpiszesz poniżej, nie zapisujemy na koncie.
      </div>

      <details open className="mb-6 border border-ink/10 rounded bg-white" data-testid="notary-howto">
        <summary className="cursor-pointer select-none px-4 py-3 text-xs uppercase tracking-wider font-bold text-ink/70 hover:text-ink">
          Jak wykorzystać ten pakiet u notariusza
        </summary>
        <ul className="list-disc pl-9 pr-4 pb-4 space-y-1.5 text-xs text-ink/80 leading-relaxed">
          <li><b>Oświadczenie najemcy</b> składa się w formie aktu notarialnego. Notariusz sporządza go w swojej formie. Nasz projekt to ściąga: pokaż go kancelarii, żeby wiedziała, co ma się w akcie znaleźć. Najemca podpisuje akt u notariusza, a nie ten wydruk.</li>
          <li><b>Zgoda właściciela lokalu zastępczego</b> może być podpisana na tym wydruku, najlepiej u notariusza, który poświadczy podpis. Kancelaria może poprosić o własną formułę.</li>
          <li><b>Wskazanie lokalu zastępczego</b> podpisuje najemca i dołącza do umowy.</li>
          <li>Zadzwoń do kancelarii przed wizytą: powiedz, że to najem okazjonalny, zapytaj o koszt, listę dokumentów i czy wolą swój wzór.</li>
          <li>Notariusz może zmienić treść. To normalne. Najlepiej, żeby prawnik lub notariusz raz przejrzał projekt przed pierwszym użyciem.</li>
        </ul>
      </details>

      <PropertyPicker properties={properties} onPick={pickProperty} />

      <form onSubmit={generatePack} className="mt-6" data-testid="notary-pack-form">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <Field label="Miejscowość"><TextInput testid="np-city" value={pack.city} onChange={setP("city")} /></Field>
          <Field label="Data"><TextInput testid="np-date" value={pack.date} onChange={setP("date")} /></Field>
          <Field label="Adres wynajmowanego lokalu"><TextInput testid="np-address" required value={pack.address} onChange={setP("address")} /></Field>
          <Field label="Wynajmujący (imię i nazwisko)"><TextInput testid="np-landlord" value={pack.landlord_name} onChange={setP("landlord_name")} /></Field>
          <Field label="Data umowy najmu"><TextInput testid="np-lease-date" value={pack.lease_date} onChange={setP("lease_date")} placeholder="01.01.2027" /></Field>
          <div className="grid grid-cols-2 gap-4">
            <Field label="Najem od"><TextInput testid="np-start" value={pack.start_date} onChange={setP("start_date")} placeholder="01.01.2027" /></Field>
            <Field label="Najem do"><TextInput testid="np-end" value={pack.end_date} onChange={setP("end_date")} placeholder="31.12.2027" /></Field>
          </div>
        </div>

        <h3 className="font-display uppercase tracking-wide text-lg mt-8 mb-3">Najemca</h3>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <Field label="Imię i nazwisko najemcy"><TextInput testid="np-tenant" value={pack.tenant_name} onChange={setP("tenant_name")} /></Field>
          <Field label="Dokument tożsamości (rodzaj, seria, numer)"><TextInput testid="np-tenant-id" value={pack.tenant_id} onChange={setP("tenant_id")} placeholder="np. dowód osobisty ABC 123456" /></Field>
          <Field label="Adres zamieszkania najemcy"><TextInput testid="np-tenant-address" value={pack.tenant_address} onChange={setP("tenant_address")} /></Field>
          <Field label="Inne osoby zamieszkujące z najemcą"><TextInput testid="np-persons" value={pack.persons} onChange={setP("persons")} placeholder="imiona i nazwiska, albo zostaw puste" /></Field>
        </div>

        <h3 className="font-display uppercase tracking-wide text-lg mt-8 mb-3">Lokal zastępczy i jego właściciel</h3>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <Field label="Adres lokalu zastępczego"><TextInput testid="np-alt-address" value={pack.alt_address} onChange={setP("alt_address")} /></Field>
          <Field label="Właściciel lub osoba z tytułem prawnym">
            <TextInput testid="np-alt-owner" value={pack.alt_owner_name} onChange={setP("alt_owner_name")} />
          </Field>
          <Field label="Dokument tożsamości właściciela"><TextInput testid="np-alt-owner-id" value={pack.alt_owner_id} onChange={setP("alt_owner_id")} /></Field>
          <Field label="Adres zamieszkania właściciela"><TextInput testid="np-alt-owner-address" value={pack.alt_owner_address} onChange={setP("alt_owner_address")} /></Field>
          <Field label="W jakim charakterze składa oświadczenie">
            <select data-testid="np-alt-owner-title" className={SELECT_CLASS} value={pack.alt_owner_title} onChange={setP("alt_owner_title")}>
              <option value="">właściciel / osoba posiadająca tytuł prawny (do wypełnienia)</option>
              <option value="właściciel">właściciel</option>
              <option value="współwłaściciel">współwłaściciel</option>
              <option value="najemca (osoba z tytułem prawnym do lokalu)">najemca (osoba z tytułem prawnym)</option>
            </select>
          </Field>
        </div>

        <button type="submit" disabled={busy !== ""} data-testid="np-generate-button" className={`mt-8 ${btn}`}>
          <Stamp size={18} /> {busy === "pack" ? "Generuję…" : "Pobierz pakiet PDF"}
        </button>
      </form>

      <hr className="my-12 border-ink/15" />

      <SectionTitle>Po zakończeniu najmu: żądanie opróżnienia lokalu</SectionTitle>
      <p className="text-sm text-ink/60 mb-4 max-w-2xl leading-relaxed">
        Gdy najem okazjonalny wygasł lub został rozwiązany, a najemca nie wyprowadza się, wynajmujący doręcza żądanie opróżnienia lokalu.
        Podpis wynajmującego pod żądaniem musi być urzędowo poświadczony (np. u notariusza), a termin na wyprowadzkę nie może być krótszy niż 7 dni od doręczenia.
      </p>
      <form onSubmit={generateDemand} data-testid="vacate-demand-form">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <Field label="Wynajmujący"><TextInput testid="vd-landlord" value={demand.landlord_name} onChange={setD("landlord_name")} /></Field>
          <Field label="Adres wynajmującego"><TextInput testid="vd-landlord-address" value={demand.landlord_address} onChange={setD("landlord_address")} /></Field>
          <Field label="Najemca"><TextInput testid="vd-tenant" value={demand.tenant_name} onChange={setD("tenant_name")} /></Field>
          <Field label="Adres korespondencyjny najemcy"><TextInput testid="vd-tenant-address" value={demand.tenant_address} onChange={setD("tenant_address")} placeholder="domyślnie adres lokalu" /></Field>
          <Field label="Adres lokalu"><TextInput testid="vd-address" required value={demand.address} onChange={setD("address")} /></Field>
          <Field label="Data umowy najmu"><TextInput testid="vd-lease-date" value={demand.lease_date} onChange={setD("lease_date")} /></Field>
          <Field label="Najem zakończył się">
            <select data-testid="vd-basis" className={SELECT_CLASS} value={demand.basis} onChange={setD("basis")}>
              <option value="expired">umowa wygasła (upłynął czas, na jaki została zawarta)</option>
              <option value="terminated">umowa została rozwiązana (np. wypowiedzenie)</option>
            </select>
          </Field>
          <Field label="Data zakończenia najmu"><TextInput testid="vd-end-date" required value={demand.end_date} onChange={setD("end_date")} placeholder="31.12.2027" /></Field>
          <Field label="Termin na opróżnienie (dni od doręczenia, min. 7)"><TextInput testid="vd-days" value={demand.days} onChange={setD("days")} /></Field>
          <Field label="Miejscowość i data pisma">
            <div className="grid grid-cols-2 gap-2">
              <TextInput testid="vd-city" value={demand.city} onChange={setD("city")} />
              <TextInput testid="vd-date" value={demand.date} onChange={setD("date")} />
            </div>
          </Field>
        </div>
        <button type="submit" disabled={busy !== ""} data-testid="vd-generate-button" className={`mt-6 ${btn}`}>
          {busy === "demand" ? "Generuję…" : "Pobierz żądanie PDF"}
        </button>
      </form>
    </div>
  );
}