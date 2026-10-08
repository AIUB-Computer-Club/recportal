import React, { useState } from 'react';
import { CalendarRange, ClipboardList, History, Mail, Users } from 'lucide-react';
import SeasonsTab from './SeasonsTab';
import AccountsTab from './AccountsTab';
import ActivityTab from './ActivityTab';
import EmailsTab from './emails/EmailsTab';
import ApplicantsWorkspace from '../pr/ApplicantsWorkspace';

// One dashboard for super admins and PR; each tab lists the roles that may open it.
// (The server enforces the same rules — hiding a tab is only for clarity.)
const TABS = [
  { id: 'applicants', label: 'Applicants', icon: ClipboardList, roles: ['super_admin', 'pr'] },
  { id: 'seasons', label: 'Seasons', icon: CalendarRange, roles: ['super_admin'] },
  { id: 'accounts', label: 'Accounts', icon: Users, roles: ['super_admin'] },
  { id: 'emails', label: 'Emails', icon: Mail, roles: ['super_admin', 'pr'] },
  { id: 'activity', label: 'Activity', icon: History, roles: ['super_admin'] }
];
const TAB_STORAGE_KEY = 'recportal_admin_tab';

function readSavedTab(allowed) {
  try {
    const saved = localStorage.getItem(TAB_STORAGE_KEY);
    return allowed.some((t) => t.id === saved) ? saved : allowed[0].id;
  } catch {
    return allowed[0].id;
  }
}

export default function AdminPanel({ currentUser }) {
  const tabs = TABS.filter((t) => t.roles.includes(currentUser.role));
  const [tab, setTab] = useState(() => readSavedTab(tabs));
  const isSuperAdmin = currentUser.role === 'super_admin';

  const selectTab = (id) => {
    setTab(id);
    try {
      localStorage.setItem(TAB_STORAGE_KEY, id);
    } catch {
      // Remembering the tab is only a convenience.
    }
  };

  return (
    <div className="max-w-7xl mx-auto space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-white">{isSuperAdmin ? 'Admin panel' : 'Recruitment dashboard'}</h1>
        <p className="text-sm text-slate-400">
          {isSuperAdmin ? (
            <>
              Board members only see the <strong className="text-slate-200">active</strong> season. Upload a new CSV any time to update a season — evaluations are kept.
            </>
          ) : (
            <>Shortlist applicants, divide them into viva slots, log your calls and prepare emails for the active season.</>
          )}
        </p>
      </div>

      <div role="tablist" aria-label="Sections" className="flex flex-wrap gap-1 border-b border-slate-800">
        {tabs.map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            role="tab"
            id={`admin-tab-${id}`}
            aria-selected={tab === id}
            aria-controls={`admin-panel-${id}`}
            onClick={() => selectTab(id)}
            className={`inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium border-b-2 -mb-px transition-colors ${
              tab === id ? 'border-blue-500 text-white' : 'border-transparent text-slate-400 hover:text-slate-200'
            }`}
          >
            <Icon className="w-4 h-4" /> {label}
          </button>
        ))}
      </div>

      <div role="tabpanel" id={`admin-panel-${tab}`} aria-labelledby={`admin-tab-${tab}`}>
        {tab === 'applicants' && <ApplicantsWorkspace />}
        {tab === 'seasons' && <SeasonsTab />}
        {tab === 'accounts' && <AccountsTab currentUser={currentUser} />}
        {tab === 'emails' && <EmailsTab />}
        {tab === 'activity' && <ActivityTab />}
      </div>
    </div>
  );
}
