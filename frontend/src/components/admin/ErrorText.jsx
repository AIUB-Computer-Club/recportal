import React from 'react';
import { AlertCircle } from 'lucide-react';

export default function ErrorText({ children }) {
  if (!children) return null;
  return (
    <p role="alert" className="flex items-start gap-2 text-xs text-rose-400">
      <AlertCircle className="w-4 h-4 flex-shrink-0" /> {children}
    </p>
  );
}
