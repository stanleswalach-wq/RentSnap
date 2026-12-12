import { useEffect, useState } from "react";
import axios from "axios";

const API = `${process.env.REACT_APP_BACKEND_URL}/api`;

// Pobiera zapisany profil wynajmującego i listę lokali (raz, po wejściu na stronę).
export function useSavedData() {
  const [profile, setProfile] = useState(null);
  const [properties, setProperties] = useState([]);

  useEffect(() => {
    axios.get(`${API}/profile`, { withCredentials: true })
      .then((res) => setProfile(res.data || { name: "", id_number: "", city: "" }))
      .catch(() => setProfile({ name: "", id_number: "", city: "" }));
    axios.get(`${API}/properties`, { withCredentials: true })
      .then((res) => setProperties(Array.isArray(res.data) ? res.data : []))
      .catch(() => setProperties([]));
  }, []);

  return { profile, properties };
}

// Dzisiejsza data w formacie DD.MM.RRRR
export function todayPl() {
  const d = new Date();
  const pad = (n) => String(n).padStart(2, "0");
  return `${pad(d.getDate())}.${pad(d.getMonth() + 1)}.${d.getFullYear()}`;
}

export const hasValue = (v) => v && v !== "Brak najemcy" && v !== "0";