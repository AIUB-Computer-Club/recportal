import React, { useState } from 'react';
import { LockKeyhole, LogIn, Loader2 } from 'lucide-react';
import { BRAND_LOGO, BRAND_NAME } from '../config';

export default function LoginScreen({ onLogin, notice }) {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleSubmit = async (event) => {
    event.preventDefault();
    if (isSubmitting) return;
    setError('');
    setIsSubmitting(true);
    const failure = await onLogin(username.trim(), password);
    setIsSubmitting(false);
    if (failure) {
      setError(failure);
      setPassword('');
    }
  };

  return (
    <main className="min-h-screen bg-slate-950 text-slate-100 flex items-center justify-center p-6">
      <form onSubmit={handleSubmit} className="w-full max-w-md bg-slate-900 border border-slate-800 rounded-3xl p-8 shadow-2xl space-y-6">
        <div className="text-center space-y-3">
          <img src={BRAND_LOGO} alt={`${BRAND_NAME} logo`} className="w-16 h-16 object-contain mx-auto rounded-2xl" />
          <div>
            <h1 className="text-2xl font-bold text-white">{BRAND_NAME}</h1>
            <p className="text-sm text-slate-400 mt-1">Recruitment Portal Login</p>
          </div>
        </div>

        <div className="space-y-4">
          <label className="block text-sm text-slate-300">
            Username
            <input autoFocus autoComplete="username" value={username} onChange={(e) => setUsername(e.target.value)} className="mt-1.5 w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2.5 outline-none focus:border-blue-500" />
          </label>
          <label className="block text-sm text-slate-300">
            Password
            <input type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} className="mt-1.5 w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2.5 outline-none focus:border-blue-500" />
          </label>
        </div>

        {notice && !error && <p role="status" className="text-sm text-amber-300 bg-amber-500/10 border border-amber-500/20 rounded-xl px-3 py-2">{notice}</p>}
        {error && <p role="alert" className="text-sm text-rose-400">{error}</p>}
        <button type="submit" disabled={isSubmitting} className="w-full inline-flex justify-center items-center gap-2 bg-blue-600 hover:bg-blue-500 disabled:opacity-60 rounded-xl px-4 py-2.5 font-semibold transition-colors">
          {isSubmitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <LogIn className="w-4 h-4" />}
          Sign in
        </button>
        <p className="text-xs text-slate-500 text-center flex items-center justify-center gap-1"><LockKeyhole className="w-3 h-3" /> Authorized users only</p>
      </form>
    </main>
  );
}
