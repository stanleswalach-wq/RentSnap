import { useState, useEffect } from "react";
import axios from "axios";
import { toast } from "sonner";
import { Building2, Plus, Trash2, Save, Pencil, X } from "lucide-react";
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

const EMPTY_FORM = { address: "", city: "", area: "", tenant: "", rent: "", deposit: "" };

export default function PropertiesPage() {
  const [properties, setProperties] = useState([]);
  const [form, setForm] = useState(EMPTY_FORM);
  const [editingId, setEditingId] = useState(null);
  const [loading, setLoading] = useState(true);
  const [profile, setProfile] = useState({ name: "", id_number: "", city: "" });
  const [idType, setIdType] = useState("PESEL");
  const [idNumber, setIdNumber] = useState("");
  const [savingProfile, setSavingProfile] = useState(false);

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
        const data = { name: "", id_number: "", city: "", ...(res.data || {}) };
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
    setForm({
      address: p.address || "",
      city: p.city || "",
      area: p.area || "",
      tenant: p.tenant && p.tenant !== "Brak najemcy" ? p.tenant : "",
      rent: p.rent && p.rent !== "0" ? p.rent : "",
      deposit: p.deposit || "",
    });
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
          <Field label="Metraż (m²)" testid="prop-area"><TextInput testid="prop-area-input" placeholder="45" value={form.area} onChange={setF("area")} /></Field>
          <Field label="Najemca" testid="prop-tenant"><TextInput testid="prop-tenant-input" placeholder="Imię i nazwisko" value={form.tenant} onChange={setF("tenant")} /></Field>
          <Field label="Czynsz (PLN)" testid="prop-rent"><TextInput testid="prop-rent-input" placeholder="2500" value={form.rent} onChange={setF("rent")} /></Field>
          <Field label="Kaucja (PLN)" testid="prop-deposit"><TextInput testid="prop-deposit-input" placeholder="2500" value={form.deposit} onChange={setF("deposit")} /></Field>
        </div>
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
                <div className="font-semibold text-sm truncate">{p.address}{p.city ? `, ${p.city}` : ""}</div>
                <div className="text-xs text-ink/60 mt-0.5 font-mono-num">
                  Najemca: {p.tenant} · Czynsz: {p.rent} PLN
                  {p.deposit ? ` · Kaucja: ${p.deposit} PLN` : ""}
                  {p.area ? ` · ${p.area} m²` : ""}
                </div>
              </div>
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