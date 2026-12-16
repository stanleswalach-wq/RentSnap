import { useState } from "react";
import axios from "axios";
import { toast } from "sonner";
import { useNavigate } from "react-router-dom";
import { Download, Trash2 } from "lucide-react";
import { Field, SectionTitle } from "@/components/FormBits";
import { useAuth, formatApiError } from "@/context/AuthContext";

const API = `${process.env.REACT_APP_BACKEND_URL}/api`;

export default function AccountPage() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [exporting, setExporting] = useState(false);
  const [exportingPdf, setExportingPdf] = useState(false);
  const [password, setPassword] = useState("");
  const [confirmed, setConfirmed] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const exportData = async () => {
    setExporting(true);
    try {
      const res = await axios.get(`${API}/account/export`, { withCredentials: true, responseType: "blob" });
      const url = window.URL.createObjectURL(new Blob([res.data], { type: "application/json" }));
      const a = document.createElement("a");
      a.href = url;
      a.download = "lokum-moje-dane.json";
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.URL.revokeObjectURL(url);
    } catch (err) {
      toast.error("Nie udało się pobrać danych. Spróbuj ponownie.");
    } finally {
      setExporting(false);
    }
  };

  const exportPdf = async () => {
    setExportingPdf(true);
    try {
      const res = await axios.get(`${API}/account/export-pdf`, { withCredentials: true, responseType: "blob" });
      const url = window.URL.createObjectURL(new Blob([res.data], { type: "application/pdf" }));
      const a = document.createElement("a");
      a.href = url;
      a.download = "lokum-moje-dane.pdf";
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.URL.revokeObjectURL(url);
    } catch (err) {
      toast.error("Nie udało się pobrać pliku PDF. Spróbuj ponownie.");
    } finally {
      setExportingPdf(false);
    }
  };

  const deleteAccount = async (e) => {
    e.preventDefault();
    if (!confirmed) return;
    setDeleting(true);
    try {
      await axios.post(`${API}/account/delete`, { password }, { withCredentials: true });
      toast.success("Konto i dane zostały usunięte.");
      await logout();
      navigate("/");
    } catch (err) {
      toast.error(formatApiError(err.response?.data?.detail));
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div data-testid="account-page">
      <SectionTitle>Konto</SectionTitle>
      <p className="text-sm text-ink/60 mb-8">
        Zalogowano jako <b>{user?.email}</b>. Tutaj pobierzesz swoje dane albo usuniesz konto.
      </p>

      <div className="bg-white border border-ink/10 rounded p-6 mb-8">
        <h3 className="font-display uppercase text-base mb-1">Pobierz moje dane</h3>
        <p className="text-xs text-ink/60 mb-4">
          Dane konta, Twój profil wynajmującego i zapisane lokale (w tym dane najemców, które wpisałeś w kartach lokali).
          PDF jest czytelny dla człowieka. Plik JSON (format maszynowy) służy do przeniesienia danych do innego programu.
          Wygenerowane dokumenty PDF pobierasz na bieżąco przy ich tworzeniu. Aplikacja nie przechowuje ich kopii.
        </p>
        <div className="flex flex-wrap gap-3">
        <button
          type="button"
          onClick={exportPdf}
          disabled={exportingPdf}
          data-testid="account-export-pdf-button"
          className="inline-flex items-center gap-2 bg-accent text-white text-xs uppercase tracking-wider font-bold px-6 py-3 rounded hover:bg-accent-dark transition-colors disabled:opacity-50"
        >
          <Download size={15} /> {exportingPdf ? "Pobieranie..." : "Pobierz moje dane (PDF)"}
        </button>
        <button
          type="button"
          onClick={exportData}
          disabled={exporting}
          data-testid="account-export-button"
          className="inline-flex items-center gap-2 bg-ink text-ground text-xs uppercase tracking-wider font-bold px-6 py-3 rounded hover:bg-coal transition-colors disabled:opacity-50"
        >
          <Download size={15} /> {exporting ? "Pobieranie..." : "Pobierz moje dane (JSON)"}
        </button>
        </div>
      </div>

      <form onSubmit={deleteAccount} className="bg-white border border-red-300 rounded p-6" data-testid="account-delete-form">
        <h3 className="font-display uppercase text-base mb-1 text-red-700">Usuń konto</h3>
        <p className="text-xs text-ink/70 mb-4">
          Usuniemy bezpowrotnie Twoje konto, profil wynajmującego i wszystkie zapisane lokale. Tej operacji nie da się cofnąć.
          Wcześniej możesz pobrać swoje dane powyżej.
        </p>
        <div className="max-w-sm">
          <Field label="Wpisz hasło, aby potwierdzić">
            <input required type="password" autoComplete="current-password" data-testid="account-delete-password" value={password} onChange={(e) => setPassword(e.target.value)} className="w-full bg-white border border-ink/20 rounded px-4 py-2.5 text-sm focus:outline-none focus:border-accent transition-colors" />
          </Field>
        </div>
        <label className="flex items-start gap-3 text-sm mt-4 cursor-pointer">
          <input type="checkbox" data-testid="account-delete-confirm" checked={confirmed} onChange={(e) => setConfirmed(e.target.checked)} className="mt-1" />
          <span>Rozumiem, że konto i dane zostaną usunięte bezpowrotnie.</span>
        </label>
        <button
          type="submit"
          disabled={deleting || !confirmed || !password}
          data-testid="account-delete-button"
          className="mt-5 inline-flex items-center gap-2 bg-red-700 text-white text-xs uppercase tracking-wider font-bold px-6 py-3 rounded hover:bg-red-800 transition-colors disabled:opacity-40"
        >
          <Trash2 size={15} /> {deleting ? "Usuwanie..." : "Usuń konto na zawsze"}
        </button>
      </form>
    </div>
  );
}