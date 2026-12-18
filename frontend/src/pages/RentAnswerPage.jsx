import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import axios from "axios";
import { formatApiError } from "@/context/AuthContext";
import { isoToPl } from "@/lib/dates";

const API = `${process.env.REACT_APP_BACKEND_URL}/api`;
const fmt = (v) => `${Number(v || 0).toLocaleString("pl-PL", { minimumFractionDigits: 0, maximumFractionDigits: 2 })} zł`;

// Strona otwierana z maila „Czy czynsz wpłynął?”. Nie wymaga logowania (token w linku).
export default function RentAnswerPage() {
  const params = new URLSearchParams(window.location.search);
  const token = params.get("t") || "";
  const preselected = params.get("a") === "unpaid" ? "unpaid" : "paid";
  const [info, setInfo] = useState(null);
  const [error, setError] = useState(token ? "" : "Ten link jest niepełny.");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(null);

  useEffect(() => {
    if (!token) return;
    axios.get(`${API}/rent/answer-info`, { params: { t: token } })
      .then((r) => setInfo(r.data))
      .catch((err) => setError(formatApiError(err.response?.data?.detail, "Ten link jest nieprawidłowy lub wygasł.")));
  }, [token]);

  const answer = async (a) => {
    setBusy(true);
    try {
      await axios.post(`${API}/rent/answer`, { t: token, answer: a });
      setDone(a);
    } catch (err) {
      setError(formatApiError(err.response?.data?.detail));
    } finally {
      setBusy(false);
    }
  };

  const btn = "text-sm uppercase tracking-wider font-bold px-6 py-3 rounded transition-colors disabled:opacity-50";

  return (
    <div className="min-h-screen bg-ground flex items-center justify-center p-6" data-testid="rent-answer-page">
      <div className="w-full max-w-md bg-white border border-ink/10 rounded p-8 text-center">
        <Link to="/" className="font-display uppercase tracking-tight text-lg text-ink">LOKUM.PDF</Link>

        {error && !done && <p className="mt-6 text-sm text-ink/70" data-testid="rent-answer-error">{error}</p>}
        {!error && !info && <p className="mt-6 text-sm text-ink/60">Wczytywanie…</p>}

        {info && !done && !error && (
          <>
            <h1 className="mt-6 font-display uppercase text-2xl">Czy czynsz wpłynął?</h1>
            <p className="mt-3 text-sm text-ink/80"><b>{info.address}</b></p>
            <p className="text-sm text-ink/70 mt-1">
              Czynsz za <b>{info.period_label}</b>{info.tenant && info.tenant !== "Brak najemcy" ? ` od ${info.tenant}` : ""}<br />
              termin: {isoToPl(info.due_date)}{info.amount ? ` · ${fmt(info.amount)}` : ""}
            </p>
            {info.status !== "pending" && (
              <p className="mt-3 text-xs text-ink/60">Aktualnie zapisane: {info.status === "paid" ? "opłacony" : "nie wpłynął"}. Możesz to zmienić.</p>
            )}
            <div className="mt-6 flex gap-3 justify-center">
              <button type="button" disabled={busy} onClick={() => answer("paid")} data-testid="rent-answer-paid"
                className={`${btn} bg-green-700 text-white hover:bg-green-800 ${preselected === "paid" ? "ring-2 ring-green-300" : ""}`}>Tak, wpłynął</button>
              <button type="button" disabled={busy} onClick={() => answer("unpaid")} data-testid="rent-answer-unpaid"
                className={`${btn} bg-red-700 text-white hover:bg-red-800 ${preselected === "unpaid" ? "ring-2 ring-red-300" : ""}`}>Nie wpłynął</button>
            </div>
            <p className="mt-4 text-xs text-ink/50">Zapiszemy dzisiejszą datę wpłaty. Możesz ją poprawić w panelu.</p>
          </>
        )}

        {done === "paid" && (
          <>
            <h1 className="mt-6 font-display uppercase text-2xl" data-testid="rent-answer-ok">Zapisane</h1>
            <p className="mt-3 text-sm text-ink/70">Oznaczyliśmy czynsz za {info?.period_label} jako opłacony. Dziękujemy.</p>
            <Link to="/panel/czynsze" className="mt-6 inline-block bg-ink text-ground text-xs uppercase tracking-[.14em] font-bold px-6 py-3 rounded hover:bg-coal">Otwórz panel</Link>
          </>
        )}
        {done === "unpaid" && (
          <>
            <h1 className="mt-6 font-display uppercase text-2xl" data-testid="rent-answer-ok">Zapisane</h1>
            <p className="mt-3 text-sm text-ink/70">Oznaczyliśmy czynsz za {info?.period_label} jako niewpłacony. W panelu zobaczysz kolejne kroki i przygotujesz wezwanie do zapłaty.</p>
            <Link to="/panel/czynsze" className="mt-6 inline-block bg-accent text-white text-xs uppercase tracking-[.14em] font-bold px-6 py-3 rounded hover:bg-accent-dark">Zobacz kolejne kroki</Link>
          </>
        )}
      </div>
    </div>
  );
}