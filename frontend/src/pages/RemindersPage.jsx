import { useEffect, useState, useCallback } from "react";
import axios from "axios";
import { toast } from "sonner";
import { Bell, Check, Trash2, Send, Undo2 } from "lucide-react";
import { Field, TextInput, SectionTitle } from "@/components/FormBits";
import { formatApiError } from "@/context/AuthContext";
import { useSavedData } from "@/lib/useSavedData";
import { todayIso, isoToPl, daysUntil } from "@/lib/dates";

const API = `${process.env.REACT_APP_BACKEND_URL}/api`;

const KINDS = {
  koniec_umowy: "Koniec umowy najmu",
  us_zgloszenie: "Zgłoszenie najmu okazjonalnego do US",
  zwrot_kaucji: "Termin zwrotu kaucji",
  wlasne: "Własne przypomnienie",
};

const OFFSET_CHOICES = [60, 30, 14, 7, 3, 1, 0];
const DEFAULT_OFFSETS = {
  koniec_umowy: [60, 30, 7],
  us_zgloszenie: [7, 3, 1],
  zwrot_kaucji: [7, 2, 0],
  wlasne: [7, 1],
};

const offsetLabel = (o) => (o === 0 ? "w dniu terminu" : o === 1 ? "1 dzień przed" : `${o} dni przed`);

function dueInfo(iso) {
  const n = daysUntil(iso);
  if (n < 0) return { text: `termin minął ${-n} dni temu`, cls: "text-red-700" };
  if (n === 0) return { text: "dziś", cls: "text-red-700 font-semibold" };
  if (n === 1) return { text: "jutro", cls: "text-orange-700 font-semibold" };
  if (n <= 14) return { text: `za ${n} dni`, cls: "text-orange-700" };
  return { text: `za ${n} dni`, cls: "text-ink/60" };
}

export default function RemindersPage() {
  const { properties } = useSavedData();
  const [items, setItems] = useState(null);
  const [kind, setKind] = useState("wlasne");
  const [title, setTitle] = useState("");
  const [due, setDue] = useState("");
  const [note, setNote] = useState("");
  const [propertyId, setPropertyId] = useState("");
  const [offsets, setOffsets] = useState(DEFAULT_OFFSETS.wlasne);
  const [busy, setBusy] = useState(false);
  const [testing, setTesting] = useState(false);

  const load = useCallback(async () => {
    try {
      const res = await axios.get(`${API}/reminders`, { withCredentials: true });
      setItems(res.data);
    } catch (err) {
      setItems([]);
      toast.error("Nie udało się wczytać przypomnień.");
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const changeKind = (k) => {
    setKind(k);
    setOffsets(DEFAULT_OFFSETS[k]);
  };

  const toggleOffset = (o) => setOffsets((prev) => (prev.includes(o) ? prev.filter((x) => x !== o) : [...prev, o]));

  const add = async (e) => {
    e.preventDefault();
    if (!due) return toast.error("Wybierz datę terminu.");
    if (offsets.length === 0) return toast.error("Zaznacz, kiedy mamy wysłać wiadomość.");
    setBusy(true);
    try {
      await axios.post(`${API}/reminders`, {
        kind, title, due_date: due, note, offsets,
        property_id: propertyId || null,
      }, { withCredentials: true });
      toast.success("Przypomnienie dodane.");
      setTitle(""); setDue(""); setNote("");
      await load();
    } catch (err) {
      toast.error(formatApiError(err.response?.data?.detail) || "Nie udało się dodać przypomnienia.");
    } finally {
      setBusy(false);
    }
  };

  const setDone = async (r, done) => {
    try {
      await axios.put(`${API}/reminders/${r.id}`, { done }, { withCredentials: true });
      await load();
    } catch (err) {
      toast.error(formatApiError(err.response?.data?.detail, "Nie udało się zapisać zmiany."));
    }
  };

  const remove = async (r) => {
    if (!window.confirm(`Usunąć przypomnienie „${r.title}”?`)) return;
    try {
      await axios.delete(`${API}/reminders/${r.id}`, { withCredentials: true });
      await load();
    } catch (err) {
      toast.error("Nie udało się usunąć.");
    }
  };

  const sendTest = async () => {
    setTesting(true);
    try {
      await axios.post(`${API}/reminders/send-test`, {}, { withCredentials: true });
      toast.success("Wysłaliśmy próbną wiadomość na Twój adres e-mail. Sprawdź też folder Spam.");
    } catch (err) {
      toast.error(formatApiError(err.response?.data?.detail) || "Nie udało się wysłać wiadomości.");
    } finally {
      setTesting(false);
    }
  };

  const active = (items || []).filter((r) => !r.done);
  const done = (items || []).filter((r) => r.done);

  return (
    <div data-testid="reminders-page">
      <div className="flex items-start justify-between gap-4 flex-wrap">
        <div>
          <h1 className="font-display uppercase text-3xl tracking-wide flex items-center gap-3"><Bell size={26} /> Przypomnienia</h1>
          <p className="text-sm text-ink/60 mt-2 max-w-2xl leading-relaxed">
            Wyślemy Ci e-mail przed ważnym terminem (rano, około 8:00): koniec umowy, zgłoszenie najmu okazjonalnego do urzędu skarbowego,
            zwrot kaucji albo własna sprawa. Maile przychodzą na adres, którym logujesz się do konta.
          </p>
        </div>
        <button type="button" onClick={sendTest} disabled={testing} data-testid="reminder-test-button"
          className="inline-flex items-center gap-2 border border-ink/30 text-sm px-4 py-2 rounded hover:bg-ink/5 disabled:opacity-50">
          <Send size={14} /> Wyślij próbny e-mail
        </button>
      </div>

      <form onSubmit={add} className="mt-8 border border-ink/15 rounded p-5 space-y-4 bg-white" data-testid="reminder-form">
        <SectionTitle>Nowe przypomnienie</SectionTitle>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <Field label="Rodzaj">
            <select data-testid="reminder-kind" value={kind} onChange={(e) => changeKind(e.target.value)} className="w-full border border-ink/25 rounded px-3 py-2 bg-white">
              {Object.entries(KINDS).map(([k, label]) => <option key={k} value={k}>{label}</option>)}
            </select>
          </Field>
          <Field label="Termin">
            <input type="date" required data-testid="reminder-due" min={todayIso()} value={due} onChange={(e) => setDue(e.target.value)}
              className="w-full border border-ink/25 rounded px-3 py-2 bg-white" />
          </Field>
          <Field label="Tytuł (opcjonalnie)">
            <TextInput testid="reminder-title" value={title} onChange={(e) => setTitle(e.target.value)} placeholder={KINDS[kind]} />
          </Field>
          <Field label="Lokal (opcjonalnie)">
            <select data-testid="reminder-property" value={propertyId} onChange={(e) => setPropertyId(e.target.value)} className="w-full border border-ink/25 rounded px-3 py-2 bg-white">
              <option value="">bez przypisania</option>
              {(properties || []).map((p) => <option key={p.id} value={p.id}>{p.address}</option>)}
            </select>
          </Field>
        </div>
        <Field label="Notatka (opcjonalnie)">
          <TextInput testid="reminder-note" value={note} onChange={(e) => setNote(e.target.value)} placeholder="np. zapytać najemcę o przedłużenie" />
        </Field>
        <div>
          <div className="text-xs uppercase tracking-wider text-ink/60 mb-2">Kiedy wysłać wiadomość</div>
          <div className="flex flex-wrap gap-3">
            {OFFSET_CHOICES.map((o) => (
              <label key={o} className="flex items-center gap-2 text-sm cursor-pointer">
                <input type="checkbox" data-testid={`reminder-offset-${o}`} checked={offsets.includes(o)} onChange={() => toggleOffset(o)} />
                {offsetLabel(o)}
              </label>
            ))}
          </div>
          <p className="text-xs text-ink/50 mt-2">Terminów, które już minęły, nie wysyłamy wstecz.</p>
        </div>
        <button type="submit" disabled={busy} data-testid="reminder-add-button"
          className="inline-flex items-center gap-2 bg-accent text-white font-display uppercase tracking-wider text-sm px-6 py-3 rounded hover:bg-accent-dark transition-colors disabled:opacity-50">
          Dodaj przypomnienie
        </button>
      </form>

      <div className="mt-10">
        <SectionTitle>Nadchodzące</SectionTitle>
        {items === null && <p className="text-sm text-ink/50 mt-3">Wczytywanie…</p>}
        {items !== null && active.length === 0 && (
          <p className="text-sm text-ink/60 mt-3" data-testid="reminders-empty">Brak przypomnień. Dodaj pierwsze powyżej albo zaznacz opcję przy generowaniu umowy.</p>
        )}
        <ul className="mt-3 space-y-3">
          {active.map((r) => {
            const info = dueInfo(r.due_date);
            return (
              <li key={r.id} data-testid="reminder-item" className="border border-ink/15 rounded p-4 flex items-start justify-between gap-4 bg-white">
                <div className="min-w-0">
                  <div className="font-semibold">{r.title}</div>
                  <div className="text-sm text-ink/70">
                    {isoToPl(r.due_date)} · <span className={info.cls}>{info.text}</span>
                  </div>
                  {r.property_label && <div className="text-xs text-ink/50 mt-0.5">Lokal: {r.property_label}</div>}
                  {r.note && <div className="text-xs text-ink/60 mt-0.5">{r.note}</div>}
                  <div className="text-xs text-ink/45 mt-1">Wiadomości: {(r.offsets || []).map(offsetLabel).join(", ")}</div>
                </div>
                <div className="flex gap-2 shrink-0">
                  <button type="button" title="Oznacz jako zrobione" onClick={() => setDone(r, true)} data-testid="reminder-done"
                    className="p-2 border border-ink/20 rounded hover:bg-green-50"><Check size={16} /></button>
                  <button type="button" title="Usuń" onClick={() => remove(r)} data-testid="reminder-delete"
                    className="p-2 border border-ink/20 rounded hover:bg-red-50"><Trash2 size={16} /></button>
                </div>
              </li>
            );
          })}
        </ul>
      </div>

      {done.length > 0 && (
        <div className="mt-10">
          <SectionTitle>Zrobione</SectionTitle>
          <ul className="mt-3 space-y-2">
            {done.map((r) => (
              <li key={r.id} className="border border-ink/10 rounded px-4 py-3 flex items-center justify-between gap-4 text-sm text-ink/60">
                <span className="line-through">{r.title} · {isoToPl(r.due_date)}</span>
                <div className="flex gap-2">
                  <button type="button" title="Przywróć" onClick={() => setDone(r, false)} className="p-1.5 border border-ink/20 rounded hover:bg-ink/5"><Undo2 size={14} /></button>
                  <button type="button" title="Usuń" onClick={() => remove(r)} className="p-1.5 border border-ink/20 rounded hover:bg-red-50"><Trash2 size={14} /></button>
                </div>
              </li>
            ))}
          </ul>
        </div>
      )}

      <p className="text-xs text-ink/50 mt-10 max-w-2xl leading-relaxed">
        Przypomnienia to pomoc organizacyjna, a nie porada prawna. Terminy ustawowe (np. zgłoszenie najmu okazjonalnego, zwrot kaucji)
        sprawdź dodatkowo we własnym zakresie. Gdy maile nie docierają, użyj przycisku „Wyślij próbny e-mail” i sprawdź folder Spam.
      </p>
    </div>
  );
}