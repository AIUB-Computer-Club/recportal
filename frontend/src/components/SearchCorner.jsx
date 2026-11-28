import React, { useState, useEffect, useRef } from 'react';
import { Search, X, User, ArrowRight, CornerDownLeft, Loader2 } from 'lucide-react';

export default function SearchCorner({
  applicants = [],
  selectedApplicant,
  onSelectApplicant,
  searchTerm,
  setSearchTerm,
  onServerSearch
}) {
  const [isOpen, setIsOpen] = useState(false);
  const [highlightedIndex, setHighlightedIndex] = useState(0);
  const [serverResults, setServerResults] = useState([]);
  const [isSearching, setIsSearching] = useState(false);
  const containerRef = useRef(null);
  const inputRef = useRef(null);

  // If onServerSearch is provided, search on server
  useEffect(() => {
    if (!onServerSearch) return;
    const term = searchTerm.trim();
    if (term.length < 3 && !/^\d{2}/.test(term)) {
      setServerResults([]);
      setIsSearching(false);
      return;
    }
    let cancelled = false;
    setIsSearching(true);
    const timer = setTimeout(async () => {
      try {
        const results = await onServerSearch(term);
        if (!cancelled) setServerResults(results || []);
      } catch {
        if (!cancelled) setServerResults([]);
      } finally {
        if (!cancelled) setIsSearching(false);
      }
    }, 250);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [searchTerm, onServerSearch]);

  // Filter applicants matching the search term (unconditional hook call)
  const localFiltered = React.useMemo(() => {
    if (onServerSearch || !searchTerm.trim()) return [];
    
    const term = searchTerm.toLowerCase().trim();
    const digitsTerm = term.replace(/\D/g, '');

    return applicants.filter((app) => {
      const idMatch = (app.id || '').toLowerCase().includes(term);
      const rawIdMatch = (app.rawId || '').toLowerCase().includes(term);
      const digitsMatch = digitsTerm && (app.id || '').replace(/\D/g, '').includes(digitsTerm);
      const nameMatch = (app.fullName || '').toLowerCase().includes(term);
      const deptMatch = (app.department || '').toLowerCase().includes(term);

      return idMatch || rawIdMatch || digitsMatch || nameMatch || deptMatch;
    }).slice(0, 8); // show up to top 8 suggestions
  }, [applicants, searchTerm, onServerSearch]);

  const filteredApplicants = onServerSearch ? serverResults : localFiltered;

  // Handle hotkey '/' or 'Ctrl+K'
  useEffect(() => {
    const handleKeyDown = (e) => {
      if ((e.key === '/' || (e.ctrlKey && e.key === 'k') || (e.metaKey && e.key === 'k')) && document.activeElement !== inputRef.current) {
        e.preventDefault();
        inputRef.current?.focus();
        setIsOpen(true);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  // Close dropdown on click outside
  useEffect(() => {
    const handleClickOutside = (e) => {
      if (containerRef.current && !containerRef.current.contains(e.target)) {
        setIsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  // Auto-format digits to XX-XXXXX-X format when entering ID
  const handleInputChange = (e) => {
    let value = e.target.value;
    
    // If user is typing mostly digits, format as xx-xxxxx-x
    const digitsOnly = value.replace(/\D/g, '');
    if (digitsOnly.length > 2 && digitsOnly.length <= 8 && !/[a-zA-Z]/.test(value)) {
      if (digitsOnly.length <= 2) {
        value = digitsOnly;
      } else if (digitsOnly.length <= 7) {
        value = `${digitsOnly.slice(0, 2)}-${digitsOnly.slice(2)}`;
      } else {
        value = `${digitsOnly.slice(0, 2)}-${digitsOnly.slice(2, 7)}-${digitsOnly.slice(7, 8)}`;
      }
    }

    setSearchTerm(value);
    setIsOpen(true);
    setHighlightedIndex(0);

    // If exact match exists in local applicants, highlight immediately
    if (!onServerSearch) {
      const exact = applicants.find(
        (a) => a.id.toLowerCase() === value.toLowerCase() || a.rawId?.toLowerCase() === value.toLowerCase()
      );
      if (exact) {
        onSelectApplicant(exact);
      }
    }
  };

  const handleKeyDown = (e) => {
    if (!isOpen || filteredApplicants.length === 0) return;

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setHighlightedIndex((prev) => (prev + 1) % filteredApplicants.length);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setHighlightedIndex((prev) => (prev - 1 + filteredApplicants.length) % filteredApplicants.length);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (filteredApplicants[highlightedIndex]) {
        onSelectApplicant(filteredApplicants[highlightedIndex]);
        setIsOpen(false);
      }
    } else if (e.key === 'Escape') {
      setIsOpen(false);
    }
  };

  const clearSearch = () => {
    setSearchTerm('');
    setIsOpen(false);
    inputRef.current?.focus();
  };

  return (
    <div ref={containerRef} className="relative z-[100] w-full">
      {/* Search Input Box in Corner */}
      <div className="relative group">
        <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-slate-400 group-focus-within:text-blue-400 transition-colors">
          <Search className="w-4 h-4" />
        </div>

        <input
          ref={inputRef}
          type="text"
          value={searchTerm}
          onChange={handleInputChange}
          onFocus={() => setIsOpen(true)}
          onKeyDown={handleKeyDown}
          placeholder="Search ID (e.g. 24-59312-3) or name..."
          className="w-full pl-10 pr-20 py-2.5 text-sm bg-slate-800/90 hover:bg-slate-800 focus:bg-slate-900 border border-slate-700 focus:border-blue-500 rounded-xl text-slate-100 placeholder:text-slate-400 outline-none transition-all shadow-sm focus:ring-2 focus:ring-blue-500/20 font-mono"
        />

        {/* Right tools inside input */}
        <div className="absolute inset-y-0 right-0 pr-2.5 flex items-center gap-1.5">
          {isSearching && (
            <Loader2 className="w-3.5 h-3.5 animate-spin text-blue-400" />
          )}
          {searchTerm ? (
            <button
              onClick={clearSearch}
              className="p-1 text-slate-400 hover:text-white hover:bg-slate-700/60 rounded-md transition-colors"
              title="Clear search"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          ) : (
            <kbd className="hidden sm:inline-flex items-center gap-0.5 px-1.5 py-0.5 text-[10px] font-medium text-slate-400 bg-slate-700/60 border border-slate-600 rounded">
              /
            </kbd>
          )}
        </div>
      </div>

      {/* Autocomplete Dropdown */}
      {isOpen && searchTerm.trim() && (
        <div className="absolute right-0 left-0 mt-2 z-[110] bg-slate-800 border border-slate-700 rounded-xl shadow-2xl overflow-hidden backdrop-blur-md animate-in fade-in slide-in-from-top-2 duration-150">
          <div className="p-2 border-b border-slate-700/60 flex items-center justify-between text-[11px] text-slate-400 uppercase tracking-wider font-semibold">
            <span>Matching Applicants ({filteredApplicants.length})</span>
            <span className="flex items-center gap-1 font-normal lowercase">
              <CornerDownLeft className="w-3 h-3" /> press enter
            </span>
          </div>

          <div className="max-h-72 overflow-y-auto divide-y divide-slate-700/40">
            {filteredApplicants.length > 0 ? (
              filteredApplicants.map((app, index) => {
                const isSelected = selectedApplicant?.id === app.id;
                const isHighlighted = highlightedIndex === index;

                return (
                  <button
                    key={`${app.id}-${index}`}
                    onClick={() => {
                      onSelectApplicant(app);
                      setIsOpen(false);
                    }}
                    onMouseEnter={() => setHighlightedIndex(index)}
                    className={`w-full text-left px-3.5 py-2.5 flex items-center gap-3 transition-colors ${
                      isHighlighted
                        ? 'bg-blue-600/20 text-white'
                        : isSelected
                        ? 'bg-slate-700/50 text-slate-200'
                        : 'hover:bg-slate-700/30 text-slate-300'
                    }`}
                  >
                    {/* Small avatar */}
                    <div className="w-8 h-8 rounded-full bg-slate-700 overflow-hidden flex-shrink-0 flex items-center justify-center border border-slate-600">
                      {app.imageUrl ? (
                        <img
                          src={app.imageUrl}
                          alt={app.fullName}
                          className="w-full h-full object-cover"
                          onError={(e) => {
                            e.currentTarget.style.display = 'none';
                          }}
                        />
                      ) : (
                        <User className="w-4 h-4 text-slate-400" />
                      )}
                    </div>

                    {/* Details */}
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-xs font-semibold text-blue-400">
                          {app.id}
                        </span>
                        <span className="text-[10px] px-1.5 py-0.2 bg-slate-700 text-slate-300 rounded font-medium">
                          {app.department}
                        </span>
                      </div>
                      <div className="text-xs font-medium text-slate-200 truncate">
                        {app.fullName}
                      </div>
                    </div>

                    <ArrowRight className="w-3.5 h-3.5 text-slate-400 opacity-60 flex-shrink-0" />
                  </button>
                );
              })
            ) : (
              <div className="p-4 text-center text-xs text-slate-400">
                {isSearching ? 'Searching shortlisted applicants…' : <>No applicant found matching &ldquo;<span className="text-blue-400 font-mono">{searchTerm}</span>&rdquo;</>}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
