import React, { useState, useEffect } from "react";
import { FileText } from "lucide-react";
import { Field, TextInput, SectionTitle, PresetChips } from "@/components/FormBits";
import SignatureField from "@/components/SignatureField";
import { downloadPdf } from "@/lib/pdf";
import PropertyPicker from "@/components/PropertyPicker";
import axios from "axios";
import { toast } from "sonner";
import { plToIso, addDaysIso, todayIso } from "@/lib/dates";

const API = `${process.env.REACT_APP_BACKEND_URL}/api`;
import { useSavedData, todayPl, hasValue } from "@/lib/useSavedData";

const ID_PRESETS = [
  { label: "PESEL", value: "PESEL: " },
  { label: "NIP", value: "NIP: " },
  { label: "Dowód osobisty", value: "Dowód osobisty: " },
];

const DEFAULT_CLAUSES = [
  { key: "no_smoking", label: "Zakaz palenia (wyroby tytoniowe, e-papierosy)", hint: "Za złamanie zakazu najemca płaci karę umowną. Sąd może ją miarkować, a koszty ozonowania lub malowania możesz dochodzić dodatkowo jako odszkodowanie uzupełniające." },
  { key: "no_sublet", label: "Zakaz podnajmu bez zgody właściciela", hint: "Podnajem bez Twojej pisemnej zgody jest jednym z ustawowych powodów wypowiedzenia umowy." },
  { key: "no_business", label: "Zakaz prowadzenia działalności gospodarczej w lokalu", hint: "Lokal tylko na cele mieszkalne. Najemca nie prowadzi w nim firmy bez Twojej zgody." },
  { key: "no_pets", label: "Wymagana zgoda na trzymanie zwierząt", hint: "Zaznaczone: zwierzęta tylko za Twoją pisemną zgodą. Odznaczone: umowa o zwierzętach milczy, więc najemca może je mieć." },
  { key: "quiet_hours", label: "Obowiązek przestrzegania ciszy nocnej (22:00-6:00)", hint: "Odwołuje się do regulaminu budynku. Rażące lub uporczywe naruszanie porządku domowego może być powodem wypowiedzenia." },
  { key: "report_defects", label: "Obowiązek niezwłocznego zgłaszania awarii i usterek", hint: "Najemca odpowiada za szkody, które powstały przez zwłokę w zgłoszeniu awarii." },
  { key: "inspection_access", label: "Prawo do przeglądu lokalu po uzgodnieniu terminu", hint: "Wizyty kontrolne tylko po uzgodnieniu terminu. Chroni prywatność najemcy i zmniejsza ryzyko sporu." },
  { key: "max_persons", label: "Limit liczby osób mieszkających w lokalu", hint: "Zamieszkanie dodatkowych osób wymaga Twojej pisemnej zgody. Wpisz poniżej dozwoloną liczbę osób." },
  { key: "minor_repairs", label: "Drobne naprawy i bieżąca konserwacja po stronie najemcy", hint: "Najemca pokrywa drobne naprawy wynikające z używania lokalu (żarówki, uszczelki, baterie). Awarie i remonty pokrywasz Ty, chyba że to wina najemcy." },
  { key: "late_interest", label: "Odsetki ustawowe za opóźnienie w płatnościach", hint: "Odsetki ustawowe za opóźnienie należą Ci się także bez tego zapisu, ale klauzula wyjaśnia to najemcy i ułatwia ich dochodzenie." },
  { key: "holdover_compensation", label: "Odszkodowanie za zajmowanie lokalu po zakończeniu najmu", hint: "Gdy najemca po wygaśnięciu lub rozwiązaniu umowy nie wyprowadza się, płaci odszkodowanie w wysokości dotychczasowego czynszu i opłat. Dotyczy także najmu okazjonalnego." },
  { key: "tenant_insurance", label: "Obowiązek ubezpieczenia OC najemcy", hint: "Najemca zawiera ubezpieczenie odpowiedzialności cywilnej w życiu prywatnym i na żądanie okazuje polisę. Chroni Cię przy szkodach, np. zalaniu sąsiadów." },
];

const toNum = (v) => {
  const n = parseFloat(String(v || "").replace(/\s/g, "").replace(",", "."));
  return Number.isFinite(n) ? n : 0;
};

export default function LeasePage() {
  const [occasional, setOccasional] = useState(false);
  const [f, setF] = useState({
    city: "", date: "", address: "", area: "", kw: "", furniture: "", appliances: "",
    landlord_name: "", landlord_id: "", landlord_address: "", tenant_name: "", tenant_id: "", tenant_address: "",
    rent_amount: "", deposit_amount: "", payment_day: "",
    start_date: "", end_date: "", alt_address: "", alt_owner: "",
    smoking_penalty: "1000", persons_count: "",
    bank_account: "", media_mode: "direct", media_advance: "", admin_mode: "landlord", notice_months: "1",
  });

  const [clauses, setClauses] = useState({ 
    no_smoking: true, no_sublet: true, no_business: true, 
    no_pets: false, quiet_hours: true, report_defects: true, inspection_access: true,
    max_persons: false, minor_repairs: true, tenant_insurance: false,
    late_interest: true, holdover_compensation: true,
  });

  // Własne klauzule zapisywane w pamięci przeglądarki
  const [customClauses, setCustomClauses] = useState(() => {
    try {
      const saved = localStorage.getItem('user_custom_clauses');
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });

  const [newClauseLabel, setNewClauseLabel] = useState('');
  const [landlordSig, setLandlordSig] = useState(null);
  const [tenantSig, setTenantSig] = useState(null);
  const [busy, setBusy] = useState(false);
  const [propertyId, setPropertyId] = useState(null);
  const [termsLoaded, setTermsLoaded] = useState(false);
  const [rememberTerms, setRememberTerms] = useState(true);
  const [addReminders, setAddReminders] = useState(true);
  const [trackRent, setTrackRent] = useState(true);
  const { profile, properties } = useSavedData();

  // Dane wynajmującego i dzisiejsza data uzupełniają się same (tylko puste pola)
  useEffect(() => {
    if (!profile) return;
    setF((prev) => ({
      ...prev,
      landlord_name: prev.landlord_name || profile.name || "",
      landlord_id: prev.landlord_id || profile.id_number || "",
      landlord_address: prev.landlord_address || profile.address || "",
      bank_account: prev.bank_account || profile.bank_account || "",
      city: prev.city || profile.city || "",
      date: prev.date || todayPl(),
    }));
  }, [profile]);

  // Wybór zapisanego lokalu uzupełnia adres, miejscowość, metraż, najemcę, czynsz i kaucję
  const pickProperty = (p) => {
    const t = p.lease_terms || null;
    setPropertyId(p.id);
    setTermsLoaded(!!t);
    setF((prev) => ({
      ...prev,
      address: p.address || prev.address,
      city: p.city || prev.city,
      area: p.area || prev.area,
      kw: p.kw || prev.kw,
      furniture: p.furniture || prev.furniture,
      appliances: p.appliances || prev.appliances,
      tenant_name: hasValue(p.tenant) ? p.tenant : prev.tenant_name,
      tenant_address: p.tenant_address || prev.tenant_address,
      rent_amount: hasValue(p.rent) ? p.rent : (t?.rent_amount || prev.rent_amount),
      deposit_amount: p.deposit || t?.deposit_amount || prev.deposit_amount,
      // Warunki poprzedniej umowy dla tego lokalu (bez dat, danych najemcy i podpisów)
      ...(t ? {
        payment_day: t.payment_day || prev.payment_day,
        media_mode: t.media_mode || prev.media_mode,
        media_advance: t.media_advance || "",
        admin_mode: t.admin_mode || prev.admin_mode,
        notice_months: t.notice_months || prev.notice_months,
        smoking_penalty: t.smoking_penalty || prev.smoking_penalty,
        persons_count: t.persons_count || "",
      } : {}),
    }));
    if (t) {
      setOccasional(!!t.occasional);
      if (Array.isArray(t.custom_clauses) && t.custom_clauses.length) {
        setCustomClauses((prev) => {
          const known = new Set(prev.map((c) => c.key));
          return [...prev, ...t.custom_clauses.filter((c) => !known.has(c.key))];
        });
      }
      if (t.clauses) setClauses((prev) => ({ ...prev, ...t.clauses }));
    }
  };

  useEffect(() => {
    try {
      localStorage.setItem('user_custom_clauses', JSON.stringify(customClauses));
    } catch (e) {
      console.error(e);
    }
  }, [customClauses]);

  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });

  // Dodawanie nowej zasady
  const handleAddCustomClause = (e) => {
    e.preventDefault();
    if (!newClauseLabel.trim()) return;

    const uniqueKey = `custom_${Date.now()}`;
    const newClause = { key: uniqueKey, label: newClauseLabel.trim() };

    setCustomClauses([...customClauses, newClause]);
    setClauses(prev => ({ ...prev, [uniqueKey]: true }));
    setNewClauseLabel('');
  };

  // Usuwanie własnej zasady
  const handleDeleteCustomClause = (keyToDelete) => {
    setCustomClauses(customClauses.filter(c => c.key !== keyToDelete));
    const updatedClauses = { ...clauses };
    delete updatedClauses[keyToDelete];
    setClauses(updatedClauses);
  };

  const generate = async (e) => {
    e.preventDefault();
    setBusy(true);
    try {
      // 1. Przygotowujemy słownik z tekstami własnych klauzul
      const customTexts = customClauses.reduce((acc, item) => {
        acc[item.key] = item.label;
        return acc;
      }, {});

      // Zapamiętujemy warunki umowy w karcie lokalu (do skopiowania dla kolejnego najemcy)
      if (propertyId && rememberTerms) {
        try {
          await axios.put(`${API}/properties/${propertyId}/lease-terms`, {
            rent_amount: f.rent_amount, deposit_amount: f.deposit_amount, payment_day: f.payment_day,
            media_mode: f.media_mode, media_advance: f.media_advance, admin_mode: f.admin_mode,
            notice_months: f.notice_months, smoking_penalty: f.smoking_penalty, persons_count: f.persons_count,
            occasional,
            clauses,
            custom_clauses: customClauses.filter((c) => clauses[c.key]).map((c) => ({ key: c.key, label: c.label })),
          }, { withCredentials: true });
        } catch (err) {
          console.error(err);
        }
      }

      // Śledzenie czynszu: pytanie e-mail „czy czynsz wpłynął?” dzień po terminie płatności
      if (propertyId && trackRent && f.rent_amount) {
        try {
          const curMonth = todayIso().slice(0, 7);
          const startIso = plToIso(f.start_date);
          const startMonth = startIso ? startIso.slice(0, 7) : curMonth;
          const day = parseInt(String(f.payment_day).replace(/\D/g, ""), 10);
          await axios.put(`${API}/rent/properties/${propertyId}`, {
            enabled: true,
            day: day >= 1 && day <= 31 ? day : 10,
            amount: f.rent_amount,
            start_period: startMonth > curMonth ? startMonth : curMonth,
          }, { withCredentials: true });
          toast.success("Włączono śledzenie czynszu. Zobaczysz je w zakładce Czynsze i zaległości.");
        } catch (err) {
          console.error(err);
        }
      }

      // Przypomnienia e-mail: koniec umowy i (przy najmie okazjonalnym) zgłoszenie do urzędu skarbowego
      if (addReminders) {
        const endIso = plToIso(f.end_date);
        const startIso = plToIso(f.start_date);
        const label = f.address ? ` (${f.address})` : "";
        const jobs = [];
        if (endIso && endIso >= todayIso()) {
          jobs.push({ kind: "koniec_umowy", title: `Koniec umowy najmu${label}`.slice(0, 120), due_date: endIso });
        }
        if (occasional && startIso && addDaysIso(startIso, 14) >= todayIso()) {
          jobs.push({ kind: "us_zgloszenie", title: `Zgłoszenie najmu okazjonalnego do US${label}`.slice(0, 120), due_date: addDaysIso(startIso, 14) });
        }
        let created = 0;
        for (const j of jobs) {
          try {
            await axios.post(`${API}/reminders`, { ...j, property_id: propertyId || null }, { withCredentials: true });
            created += 1;
          } catch (err) {
            console.error(err);
          }
        }
        if (created > 0) toast.success(`Dodano przypomnienia e-mail: ${created}. Zobaczysz je w zakładce Przypomnienia.`);
      }

      // 2. Przekazujemy custom_texts do funkcji downloadPdf
      await downloadPdf("/documents/lease", {
        ...f, 
        occasional, 
        clauses,
        custom_texts: customTexts, // <--- TUTAJ JEST KLUCZ!
        landlord_signature: landlordSig, 
        tenant_signature: tenantSig,
      }, "umowa-najmu.pdf");
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={generate} data-testid="lease-page">
      <SectionTitle>Umowa Najmu</SectionTitle>
      <p className="text-sm text-ink/60 mb-8">Zwykła lub najem okazjonalny — z klauzulami chroniącymi właściciela.</p>

      <div className="bg-white border border-ink/10 rounded p-6 space-y-5">
        <PropertyPicker properties={properties} onPick={pickProperty} />
        {termsLoaded && (
          <div className="text-xs text-ink/80 bg-green-50 border border-green-300 rounded px-4 py-3 leading-relaxed" data-testid="terms-loaded">
            Wczytano warunki poprzedniej umowy dla tego lokalu (czynsz, media, wypowiedzenie, klauzule). Zmień tylko to, co się różni:
            najemcę i daty.
          </div>
        )}
        <label className="flex items-start gap-3 text-xs text-ink/70 cursor-pointer">
          <input type="checkbox" data-testid="add-reminders" checked={addReminders} onChange={(e) => setAddReminders(e.target.checked)} className="mt-0.5" />
          <span>Dodaj przypomnienia e-mail: o końcu umowy{occasional ? " oraz o zgłoszeniu najmu okazjonalnego do urzędu skarbowego (14 dni od startu)" : ""}.</span>
        </label>
        {propertyId && (
          <label className="flex items-start gap-3 text-xs text-ink/70 cursor-pointer">
            <input type="checkbox" data-testid="track-rent" checked={trackRent} onChange={(e) => setTrackRent(e.target.checked)} className="mt-0.5" />
            <span>Śledź czynsz: dzień po terminie płatności zapytamy Cię e-mailem, czy czynsz wpłynął (odpowiadasz jednym kliknięciem).</span>
          </label>
        )}
        {propertyId && (
          <label className="flex items-start gap-3 text-xs text-ink/70 cursor-pointer">
            <input type="checkbox" data-testid="remember-terms" checked={rememberTerms} onChange={(e) => setRememberTerms(e.target.checked)} className="mt-0.5" />
            <span>Zapamiętaj warunki tej umowy w karcie lokalu, żeby skopiować je przy kolejnym najemcy (bez dat, danych najemcy i podpisów).</span>
          </label>
        )}

        <Field label="Rodzaj umowy najmu">
          <select data-testid="lease-type-select" value={occasional ? "1" : "0"} onChange={(e) => setOccasional(e.target.value === "1")} className="w-full bg-white border border-ink/20 rounded px-4 py-2.5 text-sm focus:outline-none focus:border-accent">
            <option value="0">Umowa Najmu Zwykła</option>
            <option value="1">Umowa Najmu Okazjonalnego (wymaga notariusza)</option>
          </select>
        </Field>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <Field label="Miejscowość"><TextInput required testid="lease-city" value={f.city} onChange={set("city")} placeholder="Warszawa" /></Field>
          <Field label="Data sporządzenia"><TextInput required testid="lease-date" value={f.date} onChange={set("date")} placeholder="01.03.2026" /></Field>
        </div>
        <Field label="Adres lokalu"><TextInput required testid="lease-address" value={f.address} onChange={set("address")} placeholder="ul. Przykładowa 12/4, Warszawa" /></Field>
        <Field label="Numer księgi wieczystej (KW)"><TextInput testid="lease-kw" value={f.kw} onChange={set("kw")} placeholder="np. KR1P/00012345/6 (opcjonalnie)" /></Field>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <Field label="Metraż (m²)"><TextInput testid="lease-area" value={f.area} onChange={set("area")} placeholder="45" /></Field>
          <Field label="Dzień płatności czynszu"><TextInput testid="lease-payment-day" value={f.payment_day} onChange={set("payment_day")} placeholder="10" /></Field>
        </div>
        <Field label="Numer rachunku do wpłat czynszu"><TextInput testid="lease-bank-account" value={f.bank_account} onChange={set("bank_account")} placeholder="Zapisz go raz w Moje lokale → Moje dane" /></Field>

        <h4 className="font-display uppercase text-base pt-2">Dane Wynajmującego</h4>
        <Field label="Imię i nazwisko / Firma"><TextInput required testid="lease-landlord-name" value={f.landlord_name} onChange={set("landlord_name")} /></Field>
        <Field label="Adres Wynajmującego (do doręczeń)"><TextInput testid="lease-landlord-address" value={f.landlord_address} onChange={set("landlord_address")} placeholder="ulica, kod, miejscowość" /></Field>
        <Field label="Identyfikator Wynajmującego">
          <TextInput testid="lease-landlord-id" value={f.landlord_id} onChange={set("landlord_id")} />
          <PresetChips options={ID_PRESETS} onPick={(v) => setF({ ...f, landlord_id: v })} />
        </Field>

        <h4 className="font-display uppercase text-base pt-2">Dane Najemcy</h4>
        <Field label="Imię i nazwisko / Firma"><TextInput required testid="lease-tenant-name" value={f.tenant_name} onChange={set("tenant_name")} /></Field>
        <Field label="Adres Najemcy (do doręczeń)"><TextInput testid="lease-tenant-address" value={f.tenant_address} onChange={set("tenant_address")} placeholder="gdy inny niż adres lokalu, np. adres po wyprowadzce" /></Field>
        <Field label="Identyfikator Najemcy">
          <TextInput testid="lease-tenant-id" value={f.tenant_id} onChange={set("tenant_id")} />
          <PresetChips options={ID_PRESETS} onPick={(v) => setF({ ...f, tenant_id: v })} />
        </Field>

        <h4 className="font-display uppercase text-base pt-2">Warunki finansowe i czas</h4>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <Field label="Czynsz (PLN)"><TextInput required testid="lease-rent" value={f.rent_amount} onChange={set("rent_amount")} placeholder="2500" /></Field>
          <Field label="Kaucja (PLN)"><TextInput required testid="lease-deposit" value={f.deposit_amount} onChange={set("deposit_amount")} placeholder="5000" /></Field>
          <Field label="Data od"><TextInput required testid="lease-start" value={f.start_date} onChange={set("start_date")} placeholder="01.03.2026" /></Field>
          <Field label="Data do"><TextInput required testid="lease-end" value={f.end_date} onChange={set("end_date")} placeholder="28.02.2027" /></Field>
        </div>
        {(() => {
          const rent = toNum(f.rent_amount);
          const deposit = toNum(f.deposit_amount);
          const limit = occasional ? 6 : 12;
          const exceeded = rent > 0 && deposit > limit * rent;
          return (
            <div className="space-y-2" data-testid="lease-finance-hints">
              {exceeded && (
                <div className="text-xs text-red-800 bg-red-50 border border-red-300 rounded px-4 py-3" data-testid="lease-deposit-warning">
                  Kaucja ({deposit} PLN) przekracza dozwolony limit: {limit}-krotność miesięcznego czynszu ({limit * rent} PLN).
                  Obniż kwotę kaucji.
                </div>
              )}
              <p className="text-xs text-ink/60 leading-relaxed">
                <b>Kaucja:</b> przy zwykłym najmie do 12-krotności miesięcznego czynszu, przy najmie okazjonalnym do 6-krotności.
                Zwracasz ją w ciągu miesiąca od opróżnienia lokalu (po potrąceniu należności) i w kwocie zwaloryzowanej.
              </p>
              <p className="text-xs text-ink/60 leading-relaxed">
                <b>Czas umowy:</b> umowa na czas dłuższy niż rok musi być zawarta na piśmie. Bez tego uznaje się ją za zawartą na czas nieoznaczony.
              </p>
            </div>
          );
        })()}

        <h4 className="font-display uppercase text-base pt-2">Media i opłaty</h4>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <Field label="Kto płaci za media (prąd, woda, gaz)?">
            <select data-testid="lease-media-mode" value={f.media_mode} onChange={set("media_mode")} className="w-full bg-white border border-ink/20 rounded px-4 py-2.5 text-sm focus:outline-none focus:border-accent">
              <option value="direct">Najemca płaci według liczników bezpośrednio dostawcom</option>
              <option value="advance">Najemca płaci zaliczkę razem z czynszem (rozliczana)</option>
              <option value="included">Media wliczone w czynsz</option>
            </select>
          </Field>
          <Field label="Czynsz administracyjny (wspólnota / spółdzielnia)">
            <select data-testid="lease-admin-mode" value={f.admin_mode} onChange={set("admin_mode")} className="w-full bg-white border border-ink/20 rounded px-4 py-2.5 text-sm focus:outline-none focus:border-accent">
              <option value="landlord">Płaci Wynajmujący</option>
              <option value="tenant">Płaci Najemca (fundusz remontowy zawsze Wynajmujący)</option>
            </select>
          </Field>
        </div>
        {f.media_mode === "advance" && (
          <Field label="Miesięczna zaliczka na media (PLN)"><TextInput required testid="lease-media-advance" value={f.media_advance} onChange={set("media_advance")} placeholder="300" /></Field>
        )}

        <h4 className="font-display uppercase text-base pt-2">Wcześniejsze wypowiedzenie</h4>
        <p className="text-xs text-ink/60 leading-relaxed">
          Umowę na czas określony można wypowiedzieć tylko w przypadkach wpisanych w samej umowie. Dlatego aplikacja wpisuje do niej
          powody wypowiedzenia przez Wynajmującego, które dopuszcza ustawa o ochronie praw lokatorów (zaległość za 3 pełne okresy płatności
          po uprzedzeniu, rażące naruszanie umowy lub porządku, podnajem bez zgody), oraz Twój wybór dla Najemcy.
        </p>
        <Field label="Czy Najemca może wypowiedzieć umowę przed końcem okresu?">
          <select data-testid="lease-notice" value={f.notice_months} onChange={set("notice_months")} className="w-full bg-white border border-ink/20 rounded px-4 py-2.5 text-sm focus:outline-none focus:border-accent">
            <option value="1">Tak, z 1-miesięcznym okresem wypowiedzenia</option>
            <option value="2">Tak, z 2-miesięcznym okresem wypowiedzenia</option>
            <option value="3">Tak, z 3-miesięcznym okresem wypowiedzenia</option>
            <option value="none">Nie (umowa na stałe do końca okresu)</option>
          </select>
        </Field>

        {occasional && (
          <>
            <div className="text-xs text-ink/80 bg-amber-50 border border-amber-300 rounded px-4 py-3 leading-relaxed" data-testid="occasional-checklist">
              <b>Najem okazjonalny działa tylko, gdy dopełnisz wszystkich formalności. Sama umowa z aplikacji nie wystarczy:</b>
              <ol className="list-decimal pl-5 mt-2 space-y-1">
                <li>Możesz go zawrzeć tylko jako <b>właściciel będący osobą fizyczną</b>, który nie prowadzi działalności polegającej na wynajmowaniu lokali.</li>
                <li>Umowa musi być na <b>czas określony, maksymalnie 10 lat</b>, w formie pisemnej.</li>
                <li>Najemca składa <b>oświadczenie notarialne</b> o poddaniu się egzekucji (akt notarialny).</li>
                <li>Najemca wskazuje <b>lokal zastępczy</b> i dostarcza <b>zgodę jego właściciela</b> z podpisem poświadczonym notarialnie.</li>
                <li><b>Kolejność:</b> najpierw wizyta u notariusza (akt i zgoda właściciela lokalu zastępczego), potem podpisanie umowy z załącznikami. Daty uzgodnij z notariuszem. Projekty dokumentów znajdziesz w zakładce „Pakiet dla notariusza”.</li>
                <li>Musisz <b>zgłosić umowę do urzędu skarbowego w ciągu 14 dni od rozpoczęcia najmu</b>. Bez zgłoszenia tracisz korzyści najmu okazjonalnego.</li>
                <li>Kaucja przy najmie okazjonalnym jest ograniczona (według źródeł do 6-krotności czynszu). Zweryfikuj to z prawnikiem lub notariuszem.</li>
              </ol>
            </div>
            <h4 className="font-display uppercase text-base pt-2 text-accent">Najem Okazjonalny — lokal zastępczy</h4>
            <Field label="Adres lokalu zastępczego wskazanego przez najemcę"><TextInput testid="lease-alt-address" value={f.alt_address} onChange={set("alt_address")} /></Field>
            <Field label="Imię i nazwisko właściciela lokalu zastępczego"><TextInput testid="lease-alt-owner" value={f.alt_owner} onChange={set("alt_owner")} /></Field>
          </>
        )}

        <h4 className="font-display uppercase text-base pt-2">Wyposażenie lokalu (trafi do umowy)</h4>
        <Field label="Meble i wyposażenie">
          <textarea data-testid="lease-furniture" rows={2} value={f.furniture} onChange={set("furniture")} className="w-full bg-white border border-ink/20 rounded px-4 py-2.5 text-sm focus:outline-none focus:border-accent transition-colors" placeholder="opcjonalnie" />
        </Field>
        <Field label="Sprzęt AGD/RTV">
          <textarea data-testid="lease-appliances" rows={2} value={f.appliances} onChange={set("appliances")} className="w-full bg-white border border-ink/20 rounded px-4 py-2.5 text-sm focus:outline-none focus:border-accent transition-colors" placeholder="opcjonalnie" />
        </Field>

        <h4 className="font-display uppercase text-base pt-2">Zasady użytkowania i klauzule chroniące</h4>
        <div className="space-y-2">
          {DEFAULT_CLAUSES.map((c) => (
            <label key={c.key} className="flex items-start gap-3 text-sm cursor-pointer" data-testid={`clause-${c.key}`}>
              <input type="checkbox" checked={clauses[c.key] ?? false} onChange={(e) => setClauses({ ...clauses, [c.key]: e.target.checked })} className="mt-1 accent-[#b5381f]" />
              <span>
                {c.label}
                <span className="block text-xs text-ink/55 mt-0.5">{c.hint}</span>
              </span>
            </label>
          ))}
          {clauses.max_persons && (
            <div className="pl-7 max-w-xs">
              <Field label="Maksymalna liczba osób w lokalu"><TextInput testid="lease-persons" value={f.persons_count} onChange={set("persons_count")} placeholder="2" /></Field>
            </div>
          )}

          {/* Własne klauzule z przyciskiem Usuń */}
          {customClauses.map((c) => (
            <div key={c.key} className="flex items-center justify-between text-sm bg-gray-50 p-2 rounded border border-gray-100">
              <label className="flex items-center gap-3 cursor-pointer flex-grow">
                <input type="checkbox" checked={clauses[c.key] ?? true} onChange={(e) => setClauses({ ...clauses, [c.key]: e.target.checked })} className="mt-1 accent-[#b5381f]" />
                <span className="text-gray-900 font-medium">{c.label} <span className="text-xs text-gray-500">(Własna)</span></span>
              </label>
              <button type="button" onClick={() => handleDeleteCustomClause(c.key)} className="text-red-600 hover:text-red-800 text-xs px-2 py-1 font-semibold">
                ✕ Usuń
              </button>
            </div>
          ))}
        </div>

        {/* Pole do wpisywania nowej zasady */}
        <div className="pt-2 flex gap-2">
          <input
            type="text"
            value={newClauseLabel}
            onChange={(e) => setNewClauseLabel(e.target.value)}
            placeholder="Dopisz własną zasadę/klauzulę..."
            className="border border-ink/20 px-3 py-2 rounded text-sm flex-grow focus:outline-none focus:border-accent"
          />
          <button type="button" onClick={handleAddCustomClause} className="bg-ink text-white px-4 py-2 rounded text-sm hover:bg-ink/80">
            Dodaj zasadę
          </button>
        </div>

        {clauses.no_smoking && (
          <div className="pl-7 max-w-xs pt-2">
            <Field label="Kara umowna za złamanie zakazu palenia (PLN)"><TextInput testid="lease-smoking-penalty" value={f.smoking_penalty} onChange={set("smoking_penalty")} /></Field>
          </div>
        )}

        <h4 className="font-display uppercase text-base pt-2">Podpisy stron</h4>
        <div className="text-xs text-ink/85 bg-amber-50 border border-amber-300 rounded px-4 py-3 leading-relaxed" data-testid="lease-signature-warning">
          <b>Uwaga:</b> podpis narysowany na ekranie <b>nie jest kwalifikowanym podpisem elektronicznym</b> i nie zastępuje formy pisemnej umowy.
          Umowę najmu <b>wydrukuj i podpisz odręcznie</b> (obie strony). Jest to ważne, bo umowa na czas dłuższy niż rok bez formy pisemnej
          jest traktowana jako zawarta na czas nieoznaczony, a najem okazjonalny bez formy pisemnej jest nieważny. Podpisy poniżej są opcjonalne
          i mają znaczenie wyłącznie poglądowe.
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <SignatureField label="Podpis Wynajmującego" testid="lease-landlord-signature" onChange={setLandlordSig} />
          <SignatureField label="Podpis Najemcy" testid="lease-tenant-signature" onChange={setTenantSig} />
        </div>
      </div>

      <button type="submit" disabled={busy} data-testid="lease-generate-button" className="mt-8 inline-flex items-center gap-2 bg-accent text-white font-display uppercase tracking-wider text-base px-8 py-4 rounded hover:bg-accent-dark disabled:opacity-50">
        <FileText size={18} /> {busy ? "Generowanie..." : "Generuj Umowę PDF"}
      </button>
    </form>
  );
}