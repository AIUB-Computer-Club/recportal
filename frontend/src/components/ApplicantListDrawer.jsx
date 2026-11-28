import React, { useState } from 'react';
import { X, Search, User } from 'lucide-react';
import { slotName } from './pr/constants';

export default function ApplicantListDrawer({
  isOpen,
  onClose,
  applicants,
  selectedApplicant,
  onSelectApplicant,
  applicantStatuses,
  title = 'All Applicants'
}) {
  const [filterDept, setFilterDept] = useState('ALL');
  const [filterStatus, setFilterStatus] = useState('ALL');
  const [filterText, setFilterText] = useState('');
  const [filterSlot, setFilterSlot] = useState('ALL');

  if (!isOpen) return null;

  // Extract unique departments
  const departments = ['ALL', ...new Set(applicants.map((a) => a.department).filter(Boolean))];

  // Slots used in this list, in schedule order.
  const slots = [...new Map(applicants.filter((a) => a.slot).map((a) => [a.slot.id, a.slot])).values()].sort((a, b) => a.position - b.position);
  const hasSlots = slots.length > 0;

  const filtered = applicants.filter((app) => {
    const matchesSlot = filterSlot === 'ALL' || (filterSlot === 'NONE' ? !app.slot : String(app.slot?.id) === filterSlot);
    if (!matchesSlot) return false;
    const matchesDept = filterDept === 'ALL' || app.department === filterDept;
    const currentStatus = applicantStatuses[app.id] || 'unreviewed';
    const matchesStatus = filterStatus === 'ALL' || currentStatus === filterStatus;
    const matchesText =
      !filterText.trim() ||
      app.id.toLowerCase().includes(filterText.toLowerCase()) ||
      app.fullName.toLowerCase().includes(filterText.toLowerCase()) ||
      app.firstChoice.toLowerCase().includes(filterText.toLowerCase());

    return matchesDept && matchesStatus && matchesText;
  });
  // Group by slot (schedule order), then student ID. Slots are a guide only: anyone can be opened.
  if (hasSlots) {
    filtered.sort((a, b) => (a.slot?.position ?? 1e9) - (b.slot?.position ?? 1e9) || a.id.localeCompare(b.id));
  }

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/60 backdrop-blur-sm animate-fade-in">
      <div className="w-full max-w-xl h-full bg-slate-900 border-l border-slate-800 shadow-2xl flex flex-col">
        {/* Header */}
        <div className="p-6 border-b border-slate-800 flex items-center justify-between">
          <div>
            <h3 className="text-lg font-bold text-white">{title}</h3>
            <p className="text-xs text-slate-400">
              Showing {filtered.length} of {applicants.length} candidates
            </p>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-white hover:bg-slate-800 rounded-lg transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Filters */}
        <div className="p-4 border-b border-slate-800/80 bg-slate-900/60 space-y-3">
          {/* Quick search inside drawer */}
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
            <input
              type="text"
              placeholder="Filter by name, ID, or preference..."
              value={filterText}
              onChange={(e) => setFilterText(e.target.value)}
              className="w-full pl-9 pr-4 py-2 text-xs bg-slate-800 border border-slate-700 rounded-xl text-slate-100 placeholder:text-slate-400 outline-none focus:border-blue-500"
            />
          </div>

          <div className="flex gap-2">
            <select
              value={filterDept}
              onChange={(e) => setFilterDept(e.target.value)}
              className="text-xs bg-slate-800 border border-slate-700 text-slate-300 rounded-lg px-2.5 py-1.5 outline-none focus:border-blue-500 flex-1"
            >
              <option value="ALL">All Departments</option>
              {departments
                .filter((d) => d !== 'ALL')
                .map((d) => (
                  <option key={d} value={d}>
                    {d}
                  </option>
                ))}
            </select>

            <select
              value={filterStatus}
              onChange={(e) => setFilterStatus(e.target.value)}
              className="text-xs bg-slate-800 border border-slate-700 text-slate-300 rounded-lg px-2.5 py-1.5 outline-none focus:border-blue-500 flex-1"
            >
              <option value="ALL">All Statuses</option>
              <option value="unreviewed">Unreviewed</option>
              <option value="interviewed">Interviewed</option>
              <option value="selected">Selected</option>
              <option value="hold">On Hold</option>
              <option value="rejected">Rejected</option>
            </select>
          </div>
          {hasSlots && (
            <select
              value={filterSlot}
              onChange={(e) => setFilterSlot(e.target.value)}
              aria-label="Filter by slot"
              className="w-full text-xs bg-slate-800 border border-slate-700 text-slate-300 rounded-lg px-2.5 py-1.5 outline-none focus:border-blue-500"
            >
              <option value="ALL">All slots</option>
              {slots.map((sl) => (
                <option key={sl.id} value={String(sl.id)}>{slotName(sl)}</option>
              ))}
              <option value="NONE">No slot</option>
            </select>
          )}
        </div>

        {/* List of candidates */}
        <div className="flex-1 overflow-y-auto divide-y divide-slate-800/60 p-2">
          {filtered.length > 0 ? (
            filtered.map((app, index) => {
              const isSelected = selectedApplicant?.id === app.id;
              const status = applicantStatuses[app.id] || 'unreviewed';
              const startsGroup = hasSlots && (index === 0 || filtered[index - 1].slot?.id !== app.slot?.id);

              return (
                <React.Fragment key={app.id}>
                {startsGroup && (
                  <div className="px-2 pt-3 pb-1 text-[11px] font-semibold uppercase tracking-wider text-blue-300">
                    {app.slot ? slotName(app.slot) : 'No slot'}
                  </div>
                )}
                <div
                  onClick={() => {
                    onSelectApplicant(app);
                    onClose();
                  }}
                  className={`p-3.5 rounded-xl cursor-pointer transition-all flex items-center justify-between gap-3 ${
                    isSelected
                      ? 'bg-blue-600/20 border border-blue-500/40 text-white'
                      : 'hover:bg-slate-800/60 text-slate-300'
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-10 h-10 rounded-full bg-slate-800 border border-slate-700 overflow-hidden flex-shrink-0 flex items-center justify-center">
                      {app.imageUrl ? (
                        <img
                          src={app.imageUrl}
                          alt={app.fullName}
                          className="w-full h-full object-cover"
                          onError={(e) => {
                            e.currentTarget.style.display = 'none';
                          }}
                        />
                      ) : (
                        <User className="w-4 h-4 text-slate-400" />
                      )}
                    </div>

                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-xs font-semibold text-blue-400">
                          {app.id}
                        </span>
                        <span className="text-[10px] px-1.5 py-0.5 bg-slate-800 border border-slate-700 rounded text-slate-300 font-medium">
                          {app.department}
                        </span>
                        {app.isNew && (
                          <span className="text-[10px] px-1.5 py-0.5 rounded font-semibold uppercase tracking-wide bg-amber-500/20 text-amber-300 border border-amber-500/30" title="Added in the latest upload">
                            New
                          </span>
                        )}
                      </div>
                      <div className="text-sm font-semibold text-white truncate mt-0.5">
                        {app.fullName}
                      </div>
                      <div className="text-[11px] text-slate-400 truncate mt-0.5">
                        1st Choice: <span className="text-slate-300">{app.firstChoice}</span>
                      </div>
                    </div>
                  </div>

                  <div className="text-right flex flex-col items-end gap-1 flex-shrink-0">
                    <span
                      className="font-mono text-xs font-bold text-amber-400 blur-[5px] hover:blur-none transition-all duration-200 select-none cursor-pointer"
                      title="Hover to view CGPA"
                    >
                      {app.cgpa !== 'N/A' ? `${app.cgpa} CGPA` : ''}
                    </span>
                    <span
                      className={`text-[10px] px-2 py-0.5 rounded-full font-medium ${
                        status === 'interviewed'
                          ? 'bg-blue-500/20 text-blue-400 border border-blue-500/30'
                          : status === 'rejected'
                          ? 'bg-rose-500/20 text-rose-400 border border-rose-500/30'
                          : status === 'hold'
                          ? 'bg-amber-500/20 text-amber-400 border border-amber-500/30'
                          : 'bg-slate-800 text-slate-400'
                      }`}
                    >
                      {status}
                    </span>
                  </div>
                </div>
                </React.Fragment>
              );
            })
          ) : (
            <div className="p-8 text-center text-sm text-slate-400">
              No applicants matched the filter criteria.
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
