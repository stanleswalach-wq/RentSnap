// Pomocnicze funkcje do dat: formularze używają formatu DD.MM.RRRR, przypomnienia (API) RRRR-MM-DD.

const pad = (n) => String(n).padStart(2, "0");

// "28.02.2027" -> "2027-02-28" (pusty string, gdy data jest nieprawidłowa)
export function plToIso(str) {
  const m = /^(\d{1,2})\.(\d{1,2})\.(\d{4})$/.exec((str || "").trim());
  if (!m) return "";
  const [d, mo, y] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const dt = new Date(y, mo - 1, d);
  if (dt.getFullYear() !== y || dt.getMonth() !== mo - 1 || dt.getDate() !== d) return "";
  return `${y}-${pad(mo)}-${pad(d)}`;
}

export function addDaysIso(iso, days) {
  const [y, m, d] = iso.split("-").map(Number);
  const dt = new Date(y, m - 1, d + days);
  return `${dt.getFullYear()}-${pad(dt.getMonth() + 1)}-${pad(dt.getDate())}`;
}

// Dodaje miesiąc (dzień przycięty do długości miesiąca)
export function addMonthIso(iso) {
  const [y, m, d] = iso.split("-").map(Number);
  const last = new Date(y, m + 1, 0).getDate();
  const dt = new Date(y, m, Math.min(d, last));
  return `${dt.getFullYear()}-${pad(dt.getMonth() + 1)}-${pad(dt.getDate())}`;
}

export function todayIso() {
  const t = new Date();
  return `${t.getFullYear()}-${pad(t.getMonth() + 1)}-${pad(t.getDate())}`;
}

export function isoToPl(iso) {
  const [y, m, d] = (iso || "").split("-");
  return y && m && d ? `${d}.${m}.${y}` : "";
}

export function daysUntil(iso) {
  const [y, m, d] = iso.split("-").map(Number);
  const target = new Date(y, m - 1, d).getTime();
  const t = new Date();
  const today = new Date(t.getFullYear(), t.getMonth(), t.getDate()).getTime();
  return Math.round((target - today) / 86400000);
}