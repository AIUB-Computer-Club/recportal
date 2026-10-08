import React from 'react';
import { X, ExternalLink, Download } from 'lucide-react';

export default function ImageViewerModal({ isOpen, onClose, imageUrl, rawUrl, applicantName, applicantId }) {
  if (!isOpen || !imageUrl) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-fade-in">
      <div className="relative max-w-4xl w-full max-h-[90vh] bg-slate-900 border border-slate-700 rounded-2xl shadow-2xl flex flex-col overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-800 bg-slate-900/90">
          <div>
            <h3 className="font-semibold text-white text-lg">{applicantName}</h3>
            <p className="text-xs text-blue-400 font-mono tracking-wider">{applicantId}</p>
          </div>
          <div className="flex items-center gap-2">
            {rawUrl && (
              <a
                href={rawUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-300 bg-slate-800 hover:bg-slate-700 hover:text-white rounded-lg transition-colors"
                title="Open original link"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                Original Link
              </a>
            )}
            <button
              onClick={onClose}
              className="p-1.5 text-slate-400 hover:text-white hover:bg-slate-800 rounded-lg transition-colors"
              title="Close"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Image Content */}
        <div className="flex-1 overflow-auto flex items-center justify-center p-6 bg-slate-950/60">
          <img
            key={applicantId || imageUrl}
            src={imageUrl}
            alt={applicantName}
            className="max-h-[70vh] w-auto max-w-full rounded-xl object-contain shadow-lg border border-slate-800"
          />
        </div>
      </div>
    </div>
  );
}
