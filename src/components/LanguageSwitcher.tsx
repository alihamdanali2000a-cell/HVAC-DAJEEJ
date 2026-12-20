import React from 'react';
import { Globe } from 'lucide-react';
import { Language } from '../types';

const OPTIONS: { code: Language; label: string }[] = [
  { code: 'ar', label: 'العربية' },
  { code: 'en', label: 'English' },
  { code: 'hi', label: 'हिन्दी' },
];

interface LanguageSwitcherProps {
  lang: Language;
  onSelectLang: (next: Language) => void;
  compact?: boolean;
}

export const LanguageSwitcher: React.FC<LanguageSwitcherProps> = ({
  lang,
  onSelectLang,
  compact = false,
}) => {
  return (
    <div
      className={`inline-flex items-center gap-0.5 bg-slate-100 border border-slate-200 rounded-lg p-0.5 shrink-0 ${
        compact ? 'text-[11px]' : 'text-xs'
      }`}
      role="group"
      aria-label="Language selector"
    >
      <Globe className="w-3.5 h-3.5 text-[#0A3D73] ms-1.5 me-1 shrink-0" />
      {OPTIONS.map((opt) => {
        const active = lang === opt.code;
        return (
          <button
            key={opt.code}
            type="button"
            onClick={() => onSelectLang(opt.code)}
            className={`${
              compact ? 'px-2 py-1' : 'px-2.5 py-1.5'
            } font-semibold rounded-md transition-colors whitespace-nowrap ${
              active
                ? 'bg-[#0A3D73] text-white'
                : 'text-slate-700 hover:bg-white hover:text-[#0A3D73]'
            }`}
          >
            {opt.label}
          </button>
        );
      })}
    </div>
  );
};
