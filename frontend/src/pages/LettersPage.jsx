import { useState, useEffect, useRef } from "react";
import { useSearchParams } from "react-router-dom";
import { Mail } from "lucide-react";
import { Field, TextInput, SectionTitle } from "@/components/FormBits";
import { downloadPdf } from "@/lib/pdf";
import PropertyPicker from "@/components/PropertyPicker";
import SignatureField from "@/components/SignatureField";
import { useSavedData, todayPl, hasValue } from "@/lib/useSavedData";

const KINDS = [
  { id: "aneks", label: "Aneks do umowy", file: "aneks-do-umowy.pdf" },
  { id: "wezwanie", label: "Wezwanie do zapłaty", file: "wezwanie-do-zaplaty.pdf" },
  { id: "podwyzka", label: "Podwyżka czynszu", file: "wypowiedzenie-wysokosci-czynszu.pdf" },
  { id: "wypowiedzenie", label: "Wypowiedzenie umowy", file: "wypowiedzenie-umowy-najmu.pdf" },
];

const SELECT_CLASS = "w-full bg-white border border-ink/20 rounded px-4 py-2.5 text-sm focus:outline-none focus:border-accent transition-colors";
const AREA_CLASS = SELECT_CLASS;

const INITIAL = {
  city: "", date: "", address: "", lease_date: "",
  landlord_name: "", landlord_address: "", tenant_name: "", tenant_address: "",
  occasional: false,
  // aneks
  annex_no: "1", new_rent: "", rent_from: "", new_end_date: "", other_changes: "",
  // wezwanie
  amount: "", title: "", due_days: "7", bank_account: "", interest: true, warn_termination: false,
  // wypowiedzenie
  from_party: "landlord", reason: "arrears", reason_text: "", warning_date: "", arrears_info: "", end_date: "", extra: "",
  // podwyżka czynszu
  old_rent: "", raise_reason: "",
};

// Pierwszy dzień miesiąca po upływie 3 miesięcy od daty pisma (DD.MM.RRRR): wypowiedzenie czynszu na 3 miesiące, na koniec miesiąca
function rentIncreaseFrom(dateStr) {
  const m = /^(\d{1,2})\.(\d{1,2})\.(\d{4})$/.exec((dateStr || "").trim());
  if (!m) return "";
  const d = new Date(Number(m[3]), Number(m[2]) - 1 + 4, 1);
  const pad = (n) => String(n).padStart(2, "0");
  return `${pad(d.getDate())}.${pad(d.getMonth() + 1)}.${d.getFullYear()}`;
}

// Ostatni dzień miesiąca następującego po miesiącu daty (DD.MM.RRRR) – wypowiedzenie "na miesiąc naprzód, na koniec miesiąca"
function endOfNextMonth(dateStr) {
  const m = /^(\d{1,2})\.(\d{1,2})\.(\d{4})$/.exec((dateStr || "").trim());
  if (!m) return "";
  const d = new Date(Number(m[3]), Number(m[2]) - 1 + 2, 0);
  const pad = (n) => String(n).padStart(2, "0");
  return `${pad(d.getDate())}.${pad(d.getMonth() + 1)}.${d.getFullYear()}`;
}

// Instrukcja "jak podpisać i wysłać" dla każdego rodzaju pisma
const HOW_TO = {
  aneks: [
    "Wydrukuj aneks w dwóch egzemplarzach.",
    "Wynajmujący i najemca podpisują oba egzemplarze odręcznie, w tym samym czasie, w polach „Wynajmujący” i „Najemca”.",
    "Każda ze stron zabiera po jednym podpisanym egzemplarzu.",
    "Aneks zaczyna obowiązywać z dniem podpisania przez obie strony. Nie ma tu pola potwierdzenia odbioru.",
  ],
  jednostronne: [
    "Wydrukuj pismo w dwóch egzemplarzach i podpisz oba odręcznie w polu po lewej (nadawca).",
    "Osobiście: adresat wpisuje datę i podpis w polu „Potwierdzenie odbioru” na obu egzemplarzach. Jeden zabiera, drugi zostaje u Ciebie jako dowód.",
    "Pocztą: wyślij list polecony za potwierdzeniem odbioru. Pole odbioru zostaje puste, a dowodem jest potwierdzenie z poczty. Zachowaj kopię pisma i dowód nadania.",
    "Terminy (np. 7 dni, 3 miesiące, miesiąc) liczą się od dnia doręczenia, a nie od daty na piśmie.",
    "Jeśli adresat odmawia odbioru lub podpisu, wyślij pismo pocztą. Przy wypowiedzeniu warto skonsultować doręczenie z prawnikiem.",
  ],
};

function HowTo({ kind }) {
  const steps = kind === "aneks" ? HOW_TO.aneks : HOW_TO.jednostronne;
  return (
    <details key={kind} open className="mb-4 border border-ink/10 rounded bg-white" data-testid="letter-howto">
      <summary className="cursor-pointer select-none px-4 py-3 text-xs uppercase tracking-wider font-bold text-ink/70 hover:text-ink">
        Jak to podpisać i wysłać
      </summary>
      <ol className="list-decimal pl-9 pr-4 pb-4 space-y-1.5 text-xs text-ink/80 leading-relaxed">
        {steps.map((t) => <li key={t}>{t}</li>)}
      </ol>
    </details>
  );
}

function Note({ children }) {
  return (
    <div className="text-xs text-ink/70 bg-cream/60 border border-ink/10 rounded px-4 py-3 leading-relaxed">{children}</div>
  );
}

export default function LettersPage() {
  const [kind, setKind] = useState("wezwanie");
  const [f, setF] = useState(INITIAL);
  const [busy, setBusy] = useState(false);
  const [landlordSig, setLandlordSig] = useState(null);
  const [tenantSig, setTenantSig] = useState(null);
  const { profile, properties } = useSavedData();
  const [searchParams] = useSearchParams();
  const appliedRef = useRef(false);
  const set = (k) => (e) => setF((prev) => ({ ...prev, [k]: e.target.value }));

  // Pola podpisu są osobne dla każdego pisma, więc przy zmianie rodzaju pisma czyścimy zapamiętane podpisy
  useEffect(() => {
    setLandlordSig(null);
    setTenantSig(null);
  }, [kind, f.from_party]);
  const setBool = (k) => (e) => setF((prev) => ({ ...prev, [k]: e.target.checked }));

  useEffect(() => {
    if (!profile) return;
    setF((prev) => ({
      ...prev,
      landlord_name: prev.landlord_name || profile.name || "",
      landlord_address: prev.landlord_address || profile.address || "",
      bank_account: prev.bank_account || profile.bank_account || "",
      city: prev.city || profile.city || "",
      date: prev.date || todayPl(),
    }));
  }, [profile]);

  const pickProperty = (p) => {
    setF((prev) => ({
      ...prev,
      address: p.address || prev.address,
      tenant_name: hasValue(p.tenant) ? p.tenant : prev.tenant_name,
      tenant_address: p.tenant_address || prev.tenant_address,
      occasional: p.lease_terms ? !!p.lease_terms.occasional : prev.occasional,
    }));
  };

  // Wejście z zakładki Czynsze: ?kind=wezwanie&property=ID&amount=2400&title=...&warn=1
  useEffect(() => {
    const k = searchParams.get("kind");
    if (k && KINDS.some((x) => x.id === k)) setKind(k);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const pid = searchParams.get("property");
    if (!pid || appliedRef.current || properties.length === 0) return;
    const p = properties.find((x) => x.id === pid);
    if (!p) return;
    appliedRef.current = true;
    pickProperty(p);
    const amount = (searchParams.get("amount") || "").replace(".", ",");
    const title = searchParams.get("title") || "";
    const info = searchParams.get("info") || "";
    setF((prev) => ({
      ...prev,
      ...(amount ? { amount } : {}),
      ...(title ? { title } : {}),
      ...(searchParams.get("warn") === "1" ? { warn_termination: true } : {}),
      ...(searchParams.get("reason") === "arrears" ? { reason: "arrears", from_party: "landlord" } : {}),
      ...(info ? { arrears_info: info } : {}),
    }));
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [properties]);

  const generate = async (e) => {
    e.preventDefault();
    setBusy(true);
    try {
      const k = KINDS.find((x) => x.id === kind);
      await downloadPdf(
        "/documents/letter",
        { ...f, kind, landlord_signature: landlordSig, tenant_signature: tenantSig },
        k.file,
      );
    } finally {
      setBusy(false);
    }
  };

  const landlordTermination = kind === "wypowiedzenie" && f.from_party === "landlord";

  return (
    <form onSubmit={generate} data-testid="letters-page">
      <SectionTitle>Gotowe Pisma</SectionTitle>
      <p className="text-sm text-ink/60 mb-6">
        Aneks do umowy, wezwanie do zapłaty i wypowiedzenie. Dane wynajmującego, lokalu i najemcy uzupełniają się same.
      </p>

      <div className="flex flex-wrap gap-2 mb-6" role="tablist" data-testid="letters-tabs">
        {KINDS.map((k) => (
          <button
            key={k.id}
            type="button"
            role="tab"
            aria-selected={kind === k.id}
            data-testid={`letters-tab-${k.id}`}
            onClick={() => setKind(k.id)}
            className={`px-5 py-2.5 rounded text-xs uppercase tracking-wider font-bold border transition-colors ${
              kind === k.id ? "bg-ink text-ground border-ink" : "bg-white text-ink/70 border-ink/20 hover:border-ink"
            }`}
          >
            {k.label}
          </button>
        ))}
      </div>

      <div className="bg-white border border-ink/10 rounded p-6 space-y-5">
        <PropertyPicker properties={properties} onPick={pickProperty} />
        <label className="flex items-start gap-3 text-xs text-ink/70 cursor-pointer mt-3">
          <input type="checkbox" data-testid="letters-occasional" checked={f.occasional} onChange={setBool("occasional")} className="mt-0.5" />
          <span>Ten lokal jest wynajęty w trybie <b>najmu okazjonalnego</b> (przy najmie okazjonalnym obowiązują inne przepisy niż przy zwykłym).</span>
        </label>
        {f.occasional && kind === "podwyzka" && (
          <div className="mt-3 text-xs text-red-900 bg-red-50 border border-red-300 rounded px-4 py-3 leading-relaxed" data-testid="occasional-raise-block">
            W najmie okazjonalnym przepisy o wypowiedzeniu wysokości czynszu (art. 8a), na których opiera się to pismo, się nie stosują.
            Zmianę czynszu ustal <b>aneksem</b> podpisanym przez obie strony (zakładka „Aneks do umowy”).
          </div>
        )}
        {f.occasional && kind === "wypowiedzenie" && (
          <div className="mt-3 text-xs text-ink/80 bg-amber-50 border border-amber-300 rounded px-4 py-3 leading-relaxed" data-testid="occasional-termination-note">
            Przy najmie okazjonalnym wynajmujący może wypowiedzieć umowę tylko z przyczyn wskazanych w ustawie (art. 11 ust. 2 pkt 1–3). Gdy najem się zakończy,
            a najemca nie wyprowadza się, użyj w zakładce „Pakiet dla notariusza” dokumentu „Żądanie opróżnienia lokalu”.
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <Field label="Miejscowość"><TextInput required testid="letter-city" value={f.city} onChange={set("city")} placeholder="Warszawa" /></Field>
          <Field label="Data pisma"><TextInput required testid="letter-date" value={f.date} onChange={set("date")} placeholder="01.03.2026" /></Field>
        </div>
        <Field label="Adres lokalu"><TextInput required testid="letter-address" value={f.address} onChange={set("address")} /></Field>
        <Field label="Data zawarcia umowy najmu"><TextInput required testid="letter-lease-date" value={f.lease_date} onChange={set("lease_date")} placeholder="01.03.2025" /></Field>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <Field label="Wynajmujący (imię i nazwisko / firma)"><TextInput required testid="letter-landlord" value={f.landlord_name} onChange={set("landlord_name")} /></Field>
          {kind !== "aneks" && (
            <Field label="Adres wynajmującego"><TextInput testid="letter-landlord-address" value={f.landlord_address} onChange={set("landlord_address")} placeholder="Zapisz go raz w Moje lokale → Moje dane" /></Field>
          )}
          <Field label="Najemca (imię i nazwisko)"><TextInput required testid="letter-tenant" value={f.tenant_name} onChange={set("tenant_name")} /></Field>
          {kind !== "aneks" && (
            <Field label="Adres najemcy (puste = adres lokalu)"><TextInput testid="letter-tenant-address" value={f.tenant_address} onChange={set("tenant_address")} /></Field>
          )}
        </div>

        {kind === "aneks" && (
          <>
            <h4 className="font-display uppercase text-base pt-2">Co się zmienia? (wypełnij to, co potrzebne)</h4>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <Field label="Numer aneksu"><TextInput testid="annex-no" value={f.annex_no} onChange={set("annex_no")} /></Field>
              <Field label="Nowy czynsz (PLN / mies.)"><TextInput testid="annex-rent" value={f.new_rent} onChange={set("new_rent")} placeholder="2600" /></Field>
              <Field label="Obowiązuje od dnia"><TextInput testid="annex-rent-from" value={f.rent_from} onChange={set("rent_from")} placeholder="01.01.2027" /></Field>
            </div>
            <Field label="Przedłużenie umowy do dnia"><TextInput testid="annex-end" value={f.new_end_date} onChange={set("new_end_date")} placeholder="28.02.2028" /></Field>
            <Field label="Inne zmiany (każda w osobnej linii)">
              <textarea data-testid="annex-other" rows={3} value={f.other_changes} onChange={set("other_changes")} className={AREA_CLASS} placeholder="np. Najemca może trzymać w lokalu psa." />
            </Field>
            <Note>
              Uwaga: przy <b>najmie okazjonalnym</b> zmiana okresu najmu zwykle wymaga ponownego dopełnienia formalności
              (oświadczenie notarialne najemcy o poddaniu się egzekucji, wskazanie lokalu do zamieszkania). Sprawdź to z notariuszem lub prawnikiem.
              Jeśli najemca <b>nie zgadza się</b> na podwyżkę czynszu, użyj zakładki „Podwyżka czynszu”. Aneks wymaga zgody obu stron.
            </Note>
          </>
        )}

        {kind === "wezwanie" && (
          <>
            <h4 className="font-display uppercase text-base pt-2">Zaległość</h4>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <Field label="Kwota do zapłaty (PLN)"><TextInput required testid="demand-amount" value={f.amount} onChange={set("amount")} placeholder="7500" /></Field>
              <Field label="Termin zapłaty (dni od otrzymania)"><TextInput testid="demand-days" value={f.due_days} onChange={set("due_days")} placeholder="7" disabled={f.warn_termination} /></Field>
            </div>
            <Field label="Tytuł zaległości"><TextInput required testid="demand-title" value={f.title} onChange={set("title")} placeholder="np. zaległy czynsz za październik, listopad i grudzień 2026" /></Field>
            <Field label="Numer konta do wpłaty (opcjonalnie)"><TextInput testid="demand-account" value={f.bank_account} onChange={set("bank_account")} placeholder="12 3456 7890 1234 5678 9012 3456" /></Field>
            <label className="flex items-start gap-3 text-sm cursor-pointer">
              <input type="checkbox" data-testid="demand-interest" checked={f.interest} onChange={setBool("interest")} className="mt-1" />
              <span>Dolicz odsetki ustawowe za opóźnienie</span>
            </label>
            <label className="flex items-start gap-3 text-sm cursor-pointer">
              <input type="checkbox" data-testid="demand-warn" checked={f.warn_termination} onChange={setBool("warn_termination")} className="mt-1" />
              <span>
                Zaległość obejmuje co najmniej <b>3 pełne okresy płatności</b>, więc dodaj uprzedzenie o zamiarze wypowiedzenia
                umowy i miesięczny dodatkowy termin (art. 11 ust. 2 pkt 2 ustawy o ochronie praw lokatorów).
              </span>
            </label>
            <Note>
              Wezwanie najlepiej wysłać <b>listem poleconym za potwierdzeniem odbioru</b> i zachować kopię oraz dowód nadania.
              Wypowiedzenie umowy z powodu zaległości jest skuteczne dopiero po takim pisemnym uprzedzeniu i upływie miesięcznego terminu.
            </Note>
          </>
        )}

        {kind === "podwyzka" && (
          <>
            <h4 className="font-display uppercase text-base pt-2">Nowy czynsz</h4>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <Field label="Obecny czynsz (PLN)"><TextInput testid="raise-old" value={f.old_rent} onChange={set("old_rent")} placeholder="2500" /></Field>
              <Field label="Nowy czynsz (PLN)"><TextInput required testid="raise-new" value={f.new_rent} onChange={set("new_rent")} placeholder="2700" /></Field>
              <Field label="Obowiązuje od dnia">
                <div className="flex gap-2">
                  <TextInput required testid="raise-from" value={f.rent_from} onChange={set("rent_from")} placeholder="01.04.2027" />
                  <button
                    type="button"
                    data-testid="raise-suggest-from"
                    onClick={() => setF((prev) => ({ ...prev, rent_from: rentIncreaseFrom(prev.date) }))}
                    className="shrink-0 border border-ink/30 rounded px-3 text-xs uppercase tracking-wider font-bold hover:border-ink transition-colors"
                    title="Pierwszy dzień miesiąca po upływie 3 miesięcy od daty pisma"
                  >
                    Wstaw
                  </button>
                </div>
              </Field>
            </div>
            <Field label="Przyczyna i kalkulacja podwyżki (zalecane)">
              <textarea data-testid="raise-reason" rows={3} value={f.raise_reason} onChange={set("raise_reason")} className={AREA_CLASS} placeholder="np. wzrost kosztów utrzymania lokalu, dostosowanie do stawek rynkowych" />
            </Field>
            <Note>
              <b>Zasady podwyżki czynszu w lokalu mieszkalnym:</b> wypowiedzenie dotychczasowej wysokości czynszu musi być <b>na piśmie</b>
              (inaczej jest nieważne), z terminem <b>3 miesięcy</b> (lub dłuższym, jeśli tak stanowi umowa), na koniec miesiąca kalendarzowego.
              Czynszu nie wolno podnosić <b>częściej niż co 6 miesięcy</b>, licząc od dnia, w którym poprzednia podwyżka zaczęła obowiązywać.
              Podwyżka, po której czynsz roczny przekroczy 3% wartości odtworzeniowej lokalu, wymaga uzasadnienia. Na żądanie najemcy musisz
              je przedstawić w ciągu 7 dni z kalkulacją. Najemca ma 2 miesiące na odmowę podwyżki (ze skutkiem rozwiązania najmu) albo na
              zakwestionowanie jej w sądzie. Przycisk „Wstaw” podpowiada pierwszy dzień miesiąca po upływie 3 miesięcy od daty pisma,
              ale liczy się dzień doręczenia. Wyślij pismo listem poleconym za potwierdzeniem odbioru.
            </Note>
          </>
        )}

        {kind === "wypowiedzenie" && (
          <>
            <h4 className="font-display uppercase text-base pt-2">Wypowiedzenie</h4>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <Field label="Kto wypowiada umowę?">
                <select data-testid="term-from" value={f.from_party} onChange={set("from_party")} className={SELECT_CLASS}>
                  <option value="landlord">Wynajmujący</option>
                  <option value="tenant">Najemca</option>
                </select>
              </Field>
              <Field label="Umowa rozwiązuje się z dniem">
                <div className="flex gap-2">
                  <TextInput required testid="term-end" value={f.end_date} onChange={set("end_date")} placeholder="31.01.2027" />
                  {landlordTermination && (
                    <button
                      type="button"
                      data-testid="term-suggest-end"
                      onClick={() => setF((prev) => ({ ...prev, end_date: endOfNextMonth(prev.date) }))}
                      className="shrink-0 border border-ink/30 rounded px-3 text-xs uppercase tracking-wider font-bold hover:border-ink transition-colors"
                      title="Koniec miesiąca następującego po dacie pisma"
                    >
                      Wstaw
                    </button>
                  )}
                </div>
              </Field>
            </div>

            {landlordTermination && (
              <>
                <Field label="Przyczyna wypowiedzenia (wymagana przez ustawę)">
                  <select data-testid="term-reason" value={f.reason} onChange={set("reason")} className={SELECT_CLASS}>
                    <option value="arrears">Zaległość w czynszu za co najmniej 3 pełne okresy płatności</option>
                    <option value="misuse">Używanie lokalu sprzecznie z umową / rażące naruszanie porządku</option>
                    <option value="sublease">Podnajem lub oddanie lokalu bez pisemnej zgody</option>
                    <option value="other">Inna przyczyna (wpisz poniżej)</option>
                  </select>
                </Field>
                {f.reason === "other" && (
                  <Field label="Opis przyczyny"><TextInput required testid="term-reason-text" value={f.reason_text} onChange={set("reason_text")} /></Field>
                )}
                {f.reason === "arrears" && (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <Field label="Data pisemnego uprzedzenia (wezwania)"><TextInput required testid="term-warning-date" value={f.warning_date} onChange={set("warning_date")} placeholder="15.11.2026" /></Field>
                    <Field label="Wysokość zaległości (opcjonalnie)"><TextInput testid="term-arrears" value={f.arrears_info} onChange={set("arrears_info")} placeholder="7500 PLN za X–XII 2026" /></Field>
                  </div>
                )}
                <Note>
                  Wynajmujący może wypowiedzieć najem lokalu mieszkalnego <b>tylko z przyczyn wskazanych w ustawie</b> o ochronie praw lokatorów
                  (art. 11), pismem z podaną przyczyną, zwykle na miesiąc naprzód, na koniec miesiąca. Przy zaległości najpierw wyślij
                  <b> wezwanie z uprzedzeniem</b> (zakładka „Wezwanie do zapłaty”) i poczekaj miesiąc. Przycisk „Wstaw” podpowiada koniec
                  miesiąca następującego po dacie pisma (liczy się dzień doręczenia). Wypowiedzenie z innej przyczyny może być nieskuteczne,
                  skonsultuj je z prawnikiem.
                </Note>
              </>
            )}
            {!landlordTermination && (
              <Note>
                Okres wypowiedzenia zależy od zapisów w Twojej umowie (przy umowie na czas nieokreślony zwykle 1-3 miesiące).
                Wpisz datę zgodną z umową.
              </Note>
            )}
            <Field label="Dodatkowe zdanie w piśmie (opcjonalnie)">
              <textarea data-testid="term-extra" rows={2} value={f.extra} onChange={set("extra")} className={AREA_CLASS} />
            </Field>
          </>
        )}
      </div>

      <h4 className="font-display uppercase text-base pt-8 pb-3">Podpis</h4>
      <div className="text-xs text-ink/85 bg-amber-50 border border-amber-300 rounded px-4 py-3 leading-relaxed mb-4" data-testid="letter-signature-warning">
        <b>Uwaga:</b> podpis narysowany na ekranie <b>nie jest kwalifikowanym podpisem elektronicznym</b> i nie zastępuje formy pisemnej.
        <b> Wydrukuj pismo, podpisz je odręcznie i wyślij listem poleconym za potwierdzeniem odbioru.</b>{" "}
        {kind === "wypowiedzenie" || kind === "podwyzka"
          ? "Wypowiedzenie przez wynajmującego i wypowiedzenie wysokości czynszu bez formy pisemnej są nieważne."
          : kind === "aneks"
            ? "Aneks zmienia umowę, więc powinien być podpisany odręcznie przez obie strony (przy najmie okazjonalnym i umowach na dłużej niż rok forma pisemna jest ważna)."
            : "Wezwanie na piśmie z potwierdzeniem odbioru jest dowodem w razie sporu. Podpis na ekranie jest tylko opcjonalny."}
      </div>
      <HowTo kind={kind} />
      <div className={`grid grid-cols-1 ${kind === "aneks" ? "md:grid-cols-2" : "md:max-w-md"} gap-4`}>
        {kind === "wypowiedzenie" && f.from_party === "tenant" ? (
          <SignatureField key={`t-${kind}-${f.from_party}`} label="Podpis najemcy (nadawcy)" testid="letter-tenant-signature" onChange={setTenantSig} />
        ) : (
          <SignatureField key={`l-${kind}-${f.from_party}`} label={kind === "aneks" ? "Podpis wynajmującego" : "Podpis wynajmującego (nadawcy)"} testid="letter-landlord-signature" onChange={setLandlordSig} />
        )}
        {kind === "aneks" && (
          <SignatureField key={`t2-${kind}`} label="Podpis najemcy" testid="letter-tenant-signature" onChange={setTenantSig} />
        )}
      </div>

      <p className="text-xs text-ink/50 mt-4">
        Pisma to szablony przygotowane na podstawie przepisów, nie porada prawna. W sprawach spornych lub o dużej kwocie skonsultuj treść z prawnikiem.
      </p>

      <button type="submit" disabled={busy || (kind === "podwyzka" && f.occasional)} data-testid="letter-generate-button" className="mt-6 inline-flex items-center gap-2 bg-accent text-white font-display uppercase tracking-wider text-base px-8 py-4 rounded hover:bg-accent-dark transition-colors disabled:opacity-50">
        <Mail size={18} /> {busy ? "Generowanie..." : "Generuj pismo PDF"}
      </button>
    </form>
  );
}