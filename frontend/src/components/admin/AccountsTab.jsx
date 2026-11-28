import React, { useCallback, useEffect, useState } from 'react';
import { Check, KeyRound, Pencil, Power, UserPlus, X, Trash2 } from 'lucide-react';
import { api } from '../../api';
import { card, input, smallButton, primaryButton } from './ui';
import ErrorText from './ErrorText';

export default function AccountsTab({ currentUser }) {
  const [users, setUsers] = useState([]);
  const [form, setForm] = useState({ username: '', displayName: '', password: '', role: 'board' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [renaming, setRenaming] = useState(null); // { id, value }

  const load = useCallback(async () => {
    try {
      setUsers((await api.users()).users);
    } catch (err) {
      setError(err.message);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const run = async (body, successMessage) => {
    setBusy(true);
    setError('');
    setMessage('');
    try {
      await api.userAction(body);
      setMessage(successMessage);
      await load();
      return true;
    } catch (err) {
      setError(err.message);
      return false;
    } finally {
      setBusy(false);
    }
  };

  const handleCreate = async (e) => {
    e.preventDefault();
    if (await run({ action: 'create', ...form }, `Account "${form.username}" created.`)) {
      setForm({ username: '', displayName: '', password: '', role: 'board' });
    }
  };

  const handleReset = (u) => {
    const password = window.prompt(`New password for ${u.username} (min 8 characters):`);
    if (password) run({ action: 'reset_password', id: u.id, password }, `Password for "${u.username}" changed.`);
  };

  return (
    <section className={card}>
      <h2 className="text-lg font-semibold text-white">Accounts</h2>
      <p className="text-xs text-slate-400">
        One account per viva board, so you can see who evaluated whom. <strong className="text-slate-300">PR</strong> accounts manage the shortlist, slots and calls; they can send emails to applicants only when "Can send emails" is ticked.
      </p>

      <form onSubmit={handleCreate} className="grid grid-cols-1 sm:grid-cols-5 gap-2">
        <input required placeholder="Username" value={form.username} onChange={(e) => setForm({ ...form, username: e.target.value })} className={input} autoComplete="off" />
        <input placeholder="Display name (e.g. Board 1)" value={form.displayName} onChange={(e) => setForm({ ...form, displayName: e.target.value })} className={input} />
        <input required type="password" minLength={8} placeholder="Password" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} className={input} autoComplete="new-password" />
        <select value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value })} className={input}>
          <option value="board">Board member</option>
          <option value="pr">PR</option>
          <option value="super_admin">Super admin</option>
        </select>
        <button type="submit" disabled={busy} className={`${primaryButton} justify-center`}>
          <UserPlus className="w-4 h-4" /> Add
        </button>
      </form>

      <ErrorText>{error}</ErrorText>
      {message && <p className="text-xs text-emerald-400">{message}</p>}

      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="text-left text-xs uppercase tracking-wider text-slate-500">
            <tr>
              <th className="py-2 pr-3">Username</th>
              <th className="py-2 pr-3">Display name</th>
              <th className="py-2 pr-3">Role</th>
              <th className="py-2 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-800">
            {users.map((u) => (
              <tr key={u.id} className={u.active ? '' : 'opacity-50'}>
                <td className="py-2.5 pr-3 font-mono">{u.username}</td>
                <td className="py-2.5 pr-3">
                  {renaming?.id === u.id ? (
                    <form
                      className="flex gap-1.5"
                      onSubmit={async (e) => {
                        e.preventDefault();
                        const name = renaming.value.trim();
                        if (name && (await run({ action: 'update', id: u.id, displayName: name }, `Renamed to "${name}".`))) setRenaming(null);
                      }}
                    >
                      <label htmlFor={`rename-${u.id}`} className="sr-only">Display name</label>
                      <input
                        id={`rename-${u.id}`}
                        autoFocus
                        maxLength={100}
                        value={renaming.value}
                        onChange={(e) => setRenaming({ id: u.id, value: e.target.value })}
                        onKeyDown={(e) => e.key === 'Escape' && setRenaming(null)}
                        className={`${input} py-1 w-40`}
                      />
                      <button type="submit" disabled={busy || !renaming.value.trim()} className={`${smallButton} border-emerald-500/30 text-emerald-300 hover:bg-emerald-500/10`} title="Save">
                        <Check className="w-3.5 h-3.5" />
                      </button>
                      <button type="button" onClick={() => setRenaming(null)} className={`${smallButton} border-slate-700 text-slate-300 hover:bg-slate-800`} title="Cancel">
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </form>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setRenaming({ id: u.id, value: u.displayName })}
                      className="group inline-flex items-center gap-1.5 text-left hover:text-white"
                      title="Rename"
                    >
                      {u.displayName}
                      <Pencil className="w-3 h-3 text-slate-500 group-hover:text-slate-300" />
                    </button>
                  )}
                </td>
                <td className="py-2.5 pr-3 text-xs">
                  <label htmlFor={`role-${u.id}`} className="sr-only">Role for {u.username}</label>
                  <select
                    id={`role-${u.id}`}
                    value={u.role}
                    disabled={busy || u.id === currentUser.id}
                    title={u.id === currentUser.id ? 'You cannot change your own role' : 'Change role'}
                    onChange={(e) => run({ action: 'update', id: u.id, role: e.target.value }, `"${u.username}" is now ${e.target.value === 'super_admin' ? 'a super admin' : 'a board member'}.`)}
                    className="bg-slate-950 border border-slate-700 rounded-lg px-2 py-1 text-xs disabled:opacity-60"
                  >
                    <option value="board">Board</option>
                    <option value="pr">PR</option>
                    <option value="super_admin">Super admin</option>
                  </select>
                  {u.role === 'pr' && (
                    <label className="mt-1.5 flex items-center gap-1.5 text-[11px] text-slate-400" title="When off, this PR account can prepare emails and send tests, but not send to applicants.">
                      <input
                        type="checkbox"
                        checked={u.canSendEmail}
                        disabled={busy}
                        onChange={(e) =>
                          run({ action: 'update', id: u.id, canSendEmail: e.target.checked }, `"${u.username}" ${e.target.checked ? 'can now send' : 'can no longer send'} emails to applicants.`)
                        }
                      />
                      Can send emails
                    </label>
                  )}
                  {!u.active && <span className="ml-2 text-slate-500">disabled</span>}
                </td>
                <td className="py-2.5">
                  <div className="flex justify-end gap-1.5">
                    <button disabled={busy} onClick={() => handleReset(u)} className={`${smallButton} border-slate-700 text-slate-300 hover:bg-slate-800`}>
                      <KeyRound className="w-3.5 h-3.5" /> Reset password
                    </button>
                    {u.id !== currentUser.id && (
                      <>
                        <button
                          disabled={busy}
                          onClick={() => run({ action: 'set_active', id: u.id, active: !u.active }, `"${u.username}" ${u.active ? 'disabled' : 'enabled'}.`)}
                          className={`${smallButton} ${u.active ? 'border-rose-500/30 text-rose-300 hover:bg-rose-500/10' : 'border-emerald-500/30 text-emerald-300 hover:bg-emerald-500/10'}`}
                        >
                          <Power className="w-3.5 h-3.5" /> {u.active ? 'Disable' : 'Enable'}
                        </button>
                        <button
                          disabled={busy || !u.canDelete}
                          onClick={() => {
                            if (window.confirm(`Permanently delete account "${u.username}"? This cannot be undone.`)) {
                              run({ action: 'delete', id: u.id }, `Account "${u.username}" deleted.`);
                            }
                          }}
                          title={
                            !u.canDelete
                              ? 'Cannot delete: account has linked evaluations or calls. Disable instead.'
                              : 'Permanently delete account'
                          }
                          className={`${smallButton} border-rose-500/30 text-rose-400 hover:bg-rose-500/10 disabled:opacity-30 disabled:hover:bg-transparent`}
                        >
                          <Trash2 className="w-3.5 h-3.5" /> Delete
                        </button>
                      </>
                    )}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
