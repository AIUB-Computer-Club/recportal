import React, { useState } from 'react';
import { CalendarClock, ChevronDown, ChevronUp, Pencil, Plus, Trash2, Wand2, X } from 'lucide-react';
import { api } from '../../api';
import { card, input, smallButton, primaryButton } from '../admin/ui';
import ErrorText from '../admin/ErrorText';
import { slotTimeLabel } from './constants';

const toInput = (value) => (value ? value.slice(0, 16).replace(' ', 'T') : '');
const EMPTY_SLOT = { label: '', startsAt: '', endsAt: '', venue: '', capacity: '' };

// Slots: quick setup, manual edits, and "divide these applicants equally by ID".
export default function SlotsPanel({ slots, applicants, selectedIds, onChanged }) {
  const [open, setOpen] = useState(slots.length === 0);
  const [editing, setEditing] = useState(null); // slot form
  const [generator, setGenerator] = useState(null);
  const [distribute, setDistribute] = useState(null); // { source, slotIds, mode, preview }
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const run = async (fn) => {
    setBusy(true);
    setError('');
    try {
      return await fn();
    } catch (err) {
      setError(err.message);
      return null;
    } finally {
      setBusy(false);
    }
  };

  const saveSlot = () =>
    run(async () => {
      await api.prAction({ action: 'save_slot', ...editing });
      setEditing(null);
      onChanged();
    });

  const deleteSlot = (slot) =>
    run(async () => {
      await api.prAction({ action: 'delete_slot', id: slot.id });
      onChanged();
    });

  const generate = () =>
    run(async () => {
      await api.prAction({ action: 'generate_slots', ...generator });
      setGenerator(null);
      onChanged();
    });

  // Who to distribute: the selected rows, or everyone shortlisted without a slot.
  const sourceIds = (source) =>
    source === 'selected' ? selectedIds : applicants.filter((a) => a.shortlisted && !a.slotId).map((a) => a.studentId);

  const previewDistribution = (next) =>
    run(async () => {
      const ids = sourceIds(next.source);
      if (ids.length === 0 || next.slotIds.length === 0) {
        setDistribute({ ...next, preview: null });
        return;
      }
      const res = await api.prAction({ action: 'distribute', studentIds: ids, slotIds: next.slotIds, mode: next.mode, dryRun: true });
      setDistribute({ ...next, preview: res });
    });

  const applyDistribution = () =>
    run(async () => {
      await api.prAction({ action: 'distribute', studentIds: sourceIds(distribute.source), slotIds: distribute.slotIds, mode: distribute.mode });
      setDistribute(null);
      onChanged();
    });

  const openDistribute = () => {
    const next = { source: selectedIds.length ? 'selected' : 'unslotted', slotIds: slots.map((s) => s.id), mode: 'equal', preview: null };
    setDistribute(next);
    previewDistribution(next);
  };

  return (
    <section className={card}>
      <button onClick={() => setOpen(!open)} className="w-full flex items-center justify-between text-left">
        <span className="text-lg font-semibold text-white flex items-center gap-2">
          <CalendarClock className="w-5 h-5 text-blue-400" /> Viva slots ({slots.length})
        </span>
        {open ? <ChevronUp className="w-4 h-4 text-slate-400" /> : <ChevronDown className="w-4 h-4 text-slate-400" />}
      </button>

      {open && (
        <div className="space-y-4">
          <div className="flex flex-wrap gap-2">
            <button onClick={() => setGenerator({ count: 6, firstStart: '', minutesPerSlot: 60, gapMinutes: 0, venue: '', capacity: '', labelPrefix: 'Slot' })} className={`${smallButton} border-blue-500/30 text-blue-300 hover:bg-blue-500/10`}>
              <Wand2 className="w-3.5 h-3.5" /> Quick setup
            </button>
            <button onClick={() => setEditing({ ...EMPTY_SLOT })} className={`${smallButton} border-slate-700 text-slate-300 hover:bg-slate-800`}>
              <Plus className="w-3.5 h-3.5" /> Add one slot
            </button>
            {slots.length > 0 && (
              <button onClick={openDistribute} className={`${smallButton} border-emerald-500/30 text-emerald-300 hover:bg-emerald-500/10`}>
                Divide applicants into slots…
              </button>
            )}
          </div>

          {generator && (
            <div className="rounded-xl border border-blue-500/30 bg-slate-950/60 p-4 space-y-3">
              <p className="text-sm text-white">Create several back-to-back slots. You can edit each one afterwards.</p>
              <div className="grid gap-2 grid-cols-2 sm:grid-cols-3">
                <Field label="How many slots" id="gen-count"><input id="gen-count" type="number" min={1} max={100} value={generator.count} onChange={(e) => setGenerator({ ...generator, count: e.target.value })} className={`${input} w-full`} /></Field>
                <Field label="First slot starts" id="gen-start"><input id="gen-start" type="datetime-local" value={generator.firstStart} onChange={(e) => setGenerator({ ...generator, firstStart: e.target.value })} className={`${input} w-full`} /></Field>
                <Field label="Minutes per slot" id="gen-minutes"><input id="gen-minutes" type="number" min={5} value={generator.minutesPerSlot} onChange={(e) => setGenerator({ ...generator, minutesPerSlot: e.target.value })} className={`${input} w-full`} /></Field>
                <Field label="Break between slots (min)" id="gen-gap"><input id="gen-gap" type="number" min={0} value={generator.gapMinutes} onChange={(e) => setGenerator({ ...generator, gapMinutes: e.target.value })} className={`${input} w-full`} /></Field>
                <Field label="Venue" id="gen-venue"><input id="gen-venue" value={generator.venue} onChange={(e) => setGenerator({ ...generator, venue: e.target.value })} placeholder="e.g. Room D0201" className={`${input} w-full`} /></Field>
                <Field label="Max per slot (optional)" id="gen-cap"><input id="gen-cap" type="number" min={0} value={generator.capacity} onChange={(e) => setGenerator({ ...generator, capacity: e.target.value })} className={`${input} w-full`} /></Field>
              </div>
              <div className="flex gap-2">
                <button onClick={generate} disabled={busy || !generator.firstStart} className={primaryButton}>Create slots</button>
                <button onClick={() => setGenerator(null)} className="px-4 py-2 text-sm text-slate-300 bg-slate-800 rounded-xl">Cancel</button>
              </div>
            </div>
          )}

          {editing && (
            <div className="rounded-xl border border-blue-500/30 bg-slate-950/60 p-4 space-y-3">
              <div className="grid gap-2 grid-cols-2 sm:grid-cols-5">
                <Field label="Name" id="slot-label"><input id="slot-label" value={editing.label} maxLength={100} onChange={(e) => setEditing({ ...editing, label: e.target.value })} placeholder="Slot 1" className={`${input} w-full`} /></Field>
                <Field label="Starts" id="slot-start"><input id="slot-start" type="datetime-local" value={toInput(editing.startsAt)} onChange={(e) => setEditing({ ...editing, startsAt: e.target.value })} className={`${input} w-full`} /></Field>
                <Field label="Ends" id="slot-end"><input id="slot-end" type="datetime-local" value={toInput(editing.endsAt)} onChange={(e) => setEditing({ ...editing, endsAt: e.target.value })} className={`${input} w-full`} /></Field>
                <Field label="Venue" id="slot-venue"><input id="slot-venue" value={editing.venue} onChange={(e) => setEditing({ ...editing, venue: e.target.value })} className={`${input} w-full`} /></Field>
                <Field label="Max people" id="slot-cap"><input id="slot-cap" type="number" min={0} value={editing.capacity ?? ''} onChange={(e) => setEditing({ ...editing, capacity: e.target.value })} className={`${input} w-full`} /></Field>
              </div>
              <div className="flex gap-2">
                <button onClick={saveSlot} disabled={busy || !editing.label.trim()} className={primaryButton}>Save slot</button>
                <button onClick={() => setEditing(null)} className="px-4 py-2 text-sm text-slate-300 bg-slate-800 rounded-xl">Cancel</button>
              </div>
            </div>
          )}

          {distribute && (
            <div className="rounded-xl border border-emerald-500/30 bg-slate-950/60 p-4 space-y-3">
              <div className="flex items-center justify-between">
                <p className="text-sm text-white">Divide applicants into slots, in student-ID order</p>
                <button onClick={() => setDistribute(null)} className="p-1 text-slate-400 hover:text-white" title="Close"><X className="w-4 h-4" /></button>
              </div>
              <div className="flex flex-wrap gap-4 text-sm">
                <label className="flex items-center gap-2">
                  <input type="radio" name="dist-source" checked={distribute.source === 'unslotted'} onChange={() => previewDistribution({ ...distribute, source: 'unslotted' })} />
                  Shortlisted without a slot ({sourceIds('unslotted').length})
                </label>
                <label className={`flex items-center gap-2 ${selectedIds.length ? '' : 'opacity-40'}`}>
                  <input type="radio" name="dist-source" disabled={!selectedIds.length} checked={distribute.source === 'selected'} onChange={() => previewDistribution({ ...distribute, source: 'selected' })} />
                  Selected rows ({selectedIds.length})
                </label>
              </div>
              <div className="flex flex-wrap gap-4 text-sm">
                <label className="flex items-center gap-2">
                  <input type="radio" name="dist-mode" checked={distribute.mode === 'equal'} onChange={() => previewDistribution({ ...distribute, mode: 'equal' })} /> Equal numbers per slot
                </label>
                <label className="flex items-center gap-2">
                  <input type="radio" name="dist-mode" checked={distribute.mode === 'fill_capacity'} onChange={() => previewDistribution({ ...distribute, mode: 'fill_capacity' })} /> Fill each slot up to its max
                </label>
              </div>
              <fieldset className="flex flex-wrap gap-2">
                <legend className="text-xs text-slate-400 mb-1">Use these slots</legend>
                {slots.map((s) => (
                  <label key={s.id} className="flex items-center gap-1.5 text-xs text-slate-200 border border-slate-700 rounded-lg px-2 py-1">
                    <input
                      type="checkbox"
                      checked={distribute.slotIds.includes(s.id)}
                      onChange={(e) =>
                        previewDistribution({ ...distribute, slotIds: e.target.checked ? [...distribute.slotIds, s.id] : distribute.slotIds.filter((x) => x !== s.id) })
                      }
                    />
                    {s.label}
                  </label>
                ))}
              </fieldset>
              {distribute.preview && (
                <ul className="text-xs text-slate-300 space-y-1">
                  {distribute.preview.plan.map((p) => (
                    <li key={p.slotId}>
                      <strong className="text-white">{p.label}</strong>: {p.studentIds.length} —{' '}
                      <span className="font-mono text-slate-400">{p.studentIds.length ? `${p.studentIds[0]} … ${p.studentIds[p.studentIds.length - 1]}` : 'nobody'}</span>
                    </li>
                  ))}
                  {distribute.preview.unassigned.length > 0 && (
                    <li className="text-amber-300">{distribute.preview.unassigned.length} would stay without a slot (slots are full).</li>
                  )}
                </ul>
              )}
              <p className="text-xs text-slate-500">Only these applicants move. You can still move anyone by hand afterwards.</p>
              <button onClick={applyDistribution} disabled={busy || !distribute.preview || sourceIds(distribute.source).length === 0} className={primaryButton}>
                Apply
              </button>
            </div>
          )}

          <ErrorText>{error}</ErrorText>

          {slots.length > 0 && (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="text-left text-xs uppercase tracking-wider text-slate-500">
                  <tr>
                    <th className="py-2 pr-3">Slot</th>
                    <th className="py-2 pr-3">Time</th>
                    <th className="py-2 pr-3">Venue</th>
                    <th className="py-2 pr-3">People</th>
                    <th className="py-2"><span className="sr-only">Actions</span></th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800">
                  {slots.map((s) => (
                    <tr key={s.id}>
                      <td className="py-2 pr-3 text-white">{s.label}</td>
                      <td className="py-2 pr-3 text-xs text-slate-300 whitespace-nowrap">{slotTimeLabel(s) || '—'}</td>
                      <td className="py-2 pr-3 text-xs text-slate-300">{s.venue || '—'}</td>
                      <td className={`py-2 pr-3 text-xs tabular-nums ${s.capacity !== null && s.assigned > s.capacity ? 'text-amber-300' : 'text-slate-300'}`}>
                        {s.assigned}
                        {s.capacity !== null && ` / ${s.capacity}`}
                      </td>
                      <td className="py-2 text-right whitespace-nowrap">
                        <button onClick={() => setEditing({ ...s, capacity: s.capacity ?? '' })} className="p-1 text-slate-400 hover:text-white" title="Edit"><Pencil className="w-3.5 h-3.5" /></button>
                        <button onClick={() => deleteSlot(s)} disabled={busy} className="p-1 text-slate-400 hover:text-rose-300" title="Delete (people in it keep their place in the list, just without a slot)"><Trash2 className="w-3.5 h-3.5" /></button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </section>
  );
}

function Field({ label, id, children }) {
  return (
    <div>
      <label htmlFor={id} className="block text-[11px] text-slate-400 mb-1">{label}</label>
      {children}
    </div>
  );
}
