import React from "react";
import { passwordChecks } from "@/lib/validation";

// Lista wymagań dla hasła; odhacza się na bieżąco podczas pisania.
export default function PasswordChecklist({ password }) {
  const checks = passwordChecks(password);
  return (
    <ul className="mt-2 grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-1 text-xs" data-testid="password-checklist">
      {checks.map((c) => (
        <li key={c.key} className={c.ok ? "text-green-700" : "text-ink/50"}>
          <span aria-hidden="true">{c.ok ? "✓" : "○"}</span> {c.label}
        </li>
      ))}
    </ul>
  );
}