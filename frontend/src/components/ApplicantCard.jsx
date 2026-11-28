import React, { useState, useEffect } from 'react';
import {
  User,
  Mail,
  Phone,
  Calendar,
  Droplet,
  GraduationCap,
  Award,
  BookOpen,
  ExternalLink,
  Copy,
  Check,
  ZoomIn,
  Sparkles,
  Clock,
  MessageSquare,
  ChevronLeft,
  ChevronRight,
  Printer,
  BookmarkCheck,
  Eye,
  EyeOff,
  Loader2,
  Lock
} from 'lucide-react';
import ImageViewerModal from './ImageViewerModal';
import SearchCorner from './SearchCorner';
import NotesEditor from './NotesEditor';
import { slotName } from './pr/constants';

// Server timestamps are "YYYY-MM-DD HH:MM:SS"; show just the time for today, else date + time.
function formatTime(value) {
  const date = new Date(String(value).replace(' ', 'T'));
  if (isNaN(date)) return value;
  const sameDay = date.toDateString() === new Date().toDateString();
  return sameDay
    ? date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
    : date.toLocaleString([], { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
}

export default function ApplicantCard({
  applicant,
  onPrevious,
  onNext,
  hasPrevious,
  hasNext,
  currentIndex,
  totalCount,
  status,
  onStatusChange,
  note,
  onNoteSave,
  evaluationMeta,
  applicants,
  selectedApplicant,
  onSelectApplicant,
  searchTerm,
  setSearchTerm,
  onServerSearch,
  isSuperAdmin,
  onReleaseEvaluation
}) {
  const [copiedField, setCopiedField] = useState(null);
  const [imageModalOpen, setImageModalOpen] = useState(false);
  const [imageError, setImageError] = useState(false);
  const [imageLoading, setImageLoading] = useState(true);
  const [isCgpaRevealed, setIsCgpaRevealed] = useState(false);

  // Reset image loading, error, and blur whenever applicant changes
  useEffect(() => {
    setIsCgpaRevealed(false);
    setImageLoading(true);
    setImageError(false);
  }, [applicant?.id, applicant?.imageUrl]);


  if (!applicant) {
    return (
      <div className="flex flex-col items-center justify-center p-12 text-center bg-slate-800/40 border border-slate-700/60 rounded-3xl backdrop-blur-sm">
        <div className="w-16 h-16 rounded-2xl bg-blue-500/10 border border-blue-500/20 flex items-center justify-center text-blue-400 mb-4">
          <User className="w-8 h-8" />
        </div>
        <h3 className="text-xl font-semibold text-white mb-2">No Applicant Selected</h3>
        <p className="text-sm text-slate-400 max-w-md">
          Type a Student ID (e.g. <span className="text-blue-400 font-mono">24-59312-3</span>) in the top-right search bar or select an applicant from the list.
        </p>
      </div>
    );
  }

  const handleCopy = (text, fieldName) => {
    if (!text) return;
    navigator.clipboard.writeText(text);
    setCopiedField(fieldName);
    setTimeout(() => setCopiedField(null), 2000);
  };

  const getCgpaColor = (cgpaStr) => {
    const val = parseFloat(cgpaStr);
    if (isNaN(val)) return 'bg-slate-700 text-slate-300 border-slate-600';
    if (val >= 3.75) return 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30';
    if (val >= 3.5) return 'bg-blue-500/15 text-blue-400 border-blue-500/30';
    if (val >= 3.0) return 'bg-amber-500/15 text-amber-400 border-amber-500/30';
    return 'bg-rose-500/15 text-rose-400 border-rose-500/30';
  };

  const statusOptions = [
    { label: 'Unreviewed', value: 'unreviewed', color: 'bg-slate-700 text-slate-300' },
    { label: 'Interviewed', value: 'interviewed', color: 'bg-blue-600 text-white' },
    { label: 'Selected', value: 'selected', color: 'bg-teal-600 text-white' },
    { label: 'On Hold', value: 'hold', color: 'bg-amber-600 text-white' },
    { label: 'Rejected', value: 'rejected', color: 'bg-rose-600 text-white' }
  ];

  // Parse skill pills if separated by commas
  const skillTags = applicant.skills
    ? applicant.skills
        .split(/[,;\n]/)
        .map((s) => s.trim())
        .filter((s) => s.length > 0)
    : [];

  return (
    <div className="w-full max-w-5xl mx-auto space-y-6 animate-fade-in print:max-w-none print:space-y-4">
      {/* Top Navigation & Status Bar */}
      <div className="relative z-30 flex flex-wrap items-center justify-between gap-4 bg-slate-800/60 border border-slate-700/60 p-4 rounded-2xl backdrop-blur-sm print:hidden">
        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={onPrevious}
            disabled={!hasPrevious}
            className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-slate-300 hover:text-white bg-slate-700/50 hover:bg-slate-700 disabled:opacity-30 disabled:pointer-events-none rounded-lg transition-colors"
          >
            <ChevronLeft className="w-4 h-4" />
            Previous
          </button>
          <span className="text-xs text-slate-400 font-mono px-2">
            {currentIndex + 1} of {totalCount}
          </span>
          <button
            onClick={onNext}
            disabled={!hasNext}
            className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-slate-300 hover:text-white bg-slate-700/50 hover:bg-slate-700 disabled:opacity-30 disabled:pointer-events-none rounded-lg transition-colors"
          >
            Next
            <ChevronRight className="w-4 h-4" />
          </button>
          {/* Status Selector & Print, immediately after Next */}
          <div className="flex items-center gap-3 ml-1">
            {evaluationMeta?.locked ? (
              <span className="inline-flex items-center gap-1.5 px-3 py-1 bg-amber-500/15 border border-amber-500/30 text-amber-300 rounded-lg text-xs font-semibold">
                <Lock className="w-3.5 h-3.5" /> Evaluated by another board
              </span>
            ) : (
              <div className="flex items-center gap-1.5">
                <BookmarkCheck className="w-4 h-4 text-slate-400" />
                <select
                  value={status || 'unreviewed'}
                  onChange={(e) => onStatusChange?.(e.target.value)}
                  className="text-xs bg-slate-900 border border-slate-700 text-slate-200 rounded-lg px-2.5 py-1.5 outline-none focus:border-blue-500 cursor-pointer"
                >
                  {statusOptions.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
                {evaluationMeta?.updatedBy && (
                  <span className="text-[11px] text-slate-400 whitespace-nowrap" title={evaluationMeta.updatedAt || ''}>
                    by {evaluationMeta.updatedBy}
                    {evaluationMeta.updatedAt && ` · ${formatTime(evaluationMeta.updatedAt)}`}
                  </span>
                )}
                {isSuperAdmin && evaluationMeta?.evaluatedByName && (
                  <span className="text-[11px] text-slate-400 whitespace-nowrap flex items-center gap-1">
                    (Board: <strong className="text-slate-300">{evaluationMeta.evaluatedByName}</strong>)
                    {onReleaseEvaluation && (
                      <button
                        type="button"
                        onClick={() => onReleaseEvaluation(applicant.id)}
                        className="text-[11px] text-amber-400 hover:text-amber-300 underline ml-1"
                        title="Release claim so other boards can evaluate"
                      >
                        Release
                      </button>
                    )}
                  </span>
                )}
              </div>
            )}

            <button
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-300 hover:text-white bg-slate-700/50 hover:bg-slate-700 rounded-lg transition-colors"
              title="Print this profile"
            >
              <Printer className="w-3.5 h-3.5" />
              Print
            </button>
          </div>
        </div>

        {/* Search stays in the rightmost section */}
        <div className="relative z-50 w-full sm:w-72">
          <SearchCorner
            applicants={applicants}
            selectedApplicant={selectedApplicant}
            onSelectApplicant={onSelectApplicant}
            searchTerm={searchTerm}
            setSearchTerm={setSearchTerm}
            onServerSearch={onServerSearch}
          />
        </div>
      </div>

      {evaluationMeta?.locked && (
        <div className="bg-amber-950/40 border border-amber-500/40 rounded-2xl p-4 text-amber-200 text-sm flex items-start gap-3 shadow-lg">
          <Lock className="w-5 h-5 text-amber-400 flex-shrink-0 mt-0.5" />
          <div className="space-y-1">
            <p className="font-bold text-amber-300 text-sm">Already evaluated by another board</p>
            <p className="text-xs text-amber-200/90 leading-relaxed">
              This applicant has already been evaluated and claimed by another board. Each candidate is evaluated by only one board. If this applicant was evaluated in error, contact a super admin to release the claim.
            </p>
          </div>
        </div>
      )}

      {/* Main Profile Header Card */}
      <div className="bg-gradient-to-br from-slate-800/90 via-slate-800/60 to-slate-900/80 border border-slate-700/80 rounded-3xl p-6 md:p-8 shadow-xl backdrop-blur-md relative overflow-hidden">
        {/* Decorative subtle glow */}
        <div className="absolute -top-24 -right-24 w-80 h-80 bg-blue-500/10 rounded-full blur-3xl pointer-events-none" />

        <div className="flex flex-col md:flex-row items-center md:items-start gap-6 md:gap-8 relative z-10">
          {/* Profile Photo */}
          <div className="relative group flex-shrink-0">
            <div
              key={applicant.id}
              className="w-36 h-36 md:w-44 md:h-44 rounded-2xl bg-slate-800 border-2 border-slate-700 shadow-2xl overflow-hidden flex items-center justify-center relative group"
            >
              {/* Loading Skeleton Spinner */}
              {applicant.imageUrl && imageLoading && !imageError && (
                <div className="absolute inset-0 flex flex-col items-center justify-center bg-slate-900/90 text-slate-400 z-10 animate-pulse">
                  <Loader2 className="w-8 h-8 animate-spin text-blue-400 mb-2" />
                  <span className="text-[10px] font-mono tracking-wider text-slate-400">Loading photo...</span>
                </div>
              )}

              {applicant.imageUrl && !imageError ? (
                <img
                  key={applicant.id}
                  src={applicant.imageUrl}
                  alt={applicant.fullName}
                  loading="eager"
                  decoding="async"
                  fetchPriority="high"
                  onLoad={() => setImageLoading(false)}
                  onError={() => {
                    setImageLoading(false);
                    setImageError(true);
                  }}
                  className={`w-full h-full object-cover object-center group-hover:scale-105 transition-all duration-300 ${
                    imageLoading ? 'opacity-0' : 'opacity-100'
                  }`}
                />
              ) : (
                <div className="flex flex-col items-center justify-center text-slate-500 p-4 text-center">
                  <User className="w-16 h-16 mb-2 opacity-50" />
                  <span className="text-[11px] font-medium">No Image Available</span>
                </div>
              )}

              {/* Zoom Trigger Button */}
              {applicant.imageUrl && !imageError && !imageLoading && (
                <button
                  onClick={() => setImageModalOpen(true)}
                  className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 flex items-center justify-center transition-opacity text-white backdrop-blur-[2px] z-20"
                  title="Click to view full image"
                >
                  <div className="flex items-center gap-1.5 px-3 py-1.5 bg-black/60 rounded-full text-xs font-medium">
                    <ZoomIn className="w-4 h-4" />
                    Enlarge
                  </div>
                </button>
              )}
            </div>


            {/* Direct Open Link */}
            {applicant.rawImageUrl && (
              <a
                href={applicant.rawImageUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="mt-2 flex items-center justify-center gap-1 text-[11px] text-blue-400 hover:text-blue-300 transition-colors"
              >
                <ExternalLink className="w-3 h-3" />
                Original Link
              </a>
            )}
          </div>

          {/* Core Info */}
          <div className="flex-1 text-center md:text-left space-y-3">
            <div className="space-y-1">
              <div className="flex flex-wrap items-center justify-center md:justify-start gap-2.5">
                <span className="px-3 py-1 bg-blue-500/20 text-blue-400 border border-blue-500/30 rounded-lg font-mono font-bold text-sm tracking-wide">
                  {applicant.id}
                </span>
                <span className="px-3 py-1 bg-slate-700/60 text-slate-200 border border-slate-600/60 rounded-lg font-semibold text-xs uppercase tracking-wider">
                  {applicant.department}
                </span>
                {applicant.slot && (
                  <span className="px-2.5 py-0.5 rounded-lg text-xs font-semibold bg-blue-500/15 text-blue-200 border border-blue-500/30" title="Viva slot (applicants may come at another time for a valid reason)">
                    {slotName(applicant.slot)}
                  </span>
                )}
                {applicant.phoneConfirmed && (
                  <span className="px-2.5 py-0.5 rounded-lg text-xs font-semibold bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">Confirmed by phone</span>
                )}
                {status && status !== 'unreviewed' && (
                  <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold uppercase tracking-wider bg-emerald-500/20 text-emerald-400 border border-emerald-500/30">
                    {status}
                  </span>
                )}
              </div>

              <h1 className="text-2xl md:text-4xl font-extrabold text-white tracking-tight">
                {applicant.fullName}
              </h1>
            </div>

            {/* Academic Highlights Cards */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2">
              {/* CGPA with Hover Blur */}
              <div className="bg-slate-900/60 border border-slate-700/60 rounded-xl p-3 relative group transition-all">
                <div className="text-[11px] font-medium text-slate-400 uppercase tracking-wider flex items-center justify-between">
                  <span className="flex items-center gap-1">
                    <Award className="w-3.5 h-3.5 text-amber-400" />
                    CGPA
                  </span>
                  <button
                    type="button"
                    onClick={() => setIsCgpaRevealed((prev) => !prev)}
                    className="text-[9px] text-slate-400 hover:text-amber-400 flex items-center gap-1 transition-colors select-none"
                    title="Hover or click to toggle blur"
                  >
                    {isCgpaRevealed ? (
                      <Eye className="w-3 h-3 text-amber-400" />
                    ) : (
                      <EyeOff className="w-3 h-3 text-slate-500" />
                    )}
                    <span className="hidden sm:inline">{isCgpaRevealed ? 'Visible' : 'Hover to view'}</span>
                  </button>
                </div>
                <div
                  className="mt-1 relative cursor-pointer inline-block"
                  onClick={() => setIsCgpaRevealed((prev) => !prev)}
                >
                  <span
                    className={`inline-block px-2.5 py-0.5 rounded-md border text-sm font-mono font-bold transition-all duration-300 select-none ${
                      isCgpaRevealed
                        ? 'blur-none'
                        : 'blur-md group-hover:blur-none'
                    } ${getCgpaColor(applicant.cgpa)}`}
                    title="Hover or click to reveal CGPA"
                  >
                    {applicant.cgpa || 'N/A'}
                  </span>
                </div>
              </div>

              <div className="bg-slate-900/60 border border-slate-700/60 rounded-xl p-3">
                <div className="text-[11px] font-medium text-slate-400 uppercase tracking-wider flex items-center gap-1">
                  <BookOpen className="w-3.5 h-3.5 text-blue-400" />
                  Credits
                </div>
                <div className="text-lg font-bold text-white mt-1 font-mono">
                  {applicant.creditsCompleted || '0'} <span className="text-xs text-slate-400 font-normal">/ 148</span>
                </div>
              </div>

              <div className="bg-slate-900/60 border border-slate-700/60 rounded-xl p-3">
                <div className="text-[11px] font-medium text-slate-400 uppercase tracking-wider flex items-center gap-1">
                  <Droplet className="w-3.5 h-3.5 text-rose-400" />
                  Blood Group
                </div>
                <div className="text-lg font-bold text-rose-400 mt-1 font-mono">
                  {applicant.bloodGroup || 'N/A'}
                </div>
              </div>

              <div className="bg-slate-900/60 border border-slate-700/60 rounded-xl p-3">
                <div className="text-[11px] font-medium text-slate-400 uppercase tracking-wider flex items-center gap-1">
                  <Calendar className="w-3.5 h-3.5 text-emerald-400" />
                  Date of Birth
                </div>
                <div className="text-sm font-semibold text-slate-200 mt-1.5 font-mono">
                  {applicant.dateOfBirth || 'N/A'}
                </div>
              </div>
            </div>

            {/* Quick Contact & Social Strip */}
            <div className="flex flex-wrap items-center justify-center md:justify-start gap-2 pt-2">
              {applicant.email && (
                <div className="flex items-center bg-slate-900/80 border border-slate-700/80 rounded-lg text-xs overflow-hidden">
                  <a
                    href={`mailto:${applicant.email}`}
                    className="px-2.5 py-1.5 text-slate-300 hover:text-white flex items-center gap-1.5"
                  >
                    <Mail className="w-3.5 h-3.5 text-blue-400" />
                    {applicant.email}
                  </a>
                  <button
                    onClick={() => handleCopy(applicant.email, 'email')}
                    className="px-2 py-1.5 text-slate-400 hover:text-white border-l border-slate-700 hover:bg-slate-800 transition-colors"
                    title="Copy Email"
                  >
                    {copiedField === 'email' ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                  </button>
                </div>
              )}

              {applicant.contactNumber && (
                <div className="flex items-center bg-slate-900/80 border border-slate-700/80 rounded-lg text-xs overflow-hidden">
                  <a
                    href={`tel:${applicant.contactNumber}`}
                    className="px-2.5 py-1.5 text-slate-300 hover:text-white flex items-center gap-1.5"
                  >
                    <Phone className="w-3.5 h-3.5 text-emerald-400" />
                    {applicant.contactNumber}
                  </a>
                  <button
                    onClick={() => handleCopy(applicant.contactNumber, 'phone')}
                    className="px-2 py-1.5 text-slate-400 hover:text-white border-l border-slate-700 hover:bg-slate-800 transition-colors"
                    title="Copy Phone"
                  >
                    {copiedField === 'phone' ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                  </button>
                </div>
              )}

              {applicant.facebookUrl && (
                <a
                  href={applicant.facebookUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-2.5 py-1.5 bg-blue-600/20 hover:bg-blue-600/30 text-blue-400 border border-blue-500/30 rounded-lg text-xs flex items-center gap-1.5 transition-colors font-medium"
                >
                  Facebook
                  <ExternalLink className="w-3 h-3" />
                </a>
              )}

              {applicant.linkedinUrl && (
                <a
                  href={applicant.linkedinUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-2.5 py-1.5 bg-sky-600/20 hover:bg-sky-600/30 text-sky-400 border border-sky-500/30 rounded-lg text-xs flex items-center gap-1.5 transition-colors font-medium"
                >
                  LinkedIn
                  <ExternalLink className="w-3 h-3" />
                </a>
              )}

              {applicant.portfolioUrl && (
                <a
                  href={applicant.portfolioUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-2.5 py-1.5 bg-purple-600/20 hover:bg-purple-600/30 text-purple-400 border border-purple-500/30 rounded-lg text-xs flex items-center gap-1.5 transition-colors font-medium"
                >
                  Portfolio / GitHub
                  <ExternalLink className="w-3 h-3" />
                </a>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Grid: Preferences & Questionnaire */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {/* Field of Interest (1st & 2nd choice) */}
        <div className="bg-slate-800/60 border border-slate-700/60 rounded-2xl p-6 backdrop-blur-sm space-y-4">
          <h2 className="text-base font-semibold text-white flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-blue-400" />
            Field Preferences & Club Involvement
          </h2>

          <div className="space-y-3">
            <div className="p-3.5 bg-blue-500/10 border border-blue-500/20 rounded-xl">
              <span className="text-[11px] font-semibold text-blue-400 uppercase tracking-wider">
                1st Choice Field
              </span>
              <p className="text-sm font-semibold text-white mt-0.5">
                {applicant.firstChoice || 'Not specified'}
              </p>
            </div>

            <div className="p-3.5 bg-purple-500/10 border border-purple-500/20 rounded-xl">
              <span className="text-[11px] font-semibold text-purple-400 uppercase tracking-wider">
                2nd Choice Field
              </span>
              <p className="text-sm font-semibold text-white mt-0.5">
                {applicant.secondChoice || 'Not specified'}
              </p>
            </div>

            <div className="p-3.5 bg-slate-900/60 border border-slate-700/60 rounded-xl">
              <span className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider">
                Involved in other clubs of AIUB?
              </span>
              <p className="text-sm text-slate-200 mt-0.5">
                {applicant.otherClubs || 'None'}
              </p>
            </div>
          </div>
        </div>

        {/* Skills & Experience */}
        <div className="bg-slate-800/60 border border-slate-700/60 rounded-2xl p-6 backdrop-blur-sm space-y-4">
          <h2 className="text-base font-semibold text-white flex items-center gap-2">
            <GraduationCap className="w-4 h-4 text-emerald-400" />
            Skills & Experience
          </h2>

          <div className="space-y-3">
            <div>
              <span className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider">
                Skills
              </span>
              {skillTags.length > 0 ? (
                <div className="flex flex-wrap gap-1.5 mt-1.5">
                  {skillTags.map((skill, idx) => (
                    <span
                      key={idx}
                      className="px-2.5 py-1 bg-slate-700/60 text-slate-200 border border-slate-600/50 rounded-lg text-xs font-medium"
                    >
                      {skill}
                    </span>
                  ))}
                </div>
              ) : (
                <p className="text-sm text-slate-300 mt-1">{applicant.skills || 'None stated'}</p>
              )}
            </div>

            <div className="pt-2">
              <span className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider">
                Past Experience
              </span>
              <p className="text-sm text-slate-300 mt-1 leading-relaxed bg-slate-900/60 border border-slate-700/60 p-3 rounded-xl">
                {applicant.experience || 'No previous experience mentioned.'}
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* Deep Dive Questions */}
      <div className="space-y-4">
        {/* 1-Minute Showcase */}
        <div className="bg-slate-800/60 border border-slate-700/60 rounded-2xl p-6 backdrop-blur-sm space-y-2">
          <div className="flex items-center gap-2 text-amber-400 text-xs font-semibold uppercase tracking-wider">
            <Clock className="w-4 h-4" />
            If you are given 1 minute to showcase one of your skills or anything, what would you do?
          </div>
          <div className="p-4 bg-slate-900/80 border border-slate-700/70 rounded-xl text-slate-200 text-sm leading-relaxed whitespace-pre-wrap">
            {applicant.showcaseSkill || 'No response provided.'}
          </div>
        </div>

        {/* Why AIUB Computer Club? */}
        <div className="bg-slate-800/60 border border-slate-700/60 rounded-2xl p-6 backdrop-blur-sm space-y-2">
          <div className="flex items-center gap-2 text-blue-400 text-xs font-semibold uppercase tracking-wider">
            <MessageSquare className="w-4 h-4" />
            Why do you want to join AIUB Computer Club?
          </div>
          <div className="p-4 bg-slate-900/80 border border-slate-700/70 rounded-xl text-slate-200 text-sm leading-relaxed whitespace-pre-wrap">
            {applicant.whyJoin || 'No response provided.'}
          </div>
        </div>
      </div>

      {/* Recruiter Notes Section */}
      {evaluationMeta?.locked ? (
        <div className="bg-slate-900/60 border border-slate-800 rounded-2xl p-6 text-center text-xs text-slate-400 space-y-1 print:hidden">
          <Lock className="w-4 h-4 text-slate-500 mx-auto mb-1" />
          <p className="font-medium text-slate-300">Evaluation notes are private</p>
          <p className="text-[11px] text-slate-500">Only the interviewing board and super admin can view the assessment.</p>
        </div>
      ) : (
        <NotesEditor
          key={applicant.id}
          studentId={applicant.id}
          note={note}
          onSave={(value) => onNoteSave(applicant.id, value)}
        />
      )}

      {/* Lightbox Modal */}
      <ImageViewerModal
        isOpen={imageModalOpen}
        onClose={() => setImageModalOpen(false)}
        imageUrl={applicant.imageUrl}
        rawUrl={applicant.rawImageUrl}
        applicantName={applicant.fullName}
        applicantId={applicant.id}
      />
    </div>
  );
}
