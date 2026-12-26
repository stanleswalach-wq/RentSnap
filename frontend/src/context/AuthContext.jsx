import { createContext, useCallback, useContext, useEffect, useState } from "react";
import axios from "axios";

// Wysyłaj ciasteczka (logowanie) we wszystkich zapytaniach axios w całej aplikacji
axios.defaults.withCredentials = true;

const API = `${process.env.REACT_APP_BACKEND_URL}/api`;

// Token logowania wygasa po 60 min. Gdy serwer odpowie 401, raz próbujemy odnowić sesję
// (refresh_token jest ważny 7 dni) i powtarzamy zapytanie, zamiast wylogowywać użytkownika.
let refreshing = null;
const NO_RETRY = ["/auth/login", "/auth/register", "/auth/refresh", "/auth/logout"];
axios.interceptors.response.use(
  (res) => res,
  async (error) => {
    const orig = error.config;
    const url = orig?.url || "";
    if (error.response?.status === 401 && orig && !orig._retry && !NO_RETRY.some((p) => url.includes(p))) {
      orig._retry = true;
      refreshing = refreshing || axios.post(`${API}/auth/refresh`, {}).finally(() => { refreshing = null; });
      try {
        await refreshing;
        return axios(orig);
      } catch {
        // sesja naprawdę wygasła - zwracamy pierwotny błąd
      }
    }
    return Promise.reject(error);
  }
);

const AuthContext = createContext(null);

export function formatApiError(detail, fallback = "Coś poszło nie tak. Spróbuj ponownie.") {
  if (detail == null) return fallback;
  if (typeof detail === "string") return detail;
  if (Array.isArray(detail)) {
    return detail.map((e) => (e && typeof e.msg === "string" ? e.msg : JSON.stringify(e))).join(" ");
  }
  if (detail && typeof detail.msg === "string") return detail.msg;
  return String(detail);
}

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    axios
      .get(`${API}/auth/me`, { withCredentials: true })
      .then((res) => setUser(res.data))
      .catch(() => setUser(null))
      .finally(() => setLoading(false));
  }, []);

  // Ponowne pobranie danych konta (np. po potwierdzeniu e-maila w innej karcie)
  const refreshUser = useCallback(
    () =>
      axios
        .get(`${API}/auth/me`, { withCredentials: true })
        .then((res) => setUser(res.data))
        .catch(() => {}),
    []
  );

  const login = async (email, password) => {
    const { data } = await axios.post(`${API}/auth/login`, { email, password }, { withCredentials: true });
    setUser(data);
    return data;
  };

  const register = async (name, email, password, heardFrom = {}) => {
    const { data } = await axios.post(`${API}/auth/register`, { name, email, password, ...heardFrom }, { withCredentials: true });
    setUser(data);
    return data;
  };

  const logout = async () => {
    await axios.post(`${API}/auth/logout`, {}, { withCredentials: true }).catch(() => {});
    setUser(null);
  };

  return (
    <AuthContext.Provider value={{ user, loading, login, register, logout, refreshUser }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}