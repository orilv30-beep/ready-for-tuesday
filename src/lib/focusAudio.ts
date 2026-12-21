import { deliverLocalNotification } from '../lib/notificationEngine';

let sharedAudioCtx: AudioContext | null = null;

function getAudioContextCtor(): typeof AudioContext | null {
  if (typeof window === 'undefined') {
    return null;
  }
  return (
    window.AudioContext ||
    (window as Window & { webkitAudioContext?: typeof AudioContext })
      .webkitAudioContext ||
    null
  );
}

function getOrCreateAudioContext(): AudioContext | null {
  if (sharedAudioCtx && sharedAudioCtx.state !== 'closed') {
    return sharedAudioCtx;
  }
  const AudioCtx = getAudioContextCtor();
  if (!AudioCtx) {
    return null;
  }
  try {
    sharedAudioCtx = new AudioCtx();
    return sharedAudioCtx;
  } catch {
    return null;
  }
}

/**
 * Unlocks/resumes the singleton Web Audio context synchronously inside a user
 * gesture so mobile browsers (especially iOS Safari) allow the completion chime
 * to play when the timer later hits 00:00.
 */
export function unlockFocusAudio(): void {
  try {
    const ctx = getOrCreateAudioContext();
    if (ctx && ctx.state === 'suspended' && typeof ctx.resume === 'function') {
      void ctx.resume().catch(() => {});
    }
  } catch {
    // Ignore autoplay/Web Audio restrictions
  }
}

export function playFocusCompleteChime(): void {
  try {
    const ctx = getOrCreateAudioContext();
    if (!ctx) {
      return;
    }
    if (ctx.state === 'suspended' && typeof ctx.resume === 'function') {
      void ctx.resume().catch(() => {});
    }

    const now = ctx.currentTime;
    const notes = [
      { freq: 523.25, start: 0, duration: 0.42 }, // C5
      { freq: 783.99, start: 0.24, duration: 0.62 }, // G5
    ];

    for (const note of notes) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(note.freq, now + note.start);

      gain.gain.setValueAtTime(0.0001, now + note.start);
      gain.gain.exponentialRampToValueAtTime(0.16, now + note.start + 0.04);
      gain.gain.exponentialRampToValueAtTime(
        0.0001,
        now + note.start + note.duration,
      );

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + note.start);
      osc.stop(now + note.start + note.duration + 0.05);
    }
  } catch {
    // Ignore autoplay/Web Audio restrictions
  }
}

export function vibrateFocusComplete(): void {
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate([200, 100, 200]);
    }
  } catch {
    // Unsupported vibration API
  }
}

export async function notifyFocusComplete(
  taskTitle: string,
  sessionId: string,
): Promise<void> {
  try {
    const todayIso = new Date().toISOString().slice(0, 10);
    await deliverLocalNotification({
      type: 'focus_start',
      fireAt: new Date(),
      dateIso: todayIso,
      fireKey: `focus_complete:${sessionId}`,
      title: 'זמן הפוקוס הסתיים!',
      body: taskTitle,
      tag: `rft-focus-done-${sessionId}`,
    });
  } catch {
    // Non-blocking local notification
  }
}
