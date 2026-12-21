import { describe, expect, it, vi } from 'vitest';
import { playFocusCompleteChime, unlockFocusAudio } from '../lib/focusAudio';
import {
  clearMotzashDraft,
  loadMotzashDraft,
  MOTZASH_DRAFT_KEY,
  saveMotzashDraft,
} from '../lib/motzashDraft';
import {
  createEmptySnapshot,
  createExampleSprintSnapshot,
  removeSampleDataFromSnapshot,
} from '../lib/seedData';
import {
  validateAppSnapshot,
  validateSettings,
} from '../services/localStorageRepository';

function createMemoryStorage(): Storage {
  const store = new Map<string, string>();
  return {
    get length() {
      return store.size;
    },
    clear() {
      store.clear();
    },
    getItem(key: string) {
      return store.get(key) ?? null;
    },
    key(index: number) {
      return Array.from(store.keys())[index] ?? null;
    },
    removeItem(key: string) {
      store.delete(key);
    },
    setItem(key: string, value: string) {
      store.set(key, value);
    },
  };
}

describe('focus settings validation & backward compatibility', () => {
  it('defaults focus_pause_on_leave=false, focus_keep_screen_awake=true, focus_sound_enabled=true on legacy settings', () => {
    const legacySnapshot = createEmptySnapshot();
    const legacySettings = { ...legacySnapshot.settings } as Record<string, unknown>;
    delete legacySettings.focus_pause_on_leave;
    delete legacySettings.focus_keep_screen_awake;
    delete legacySettings.focus_sound_enabled;

    const validated = validateSettings(legacySettings);
    expect(validated).not.toBeNull();
    expect(validated?.focus_pause_on_leave).toBe(false);
    expect(validated?.focus_keep_screen_awake).toBe(true);
    expect(validated?.focus_sound_enabled).toBe(true);
  });

  it('round-trips explicit focus settings cleanly through validateAppSnapshot', () => {
    const snapshot = createEmptySnapshot();
    snapshot.settings = {
      ...snapshot.settings,
      focus_pause_on_leave: true,
      focus_keep_screen_awake: false,
      focus_sound_enabled: false,
    };

    const validated = validateAppSnapshot(snapshot);
    expect(validated).not.toBeNull();
    expect(validated?.settings.focus_pause_on_leave).toBe(true);
    expect(validated?.settings.focus_keep_screen_awake).toBe(false);
    expect(validated?.settings.focus_sound_enabled).toBe(false);
  });

  it('keeps non-sample sprints safe when clearSampleData runs', () => {
    const sample = createExampleSprintSnapshot();
    const realSprintSnapshot = {
      ...sample,
      activeSprint: {
        ...sample.activeSprint!,
        id: 'sprint-real-123',
        is_sample: false,
      },
      tasks: [
        ...sample.tasks,
        {
          ...sample.tasks[0]!,
          id: 'task-real-1',
          sprint_id: 'sprint-real-123',
          title: 'משימה אמיתית',
          is_sample: false,
        },
      ],
    };

    const cleaned = removeSampleDataFromSnapshot(realSprintSnapshot);
    expect(cleaned.activeSprint?.id).toBe('sprint-real-123');
    expect(cleaned.tasks).toHaveLength(1);
    expect(cleaned.tasks[0]?.id).toBe('task-real-1');
  });
});

describe('motzashDraft week-aware storage', () => {
  it('loads matching week draft, discards stale week draft automatically, and clears cleanly', () => {
    const storage = createMemoryStorage();
    saveMotzashDraft(
      {
        step: 3,
        weekStartDate: '2026-12-20',
        hasActiveStudioProject: true,
        selectedTaskIds: ['t1', 't2'],
        anchorTaskId: 't1',
        anchorMicroStep: 'צעד',
        anchorDoneDefinition: 'בוצע',
        autoScheduleEnabled: true,
        planOverrides: { pinnedSprintDay: { t2: 'monday' } },
      },
      storage,
    );

    const matching = loadMotzashDraft('2026-12-20', storage);
    expect(matching?.step).toBe(3);
    expect(matching?.weekStartDate).toBe('2026-12-20');
    expect(matching?.planOverrides?.pinnedSprintDay).toEqual({ t2: 'monday' });

    const stale = loadMotzashDraft('2026-12-27', storage);
    expect(stale).toBeNull();
    expect(storage.getItem(MOTZASH_DRAFT_KEY)).toBeNull();

    saveMotzashDraft(
      {
        step: 2,
        weekStartDate: '2026-12-27',
        hasActiveStudioProject: false,
        selectedTaskIds: ['t3'],
        anchorTaskId: null,
        anchorMicroStep: '',
        anchorDoneDefinition: '',
      },
      storage,
    );
    clearMotzashDraft(storage);
    expect(loadMotzashDraft('2026-12-27', storage)).toBeNull();
  });
});

describe('focusAudio unlock and chime safety', () => {
  it('no-ops safely when window/AudioContext is unavailable', () => {
    expect(() => unlockFocusAudio()).not.toThrow();
    expect(() => playFocusCompleteChime()).not.toThrow();
  });

  it('resumes a suspended mocked AudioContext and reuses it without closing', () => {
    const resumeMock = vi.fn().mockResolvedValue(undefined);
    const closeMock = vi.fn().mockResolvedValue(undefined);
    const oscStart = vi.fn();
    const oscStop = vi.fn();
    const oscConnect = vi.fn();
    const gainConnect = vi.fn();

    class FakeAudioContext {
      state: AudioContextState = 'suspended';
      currentTime = 0;
      destination = {};
      resume = resumeMock;
      close = closeMock;
      createOscillator() {
        return {
          type: 'sine',
          frequency: { setValueAtTime: vi.fn() },
          connect: oscConnect,
          start: oscStart,
          stop: oscStop,
        };
      }
      createGain() {
        return {
          gain: {
            setValueAtTime: vi.fn(),
            exponentialRampToValueAtTime: vi.fn(),
          },
          connect: gainConnect,
        };
      }
    }

    vi.stubGlobal('window', { AudioContext: FakeAudioContext });
    try {
      unlockFocusAudio();
      expect(resumeMock).toHaveBeenCalledTimes(1);

      playFocusCompleteChime();
      expect(resumeMock).toHaveBeenCalledTimes(2);
      expect(oscStart).toHaveBeenCalledTimes(2);
      expect(oscStop).toHaveBeenCalledTimes(2);
      expect(closeMock).not.toHaveBeenCalled();
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
