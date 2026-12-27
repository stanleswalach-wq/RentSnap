import React from "react";
import { Link } from "react-router-dom";

// Lista wyboru zapisanego lokalu. Po wybraniu wywołuje onPick(lokal).
export default function PropertyPicker({ properties, onPick, value }) {
  const controlled = value !== undefined;
  return (
    <div className="bg-cream/60 border border-ink/10 rounded p-4" data-testid="property-picker">
      <label className="block text-xs uppercase tracking-wider font-bold text-ink/70 mb-2">
        Wybierz zapisany lokal (uzupełni adres, miejscowość i najemcę)
      </label>
      {properties.length === 0 ? (
        <p className="text-sm text-ink/60">
          Nie masz jeszcze zapisanych lokali. Dodaj je w zakładce{" "}
          <Link to="/panel" className="underline text-accent">Nieruchomości</Link>.
        </p>
      ) : (
        <select
          data-testid="property-picker-select"
          {...(controlled ? { value } : { defaultValue: "" })}
          onChange={(e) => {
            const p = properties.find((x) => x.id === e.target.value);
            if (p) onPick(p);
          }}
          className="w-full bg-white border border-ink/20 rounded px-4 py-2.5 text-sm focus:outline-none focus:border-accent"
        >
          <option value="">— wybierz lokal —</option>
          {properties.map((p) => (
            <option key={p.id} value={p.id}>
              {p.address}{p.tenant && p.tenant !== "Brak najemcy" ? ` — ${p.tenant}` : ""}
            </option>
          ))}
        </select>
      )}
    </div>
  );
}