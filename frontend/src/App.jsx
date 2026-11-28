import React, { useState, useEffect, useRef, useCallback } from 'react';
import { Loader2, CalendarOff, Inbox, Settings, Search } from 'lucide-react';
import Navbar from './components/Navbar';
import ApplicantCard from './components/ApplicantCard';
import ApplicantListDrawer from './components/ApplicantListDrawer';
import LoginScreen from './components/LoginScreen';
import AdminPanel from './components/admin/AdminPanel';
import SearchCorner from './components/SearchCorner';
import { api, setCsrfToken, setUnauthorizedHandler } from './api';

const POLL_INTERVAL_MS = 10000;

function EmptyState({ icon: Icon, title, children }) {
  return (
    <div className="max-w-2xl mx-auto my-12 bg-slate-900 border border-slate-800 rounded-3xl p-8 sm:p-12 text-center space-y-4 shadow-2xl">
      <div className="w-16 h-16 rounded-2xl bg-blue-500/10 border border-blue-500/20 text-blue-400 flex items-center justify-center mx-auto">
        <Icon className="w-8 h-8" />
      </div>
      <h2 className="text-xl font-bold text-white">{title}</h2>
      <div className="text-sm text-slate-400 max-w-md mx-auto leading-relaxed space-y-4">{children}</div>
    </div>
  );
}

export default function App() {
  const [session, setSession] = useState({ status: 'loading', user: null, notice: '' });
  const [view, setView] = useState('dashboard');

  const [season, setSeason] = useState(null);
  const [applicants, setApplicants] = useState([]);
  const [isLoadingApplicants, setIsLoadingApplicants] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [selectedApplicant, setSelectedApplicant] = useState(null);
  const [searchTerm, setSearchTerm] = useState('');

  const [evaluations, setEvaluations] = useState({});
  const [sync, setSync] = useState({ lastSyncedAt: null, error: '' });
  const [isListOpen, setIsListOpen] = useState(false);
  const [removedNotice, setRemovedNotice] = useState(null);

  // Guards against a slow poll overwriting a save that happened after it started.
  const writeSeqRef = useRef(0);
  const pollSeqRef = useRef(0);
  const seasonIdRef = useRef(null);

  const isSignedIn = session.status === 'in';
  const isSuperAdmin = session.user?.role === 'super_admin';
  const isPR = session.user?.role === 'pr';
  const isBoard = session.user?.role === 'board';

  const resetData = () => {
    setSeason(null);
    seasonIdRef.current = null;
    setApplicants([]);
    setSelectedApplicant(null);
    setSearchTerm('');
    setEvaluations({});
  };

  const handleSignedOut = useCallback((reason) => {
    setCsrfToken('');
    setSession({ status: 'out', user: null, notice: reason === 'expired' ? 'Your session expired. Please sign in again.' : '' });
    setView('dashboard');
    resetData();
  }, []);

  const handleSession = (data) => {
    setCsrfToken(data.csrfToken);
    setSession({ status: 'in', user: data.user, notice: '' });
    // PR works in the shared admin dashboard; boards and super admins start on the viva dashboard.
    setView(data.user.role === 'pr' ? 'admin' : 'dashboard');
  };

  // Restore an existing session on page load.
  useEffect(() => {
    setUnauthorizedHandler(handleSignedOut);
    api
      .me()
      .then(handleSession)
      .catch((err) => handleSignedOut(err.data?.reason));
  }, [handleSignedOut]);

  const loadApplicants = useCallback(async () => {
    setIsLoadingApplicants(true);
    setLoadError('');
    try {
      if (session.user?.role === 'board') {
        const data = await api.myEvaluations();
        const list = data.applicants || [];
        setSeason(data.season);
        seasonIdRef.current = data.season?.id ?? null;
        setApplicants(list);
        setEvaluations(data.evaluations || {});
        if (list.length > 0) {
          setSelectedApplicant((curr) => list.find((a) => a.id === curr?.id) || list[0]);
          setSearchTerm((curr) => (list.some((a) => a.id === curr) ? curr : list[0].id));
        }
      } else if (session.user?.role === 'super_admin') {
        const data = await api.applicants();
        const list = data.applicants || [];
        setSeason(data.season);
        seasonIdRef.current = data.season?.id ?? null;
        setApplicants(list);
        setSelectedApplicant((current) => list.find((a) => a.id === current?.id) || list[0] || null);
        setSearchTerm((current) => (list.some((a) => a.id === current) ? current : list[0]?.id || ''));
      }
    } catch (err) {
      setLoadError(err.message);
    } finally {
      setIsLoadingApplicants(false);
    }
  }, [session.user?.role]);

  const refreshEvaluations = useCallback(async () => {
    if (session.user?.role === 'pr') return;
    const pollSeq = ++pollSeqRef.current;
    const writeSeqAtStart = writeSeqRef.current;
    try {
      if (session.user?.role === 'board') {
        const data = await api.myEvaluations();
        if (pollSeq !== pollSeqRef.current || writeSeqAtStart !== writeSeqRef.current) return;
        if ((data.season?.id ?? null) !== seasonIdRef.current) {
          loadApplicants();
        }
        setEvaluations((prev) => ({ ...prev, ...(data.evaluations || {}) }));
        if (data.applicants) {
          setApplicants(data.applicants);
        }
        setSync({ lastSyncedAt: new Date(), error: '' });
      } else if (session.user?.role === 'super_admin') {
        const data = await api.evaluations();
        if (pollSeq !== pollSeqRef.current || writeSeqAtStart !== writeSeqRef.current) return;
        if ((data.season?.id ?? null) !== seasonIdRef.current) {
          loadApplicants();
        }
        setEvaluations(data.evaluations || {});
        setSync({ lastSyncedAt: new Date(), error: '' });
      }
    } catch (err) {
      if (pollSeq === pollSeqRef.current) setSync((s) => ({ ...s, error: err.message }));
    }
  }, [session.user?.role, loadApplicants]);

  // Load data whenever the dashboard is shown.
  useEffect(() => {
    if (!isSignedIn || view !== 'dashboard') return;
    loadApplicants().then(refreshEvaluations);
  }, [isSignedIn, view, loadApplicants, refreshEvaluations]);

  // Poll for changes while this tab is visible.
  useEffect(() => {
    if (!isSignedIn || view !== 'dashboard' || session.user?.role === 'pr') return;
    const tick = () => {
      if (document.visibilityState === 'visible') refreshEvaluations();
    };
    const interval = setInterval(tick, POLL_INTERVAL_MS);
    document.addEventListener('visibilitychange', tick);
    return () => {
      clearInterval(interval);
      document.removeEventListener('visibilitychange', tick);
    };
  }, [isSignedIn, view, session.user?.role, refreshEvaluations]);

  // A full student ID that is not in the list may belong to someone removed from it.
  useEffect(() => {
    const id = searchTerm.trim();
    if (!isSignedIn || view !== 'dashboard' || isBoard || !/^\d{2}-\d{5}-\d$/.test(id) || applicants.some((a) => a.id === id)) {
      setRemovedNotice(null);
      return;
    }
    let cancelled = false;
    api
      .lookupApplicant(id)
      .then((d) => !cancelled && setRemovedNotice(d.removedMatch))
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [searchTerm, applicants, isSignedIn, view, isBoard]);

  // Start loading applicant photos as soon as the list is available.
  useEffect(() => {
    applicants.forEach(({ imageUrl }) => {
      if (!imageUrl || imageUrl.startsWith('data:image/')) return;
      const image = new Image();
      image.decoding = 'async';
      image.src = imageUrl;
    });
  }, [applicants]);

  const handleLogin = async (username, password) => {
    try {
      handleSession(await api.login(username, password));
      return null;
    } catch (err) {
      return err.message;
    }
  };

  const handleLogout = async () => {
    try {
      await api.logout();
    } catch {
      // Session may already be gone; sign out locally regardless.
    }
    handleSignedOut('logout');
  };

  const applyServerEvaluation = (studentId, evaluation) => {
    setEvaluations((current) => ({ ...current, [studentId]: evaluation }));
    if (isBoard && selectedApplicant && selectedApplicant.id === studentId) {
      setApplicants((prev) => {
        if (prev.some((a) => a.id === studentId)) return prev;
        return [selectedApplicant, ...prev];
      });
    }
    setSync({ lastSyncedAt: new Date(), error: '' });
  };

  const handleStatusChange = async (newStatus) => {
    if (!selectedApplicant) return;
    const studentId = selectedApplicant.id;
    const previous = evaluations[studentId];
    writeSeqRef.current++;
    setEvaluations((current) => ({ ...current, [studentId]: { ...current[studentId], status: newStatus } }));
    try {
      const res = await api.saveEvaluation(studentId, { status: newStatus });
      applyServerEvaluation(studentId, res.evaluation);
    } catch (err) {
      setEvaluations((current) => ({ ...current, [studentId]: previous }));
      setSync((s) => ({ ...s, error: `Status not saved: ${err.message}` }));
    }
  };

  const handleNoteSave = async (studentId, note) => {
    writeSeqRef.current++;
    try {
      const res = await api.saveEvaluation(studentId, { note });
      applyServerEvaluation(studentId, res.evaluation);
    } catch (err) {
      setSync((s) => ({ ...s, error: `Note not saved: ${err.message}` }));
      throw err;
    }
  };

  const handleSelectApplicant = useCallback(async (app) => {
    setSelectedApplicant(app);
    if (!app) return;
    setSearchTerm(app.id);
    if (isBoard) {
      try {
        const res = await api.getEvaluation(app.id);
        if (res.locked) {
          setEvaluations((current) => ({ ...current, [app.id]: { locked: true } }));
        } else if (res.evaluation) {
          setEvaluations((current) => ({ ...current, [app.id]: res.evaluation }));
        } else {
          setEvaluations((current) => ({ ...current, [app.id]: { status: 'unreviewed', note: '' } }));
        }
      } catch (err) {
        setSync((s) => ({ ...s, error: `Could not load evaluation: ${err.message}` }));
      }
    }
  }, [isBoard]);

  const handleServerSearch = useCallback(async (query) => {
    try {
      const data = await api.searchApplicants(query);
      return data.applicants || [];
    } catch {
      return [];
    }
  }, []);

  const handleReleaseEvaluation = async (studentId) => {
    if (!window.confirm(`Release evaluation claim for ${studentId}? This allows another board to evaluate this applicant.`)) return;
    try {
      await api.releaseEvaluation(studentId);
      refreshEvaluations();
    } catch (err) {
      alert(`Could not release claim: ${err.message}`);
    }
  };

  const currentIndex = selectedApplicant ? applicants.findIndex((a) => a.id === selectedApplicant.id) : -1;
  const handlePrevious = () => currentIndex > 0 && handleSelectApplicant(applicants[currentIndex - 1]);
  const handleNext = () =>
    currentIndex >= 0 && currentIndex < applicants.length - 1 && handleSelectApplicant(applicants[currentIndex + 1]);

  if (session.status === 'loading') {
    return (
      <div className="min-h-screen bg-slate-950 flex items-center justify-center">
        <Loader2 className="w-8 h-8 animate-spin text-blue-400" />
      </div>
    );
  }
  if (!isSignedIn) return <LoginScreen onLogin={handleLogin} notice={session.notice} />;

  const statusMap = Object.fromEntries(Object.entries(evaluations).map(([id, e]) => [id, e?.status]));
  const selectedEvaluation = selectedApplicant ? evaluations[selectedApplicant.id] : null;

  const renderDashboard = () => {
    if (isLoadingApplicants && !applicants.length) {
      return <div className="flex justify-center py-24"><Loader2 className="w-8 h-8 animate-spin text-blue-400" /></div>;
    }
    if (loadError) {
      return (
        <EmptyState icon={Inbox} title="Could not load applicants">
          <p>{loadError}</p>
          <button onClick={loadApplicants} className="px-4 py-2 bg-blue-600 hover:bg-blue-500 text-white rounded-xl text-sm font-semibold">Try again</button>
        </EmptyState>
      );
    }
    if (!season) {
      return (
        <EmptyState icon={CalendarOff} title="No active recruitment season">
          <p>{isSuperAdmin ? 'Create or activate a season in the admin panel.' : 'Ask the super admin to activate the current season.'}</p>
          {isSuperAdmin && <AdminButton onClick={() => setView('admin')} />}
        </EmptyState>
      );
    }
    if (!applicants.length && !selectedApplicant) {
      if (isBoard) {
        return (
          <div className="max-w-2xl mx-auto my-12 bg-slate-900 border border-slate-800 rounded-3xl p-8 sm:p-12 text-center space-y-4 shadow-2xl">
            <div className="w-16 h-16 rounded-2xl bg-blue-500/10 border border-blue-500/20 text-blue-400 flex items-center justify-center mx-auto">
              <Search className="w-8 h-8" />
            </div>
            <h2 className="text-xl font-bold text-white">Search for a Shortlisted Candidate</h2>
            <p className="text-sm text-slate-400 max-w-md mx-auto leading-relaxed">
              Type a Student ID (e.g. <span className="text-blue-400 font-mono">24-59312-3</span>) or name to begin evaluation. Candidates you evaluate will appear here.
            </p>
            <div className="pt-2 max-w-sm mx-auto">
              <SearchCorner
                applicants={[]}
                selectedApplicant={selectedApplicant}
                onSelectApplicant={handleSelectApplicant}
                searchTerm={searchTerm}
                setSearchTerm={setSearchTerm}
                onServerSearch={handleServerSearch}
              />
            </div>
          </div>
        );
      }
      return (
        <EmptyState icon={Inbox} title={`No applicants in ${season.name} yet`}>
          <p>{isSuperAdmin ? 'Upload the applicant CSV for this season in the admin panel.' : 'The super admin has not uploaded the applicant list yet.'}</p>
          {isSuperAdmin && <AdminButton onClick={() => setView('admin')} />}
        </EmptyState>
      );
    }
    return (
      <>
      {removedNotice && (
        <div role="status" className="max-w-5xl mx-auto rounded-xl border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-sm text-amber-100">
          <span className="font-mono">{removedNotice.studentId}</span> {removedNotice.name} was <strong>removed from the applicant list</strong>
          {removedNotice.removedAt ? ` on ${new Date(removedNotice.removedAt.replace(' ', 'T')).toLocaleString()}` : ''}. Check with the super admin before taking their viva.
        </div>
      )}
      <ApplicantCard
        applicant={selectedApplicant}
        onPrevious={handlePrevious}
        onNext={handleNext}
        hasPrevious={currentIndex > 0}
        hasNext={currentIndex >= 0 && currentIndex < applicants.length - 1}
        currentIndex={currentIndex >= 0 ? currentIndex : 0}
        totalCount={applicants.length > 0 ? applicants.length : (selectedApplicant ? 1 : 0)}
        status={selectedEvaluation?.status || 'unreviewed'}
        onStatusChange={handleStatusChange}
        note={selectedEvaluation?.note || ''}
        onNoteSave={handleNoteSave}
        evaluationMeta={selectedEvaluation}
        applicants={applicants}
        selectedApplicant={selectedApplicant}
        onSelectApplicant={handleSelectApplicant}
        searchTerm={searchTerm}
        setSearchTerm={setSearchTerm}
        onServerSearch={isBoard ? handleServerSearch : null}
        isSuperAdmin={isSuperAdmin}
        onReleaseEvaluation={isSuperAdmin ? handleReleaseEvaluation : null}
      />
      </>
    );
  };

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col font-sans">
      <Navbar
        user={session.user}
        seasonName={season?.name}
        applicantCount={applicants.length}
        view={view}
        onOpenList={() => setIsListOpen(true)}
        onNavigate={setView}
        onLogout={handleLogout}
      />

      <main className="flex-1 max-w-7xl w-full mx-auto p-4 sm:p-6 lg:p-8 space-y-6">
        {(view === 'admin' && isSuperAdmin) || isPR ? (
          <AdminPanel currentUser={session.user} />
        ) : (
          <>
            {season && (
              <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-slate-400 border-b border-slate-800/80 pb-4 print:hidden">
                <div className="flex items-center gap-2.5">
                  <span>
                    Season: <strong className="text-slate-200">{season.name}</strong>
                  </span>
                  <span className="px-2 py-0.5 rounded-full bg-slate-800 text-slate-300 font-mono font-medium">
                    {isBoard ? `${applicants.length} evaluated by you` : `${applicants.length} ${applicants.length === 1 ? 'applicant' : 'applicants'}`}
                  </span>
                </div>
                <SyncIndicator sync={sync} onRetry={refreshEvaluations} />
              </div>
            )}
            {renderDashboard()}
          </>
        )}
      </main>

      <footer className="border-t border-slate-900 bg-slate-950/80 py-4 px-6 text-center text-xs text-slate-500 print:hidden max-w-7xl mx-auto w-full">
        AIUB Computer Club &bull; Member Recruitment Portal
      </footer>

      <ApplicantListDrawer
        isOpen={isListOpen && view === 'dashboard'}
        onClose={() => setIsListOpen(false)}
        applicants={applicants}
        selectedApplicant={selectedApplicant}
        onSelectApplicant={handleSelectApplicant}
        applicantStatuses={statusMap}
        title={isBoard ? 'My Evaluated Candidates' : 'All Applicants'}
      />
    </div>
  );
}

function AdminButton({ onClick }) {
  return (
    <button onClick={onClick} className="inline-flex items-center gap-2 px-5 py-2.5 bg-blue-600 hover:bg-blue-500 text-white font-semibold rounded-xl text-sm">
      <Settings className="w-4 h-4" /> Open admin panel
    </button>
  );
}

function SyncIndicator({ sync, onRetry }) {
  if (sync.error) {
    return (
      <button onClick={onRetry} className="flex items-center gap-2 text-rose-400 hover:text-rose-300" title={sync.error}>
        <span className="w-2 h-2 rounded-full bg-rose-500" />
        Sync problem: {sync.error} — retry
      </button>
    );
  }
  return (
    <span className="flex items-center gap-2">
      <span className={`w-2 h-2 rounded-full ${sync.lastSyncedAt ? 'bg-emerald-500' : 'bg-slate-600'}`} />
      {sync.lastSyncedAt ? `Synced ${sync.lastSyncedAt.toLocaleTimeString()}` : 'Connecting…'}
    </span>
  );
}
