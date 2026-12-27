import { useState, useEffect } from "react";
import axios from "axios";
import { toast } from "sonner";
import { Link } from "react-router-dom";
import { Building2, Plus, Trash2, Save, Pencil, X, FolderOpen } from "lucide-react";
import { Field, TextInput, SectionTitle } from "@/components/FormBits";
import { formatApiError } from "@/context/AuthContext";

const API = `${process.env.REACT_APP_BACKEND_URL}/api`;
const ID_TYPES = ["PESEL", "NIP", "Dowód osobisty"];

// "PESEL: 123" -> { type: "PESEL", number: "123" }; numer bez rodzaju zostaje bez zmian
const parseId = (raw) => {
  const str = raw || "";
  for (const t of ID_TYPES) {
    if (str.startsWith(`${t}: `)) return { type: t, number: str.slice(t.length + 2) };
  }
  return { type: "", number: str };
};

const EMPTY_FORM = {
  address: "", city: "", area: "", rooms: "", kw: "", tenant: "", rent: "", deposit: "",
  elec_num: "", water_cold_num: "", water_hot_num: "", gas_num: "",
  furniture: "", appliances: "", keys_count: "", remotes_count: "",
  walls: "", floors: "", doors_windows: "", installations: "",
  tenant_phone: "", tenant_email: "", tenant_address: "", tenant_account: "",
};

const AREA_CLASS = "w-full bg-white border border-ink/20 rounded px-4 py-2.5 text-sm focus:outline-none focus:border-accent transition-colors";
const SECTION_CLASS = "mt-5 border border-ink/10 rounded";
const SUMMARY_CLASS = "cursor-pointer select-none px-4 py-3 text-xs uppercase tracking-wider font-bold text-ink/70 hover:text-ink";

export default function PropertiesPage() {
  const [properties, setProperties] = useState([]);
  const [arrears, setArrears] = useState({});
  const [form, setForm] = useState(EMPTY_FORM);
  const [editingId, setEditingId] = useState(null);
  const [loading, setLoading] = useState(true);
  const [profile, setProfile] = useState({ name: "", id_number: "", city: "", address: "", bank_account: "" });
  const [idType, setIdType] = useState("PESEL");
  const [idNumber, setIdNumber] = useState("");
  const [savingProfile, setSavingProfile] = useState(false);
  const [tenantNew, setTenantNew] = useState({});

  useEffect(() => {
    axios.get(`${API}/rent/overview`, { withCredentials: true })
      .then((res) => {
        const m = {};
        const t = {};
        (res.data.properties || []).forEach((p) => {
          if (p.tracking?.enabled) m[p.id] = p.arrears;
          if (p.tenant_new) t[p.id] = p.tenant_new;
        });
        setArrears(m);
        setTenantNew(t);
      })
      .catch(() => setArrears({}));
  }, []);

  const load = () =>
    axios.get(`${API}/properties`, { withCredentials: true })
      .then((res) => setProperties(Array.isArray(res.data) ? res.data : []))
      .catch(() => {
        toast.error("Nie udało się wczytać lokali");
        setProperties([]);
      })
      .finally(() => setLoading(false));

  useEffect(() => {
    load();
    axios.get(`${API}/profile`, { withCredentials: true })
      .then((res) => {
        const data = { name: "", id_number: "", city: "", address: "", bank_account: "", ...(res.data || {}) };
        setProfile(data);
        const parsed = parseId(data.id_number);
        setIdType(parsed.type || (parsed.number ? "" : "PESEL"));
        setIdNumber(parsed.number);
      })
      .catch(() => {});
  }, []);

  const saveProfile = async (e) => {
    e.preventDefault();
    setSavingProfile(true);
    try {
      const num = idNumber.trim();
      const composed = num ? (idType ? `${idType}: ${num}` : num) : "";
      await axios.put(`${API}/profile`, { ...profile, id_number: composed }, { withCredentials: true });
      toast.success("Twoje dane zapisane. Będą podstawiane do dokumentów.");
    } catch (err) {
      toast.error(formatApiError(err.response?.data?.detail));
    } finally {
      setSavingProfile(false);
    }
  };

  const addProperty = async (e) => {
    e.preventDefault();
    try {
      if (editingId) {
        await axios.put(`${API}/properties/${editingId}`, form, { withCredentials: true });
        toast.success("Zmiany zapisane.");
      } else {
        await axios.post(`${API}/properties`, form, { withCredentials: true });
        toast.success("Lokal dodany do teczki.");
      }
      setForm(EMPTY_FORM);
      setEditingId(null);
      load();
    } catch (err) {
      toast.error(formatApiError(err.response?.data?.detail));
    }
  };

  const startEdit = (p) => {
    const next = { ...EMPTY_FORM };
    Object.keys(EMPTY_FORM).forEach((k) => { next[k] = p[k] || ""; });
    next.tenant = p.tenant && p.tenant !== "Brak najemcy" ? p.tenant : "";
    next.rent = p.rent && p.rent !== "0" ? p.rent : "";
    setForm(next);
    setEditingId(p.id);
    document.querySelector('[data-testid="property-form"]')?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  const cancelEdit = () => {
    setForm(EMPTY_FORM);
    setEditingId(null);
  };

  const removeProperty = async (id) => {
    try {
      await axios.delete(`${API}/properties/${id}`, { withCredentials: true });
      toast.success("Lokal usunięty.");
      if (editingId === id) cancelEdit();
      setProperties((p) => (Array.isArray(p) ? p.filter((x) => x.id !== id) : []));
    } catch (err) {
      toast.error(formatApiError(err.response?.data?.detail));
    }
  };

  const safeProperties = Array.isArray(properties) ? properties : [];
  const setF = (k) => (e) => setForm({ ...form, [k]: e.target.value });

  return (
    <div data-testid="properties-page">
      <SectionTitle>Wirtualna Teczka Nieruchomości</SectionTitle>
      <p className="text-sm text-ink/60 mb-8">Zapisz swoje dane i lokale raz. Umowa i protokół uzupełnią je same.</p>

      <form onSubmit={saveProfile} data-testid="profile-form" className="bg-white border border-ink/10 rounded p-6 mb-8">
        <h3 className="font-display uppercase text-base mb-1">Moje dane (Wynajmujący)</h3>
        <p className="text-xs text-ink/60 mb-4">
          Te dane będą wstawiane do umów i protokołów. Identyfikator (np. PESEL) jest opcjonalny. Jeśli nie chcesz go
          zapisywać na koncie, zostaw to pole puste i wpisuj go przy dokumencie.
        </p>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <Field label="Imię i nazwisko / Firma"><TextInput testid="profile-name" value={profile.name} onChange={(e) => setProfile({ ...profile, name: e.target.value })} /></Field>
          <Field label="Identyfikator (opcjonalnie)">
            <div className="flex gap-2">
              <select
                data-testid="profile-id-type"
                value={idType}
                onChange={(e) => setIdType(e.target.value)}
                className="bg-white border border-ink/20 rounded px-3 py-2.5 text-sm focus:outline-none focus:border-accent"
              >
                <option value="">— rodzaj —</option>
                {ID_TYPES.map((t) => <option key={t} value={t}>{t}</option>)}
              </select>
              <TextInput testid="profile-id" placeholder="numer" value={idNumber} onChange={(e) => setIdNumber(e.target.value)} />
            </div>
          </Field>
          <Field label="Miejscowość (domyślna)"><TextInput testid="profile-city" placeholder="Warszawa" value={profile.city} onChange={(e) => setProfile({ ...profile, city: e.target.value })} /></Field>
          <Field label="Adres korespondencyjny (do pism)"><TextInput testid="profile-address" placeholder="ul. Przykładowa 1, 00-001 Warszawa" value={profile.address || ""} onChange={(e) => setProfile({ ...profile, address: e.target.value })} /></Field>
          <Field label="Numer rachunku do wpłat (opcjonalnie)"><TextInput testid="profile-bank" placeholder="PL00 0000 0000 0000 0000 0000 0000" value={profile.bank_account || ""} onChange={(e) => setProfile({ ...profile, bank_account: e.target.value })} /></Field>
        </div>
        <button type="submit" disabled={savingProfile} data-testid="profile-save-button" className="mt-5 inline-flex items-center gap-2 bg-ink text-ground text-xs uppercase tracking-wider font-bold px-6 py-3 rounded hover:bg-coal transition-colors disabled:opacity-50">
          <Save size={15} /> {savingProfile ? "Zapisywanie..." : "Zapisz moje dane"}
        </button>
      </form>

      <form onSubmit={addProperty} data-testid="property-form" className="bg-white border border-ink/10 rounded p-6 mb-8">
        <h3 className="font-display uppercase text-base mb-4">{editingId ? "Edytuj lokal" : "Dodaj lokal"}</h3>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <Field label="Adres lokalu" testid="prop-address"><TextInput required testid="prop-address-input" placeholder="np. ul. Przykładowa 12/4" value={form.address} onChange={setF("address")} /></Field>
          <Field label="Miejscowość" testid="prop-city"><TextInput testid="prop-city-input" placeholder="Warszawa" value={form.city} onChange={setF("city")} /></Field>
          <Field label="Numer księgi wieczystej (KW)" testid="prop-kw"><TextInput testid="prop-kw-input" placeholder="np. KR1P/00012345/6" value={form.kw} onChange={setF("kw")} /></Field>
          <Field label="Metraż (m²)" testid="prop-area"><TextInput testid="prop-area-input" placeholder="45" value={form.area} onChange={setF("area")} /></Field>
          <Field label="Liczba pokoi" testid="prop-rooms"><TextInput testid="prop-rooms-input" placeholder="2" value={form.rooms} onChange={setF("rooms")} /></Field>
          <Field label="Najemca" testid="prop-tenant"><TextInput testid="prop-tenant-input" placeholder="Imię i nazwisko" value={form.tenant} onChange={setF("tenant")} /></Field>
          <Field label="Czynsz (PLN)" testid="prop-rent"><TextInput testid="prop-rent-input" placeholder="2500" value={form.rent} onChange={setF("rent")} /></Field>
          <Field label="Kaucja (PLN)" testid="prop-deposit"><TextInput testid="prop-deposit-input" placeholder="2500" value={form.deposit} onChange={setF("deposit")} /></Field>
        </div>

        <details key={`n-${editingId || "new"}`} className={SECTION_CLASS} open={!!editingId} data-testid="prop-section-tenant">
          <summary className={SUMMARY_CLASS}>Karta najemcy: kontakt i adres</summary>
          <div className="px-4 pb-4 space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <Field label="Telefon"><TextInput testid="prop-tenant-phone" value={form.tenant_phone} onChange={setF("tenant_phone")} placeholder="600 100 200" /></Field>
              <Field label="E-mail"><TextInput testid="prop-tenant-email" value={form.tenant_email} onChange={setF("tenant_email")} placeholder="najemca@example.com" /></Field>
              <Field label="Adres korespondencyjny najemcy"><TextInput testid="prop-tenant-address" value={form.tenant_address} onChange={setF("tenant_address")} placeholder="gdy inny niż adres lokalu" /></Field>
              <Field label="Rachunek najemcy do zwrotu kaucji"><TextInput testid="prop-tenant-account" value={form.tenant_account} onChange={setF("tenant_account")} /></Field>
            </div>
            <p className="text-xs text-ink/55 leading-relaxed">
              Dane są opcjonalne i służą do uzupełniania pism i rozliczenia kaucji. Nie zapisujemy numeru PESEL ani dokumentu tożsamości najemcy,
              te dane wpisujesz tylko przy generowaniu dokumentu. Wpisując dane najemcy, odpowiadasz za to, że masz do tego podstawę.
            </p>
          </div>
        </details>

        <details key={`m-${editingId || "new"}`} className={SECTION_CLASS} open={!!editingId} data-testid="prop-section-meters">
          <summary className={SUMMARY_CLASS}>Numery liczników</summary>
          <div className="px-4 pb-4 grid grid-cols-1 md:grid-cols-2 gap-4">
            <Field label="Energia elektryczna"><TextInput testid="prop-elec-num" value={form.elec_num} onChange={setF("elec_num")} /></Field>
            <Field label="Woda zimna"><TextInput testid="prop-water-cold-num" value={form.water_cold_num} onChange={setF("water_cold_num")} /></Field>
            <Field label="Woda ciepła"><TextInput testid="prop-water-hot-num" value={form.water_hot_num} onChange={setF("water_hot_num")} /></Field>
            <Field label="Gaz"><TextInput testid="prop-gas-num" value={form.gas_num} onChange={setF("gas_num")} /></Field>
          </div>
        </details>

        <details key={`e-${editingId || "new"}`} className={SECTION_CLASS} open={!!editingId} data-testid="prop-section-equipment">
          <summary className={SUMMARY_CLASS}>Wyposażenie i klucze</summary>
          <div className="px-4 pb-4 space-y-4">
            <Field label="Meble i wyposażenie">
              <textarea data-testid="prop-furniture" rows={2} value={form.furniture} onChange={setF("furniture")} className={AREA_CLASS} placeholder="np. sofa 3-os., stół + 4 krzesła, szafa, łóżko 160x200" />
            </Field>
            <Field label="Sprzęt AGD/RTV (marki, stan)">
              <textarea data-testid="prop-appliances" rows={2} value={form.appliances} onChange={setF("appliances")} className={AREA_CLASS} placeholder='np. lodówka Samsung, pralka Bosch, TV LG 43"' />
            </Field>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <Field label="Komplety kluczy"><TextInput testid="prop-keys" value={form.keys_count} onChange={setF("keys_count")} /></Field>
              <Field label="Liczba pilotów"><TextInput testid="prop-remotes" value={form.remotes_count} onChange={setF("remotes_count")} /></Field>
            </div>
          </div>
        </details>

        <details key={`t-${editingId || "new"}`} className={SECTION_CLASS} open={!!editingId} data-testid="prop-section-condition">
          <summary className={SUMMARY_CLASS}>Stan techniczny lokalu (stan wyjściowy)</summary>
          <div className="px-4 pb-4 grid grid-cols-1 md:grid-cols-2 gap-4">
            <Field label="Ściany i sufity"><TextInput testid="prop-walls" value={form.walls} onChange={setF("walls")} placeholder="np. świeżo malowane, bez zarysowań" /></Field>
            <Field label="Podłogi"><TextInput testid="prop-floors" value={form.floors} onChange={setF("floors")} /></Field>
            <Field label="Okna i drzwi"><TextInput testid="prop-doors" value={form.doors_windows} onChange={setF("doors_windows")} /></Field>
            <Field label="Instalacje"><TextInput testid="prop-installations" value={form.installations} onChange={setF("installations")} /></Field>
          </div>
        </details>

        <div className="mt-5 flex flex-wrap items-center gap-3">
          <button type="submit" data-testid="prop-add-button" className="inline-flex items-center gap-2 bg-ink text-ground text-xs uppercase tracking-wider font-bold px-6 py-3 rounded hover:bg-coal transition-colors">
            {editingId ? <><Save size={15} /> Zapisz zmiany</> : <><Plus size={15} /> Dodaj lokal</>}
          </button>
          {editingId && (
            <button type="button" onClick={cancelEdit} data-testid="prop-cancel-edit" className="inline-flex items-center gap-2 border border-ink/30 text-ink text-xs uppercase tracking-wider font-bold px-6 py-3 rounded hover:border-ink transition-colors">
              <X size={15} /> Anuluj
            </button>
          )}
        </div>
      </form>

      {loading ? (
        <div className="text-sm text-ink/50">Wczytywanie...</div>
      ) : safeProperties.length === 0 ? (
        <div className="border border-dashed border-ink/25 rounded p-10 text-center text-sm text-ink/60" data-testid="properties-empty">
          Brak zapisanych lokali. Dodaj pierwszy lokal powyżej.
        </div>
      ) : (
        <div className="space-y-3" data-testid="properties-list">
          {safeProperties.map((p) => (
            <div key={p.id} data-testid={`property-card-${p.id}`} className="bg-white border border-ink/10 rounded p-5 flex items-center gap-4 hover:border-ink/30 transition-colors">
              <div className="w-11 h-11 rounded bg-cream flex items-center justify-center shrink-0">
                <Building2 size={20} className="text-accent" />
              </div>
              <div className="flex-1 min-w-0">
                <Link to={`/panel/lokal/${p.id}`} data-testid={`property-open-${p.id}`} className="block font-semibold text-sm truncate hover:text-accent">{p.address}{p.city ? `, ${p.city}` : ""}</Link>
                <div className="text-xs text-ink/60 mt-0.5 font-mono-num">
                  Najemca: {p.tenant} · Czynsz: {p.rent} PLN
                  {p.deposit ? ` · Kaucja: ${p.deposit} PLN` : ""}
                  {p.area ? ` · ${p.area} m²` : ""}
                </div>
                {(p.tenant_phone || p.tenant_email) && (
                  <div className="text-xs text-ink/50 mt-0.5">
                    {[p.tenant_phone, p.tenant_email].filter(Boolean).join(" · ")}
                  </div>
                )}
                {tenantNew[p.id] > 0 && (
                  <Link to={`/panel/lokal/${p.id}`} data-testid="property-tenant-badge" className="inline-block mt-1 mr-2 text-xs font-semibold bg-accent text-white px-2 py-0.5 rounded">
                    Nowe zgłoszenia od najemcy: {tenantNew[p.id]}
                  </Link>
                )}
                {arrears[p.id] && arrears[p.id].count > 0 && (
                  <Link to="/panel/czynsze" data-testid="property-arrears-badge" className="inline-block mt-1 text-xs font-semibold bg-red-100 text-red-800 px-2 py-0.5 rounded">
                    Zaległość {Number(arrears[p.id].total).toLocaleString("pl-PL")} zł ({arrears[p.id].count} mies.)
                  </Link>
                )}
                {arrears[p.id] && arrears[p.id].count === 0 && arrears[p.id].unconfirmed_count > 0 && (
                  <Link to="/panel/czynsze" data-testid="property-unconfirmed-badge" className="inline-block mt-1 text-xs bg-amber-100 text-amber-800 px-2 py-0.5 rounded">
                    Czynsz do potwierdzenia
                  </Link>
                )}
                {p.lease_terms && (
                  <div className="text-xs text-accent mt-0.5" data-testid="property-has-terms">Zapisane warunki umowy (do skopiowania)</div>
                )}
              </div>
              <Link to={`/panel/lokal/${p.id}`} data-testid={`property-folder-${p.id}`} className="hidden sm:inline-flex items-center gap-1.5 border border-ink/20 text-xs font-semibold px-3 py-2 rounded hover:border-accent hover:text-accent transition-colors">
                <FolderOpen size={15} /> Teczka i liczniki
              </Link>
              <Link to={`/panel/lokal/${p.id}`} className="sm:hidden text-ink/40 hover:text-accent transition-colors p-2" aria-label="Teczka lokalu i liczniki">
                <FolderOpen size={17} />
              </Link>
              <button type="button" onClick={() => startEdit(p)} data-testid={`property-edit-${p.id}`} className="text-ink/40 hover:text-accent transition-colors p-2" aria-label="Edytuj lokal">
                <Pencil size={17} />
              </button>
              <button type="button" onClick={() => removeProperty(p.id)} data-testid={`property-delete-${p.id}`} className="text-ink/40 hover:text-accent transition-colors p-2" aria-label="Usuń lokal">
                <Trash2 size={17} />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}