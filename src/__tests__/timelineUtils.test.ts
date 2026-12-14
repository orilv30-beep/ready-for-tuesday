import { describe, expect, it } from 'vitest';
import {
  computeTimelineHours,
  getLocalDateIso,
  getMsUntilNextMinute,
  getTimelineNowIndicator,
  isIsoDateToday,
} from '../lib/timelineUtils';

describe('timelineUtils', () => {
  it('detects whether an ISO date string matches today in local time', () => {
    const now = new Date(2026, 11, 14, 12, 30, 0); // 2026-12-14 12:30 local
    expect(getLocalDateIso(now)).toBe('2026-12-14');
    expect(isIsoDateToday('2026-12-14', now)).toBe(true);
    expect(isIsoDateToday('2026-12-14T08:00:00', now)).toBe(true);
    expect(isIsoDateToday('2026-12-13', now)).toBe(false);
    expect(isIsoDateToday('2026-12-15', now)).toBe(false);
    expect(isIsoDateToday('', now)).toBe(false);
  });

  it('returns null now-indicator when displayed day is not today', () => {
    const now = new Date(2026, 11, 14, 10, 45, 0);
    expect(getTimelineNowIndicator('2026-12-13', now)).toBeNull();
    expect(getTimelineNowIndicator('2026-12-15', now)).toBeNull();
  });

  it('returns formatted time label and vertical minute percentage when displayed day is today', () => {
    const now = new Date(2026, 11, 14, 9, 15, 0);
    expect(getTimelineNowIndicator('2026-12-14', now)).toEqual({
      hour: 9,
      minute: 15,
      timeLabel: '09:15',
      minutePercent: 25,
    });

    const midnight = new Date(2026, 11, 14, 0, 0, 0);
    expect(getTimelineNowIndicator('2026-12-14', midnight)).toEqual({
      hour: 0,
      minute: 0,
      timeLabel: '00:00',
      minutePercent: 0,
    });

    const lateNight = new Date(2026, 11, 14, 23, 45, 0);
    expect(getTimelineNowIndicator('2026-12-14', lateNight)).toEqual({
      hour: 23,
      minute: 45,
      timeLabel: '23:45',
      minutePercent: 75,
    });
  });

  it('computes timeline hours including current hour when today is displayed', () => {
    const standard = computeTimelineHours({
      eventHours: [9, 11, 14],
      afternoonEnd: '17:00',
      nowHour: null,
    });
    expect(standard[0]).toBe(8);
    expect(standard[standard.length - 1]).toBe(17);

    const earlyMorning = computeTimelineHours({
      eventHours: [9, 11],
      afternoonEnd: '17:00',
      nowHour: 6,
    });
    expect(earlyMorning[0]).toBe(6);
    expect(earlyMorning[earlyMorning.length - 1]).toBe(17);

    const lateEvening = computeTimelineHours({
      eventHours: [9, 11],
      afternoonEnd: '17:00',
      nowHour: 23,
    });
    expect(lateEvening[0]).toBe(8);
    expect(lateEvening[lateEvening.length - 1]).toBe(23);
  });

  it('computes milliseconds remaining until next minute boundary', () => {
    const atZero = new Date(2026, 11, 14, 12, 0, 0, 0);
    expect(getMsUntilNextMinute(atZero)).toBe(60_000);

    const midMinute = new Date(2026, 11, 14, 12, 0, 25, 400);
    expect(getMsUntilNextMinute(midMinute)).toBe(34_600);
  });
});
