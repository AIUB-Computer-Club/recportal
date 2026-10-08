import React, { useState } from 'react';
import { CalendarRange, History, Mail, Users } from 'lucide-react';
import SeasonsTab from './SeasonsTab';
import AccountsTab from './AccountsTab';
import ActivityTab from './ActivityTab';
import EmailsTab from './emails/EmailsTab';

const TABS = [
  { id: 'seasons', label: 'Seasons', icon: CalendarRange },
  { id: 'accounts', label: 'Accounts', icon: Users },
  { id: 'emails', label: 'Emails', icon: Mail },
  { id: 'activity', label: 'Activity', icon: History }
];
const TAB_STORAGE_KEY = 'recportal_admin_tab';

function readSavedTab() {
  try {
    const saved = localStorage.getItem(TAB_STORAGE_KEY);
    return TABS.some((t) => t.id === saved) ? saved : 'seasons';
  } catch {
    return 'seasons';
  }
}

export default function AdminPanel({ currentUser }) {
  const [tab, setTab] = useState(readSavedTab);

  const selectTab = (id) => {
    setTab(id);
    try {
      localStorage.setItem(TAB_STORAGE_KEY, id);
    } catch {
      // Remembering the tab is only a convenience.
    }
  };

  return (
    <div className="max-w-5xl mx-auto space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-white">Admin panel</h1>
        <p className="text-sm text-slate-400">
          Board members only see the <strong className="text-slate-200">active</strong> season. Upload a new CSV any time to update a season — evaluations are kept.
        </p>
      </div>

      <div role="tablist" aria-label="Admin sections" className="flex flex-wrap gap-1 border-b border-slate-800">
        {TABS.map(({ id, label, icon: Icon }) => (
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
        {tab === 'seasons' && <SeasonsTab />}
        {tab === 'accounts' && <AccountsTab currentUser={currentUser} />}
        {tab === 'emails' && <EmailsTab />}
        {tab === 'activity' && <ActivityTab />}
      </div>
    </div>
  );
}
