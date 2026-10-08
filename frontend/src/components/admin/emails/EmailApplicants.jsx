import React, { useEffect, useMemo, useState } from 'react';
import { api } from '../../../api';
import { card, input } from '../ui';
import ErrorText from '../ErrorText';
import { NewBadge, Pill } from './Badges';
import { APPLICANT_STATUSES } from './constants';

const statusLabel = (value) => APPLICANT_STATUSES.find((s) => s.value === value)?.label || value;

// Who has received which email in the active season.
export default function EmailApplicants() {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [onlyNotEmailed, setOnlyNotEmailed] = useState(false);
  const [onlyNew, setOnlyNew] = useState(false);

  useEffect(() => {
    api.emailApplicants().then(setData).catch((err) => setError(err.message));
  }, []);

  const rows = useMemo(() => {
    if (!data) return [];
    const term = search.trim().toLowerCase();
    return data.applicants.filter((a) => {
      if (onlyNew && !a.isNew) return false;
      if (onlyNotEmailed && Object.values(a.emails).some((e) => e.status === 'sent')) return false;
      return !term || a.name.toLowerCase().includes(term) || a.studentId.includes(term) || a.email.toLowerCase().includes(term);
    });
  }, [data, search, onlyNotEmailed, onlyNew]);

  if (!data) return <section className={card}>{error ? <ErrorText>{error}</ErrorText> : <p className="text-sm text-slate-400">Loading…</p>}</section>;

  return (
    <section className={card}>
      <div className="flex flex-wrap items-center gap-3">
        <label htmlFor="email-applicant-search" className="sr-only">Search applicants</label>
        <input id="email-applicant-search" placeholder="Search name, ID or email" value={search} onChange={(e) => setSearch(e.target.value)} className={`${input} flex-1 min-w-[200px]`} />
        <label className="flex items-center gap-2 text-xs text-slate-300">
          <input type="checkbox" checked={onlyNotEmailed} onChange={(e) => setOnlyNotEmailed(e.target.checked)} /> Not emailed yet
        </label>
        <label className="flex items-center gap-2 text-xs text-slate-300">
          <input type="checkbox" checked={onlyNew} onChange={(e) => setOnlyNew(e.target.checked)} /> New in latest upload
        </label>
      </div>
      <p className="text-xs text-slate-500">
        {rows.length} of {data.applicants.length} applicants
      </p>

      <div className="overflow-x-auto max-h-[32rem] overflow-y-auto rounded-xl border border-slate-800">
        <table className="w-full text-sm">
          <thead className="text-left text-xs uppercase tracking-wider text-slate-500 bg-slate-950 sticky top-0">
            <tr>
              <th className="py-2 px-3">Applicant</th>
              <th className="py-2 px-3">Evaluation</th>
              {data.campaigns.map((c) => (
                <th key={c.id} className="py-2 px-3 whitespace-nowrap normal-case">{c.name}</th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-800 align-top">
            {rows.map((a) => (
              <tr key={a.studentId}>
                <td className="py-2 px-3">
                  <span className="font-mono text-xs text-blue-300">{a.studentId}</span> {a.name}
                  {a.isNew && <NewBadge />}
                  <div className="text-[11px] text-slate-500">{a.email || 'no email'}</div>
                </td>
                <td className="py-2 px-3 text-xs text-slate-300">{statusLabel(a.status)}</td>
                {data.campaigns.map((c) => {
                  const e = a.emails[c.id];
                  return (
                    <td key={c.id} className="py-2 px-3" title={e?.detail || ''}>
                      {e ? <Pill status={e.status} /> : <span className="text-xs text-slate-600">—</span>}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
