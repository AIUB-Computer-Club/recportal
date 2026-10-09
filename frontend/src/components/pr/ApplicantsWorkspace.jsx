import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown, ChevronUp, Loader2, MessageSquare, RefreshCw, Star } from 'lucide-react';
import { api } from '../../api';
import { input, smallButton } from '../admin/ui';
import ErrorText from '../admin/ErrorText';
import { NewBadge } from '../admin/emails/Badges';
import CallPanel from './CallPanel';
import SlotsPanel from './SlotsPanel';
import { CALL_OUTCOMES, EVALUATION_LABELS, outcomeInfo, slotName } from './constants';

const REFRESH_MS = 30000;

const COLUMNS = [
  { key: 'studentId', label: 'ID' },
  { key: 'name', label: 'Name' },
  { key: 'department', label: 'Dept' },
  { key: 'shortlisted', label: 'Shortlist' },
  { key: 'slot', label: 'Slot' },
  { key: 'callStatus', label: 'Call' },
  { key: 'status', label: 'Evaluation' }
];

const EMPTY_FILTERS = { shortlist: 'all', slot: 'all', call: 'all', onlyNew: false, search: '' };

function useIsDesktop() {
  const query = '(min-width: 768px)';
  const [isDesktop, setIsDesktop] = useState(() => window.matchMedia(query).matches);
  useEffect(() => {
    const media = window.matchMedia(query);
    const update = () => setIsDesktop(media.matches);
    media.addEventListener('change', update);
    return () => media.removeEventListener('change', update);
  }, []);
  return isDesktop;
}

function CallCell({ applicant }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      <OutcomePill outcome={applicant.callStatus} />
      {applicant.callNote && (
        <span title={applicant.callNote} className="text-slate-400">
          <MessageSquare className="w-3.5 h-3.5" aria-label={`Comment: ${applicant.callNote}`} />
        </span>
      )}
    </span>
  );
}

function OutcomePill({ outcome }) {
  const info = outcomeInfo(outcome);
  if (!info) return <span className="text-xs text-slate-600">Not called</span>;
  return <span className={`inline-block px-1.5 py-0.5 rounded border text-[11px] font-medium whitespace-nowrap ${info.className}`}>{info.label}</span>;
}

export default function ApplicantsWorkspace() {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [sort, setSort] = useState({ key: 'studentId', dir: 1 });
  const [filters, setFilters] = useState(EMPTY_FILTERS);
  const [selected, setSelected] = useState(() => new Set());
  const [expanded, setExpanded] = useState(null);
  const lastClicked = useRef(null);
  const isDesktop = useIsDesktop();

  const load = useCallback(async () => {
    try {
      setData(await api.prApplicants());
      setError('');
    } catch (err) {
      setError(err.message);
    }
  }, []);

  useEffect(() => {
    load();
    // Several PR members may work at once; pick up their changes while this tab is open.
    const timer = setInterval(() => document.visibilityState === 'visible' && load(), REFRESH_MS);
    return () => clearInterval(timer);
  }, [load]);

  const slotsById = useMemo(() => Object.fromEntries((data?.slots || []).map((s) => [s.id, s])), [data]);

  const rows = useMemo(() => {
    if (!data) return [];
    const term = filters.search.trim().toLowerCase();
    const filtered = data.applicants.filter((a) => {
      if (a.studentId === expanded) return true;
      if (filters.shortlist === 'yes' && !a.shortlisted) return false;
      if (filters.shortlist === 'no' && a.shortlisted) return false;
      if (filters.slot === 'none' && a.slotId) return false;
      if (filters.slot !== 'all' && filters.slot !== 'none' && String(a.slotId) !== filters.slot) return false;
      if (filters.call === 'none' && a.callStatus) return false;
      if (filters.call !== 'all' && filters.call !== 'none' && a.callStatus !== filters.call) return false;
      if (filters.onlyNew && !a.isNew) return false;
      if (term && !(`${a.studentId} ${a.name} ${a.phone} ${a.email} ${a.department}`.toLowerCase().includes(term))) return false;
      return true;
    });
    const value = (a) => {
      switch (sort.key) {
        case 'shortlisted':
          return a.shortlisted ? 0 : 1;
        case 'slot':
          return a.slotId ? String(slotsById[a.slotId]?.position ?? 0).padStart(5, '0') : 'zzzzz';
        case 'callStatus':
          return a.callStatus || 'zzzz';
        default:
          return String(a[sort.key] ?? '').toLowerCase();
      }
    };
    // Ties fall back to student ID, the order PR works in.
    return [...filtered].sort((x, y) => (value(x) < value(y) ? -sort.dir : value(x) > value(y) ? sort.dir : x.studentId.localeCompare(y.studentId)));
  }, [data, filters, sort, slotsById, expanded]);

  const counts = useMemo(() => {
    const list = data?.applicants || [];
    return {
      total: list.length,
      shortlisted: list.filter((a) => a.shortlisted).length,
      confirmed: list.filter((a) => a.callStatus === 'confirmed').length,
      notCalled: list.filter((a) => a.shortlisted && !a.callStatus).length
    };
  }, [data]);

  const toggleSort = (key) => setSort((s) => (s.key === key ? { key, dir: -s.dir } : { key, dir: 1 }));

  // Click selects one row; shift-click selects the range from the previous click.
  const toggleRow = (index, event) => {
    const id = rows[index].studentId;
    setSelected((current) => {
      const next = new Set(current);
      const select = !current.has(id);
      if (event.shiftKey && lastClicked.current !== null) {
        const [from, to] = [lastClicked.current, index].sort((a, b) => a - b);
        rows.slice(from, to + 1).forEach((r) => (select ? next.add(r.studentId) : next.delete(r.studentId)));
      } else if (select) next.add(id);
      else next.delete(id);
      return next;
    });
    lastClicked.current = index;
  };

  const allShownSelected = rows.length > 0 && rows.every((r) => selected.has(r.studentId));
  const toggleAllShown = () =>
    setSelected((current) => {
      const next = new Set(current);
      rows.forEach((r) => (allShownSelected ? next.delete(r.studentId) : next.add(r.studentId)));
      return next;
    });

  const act = async (body, clearSelection = true) => {
    setBusy(true);
    setError('');
    try {
      await api.prAction(body);
      if (clearSelection) setSelected(new Set());
      await load();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  // A call panel saved a status or comment: update that row right away (no full reload).
  const applyCall = useCallback((studentId, call) => {
    setData((current) =>
      current && {
        ...current,
        applicants: current.applicants.map((a) =>
          a.studentId === studentId
            ? { ...a, callStatus: call.status, callNote: call.note, callBy: call.by, callAt: call.at, callChanges: a.callChanges + (call.status !== a.callStatus && call.status ? 1 : 0) }
            : a
        )
      }
    );
  }, []);

  const setFilter = (key) => (e) => setFilters((f) => ({ ...f, [key]: e.target.type === 'checkbox' ? e.target.checked : e.target.value }));
  const selectedIds = [...selected];

  if (!data) {
    return <div className="max-w-6xl mx-auto">{error ? <ErrorText>{error}</ErrorText> : <Loader2 className="w-6 h-6 animate-spin text-blue-400 mx-auto mt-16" />}</div>;
  }
  if (!data.season) {
    return <p className="max-w-6xl mx-auto text-sm text-slate-400">There is no active season yet. Ask the super admin to create and activate one.</p>;
  }

  const hasSlots = data.slots.length > 0;

  return (
    <div className="max-w-7xl mx-auto space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-white">Applicants</h2>
          <p className="text-sm text-slate-400">
            {data.season.name} · {counts.total} applicants · <span className="text-blue-300">{counts.shortlisted} shortlisted</span> ·{' '}
            <span className="text-emerald-300">{counts.confirmed} confirmed by phone</span> · <span className="text-amber-300">{counts.notCalled} shortlisted, not called yet</span>
          </p>
        </div>
        <button onClick={load} className={`${smallButton} border-slate-700 text-slate-300 hover:bg-slate-800`}>
          <RefreshCw className="w-3.5 h-3.5" /> Refresh
        </button>
      </div>

      <SlotsPanel slots={data.slots} applicants={data.applicants} selectedIds={selectedIds} onChanged={load} />

      {/* Filters */}
      <div className="grid gap-2 grid-cols-2 md:grid-cols-5">
        <label className="sr-only" htmlFor="pr-search">Search</label>
        <input id="pr-search" placeholder="Search ID, name, phone…" value={filters.search} onChange={setFilter('search')} className={`${input} col-span-2 md:col-span-1`} />
        <label className="sr-only" htmlFor="pr-filter-shortlist">Shortlist</label>
        <select id="pr-filter-shortlist" value={filters.shortlist} onChange={setFilter('shortlist')} className={input}>
          <option value="all">Everyone</option>
          <option value="yes">Shortlisted</option>
          <option value="no">Not shortlisted</option>
        </select>
        <label className="sr-only" htmlFor="pr-filter-slot">Slot</label>
        <select id="pr-filter-slot" value={filters.slot} onChange={setFilter('slot')} className={input} disabled={!hasSlots}>
          <option value="all">All slots</option>
          <option value="none">No slot</option>
          {data.slots.map((s) => (
            <option key={s.id} value={String(s.id)}>{slotName(s)}</option>
          ))}
        </select>
        <label className="sr-only" htmlFor="pr-filter-call">Call</label>
        <select id="pr-filter-call" value={filters.call} onChange={setFilter('call')} className={input}>
          <option value="all">Any call status</option>
          <option value="none">Not called yet</option>
          {CALL_OUTCOMES.map((o) => (
            <option key={o.value} value={o.value}>Call: {o.label}</option>
          ))}
        </select>
        <label className="flex items-center gap-2 text-xs text-slate-300 px-1">
          <input type="checkbox" checked={filters.onlyNew} onChange={setFilter('onlyNew')} /> New in latest upload
        </label>
      </div>

      {/* Bulk actions */}
      <div className="sticky top-[72px] z-30 flex flex-wrap items-center gap-2 rounded-xl border border-slate-800 bg-slate-900/95 backdrop-blur px-3 py-2 text-sm">
        <label className="flex items-center gap-2 text-xs text-slate-300">
          <input type="checkbox" checked={allShownSelected} onChange={toggleAllShown} /> Select all shown ({rows.length})
        </label>
        <span className="text-xs text-slate-500">· {selected.size} selected</span>
        {selected.size > 0 && (
          <>
            <button disabled={busy} onClick={() => act({ action: 'shortlist', studentIds: selectedIds, shortlisted: true })} className={`${smallButton} border-blue-500/30 text-blue-300 hover:bg-blue-500/10`}>
              <Star className="w-3.5 h-3.5" /> Shortlist
            </button>
            <button disabled={busy} onClick={() => act({ action: 'shortlist', studentIds: selectedIds, shortlisted: false })} className={`${smallButton} border-slate-700 text-slate-300 hover:bg-slate-800`}>
              Remove from shortlist
            </button>
            {hasSlots && (
              <>
                <label className="sr-only" htmlFor="pr-bulk-slot">Move selected to slot</label>
                <select
                  id="pr-bulk-slot"
                  value=""
                  disabled={busy}
                  onChange={(e) => e.target.value && act({ action: 'assign', studentIds: selectedIds, slotId: e.target.value === 'none' ? null : Number(e.target.value) })}
                  className="bg-slate-950 border border-slate-700 rounded-lg px-2 py-1 text-xs"
                >
                  <option value="">Move to slot…</option>
                  {data.slots.map((s) => (
                    <option key={s.id} value={s.id}>{slotName(s)}</option>
                  ))}
                  <option value="none">No slot</option>
                </select>
              </>
            )}
            <label className="sr-only" htmlFor="pr-bulk-call">Set call status for selected</label>
            <select
              id="pr-bulk-call"
              value=""
              disabled={busy}
              onChange={(e) => e.target.value && act({ action: 'set_call', studentIds: selectedIds, status: e.target.value === 'clear' ? null : e.target.value })}
              className="bg-slate-950 border border-slate-700 rounded-lg px-2 py-1 text-xs"
            >
              <option value="">Set call status…</option>
              {CALL_OUTCOMES.map((o) => (
                <option key={o.value} value={o.value}>{o.label}</option>
              ))}
              <option value="clear">Clear call status</option>
            </select>
            <button onClick={() => setSelected(new Set())} className="text-xs text-slate-400 hover:text-white">Clear</button>
          </>
        )}
        {busy && <Loader2 className="w-4 h-4 animate-spin text-blue-400" />}
      </div>

      <ErrorText>{error}</ErrorText>

      {isDesktop ? (
      <div className="overflow-x-auto rounded-xl border border-slate-800">
        <table className="w-full text-sm">
          <thead className="text-left text-xs uppercase tracking-wider text-slate-500 bg-slate-900">
            <tr>
              <th className="py-2 px-3 w-8"><span className="sr-only">Select</span></th>
              {COLUMNS.filter((c) => c.key !== 'slot' || hasSlots).map((c) => (
                <th key={c.key} className="py-2 px-3 whitespace-nowrap">
                  <button onClick={() => toggleSort(c.key)} className="inline-flex items-center gap-1 uppercase hover:text-white">
                    {c.label}
                    {sort.key === c.key && (sort.dir === 1 ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />)}
                  </button>
                </th>
              ))}
              <th className="py-2 px-3"><span className="sr-only">Details</span></th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-800">
            {rows.map((a, i) => (
              <React.Fragment key={a.studentId}>
                <tr className={selected.has(a.studentId) ? 'bg-blue-500/5' : ''}>
                  <td className="py-2 px-3">
                    <input type="checkbox" aria-label={`Select ${a.name}`} checked={selected.has(a.studentId)} onClick={(e) => toggleRow(i, e)} onChange={() => {}} />
                  </td>
                  <td className="py-2 px-3 font-mono text-xs text-blue-300 whitespace-nowrap">{a.studentId}</td>
                  <td className="py-2 px-3">
                    {a.name}
                    {a.isNew && <NewBadge />}
                  </td>
                  <td className="py-2 px-3 text-xs text-slate-400">{a.department}</td>
                  <td className="py-2 px-3">
                    <button
                      disabled={busy}
                      onClick={() => act({ action: 'shortlist', studentIds: [a.studentId], shortlisted: !a.shortlisted }, false)}
                      title={a.shortlisted ? 'Remove from shortlist' : 'Shortlist'}
                      className={`p-1 rounded ${a.shortlisted ? 'text-amber-300' : 'text-slate-600 hover:text-slate-300'}`}
                    >
                      <Star className="w-4 h-4" fill={a.shortlisted ? 'currentColor' : 'none'} />
                    </button>
                  </td>
                  {hasSlots && <td className="py-2 px-3 text-xs text-slate-300 whitespace-nowrap">{a.slotId ? slotName(slotsById[a.slotId]) : <span className="text-slate-600">—</span>}</td>}
                  <td className="py-2 px-3">
                    <CallCell applicant={a} />
                  </td>
                  <td className="py-2 px-3 text-xs text-slate-400">{EVALUATION_LABELS[a.status] || a.status}</td>
                  <td className="py-2 px-3 text-right">
                    <button onClick={() => setExpanded(expanded === a.studentId ? null : a.studentId)} className={`${smallButton} border-slate-700 text-slate-300 hover:bg-slate-800`}>
                      {expanded === a.studentId ? 'Close' : 'Call / details'}
                    </button>
                  </td>
                </tr>
                {expanded === a.studentId && (
                  <tr>
                    <td colSpan={COLUMNS.length + 2} className="bg-slate-900/60 px-4 py-4">
                      <CallPanel key={a.studentId} applicant={a} onChanged={applyCall} />
                    </td>
                  </tr>
                )}
              </React.Fragment>
            ))}
          </tbody>
        </table>
      </div>
      ) : (
      /* Phone layout: stacked cards */
      <ul className="space-y-2">
        {rows.map((a, i) => (
          <li key={a.studentId} className={`rounded-xl border p-3 space-y-2 ${selected.has(a.studentId) ? 'border-blue-500/50 bg-blue-500/5' : 'border-slate-800 bg-slate-900'}`}>
            <div className="flex items-start gap-3">
              <input type="checkbox" className="mt-1" aria-label={`Select ${a.name}`} checked={selected.has(a.studentId)} onClick={(e) => toggleRow(i, e)} onChange={() => {}} />
              <div className="flex-1 min-w-0">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="font-mono text-xs text-blue-300">{a.studentId}</span>
                  {a.isNew && <NewBadge />}
                  <CallCell applicant={a} />
                </div>
                <p className="text-sm text-white">{a.name}</p>
                <p className="text-xs text-slate-400">
                  {a.department}
                  {a.slotId && ` · ${slotName(slotsById[a.slotId])}`}
                </p>
              </div>
              <button
                disabled={busy}
                onClick={() => act({ action: 'shortlist', studentIds: [a.studentId], shortlisted: !a.shortlisted }, false)}
                title={a.shortlisted ? 'Remove from shortlist' : 'Shortlist'}
                className={`p-1.5 rounded ${a.shortlisted ? 'text-amber-300' : 'text-slate-600'}`}
              >
                <Star className="w-5 h-5" fill={a.shortlisted ? 'currentColor' : 'none'} />
              </button>
            </div>
            {expanded === a.studentId ? (
              <>
                <CallPanel key={a.studentId} applicant={a} onChanged={applyCall} />
                <button onClick={() => setExpanded(null)} className="text-xs text-slate-400">Close</button>
              </>
            ) : (
              <button onClick={() => setExpanded(a.studentId)} className={`${smallButton} border-slate-700 text-slate-300 w-full justify-center py-2`}>
                Call / details
              </button>
            )}
          </li>
        ))}
      </ul>
      )}

      {rows.length === 0 && <p className="text-sm text-slate-500 text-center py-8">No applicants match these filters.</p>}
    </div>
  );
}
