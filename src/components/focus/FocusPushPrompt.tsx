import { useEffect, useState } from 'react';
import { BellRing, X } from 'lucide-react';
import type { FocusSession } from '../../types';
import { syncFocusPushForTransition } from '../../lib/focusPush';
import { isIosSafariNotStandalone } from '../../lib/notificationEngine';
import {
  getCurrentSubscription,
  getPushPermissionState,
  getPushWorkerUrl,
  isPushSupported,
  subscribeToPush,
} from '../../lib/pushClient';
import { Button } from '../ui/Button';

export const FOCUS_PUSH_PROMPT_DISMISSED_KEY = 'rft_focus_push_prompt_dismissed';

function isPromptDismissed(): boolean {
  if (typeof window === 'undefined') {
    return true;
  }
  try {
    return window.localStorage.getItem(FOCUS_PUSH_PROMPT_DISMISSED_KEY) === '1';
  } catch {
    return false;
  }
}

function savePromptDismissed(): void {
  if (typeof window === 'undefined') {
    return;
  }
  try {
    window.localStorage.setItem(FOCUS_PUSH_PROMPT_DISMISSED_KEY, '1');
  } catch {
    // Non-fatal storage error
  }
}

export interface FocusPushPromptProps {
  session: FocusSession;
  taskTitle: string;
}

export function FocusPushPrompt({ session, taskTitle }: FocusPushPromptProps) {
  const [visible, setVisible] = useState(false);
  const [subscribing, setSubscribing] = useState(false);
  const [feedback, setFeedback] = useState<{
    kind: 'success' | 'error';
    text: string;
  } | null>(null);

  useEffect(() => {
    let cancelled = false;
    const workerUrl = getPushWorkerUrl();
    if (
      !workerUrl ||
      !isPushSupported() ||
      isIosSafariNotStandalone() ||
      getPushPermissionState() === 'denied' ||
      isPromptDismissed()
    ) {
      setVisible(false);
      return;
    }

    void getCurrentSubscription().then((existing) => {
      if (!cancelled) {
        setVisible(!existing);
      }
    });

    return () => {
      cancelled = true;
    };
  }, []);

  if (!visible && !feedback) {
    return null;
  }

  const handleDismiss = () => {
    savePromptDismissed();
    setVisible(false);
    setFeedback(null);
  };

  const handleEnable = async () => {
    setSubscribing(true);
    setFeedback(null);
    const res = await subscribeToPush();
    setSubscribing(false);
    if (res.ok) {
      syncFocusPushForTransition(null, session, taskTitle);
      setVisible(false);
      setFeedback({
        kind: 'success',
        text: 'התראות פוש הופעלו ותוזמנו לסיום הסשן הנוכחי.',
      });
    } else {
      setFeedback({
        kind: 'error',
        text: res.error ?? 'לא ניתן היה להפעיל התראות פוש.',
      });
    }
  };

  if (!visible && feedback) {
    return (
      <div
        role="status"
        className="flex items-center justify-between gap-2 rounded-xl border border-[#C6D8BC] bg-[#EEF4E8] px-3 py-2 text-xs text-[#3C5B35]"
      >
        <span className="min-w-0 flex-1 break-words">{feedback.text}</span>
        <button
          type="button"
          onClick={() => setFeedback(null)}
          aria-label="סגור הודעה"
          className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-[#4A6B42] hover:bg-[#DFECDA] cursor-pointer"
        >
          <X className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
      </div>
    );
  }

  return (
    <div className="rounded-xl border border-[#E2D6C5] bg-[#FFFDF9]/90 px-3 py-2.5 text-start shadow-xs">
      <div className="flex items-center gap-2.5">
        <BellRing
          className="h-4 w-4 shrink-0 text-[#6B4423]"
          aria-hidden="true"
        />
        <div className="min-w-0 flex-1">
          <p className="text-xs font-medium text-[#2E241C] leading-snug break-words">
            רוצה התראה גם כשהמסך נעול?
          </p>
        </div>
        <Button
          size="sm"
          variant="outline"
          loading={subscribing}
          onClick={() => void handleEnable()}
          className="shrink-0"
        >
          הפעל
        </Button>
        <button
          type="button"
          onClick={handleDismiss}
          aria-label="אל תציג שוב"
          className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-[#8C7D70] hover:bg-[#F4EFE6] hover:text-[#2E241C] transition-colors cursor-pointer"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>
      {feedback?.kind === 'error' && (
        <p role="alert" className="mt-1.5 text-xs text-[#8E2F21]">
          {feedback.text}
        </p>
      )}
    </div>
  );
}
