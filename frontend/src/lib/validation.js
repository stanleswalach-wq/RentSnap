// Walidacja e-maila i hasła po stronie przeglądarki (ta sama logika jest na serwerze).

const POPULAR_EMAIL_DOMAINS = [
  "gmail.com", "wp.pl", "o2.pl", "onet.pl", "onet.eu", "interia.pl", "interia.eu", "op.pl",
  "poczta.fm", "outlook.com", "hotmail.com", "yahoo.com", "icloud.com", "protonmail.com",
  "proton.me", "tlen.pl", "gazeta.pl", "vp.pl", "live.com", "buziaczek.pl",
];

function editDistance(a, b) {
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) {
      cur.push(Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)));
    }
    prev = cur;
  }
  return prev[b.length];
}

// Zwraca popularną domenę, jeśli podana wygląda na jej literówkę (np. gmial.com), inaczej null.
export function suggestEmailDomain(domain) {
  const d = (domain || "").toLowerCase();
  if (!d || POPULAR_EMAIL_DOMAINS.includes(d)) return null;
  for (const pop of POPULAR_EMAIL_DOMAINS) {
    if (d.startsWith(pop + ".")) return pop; // np. gmail.com.pl
  }
  if ((d.match(/\./g) || []).length !== 1) return null;
  const label = d.split(".")[0];
  for (const pop of POPULAR_EMAIL_DOMAINS) {
    const popLabel = pop.split(".")[0];
    if (pop.length <= 5) {
      if (pop.startsWith(d) || label === popLabel) return pop; // wp.p, wp.com
      continue;
    }
    if (editDistance(d, pop) <= 2) return pop; // gmial.com, gmail.con
    if (popLabel.length >= 4 && editDistance(label, popLabel) <= 1) return pop; // gmai.pl, gmail.pl
  }
  return null;
}

const EMAIL_RE = /^[^@\s]+@[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)+$/;

// Zwraca { message, suggestion } albo null, gdy adres wygląda poprawnie.
export function emailProblem(email) {
  const value = (email || "").trim();
  if (!value) return null;
  if (!EMAIL_RE.test(value)) return { message: "Podaj poprawny adres e-mail.", suggestion: null };
  const domain = value.split("@")[1];
  const suggestion = suggestEmailDomain(domain);
  if (suggestion) {
    return { message: `Czy chodziło o @${suggestion}? Domena „${domain}” wygląda na literówkę.`, suggestion };
  }
  return null;
}

export function passwordChecks(password) {
  const pw = password || "";
  return [
    { key: "len", label: "min. 8 znaków", ok: pw.length >= 8 },
    { key: "lower", label: "mała litera", ok: /\p{Ll}/u.test(pw) },
    { key: "upper", label: "duża litera", ok: /\p{Lu}/u.test(pw) },
    { key: "digit", label: "cyfra", ok: /\d/.test(pw) },
    { key: "special", label: "znak specjalny (np. ! ? # @)", ok: /[^\p{L}\p{N}\s]/u.test(pw) },
  ];
}

export function passwordProblem(password) {
  const missing = passwordChecks(password).filter((c) => !c.ok).map((c) => c.label);
  if (missing.length) return `Hasło musi zawierać: ${missing.join(", ")}.`;
  return null;
}