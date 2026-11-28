import React from 'react';
import { LayoutDashboard, LogOut, Settings, Users } from 'lucide-react';
import { BRAND_LOGO, BRAND_NAME } from '../config';

const buttonClass =
  'inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-300 hover:text-white bg-slate-800/80 hover:bg-slate-800 border border-slate-700 rounded-xl transition-colors';
const activeClass = 'border-blue-500/60 text-white bg-blue-500/15';

const ROLE_LABEL = { super_admin: 'Super admin', pr: 'PR', board: 'Viva board' };

// Which sections each role can open.
const NAV = {
  super_admin: [
    { view: 'dashboard', label: 'Viva dashboard', icon: LayoutDashboard },
    { view: 'admin', label: 'Admin', icon: Settings }
  ],
  // PR has a single dashboard (the admin panel, limited to their tabs), so no switcher is needed.
  pr: [],
  board: []
};

export default function Navbar({ user, seasonName, applicantCount, view, onOpenList, onNavigate, onLogout }) {
  const items = NAV[user?.role] || [];

  return (
    <header className="sticky top-0 z-40 bg-slate-900/90 backdrop-blur-md border-b border-slate-800 shadow-lg px-4 sm:px-8 py-3.5 print:hidden">
      <div className="max-w-7xl mx-auto flex flex-col md:flex-row items-center justify-between gap-4">
        {/* Left Branding */}
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-slate-800 flex items-center justify-center text-white shadow-md shadow-blue-500/20 border border-blue-400/30 overflow-hidden">
            <img src={BRAND_LOGO} alt={`${BRAND_NAME} logo`} className="w-full h-full object-contain p-1" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <span className="font-bold text-white text-base tracking-tight">{BRAND_NAME}</span>
              <span className="text-[10px] font-semibold uppercase tracking-wider px-1.5 py-0.5 bg-blue-500/20 text-blue-400 border border-blue-500/30 rounded">
                {seasonName || 'Recruitment'}
              </span>
            </div>
            <p className="text-[11px] text-slate-400">
              Signed in as <span className="text-slate-200">{user?.displayName}</span>
              {user?.role && ` · ${ROLE_LABEL[user.role] || user.role}`}
            </p>
          </div>
        </div>

        {/* Actions */}
        <nav className="flex flex-wrap items-center justify-center gap-2.5" aria-label="Sections">
          {view === 'dashboard' && user?.role === 'board' && (
            <button onClick={onOpenList} className={buttonClass}>
              <Users className="w-3.5 h-3.5 text-emerald-400" />
              <span>My Evaluations ({applicantCount})</span>
            </button>
          )}

          {view === 'dashboard' && user?.role === 'super_admin' && applicantCount > 0 && (
            <button onClick={onOpenList} className={buttonClass}>
              <Users className="w-3.5 h-3.5 text-blue-400" />
              <span>All Applicants ({applicantCount})</span>
            </button>
          )}

          {items.map(({ view: target, label, icon: Icon }) => (
            <button
              key={target}
              onClick={() => onNavigate(target)}
              aria-current={view === target ? 'page' : undefined}
              className={`${buttonClass} ${view === target ? activeClass : ''}`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{label}</span>
            </button>
          ))}

          <button onClick={onLogout} className={buttonClass} title="Sign out">
            <LogOut className="w-3.5 h-3.5 text-rose-400" />
            <span>Logout</span>
          </button>
        </nav>
      </div>
    </header>
  );
}
