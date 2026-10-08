import React from 'react';
import { MESSAGE_STATUS } from './constants';

export function Pill({ status, map = MESSAGE_STATUS }) {
  const s = map[status] || { label: status, className: 'bg-slate-700 text-slate-300' };
  return <span className={`inline-block px-2 py-0.5 rounded-full text-[11px] font-semibold whitespace-nowrap ${s.className}`}>{s.label}</span>;
}

export function NewBadge() {
  return (
    <span className="ml-1.5 px-1.5 py-0.5 rounded text-[10px] font-semibold uppercase tracking-wide bg-amber-500/20 text-amber-300 border border-amber-500/30" title="Added in the latest upload">
      New
    </span>
  );
}
