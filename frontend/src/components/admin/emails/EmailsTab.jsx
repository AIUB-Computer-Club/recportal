import React, { useCallback, useEffect, useState } from 'react';
import { BellRing, Mail, MailPlus, ShieldCheck } from 'lucide-react';
import { api } from '../../../api';
import { card, input, smallButton, primaryButton } from '../ui';
import ErrorText from '../ErrorText';
import { Pill } from './Badges';
import { APPLICANT_STATUSES, CAMPAIGN_STATUS } from './constants';
import ProgressBar from './ProgressBar';
import Review from './Review';
import CampaignDetail from './CampaignDetail';
import Templates from './Templates';
import EmailApplicants from './EmailApplicants';

const SECTIONS = [
  { id: 'emails', label: 'Emails' },
  { id: 'templates', label: 'Templates' },
  { id: 'applicants', label: 'Who got what' }
];

export default function EmailsTab() {
  const [section, setSection] = useState('emails');
  const [list, setList] = useState(null);
  const [error, setError] = useState('');
  // What the main area shows: null (list), { type: 'new' }, { type: 'review', campaignId, prepared }, { type: 'detail', campaignId }
  const [view, setView] = useState(null);

  const load = useCallback(async () => {
    try {
      setList(await api.emails());
      setError('');
    } catch (err) {
      setError(err.message);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  // Keep progress fresh while anything is sending.
  const anySending = list?.campaigns.some((c) => c.status === 'sending');
  useEffect(() => {
    if (!anySending) return;
    const timer = setInterval(load, 10000);
    return () => clearInterval(timer);
  }, [anySending, load]);

  const prepare = async (campaignId) => {
    setError('');
    try {
      const prepared = await api.emailAction({ action: 'prepare', campaignId });
      setView({ type: 'review', campaignId, prepared });
      load();
    } catch (err) {
      setError(err.message);
    }
  };

  if (list && !list.season) {
    return <section className={`${card} text-sm text-slate-400`}>Activate a season first. Emails go to the active season's applicants.</section>;
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-1" role="group" aria-label="Email sections">
        {SECTIONS.map((s) => (
          <button
            key={s.id}
            onClick={() => {
              setSection(s.id);
              setView(null);
            }}
            aria-pressed={section === s.id}
            className={`px-3 py-1.5 rounded-lg text-sm ${section === s.id ? 'bg-slate-700 text-white' : 'text-slate-400 hover:text-white'}`}
          >
            {s.label}
          </button>
        ))}
      </div>

      {section === 'templates' && <Templates />}
      {section === 'applicants' && <EmailApplicants />}

      {section === 'emails' && (
        <>
          <ErrorText>{error}</ErrorText>

          {view?.type === 'new' && (
            <NewEmail
              onCancel={() => setView(null)}
              onPrepared={(campaignId, prepared) => {
                setView({ type: 'review', campaignId, prepared });
                load();
              }}
            />
          )}
          {view?.type === 'review' && (
            <Review
              campaignId={view.campaignId}
              prepared={view.prepared}
              perMinute={list?.perMinute || 3}
              canSend={!!list?.canSend}
              onClose={() => {
                setView(null);
                load();
              }}
              onPrepared={(prepared) => setView({ ...view, prepared })}
              onSent={() => {
                setView({ type: 'detail', campaignId: view.campaignId });
                load();
              }}
            />
          )}
          {view?.type === 'detail' && (
            <CampaignDetail campaignId={view.campaignId} canSend={!!list?.canSend} onClose={() => setView(null)} onPrepare={prepare} onChanged={load} />
          )}

          {!view && (
            <>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <p className="text-sm text-slate-400">
                  Season <strong className="text-slate-200">{list?.season.name}</strong>. Emails are sent from noreply@recruitment.aiubcc.org, a few per minute.
                </p>
                <button onClick={() => setView({ type: 'new' })} className={primaryButton}>
                  <MailPlus className="w-4 h-4" /> New email
                </button>
              </div>

              <details className="rounded-xl border border-slate-800 bg-slate-900/60 px-4 py-3 text-xs text-slate-300">
                <summary className="cursor-pointer flex items-center gap-2 font-medium text-slate-200">
                  <ShieldCheck className="w-4 h-4 text-emerald-400" /> Before every batch: staying out of spam
                </summary>
                <ul className="list-disc pl-5 mt-2 space-y-1">
                  <li>Send a test to a Gmail and an Outlook address. Check it arrives in the Inbox, then open "Show original" and confirm SPF, DKIM and DMARC say PASS.</li>
                  <li>Keep the text personal and plain: greet by name, no images, attachments or link shorteners, one or two links at most.</li>
                  <li>Fix bad email addresses in the CSV first. Sending pauses automatically if more than 5% bounce.</li>
                  <li>Mention the club's official Gmail in the text for questions — replies to noreply are not read.</li>
                </ul>
              </details>

              {list?.campaigns.length === 0 && (
                <section className={`${card} text-sm text-slate-400`}>
                  No emails yet for this season. Create a template under <em>Templates</em>, then click <em>New email</em>.
                </section>
              )}

              {list?.campaigns.map((c) => (
                <section key={c.id} className={card}>
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="space-y-1 min-w-0">
                      <h3 className="text-base font-semibold text-white flex flex-wrap items-center gap-2">
                        <Mail className="w-4 h-4 text-blue-400" /> {c.name} <Pill status={c.status} map={CAMPAIGN_STATUS} />
                      </h3>
                      <p className="text-xs text-slate-400">
                        To: {c.statuses.length ? c.statuses.map((s) => APPLICANT_STATUSES.find((x) => x.value === s)?.label || s).join(', ') : 'all applicants'}
                      </p>
                      {c.pauseReason && <p className="text-xs text-amber-300">{c.pauseReason}</p>}
                    </div>
                    <button onClick={() => setView({ type: 'detail', campaignId: c.id })} className={`${smallButton} border-slate-700 text-slate-300 hover:bg-slate-800`}>
                      Open tracking
                    </button>
                  </div>

                  <ProgressBar counts={c.counts} />

                  {c.counts.draft > 0 && (
                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-blue-500/30 bg-blue-500/10 px-3 py-2 text-sm">
                      <span className="text-blue-100">{c.counts.draft} prepared, waiting for you to review and send.</span>
                      <button onClick={() => prepare(c.id)} className={`${smallButton} border-blue-400/40 text-blue-200 hover:bg-blue-500/20`}>
                        Review and send
                      </button>
                    </div>
                  )}

                  {c.counts.draft === 0 && c.pending > 0 && (
                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-sm">
                      <span className="text-amber-100 flex items-center gap-2">
                        <BellRing className="w-4 h-4" />
                        {c.pending} applicant{c.pending === 1 ? " hasn't" : "s haven't"} received this
                        {c.pendingNew > 0 && ` — ${c.pendingNew} new in the latest upload`}.
                      </span>
                      <button onClick={() => prepare(c.id)} className={`${smallButton} border-amber-400/40 text-amber-200 hover:bg-amber-500/20`}>
                        Prepare for these {c.pending}
                      </button>
                    </div>
                  )}
                </section>
              ))}

              {list?.recentTests.length > 0 && (
                <section className={`${card} text-xs`}>
                  <h3 className="text-sm font-semibold text-white">Recent test emails</h3>
                  <ul className="space-y-1 text-slate-300">
                    {list.recentTests.map((t) => (
                      <li key={t.id} className="flex flex-wrap gap-2 items-center">
                        <Pill status={t.status} /> {t.email} — {t.subject}
                        {t.error && <span className="text-rose-300">{t.error}</span>}
                      </li>
                    ))}
                  </ul>
                </section>
              )}
            </>
          )}
        </>
      )}
    </div>
  );
}

function NewEmail({ onCancel, onPrepared }) {
  const [templates, setTemplates] = useState(null);
  const [name, setName] = useState('');
  const [templateId, setTemplateId] = useState('');
  const [statuses, setStatuses] = useState(['selected']);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    api
      .emailTemplates()
      .then((d) => {
        setTemplates(d.templates);
        if (d.templates[0]) {
          setTemplateId(String(d.templates[0].id));
          setName(d.templates[0].name);
        }
      })
      .catch((err) => setError(err.message));
  }, []);

  const toggle = (value) => setStatuses((s) => (s.includes(value) ? s.filter((x) => x !== value) : [...s, value]));

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const prepared = await api.emailAction({ action: 'prepare', name: name.trim(), templateId: Number(templateId), statuses });
      onPrepared(prepared.campaignId, prepared);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  if (templates && templates.length === 0) {
    return (
      <section className={`${card} text-sm text-slate-400`}>
        Create a template first (Templates tab), then come back here.
        <div className="mt-3">
          <button onClick={onCancel} className="px-4 py-2 text-sm text-slate-300 hover:text-white bg-slate-800 rounded-xl">Back</button>
        </div>
      </section>
    );
  }

  return (
    <form onSubmit={submit} className={card}>
      <h2 className="text-lg font-semibold text-white">New email</h2>
      <p className="text-xs text-slate-400">Preparing creates drafts for you to review. Nothing is sent yet.</p>
      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <label htmlFor="new-email-template" className="block text-xs text-slate-300 mb-1">Template</label>
          <select
            id="new-email-template"
            value={templateId}
            onChange={(e) => {
              setTemplateId(e.target.value);
              const t = templates.find((x) => String(x.id) === e.target.value);
              if (t && !name.trim()) setName(t.name);
            }}
            className={`${input} w-full`}
          >
            {(templates || []).map((t) => (
              <option key={t.id} value={t.id}>{t.name}</option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="new-email-name" className="block text-xs text-slate-300 mb-1">Name for tracking (unique in this season)</label>
          <input id="new-email-name" value={name} maxLength={100} onChange={(e) => setName(e.target.value)} className={`${input} w-full`} placeholder="e.g. Viva slot" />
        </div>
      </div>
      <fieldset>
        <legend className="text-xs text-slate-300 mb-1.5">Send to applicants whose evaluation is</legend>
        <div className="flex flex-wrap gap-3">
          {APPLICANT_STATUSES.map((s) => (
            <label key={s.value} className="flex items-center gap-2 text-sm text-slate-200">
              <input type="checkbox" checked={statuses.includes(s.value)} onChange={() => toggle(s.value)} /> {s.label}
            </label>
          ))}
        </div>
        {statuses.length === 0 && <p className="text-xs text-amber-300 mt-1">No status ticked: every applicant in the season will be included.</p>}
      </fieldset>
      <ErrorText>{error}</ErrorText>
      <div className="flex gap-2">
        <button type="submit" disabled={busy || !name.trim() || !templateId} className={primaryButton}>
          Prepare and review
        </button>
        <button type="button" onClick={onCancel} className="px-4 py-2 text-sm text-slate-300 hover:text-white bg-slate-800 rounded-xl">
          Cancel
        </button>
      </div>
    </form>
  );
}
