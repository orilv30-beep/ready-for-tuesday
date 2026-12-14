import { useState } from 'react';
import { GraduationCap, Plus, RotateCcw, X } from 'lucide-react';
import {
  cloneDefaultSchoolTaskKeywords,
  SCHOOL_TASK_BLOCK_STYLE,
} from '../../lib/constants';
import { normalizeSchoolText } from '../../lib/schoolTimeEngine';
import { Button } from '../ui/Button';

export interface SchoolTimeSettingsSectionProps {
  keywords: string[];
  onChange: (next: string[]) => void;
}

export function SchoolTimeSettingsSection({
  keywords,
  onChange,
}: SchoolTimeSettingsSectionProps) {
  const [inputValue, setInputValue] = useState('');
  const [feedback, setFeedback] = useState<string | null>(null);

  const handleAddKeyword = () => {
    const trimmed = inputValue.trim();
    if (!trimmed) {
      return;
    }
    const normalized = normalizeSchoolText(trimmed);
    if (!normalized) {
      setFeedback('יש להזין מילת מפתח תקינה.');
      return;
    }
    const alreadyExists = keywords.some(
      (kw) => normalizeSchoolText(kw) === normalized,
    );
    if (alreadyExists) {
      setFeedback('מילת המפתח כבר קיימת ברשימה.');
      return;
    }
    setFeedback(null);
    onChange([...keywords, trimmed]);
    setInputValue('');
  };

  const handleRemoveKeyword = (target: string) => {
    setFeedback(null);
    onChange(keywords.filter((kw) => kw !== target));
  };

  const handleResetDefaults = () => {
    setFeedback(null);
    onChange(cloneDefaultSchoolTaskKeywords());
  };

  return (
    <div className="space-y-3 text-start">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0 text-sm font-bold text-[#2E241C]">
          <GraduationCap
            className={`h-4 w-4 shrink-0 ${SCHOOL_TASK_BLOCK_STYLE.textClass}`}
            aria-hidden="true"
          />
          <span className="min-w-0 break-words">
            שהייה – זמן משימות בבית הספר
          </span>
        </div>

        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={handleResetDefaults}
        >
          <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
          <span>איפוס לברירת מחדל</span>
        </Button>
      </div>

      <p className="text-xs text-[#5E5045] leading-relaxed">
        אירועים ביומן או בלו&quot;ז השבועי שמכילים אחת ממילות המפתח האלה (או שסומנו ידנית כ&quot;שהייה&quot;) יזוהו כזמן משימות בבית הספר, ייספרו בנפרד מהזמן הפנוי האישי, וייפתחו לתכנון משימות הוראה.
      </p>

      {keywords.length === 0 ? (
        <p className="rounded-lg border border-dashed border-[#DFCDBA] bg-[#FAF6F0] px-3 py-2 text-xs text-[#8C7D70]">
          אין מילות מפתח פעילות. רק אירועים שסומנו ידנית כ&quot;שהייה&quot; בלו&quot;ז יזוהו.
        </p>
      ) : (
        <div className="flex flex-wrap gap-1.5" aria-label="מילות מפתח לזיהוי שהייה">
          {keywords.map((kw) => (
            <span
              key={kw}
              className={`inline-flex items-center gap-1 rounded-full border ps-3 pe-1 py-0.5 text-xs font-medium ${SCHOOL_TASK_BLOCK_STYLE.bgClass} ${SCHOOL_TASK_BLOCK_STYLE.borderClass} ${SCHOOL_TASK_BLOCK_STYLE.textClass}`}
            >
              <span className="break-words">{kw}</span>
              <button
                type="button"
                onClick={() => handleRemoveKeyword(kw)}
                aria-label={`הסר מילת מפתח ${kw}`}
                className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full hover:bg-white/70 transition-colors cursor-pointer"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </span>
          ))}
        </div>
      )}

      <div className="flex flex-col min-[400px]:flex-row items-stretch min-[400px]:items-center gap-2">
        <input
          type="text"
          value={inputValue}
          onChange={(e) => {
            setInputValue(e.target.value);
            if (feedback) setFeedback(null);
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              handleAddKeyword();
            }
          }}
          placeholder="הוסף מילת מפתח (למשל: בדיקת מבחנים)..."
          aria-label="הוספת מילת מפתח לזיהוי שהייה"
          className="w-full min-w-0 max-w-full flex-1 h-11 sm:h-10 rounded-lg border border-[#E2D6C5] bg-[#FAF6F0] px-3 text-xs sm:text-sm text-[#2E241C] placeholder:text-[#8C7D70] focus:border-[#2B6E70] focus:outline-none"
        />
        <Button
          type="button"
          variant="outline"
          size="md"
          onClick={handleAddKeyword}
          className="shrink-0"
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          <span>הוסף</span>
        </Button>
      </div>

      {feedback && (
        <p role="alert" className="text-xs font-medium text-[#B44332]">
          {feedback}
        </p>
      )}
    </div>
  );
}
