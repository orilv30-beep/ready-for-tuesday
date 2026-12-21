import { useState, type FormEvent } from 'react';
import { Pencil, Plus, Repeat, Trash2 } from 'lucide-react';
import type { HatType, RecurringTemplate, TaskTier } from '../../types';
import { HAT_META } from '../../lib/constants';
import { Button } from '../ui/Button';
import { Card } from '../ui/Card';
import { HatBadge } from '../ui/HatBadge';
import { SampleBadge } from '../ui/SampleBadge';

interface RecurringTemplatesSectionProps {
  templates: RecurringTemplate[];
  selectedHat: HatType;
  hasActiveSprint: boolean;
  showFullHatLabel?: boolean;
  onCreateTemplate: (input: {
    title: string;
    hat: HatType;
    tier: TaskTier;
    default_estimated_minutes: number;
  }) => Promise<void>;
  onUpdateTemplate: (
    id: string,
    patch: Partial<{ title: string; default_estimated_minutes: number }>
  ) => Promise<void>;
  onDeleteTemplate: (id: string) => Promise<void>;
  onApplyToSprint: () => Promise<void>;
}

export function RecurringTemplatesSection({
  templates,
  selectedHat,
  hasActiveSprint,
  showFullHatLabel = false,
  onCreateTemplate,
  onUpdateTemplate,
  onDeleteTemplate,
  onApplyToSprint,
}: RecurringTemplatesSectionProps) {
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [minutes, setMinutes] = useState(45);
  const [submitting, setSubmitting] = useState(false);

  const resetForm = () => {
    setShowForm(false);
    setEditingId(null);
    setTitle('');
    setMinutes(45);
  };

  const handleStartEdit = (tpl: RecurringTemplate) => {
    setEditingId(tpl.id);
    setTitle(tpl.title);
    setMinutes(tpl.default_estimated_minutes);
    setShowForm(true);
  };

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    const trimmed = title.trim();
    if (!trimmed) return;
    const clampedMinutes = Math.max(10, Math.min(240, minutes));
    setSubmitting(true);
    try {
      if (editingId) {
        await onUpdateTemplate(editingId, { title: trimmed, default_estimated_minutes: clampedMinutes });
      } else {
        await onCreateTemplate({
          title: trimmed,
          hat: selectedHat,
          tier: HAT_META[selectedHat].defaultTier,
          default_estimated_minutes: clampedMinutes,
        });
      }
      resetForm();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Card variant="muted" padding="md" className="space-y-3 text-start">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Repeat className="h-4 w-4 text-[#6B4423]" aria-hidden="true" />
          <h3 className="text-sm font-bold text-[#2E241C]">תבניות ומשימות קבועות</h3>
        </div>
        <div className="flex items-center gap-1.5">
          {hasActiveSprint && templates.length > 0 && (
            <Button variant="outline" size="sm" onClick={onApplyToSprint}>
              <span>טען לספרינט</span>
            </Button>
          )}
          <Button
            variant="ghost"
            size="sm"
            onClick={() => (showForm ? resetForm() : setShowForm(true))}
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{showForm ? 'סגור' : 'תבנית חדשה'}</span>
          </Button>
        </div>
      </div>

      <p className="text-xs text-[#8C7D70]">
        משימות שחוזרות מדי שבוע ונטענות אוטומטית באשף התכנון של מוצאי שבת.
      </p>

      {showForm && (
        <form onSubmit={handleSubmit} className="flex flex-wrap items-center gap-2 rounded-xl border border-[#E2D6C5] bg-white p-2.5">
          <input
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder={`שם תבנית (${HAT_META[selectedHat].shortLabel})...`}
            className="w-full min-w-0 max-w-full flex-1 basis-40 h-10 sm:h-9 rounded-lg border border-[#E2D6C5] px-2.5 text-xs text-[#2E241C] focus:border-[#6B4423] focus:outline-none"
          />
          <input
            type="number"
            min={10}
            max={240}
            step={5}
            dir="ltr"
            value={minutes}
            onChange={(e) => setMinutes(Number(e.target.value))}
            aria-label="משך בדקות"
            className="w-full sm:w-20 min-w-0 max-w-full h-10 sm:h-9 rounded-lg border border-[#E2D6C5] px-2 text-xs text-center tabular-nums"
          />
          <Button type="submit" variant="primary" size="sm" loading={submitting} className="min-h-11 sm:h-9 shrink-0">
            {editingId ? 'עדכן' : 'שמור'}
          </Button>
        </form>
      )}

      {templates.length === 0 ? (
        <p className="rounded-xl border border-dashed border-[#D6C7B4] bg-white/65 px-3 py-3 text-xs text-[#8C7D70]">
          אין תבניות קבועות בכובע זה עדיין.
        </p>
      ) : (
        <div className="space-y-2">
          {templates.map((tpl) => (
            <div
              key={tpl.id}
              className="flex items-center justify-between gap-2 rounded-xl border border-[#E2D6C5] bg-white px-3 py-2.5"
            >
              <div className="min-w-0 flex-1">
                <p className="text-xs sm:text-sm font-semibold text-[#2E241C] leading-snug break-words">
                  {tpl.title}
                  {!tpl.title.includes('קבוע כל שבוע') && (
                    <>
                      {' '}
                      <span className="font-normal text-[#8C7D70]">(קבוע כל שבוע)</span>
                    </>
                  )}
                </p>
                <div className="mt-1 flex flex-wrap items-center gap-2">
                  <HatBadge
                    hat={tpl.hat}
                    label={showFullHatLabel ? HAT_META[tpl.hat].label : undefined}
                    size="sm"
                    showIcon={showFullHatLabel}
                  />
                  {tpl.is_sample && <SampleBadge />}
                  <span className="text-xs text-[#8C7D70]">
                    <span dir="ltr" className="tabular-nums font-semibold text-[#5E5045]">
                      {tpl.default_estimated_minutes}
                    </span>{' '}
                    דק&apos;
                  </span>
                </div>
              </div>
              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={() => handleStartEdit(tpl)}
                  aria-label={`ערוך תבנית ${tpl.title}`}
                  className="flex h-11 w-11 items-center justify-center rounded-lg text-[#8C7D70] hover:bg-[#F4EFE6] hover:text-[#2E241C] transition-colors cursor-pointer"
                >
                  <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={() => void onDeleteTemplate(tpl.id)}
                  aria-label={`מחק תבנית ${tpl.title}`}
                  className="flex h-11 w-11 items-center justify-center rounded-lg text-[#8C7D70] hover:bg-[#FDF2F0] hover:text-[#B44332] transition-colors cursor-pointer"
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </Card>
  );
}
