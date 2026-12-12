import React, { useState } from 'react';
import PasswordChecklist from '@/components/PasswordChecklist';
import { passwordProblem } from '@/lib/validation';

const API = `${process.env.REACT_APP_BACKEND_URL}/api`;

export default function ResetPassword() {
  // Token pochodzi z linku w e-mailu: /reset-password?token=...
  const token = new URLSearchParams(window.location.search).get('token') || '';

  const [password, setPassword] = useState('');
  const [password2, setPassword2] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [done, setDone] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setMessage('');
    setError('');

    const pwProblem = passwordProblem(password);
    if (pwProblem) {
      setError(pwProblem);
      return;
    }
    if (password !== password2) {
      setError('Hasła nie są takie same.');
      return;
    }

    setLoading(true);
    try {
      const response = await fetch(`${API}/reset-password`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token, password }),
      });
      const data = await response.json();

      if (response.ok) {
        setMessage(data.message || 'Hasło zostało zmienione.');
        setDone(true);
      } else {
        setError(typeof data.detail === 'string' ? data.detail : 'Nie udało się zmienić hasła.');
      }
    } catch (err) {
      setError('Nie udało się połączyć z serwerem. Spróbuj ponownie za chwilę.');
    } finally {
      setLoading(false);
    }
  };

  if (!token) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-gray-50 px-4 py-12">
        <div className="w-full max-w-md space-y-4 rounded-xl bg-white p-8 text-center shadow-md">
          <h2 className="text-2xl font-bold text-gray-900">Nieprawidłowy link</h2>
          <p className="text-sm text-gray-600">
            Ten link do resetowania hasła jest niepełny. Poproś o nowy.
          </p>
          <a href="/forgot-password" className="font-medium text-indigo-600 hover:text-indigo-500">
            Zresetuj hasło ponownie
          </a>
        </div>
      </div>
    );
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-gray-50 px-4 py-12">
      <div className="w-full max-w-md space-y-8 rounded-xl bg-white p-8 shadow-md">
        <div>
          <h2 className="text-center text-2xl font-bold tracking-tight text-gray-900">
            Ustaw nowe hasło
          </h2>
          <p className="mt-2 text-center text-sm text-gray-600">
            Wpisz nowe hasło do swojego konta.
          </p>
        </div>

        {!done && (
          <form className="mt-8 space-y-6" onSubmit={handleSubmit}>
            <div>
              <label htmlFor="password" className="block text-sm font-medium text-gray-700">
                Nowe hasło
              </label>
              <input
                id="password"
                type="password"
                required
                autoComplete="new-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="mt-1 block w-full rounded-md border border-gray-300 px-3 py-2 shadow-sm focus:border-indigo-500 focus:outline-none focus:ring-indigo-500 sm:text-sm"
              />
              <PasswordChecklist password={password} />
            </div>

            <div>
              <label htmlFor="password2" className="block text-sm font-medium text-gray-700">
                Powtórz hasło
              </label>
              <input
                id="password2"
                type="password"
                required
                autoComplete="new-password"
                value={password2}
                onChange={(e) => setPassword2(e.target.value)}
                className="mt-1 block w-full rounded-md border border-gray-300 px-3 py-2 shadow-sm focus:border-indigo-500 focus:outline-none focus:ring-indigo-500 sm:text-sm"
              />
            </div>

            {error && (
              <div className="rounded-md bg-red-50 p-4 text-sm text-red-700">{error}</div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="w-full rounded-md bg-indigo-600 px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-600 focus:ring-offset-2 disabled:opacity-50"
            >
              {loading ? 'Zapisywanie...' : 'Zmień hasło'}
            </button>
          </form>
        )}

        {done && (
          <div className="space-y-4">
            <div className="rounded-md bg-green-50 p-4 text-sm text-green-700">{message}</div>
            <a
              href="/logowanie"
              className="block w-full rounded-md bg-indigo-600 px-4 py-2 text-center text-sm font-semibold text-white shadow-sm hover:bg-indigo-500"
            >
              Przejdź do logowania
            </a>
          </div>
        )}

        {!done && (
          <div className="text-center text-sm">
            <a href="/logowanie" className="font-medium text-indigo-600 hover:text-indigo-500">
              Powrót do logowania
            </a>
          </div>
        )}
      </div>
    </div>
  );
}