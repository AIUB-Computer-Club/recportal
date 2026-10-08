import React from 'react';
import { Users, Upload, Sparkles, RefreshCw } from 'lucide-react';
import { BRAND_LOGO, BRAND_NAME } from '../config';

export default function Navbar({
  applicants,
  onOpenUpload,
  onOpenList,
  onLoadUpdatedCsv,
  onLoadSampleData
}) {
  return (
    <header className="sticky top-0 z-40 bg-slate-900/90 backdrop-blur-md border-b border-slate-800 shadow-lg px-4 sm:px-8 py-3.5 print:hidden">
      <div className="max-w-7xl mx-auto flex flex-col md:flex-row items-center justify-between gap-4">
        {/* Left Branding */}
        <div className="flex items-center gap-3.5 w-full md:w-auto justify-between md:justify-start">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-slate-800 flex items-center justify-center text-white shadow-md shadow-blue-500/20 border border-blue-400/30 overflow-hidden">
              <img src={BRAND_LOGO} alt={`${BRAND_NAME} logo`} className="w-full h-full object-contain p-1" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="font-bold text-white text-base tracking-tight">{BRAND_NAME}</span>
                <span className="text-[10px] font-semibold uppercase tracking-wider px-1.5 py-0.5 bg-blue-500/20 text-blue-400 border border-blue-500/30 rounded">
                  Recruitment
                </span>
              </div>
              <p className="text-[11px] text-slate-400">Applicant Search & Screening Portal</p>
            </div>
          </div>

          {/* Quick mobile controls */}
          <div className="flex md:hidden items-center gap-2">
            <button
              onClick={onOpenList}
              className="p-2 text-slate-300 bg-slate-800 border border-slate-700 rounded-xl hover:text-white"
              title="All Applicants"
            >
              <Users className="w-4 h-4" />
            </button>
            <button
              onClick={onOpenUpload}
              className="p-2 text-slate-300 bg-slate-800 border border-slate-700 rounded-xl hover:text-white"
              title="Upload CSV"
            >
              <Upload className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Center / Action Buttons */}
        <div className="hidden sm:flex items-center gap-2.5">
          {applicants.length > 0 ? (
            <>
              <button
                onClick={onOpenList}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-300 hover:text-white bg-slate-800/80 hover:bg-slate-800 border border-slate-700 rounded-xl transition-colors"
              >
                <Users className="w-3.5 h-3.5 text-blue-400" />
                <span>All Applicants ({applicants.length})</span>
              </button>

              <button
                onClick={onLoadUpdatedCsv}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-emerald-400 hover:text-emerald-300 bg-emerald-500/10 hover:bg-emerald-500/20 border border-emerald-500/20 rounded-xl transition-colors"
                title="Reload Updated.csv"
              >
                <RefreshCw className="w-3.5 h-3.5 text-emerald-400" />
                <span>Reload CSV</span>
              </button>

              <button
                onClick={onOpenUpload}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-300 hover:text-white bg-slate-800/80 hover:bg-slate-800 border border-slate-700 rounded-xl transition-colors"
              >
                <Upload className="w-3.5 h-3.5 text-slate-400" />
                <span>Upload CSV</span>
              </button>
            </>
          ) : (
            <button
              onClick={onLoadSampleData}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-blue-400 hover:text-blue-300 bg-blue-500/10 hover:bg-blue-500/20 border border-blue-500/30 rounded-xl transition-colors"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>Load Sample Data</span>
            </button>
          )}
        </div>

      </div>
    </header>
  );
}
