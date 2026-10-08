import React, { useState, useEffect } from 'react';
import Navbar from './components/Navbar';
import ApplicantCard from './components/ApplicantCard';
import UploadModal from './components/UploadModal';
import ApplicantListDrawer from './components/ApplicantListDrawer';
import { parseApplicantsCsv } from './utils/csvParser';
import { SAMPLE_APPLICANTS } from './utils/sampleData';
import { Upload, Sparkles, Search, Database, RefreshCw, FileSpreadsheet } from 'lucide-react';
import LoginScreen from './components/LoginScreen';
import { AUTH_PASSWORD, AUTH_USERNAME } from './config';

const STORAGE_KEY_APPLICANTS = 'aiub_recruitment_applicants';
const STORAGE_KEY_FILENAME = 'aiub_recruitment_filename';
const STORAGE_KEY_STATUSES = 'aiub_recruitment_statuses';
const STORAGE_KEY_NOTES = 'aiub_recruitment_notes';
const EVALUATIONS_API_URL = '/api/evaluations.php';

export default function App() {
  const [isAuthenticated, setIsAuthenticated] = useState(() => sessionStorage.getItem('recruitment_authenticated') === 'true');
  const [applicants, setApplicants] = useState([]);
  const [selectedApplicant, setSelectedApplicant] = useState(null);
  const [searchTerm, setSearchTerm] = useState('');
  const [fileName, setFileName] = useState('');

  const [applicantStatuses, setApplicantStatuses] = useState({});
  const [applicantNotes, setApplicantNotes] = useState({});

  const [isUploadOpen, setIsUploadOpen] = useState(false);
  const [isListOpen, setIsListOpen] = useState(false);
  const [isInitialized, setIsInitialized] = useState(false);

  const handleLogin = (username, password) => {
    const valid = username === AUTH_USERNAME && password === AUTH_PASSWORD;
    if (valid) {
      sessionStorage.setItem('recruitment_authenticated', 'true');
      setIsAuthenticated(true);
    }
    return valid;
  };

  // Fetch shared evaluations from server API (persists across different PCs)
  const fetchSharedEvaluations = async () => {
    try {
      const res = await fetch(`${EVALUATIONS_API_URL}?t=${Date.now()}`, { cache: 'no-store' });
      if (res.ok) {
        const data = await res.json();
        if (data.statuses) {
          setApplicantStatuses(data.statuses);
          localStorage.setItem(STORAGE_KEY_STATUSES, JSON.stringify(data.statuses));
        }
        if (data.notes) {
          setApplicantNotes(data.notes);
          localStorage.setItem(STORAGE_KEY_NOTES, JSON.stringify(data.notes));
        }
      }
    } catch (err) {
      console.warn('Could not fetch shared server evaluations, using local cache', err);
    }
  };

  // Helper to load Updated.csv
  const loadUpdatedCsvFile = async (force = false) => {
    try {
      // Add a cache-busting query when reloading so a newly uploaded CSV is
      // fetched instead of a browser/CDN-cached copy.
      const csvUrl = force ? `/Updated.csv?reload=${Date.now()}` : '/Updated.csv';
      const res = await fetch(csvUrl, force ? { cache: 'no-store' } : undefined);
      if (res.ok) {
        const csvText = await res.text();
        const parsed = await parseApplicantsCsv(csvText);
        if (parsed.length > 0) {
          setApplicants(parsed);
          setSelectedApplicant(parsed[0]);
          setFileName(`Updated.csv (${parsed.length} applicants)`);
          setSearchTerm(parsed[0].id);
          localStorage.setItem(STORAGE_KEY_APPLICANTS, JSON.stringify(parsed));
          localStorage.setItem(STORAGE_KEY_FILENAME, `Updated.csv (${parsed.length} applicants)`);
          return true;
        }
      }
    } catch (err) {
      console.warn('Could not auto-fetch Updated.csv', err);
    }
    return false;
  };

  // Initial load on mount
  useEffect(() => {
    const initData = async () => {
      try {
        const savedApplicants = localStorage.getItem(STORAGE_KEY_APPLICANTS);
        const savedFileName = localStorage.getItem(STORAGE_KEY_FILENAME);
        const savedStatuses = localStorage.getItem(STORAGE_KEY_STATUSES);
        const savedNotes = localStorage.getItem(STORAGE_KEY_NOTES);

        if (savedStatuses) {
          try { setApplicantStatuses(JSON.parse(savedStatuses)); } catch (_) {}
        }
        if (savedNotes) {
          try { setApplicantNotes(JSON.parse(savedNotes)); } catch (_) {}
        }

        // Fetch shared statuses from server (persisted on disk in evaluations.json)
        await fetchSharedEvaluations();

        const isSampleOrEmpty = !savedApplicants || !savedFileName || savedFileName.includes('Sample');

        if (isSampleOrEmpty) {
          const loaded = await loadUpdatedCsvFile(true);
          if (!loaded) {
            setApplicants(SAMPLE_APPLICANTS);
            setSelectedApplicant(SAMPLE_APPLICANTS[0]);
            setFileName('Sample AIUB Dataset (5 applicants)');
          }
        } else {
          const parsed = JSON.parse(savedApplicants);
          if (Array.isArray(parsed) && parsed.length > 0) {
            setApplicants(parsed);
            setSelectedApplicant(parsed[0]);
            if (savedFileName) setFileName(savedFileName);
            setSearchTerm(parsed[0].id);
          } else {
            await loadUpdatedCsvFile(true);
          }
        }
      } catch (e) {
        console.error('Error during init', e);
        await loadUpdatedCsvFile(true);
      } finally {
        setIsInitialized(true);
      }
    };

    initData();
  }, []);

  // Poll server evaluations every 3 seconds so updates from other PCs sync automatically
  useEffect(() => {
    const interval = setInterval(() => {
      fetchSharedEvaluations();
    }, 3000);
    return () => clearInterval(interval);
  }, []);

  // Keep multiple open tabs in sync when one tab changes an evaluation.
  useEffect(() => {
    const handleStorageChange = (event) => {
      if (event.key === STORAGE_KEY_STATUSES) {
        try {
          setApplicantStatuses(event.newValue ? JSON.parse(event.newValue) : {});
        } catch (_) {
          // Ignore malformed local storage data.
        }
      }

      if (event.key === STORAGE_KEY_NOTES) {
        try {
          setApplicantNotes(event.newValue ? JSON.parse(event.newValue) : {});
        } catch (_) {
          // Ignore malformed local storage data.
        }
      }
    };

    window.addEventListener('storage', handleStorageChange);
    return () => window.removeEventListener('storage', handleStorageChange);
  }, []);

  // Start loading applicant photos as soon as the CSV is available. This
  // prevents the first profile from waiting until the user clicks Next.
  useEffect(() => {
    if (!applicants.length) return;

    applicants.forEach(({ imageUrl }) => {
      if (!imageUrl || imageUrl.startsWith('data:image/')) return;
      const image = new Image();
      image.decoding = 'async';
      image.src = imageUrl;
    });
  }, [applicants]);

  // Upload new CSV
  const handleApplicantsLoaded = (newApplicants, name) => {
    setApplicants(newApplicants);
    setFileName(name || 'Uploaded CSV');
    if (newApplicants.length > 0) {
      setSelectedApplicant(newApplicants[0]);
      setSearchTerm(newApplicants[0].id);
    }
    localStorage.setItem(STORAGE_KEY_APPLICANTS, JSON.stringify(newApplicants));
    if (name) localStorage.setItem(STORAGE_KEY_FILENAME, name);
  };

  const handleLoadSampleData = () => {
    setApplicants(SAMPLE_APPLICANTS);
    setSelectedApplicant(SAMPLE_APPLICANTS[0]);
    setFileName('Sample AIUB Dataset (5 applicants)');
    setSearchTerm('');
    localStorage.setItem(STORAGE_KEY_APPLICANTS, JSON.stringify(SAMPLE_APPLICANTS));
    localStorage.setItem(STORAGE_KEY_FILENAME, 'Sample AIUB Dataset (5 applicants)');
  };

  const handleClearData = async () => {
    if (window.confirm('Are you sure you want to clear loaded applicants and evaluations?')) {
      setApplicants([]);
      setSelectedApplicant(null);
      setFileName('');
      setSearchTerm('');
      setApplicantStatuses({});
      setApplicantNotes({});
      localStorage.removeItem(STORAGE_KEY_APPLICANTS);
      localStorage.removeItem(STORAGE_KEY_FILENAME);
      localStorage.removeItem(STORAGE_KEY_STATUSES);
      localStorage.removeItem(STORAGE_KEY_NOTES);

      try {
        await fetch(EVALUATIONS_API_URL, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ clearAll: true })
        });
      } catch (_) {}
    }
  };

  // Status and Notes changes per applicant (Saved to Server API & Shared Across All PCs!)
  const handleStatusChange = async (newStatus) => {
    if (!selectedApplicant) return;
    const applicantId = selectedApplicant.id;

    // Optimistic local state update
    const updated = { ...applicantStatuses, [applicantId]: newStatus };
    setApplicantStatuses(updated);
    localStorage.setItem(STORAGE_KEY_STATUSES, JSON.stringify(updated));

    // Send to server to persist across all PCs
    try {
      await fetch(EVALUATIONS_API_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          applicantId,
          status: newStatus
        })
      });
    } catch (err) {
      console.warn('Failed to sync status to server:', err);
    }
  };

  const handleNoteChange = async (newNote) => {
    if (!selectedApplicant) return;
    const applicantId = selectedApplicant.id;

    // Optimistic local state update
    const updated = { ...applicantNotes, [applicantId]: newNote };
    setApplicantNotes(updated);
    localStorage.setItem(STORAGE_KEY_NOTES, JSON.stringify(updated));

    // Send to server to persist across all PCs
    try {
      await fetch(EVALUATIONS_API_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          applicantId,
          note: newNote
        })
      });
    } catch (err) {
      console.warn('Failed to sync note to server:', err);
    }
  };

  // Select applicant
  const handleSelectApplicant = (app) => {
    setSelectedApplicant(app);
    if (app) {
      setSearchTerm(app.id);
    }
  };

  // Prev / Next applicant navigation
  const currentIndex = selectedApplicant
    ? applicants.findIndex((a) => a.id === selectedApplicant.id)
    : -1;

  const handlePrevious = () => {
    if (currentIndex > 0) {
      handleSelectApplicant(applicants[currentIndex - 1]);
    }
  };

  const handleNext = () => {
    if (currentIndex >= 0 && currentIndex < applicants.length - 1) {
      handleSelectApplicant(applicants[currentIndex + 1]);
    }
  };

  if (!isAuthenticated) return <LoginScreen onLogin={handleLogin} />;
  if (!isInitialized) return null;

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col font-sans">
      {/* Sticky Navbar with Corner Search */}
      <Navbar
        applicants={applicants}
        onOpenUpload={() => setIsUploadOpen(true)}
        onOpenList={() => setIsListOpen(true)}
        onLoadUpdatedCsv={() => loadUpdatedCsvFile(true)}
        onLoadSampleData={handleLoadSampleData}
      />

      {/* Main Content Area */}
      <main className="flex-1 max-w-7xl w-full mx-auto p-4 sm:p-6 lg:p-8 space-y-6">
        {/* Subheader Banner / Info */}
        <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-slate-400 border-b border-slate-800/80 pb-4 print:hidden">
          <div className="flex items-center gap-2.5">
            <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
            <span>
              Database source:{' '}
              <strong className="text-slate-200">{fileName || 'No file loaded'}</strong>
            </span>
            {applicants.length > 0 && (
              <span className="px-2 py-0.5 rounded-full bg-slate-800 text-slate-300 font-mono font-medium">
                {applicants.length} {applicants.length === 1 ? 'applicant' : 'applicants'}
              </span>
            )}
            <span className="text-slate-700">|</span>
            <span className="text-emerald-400 font-medium">
              Live Multi-Device Sync Active
            </span>
          </div>

          <div className="flex items-center gap-3">
            <button
              onClick={() => loadUpdatedCsvFile(true)}
              className="hover:text-emerald-400 transition-colors flex items-center gap-1 font-medium"
              title="Reload Updated.csv with latest entries"
            >
              <RefreshCw className="w-3.5 h-3.5 text-emerald-400" />
              Reload CSV
            </button>
            <span className="text-slate-700">|</span>
            <button
              onClick={() => setIsUploadOpen(true)}
              className="hover:text-blue-400 transition-colors flex items-center gap-1 font-medium"
            >
              <Upload className="w-3.5 h-3.5" />
              Upload New CSV
            </button>
            <span className="text-slate-700">|</span>
            <button
              onClick={handleClearData}
              className="hover:text-rose-400 transition-colors flex items-center gap-1"
            >
              Clear Data
            </button>
          </div>
        </div>

        {/* Content View: Empty State or Selected Applicant Card */}
        {applicants.length === 0 ? (
          <div className="max-w-2xl mx-auto my-12 bg-slate-900 border border-slate-800 rounded-3xl p-8 sm:p-12 text-center space-y-6 shadow-2xl">
            <div className="w-20 h-20 rounded-3xl bg-blue-500/10 border border-blue-500/20 text-blue-400 flex items-center justify-center mx-auto">
              <Upload className="w-10 h-10" />
            </div>

            <div className="space-y-2">
              <h2 className="text-2xl font-bold text-white">Upload Your Recruitment CSV</h2>
              <p className="text-sm text-slate-400 max-w-md mx-auto leading-relaxed">
                Upload your Google Forms / Excel CSV export once. Candidate statuses and notes are saved in this browser.
              </p>
            </div>

            <div className="flex flex-col sm:flex-row items-center justify-center gap-3 pt-2">
              <button
                onClick={() => loadUpdatedCsvFile(true)}
                className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-6 py-3 bg-emerald-600 hover:bg-emerald-500 text-white font-semibold rounded-xl text-sm shadow-lg shadow-emerald-600/30 transition-all"
              >
                <FileSpreadsheet className="w-4 h-4" />
                Load Updated.csv
              </button>

              <button
                onClick={() => setIsUploadOpen(true)}
                className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-6 py-3 bg-blue-600 hover:bg-blue-500 text-white font-semibold rounded-xl text-sm shadow-lg shadow-blue-600/30 transition-all"
              >
                <Upload className="w-4 h-4" />
                Upload CSV File
              </button>
            </div>
          </div>
        ) : (
          <ApplicantCard
            applicant={selectedApplicant}
            onPrevious={handlePrevious}
            onNext={handleNext}
            hasPrevious={currentIndex > 0}
            hasNext={currentIndex < applicants.length - 1}
            currentIndex={currentIndex}
            totalCount={applicants.length}
            status={selectedApplicant ? applicantStatuses[selectedApplicant.id] : 'unreviewed'}
            onStatusChange={handleStatusChange}
            note={selectedApplicant ? applicantNotes[selectedApplicant.id] : ''}
            onNoteChange={handleNoteChange}
            applicants={applicants}
            selectedApplicant={selectedApplicant}
            onSelectApplicant={handleSelectApplicant}
            searchTerm={searchTerm}
            setSearchTerm={setSearchTerm}
          />
        )}
      </main>

      {/* Footer */}
      <footer className="border-t border-slate-900 bg-slate-950/80 py-4 px-6 text-center text-xs text-slate-500 print:hidden flex flex-wrap items-center justify-between gap-2 max-w-7xl mx-auto w-full">
        <span>AIUB Computer Club &bull; Member Recruitment Portal &bull; Formatted for AIUB ID (<span className="font-mono text-slate-400">xx-xxxxx-x</span>)</span>
        <span className="text-emerald-400 font-mono text-[11px]">&bull; Multi-Device Sync Connected</span>
      </footer>

      {/* Upload CSV Modal */}
      <UploadModal
        isOpen={isUploadOpen}
        onClose={() => setIsUploadOpen(false)}
        onApplicantsLoaded={handleApplicantsLoaded}
        onLoadUpdatedCsv={() => loadUpdatedCsvFile(true)}
        onLoadSampleData={handleLoadSampleData}
        totalLoaded={applicants.length}
      />

      {/* Drawer: All Applicants List */}
      <ApplicantListDrawer
        isOpen={isListOpen}
        onClose={() => setIsListOpen(false)}
        applicants={applicants}
        selectedApplicant={selectedApplicant}
        onSelectApplicant={handleSelectApplicant}
        applicantStatuses={applicantStatuses}
      />
    </div>
  );
}
