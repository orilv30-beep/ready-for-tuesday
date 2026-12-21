import { describe, expect, it } from 'vitest';
import {
  decideFocusPushAction,
  FOCUS_DONE_PUSH_TITLE,
  getFocusPushJobKey,
  getFocusPushTag,
  getFocusSessionEndMs,
} from '../lib/focusPush';
import type { FocusSession } from '../types';

function makeSession(overrides: Partial<FocusSession> = {}): FocusSession {
  return {
    id: 'sess-123',
    task_id: 'task-1',
    started_at: '2026-12-21T08:00:00.000Z',
    ended_at: null,
    planned_minutes: 30,
    actual_minutes: 0,
    extensions_used: 0,
    focus_breaks_count: 0,
    outcome: null,
    paused_at: null,
    accumulated_paused_ms: 0,
    first_step_done: false,
    ...overrides,
  };
}

describe('getFocusSessionEndMs', () => {
  const START_MS = Date.parse('2026-12-21T08:00:00.000Z');

  it('computes exact end time for a standard active session', () => {
    const session = makeSession();
    expect(getFocusSessionEndMs(session, START_MS + 60_000)).toBe(
      START_MS + 30 * 60_000,
    );
  });

  it('adds 15 minutes when extensions_used is 1', () => {
    const session = makeSession({ extensions_used: 1 });
    expect(getFocusSessionEndMs(session, START_MS + 25 * 60_000)).toBe(
      START_MS + 45 * 60_000,
    );
  });

  it('shifts end time forward by accumulated_paused_ms', () => {
    const session = makeSession({ accumulated_paused_ms: 5 * 60_000 });
    expect(getFocusSessionEndMs(session, START_MS + 10 * 60_000)).toBe(
      START_MS + 35 * 60_000,
    );
  });

  it('returns null when paused, completed, or already past end time', () => {
    expect(
      getFocusSessionEndMs(
        makeSession({ paused_at: '2026-12-21T08:10:00.000Z' }),
        START_MS + 11 * 60_000,
      ),
    ).toBeNull();

    expect(
      getFocusSessionEndMs(
        makeSession({ outcome: 'completed', ended_at: '2026-12-21T08:25:00.000Z' }),
        START_MS + 25 * 60_000,
      ),
    ).toBeNull();

    expect(
      getFocusSessionEndMs(makeSession(), START_MS + 31 * 60_000),
    ).toBeNull();
  });
});

describe('decideFocusPushAction', () => {
  const START_MS = Date.parse('2026-12-21T08:00:00.000Z');

  it('schedules on start, cancels on pause, reschedules on resume/extend, cancels on finish', () => {
    const running = makeSession();
    const onStart = decideFocusPushAction(
      null,
      running,
      'בדיקת מבחנים לכיתה ז',
      START_MS,
    );
    expect(onStart).toEqual({
      action: 'schedule',
      jobKey: getFocusPushJobKey('sess-123'),
      fireAtMs: START_MS + 30 * 60_000,
      title: FOCUS_DONE_PUSH_TITLE,
      body: 'בדיקת מבחנים לכיתה ז',
      tag: getFocusPushTag('sess-123'),
      url: './',
      cancelPreviousJobKey: undefined,
    });

    // Toggling first_step_done does not reschedule
    const toggledStep = { ...running, first_step_done: true };
    expect(
      decideFocusPushAction(running, toggledStep, 'בדיקת מבחנים לכיתה ז', START_MS + 5_000),
    ).toEqual({ action: 'noop' });

    // Pausing cancels scheduled push
    const paused = { ...running, paused_at: '2026-12-21T08:10:00.000Z' };
    expect(
      decideFocusPushAction(running, paused, 'בדיקת מבחנים לכיתה ז', START_MS + 10 * 60_000),
    ).toEqual({
      action: 'cancel',
      jobKey: 'focus:sess-123',
    });

    // Resuming after 5 minutes reschedules with shifted fireAtMs
    const resumed = {
      ...paused,
      paused_at: null,
      accumulated_paused_ms: 5 * 60_000,
    };
    const onResume = decideFocusPushAction(
      paused,
      resumed,
      'בדיקת מבחנים לכיתה ז',
      START_MS + 15 * 60_000,
    );
    expect(onResume).toMatchObject({
      action: 'schedule',
      jobKey: 'focus:sess-123',
      fireAtMs: START_MS + 35 * 60_000,
    });

    // Extending reschedules +15m
    const extended: FocusSession = { ...resumed, extensions_used: 1 };
    const onExtend = decideFocusPushAction(
      resumed,
      extended,
      'בדיקת מבחנים לכיתה ז',
      START_MS + 34 * 60_000,
    );
    expect(onExtend).toMatchObject({
      action: 'schedule',
      jobKey: 'focus:sess-123',
      fireAtMs: START_MS + 50 * 60_000,
    });

    // Finishing or exiting early cancels
    expect(
      decideFocusPushAction(extended, null, '', START_MS + 40 * 60_000),
    ).toEqual({
      action: 'cancel',
      jobKey: 'focus:sess-123',
    });
  });

  it('includes cancelPreviousJobKey when replacing an active session with a new one', () => {
    const oldSession = makeSession({ id: 'sess-old' });
    const newSession = makeSession({ id: 'sess-new', planned_minutes: 20 });
    const decision = decideFocusPushAction(
      oldSession,
      newSession,
      'משימה חדשה',
      START_MS + 60_000,
    );
    expect(decision).toMatchObject({
      action: 'schedule',
      jobKey: 'focus:sess-new',
      cancelPreviousJobKey: 'focus:sess-old',
      fireAtMs: START_MS + 20 * 60_000,
    });
  });
});
