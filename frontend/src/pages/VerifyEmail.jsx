import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import axios from "axios";
import { formatApiError } from "@/context/AuthContext";

const API = `${process.env.REACT_APP_BACKEND_URL}/api`;

export default function VerifyEmail() {
  const token = new URLSearchParams(window.location.search).get("token") || "";
  const [status, setStatus] = useState(token ? "loading" : "error");
  const [message, setMessage] = useState(token ? "" : "Ten link jest niepełny. Zaloguj się i poproś o nowy.");

  useEffect(() => {
    if (!token) return;
    axios
      .post(`${API}/auth/verify-email`, { token })
      .then(() => setStatus("ok"))
      .catch((err) => {
        setStatus("error");
        setMessage(formatApiError(err.response?.data?.detail));
      });
  }, [token]);

  return (
    <div className="min-h-screen bg-ground flex items-center justify-center p-6" data-testid="verify-email-page">
      <div className="w-full max-w-md bg-white border border-ink/10 rounded p-8 text-center">
        <Link to="/" className="font-display uppercase tracking-tight text-lg text-ink">LOKUM.PDF</Link>

        {status === "loading" && <p className="mt-6 text-sm text-ink/60" data-testid="verify-loading">Potwierdzamy adres e-mail...</p>}

        {status === "ok" && (
          <>
            <h1 className="mt-6 font-display uppercase text-2xl" data-testid="verify-success">Adres potwierdzony</h1>
            <p className="mt-3 text-sm text-ink/70">Dziękujemy. Możesz już generować dokumenty.</p>
            <Link to="/panel" className="mt-6 inline-block bg-accent text-white text-xs uppercase tracking-[.14em] font-bold px-6 py-3 rounded hover:bg-accent-dark transition-colors">
              Przejdź do panelu
            </Link>
          </>
        )}

        {status === "error" && (
          <>
            <h1 className="mt-6 font-display uppercase text-2xl" data-testid="verify-error">Nie udało się potwierdzić</h1>
            <p className="mt-3 text-sm text-ink/70">{message}</p>
            <Link to="/logowanie" className="mt-6 inline-block bg-ink text-ground text-xs uppercase tracking-[.14em] font-bold px-6 py-3 rounded hover:bg-coal transition-colors">
              Zaloguj się
            </Link>
          </>
        )}
      </div>
    </div>
  );
}