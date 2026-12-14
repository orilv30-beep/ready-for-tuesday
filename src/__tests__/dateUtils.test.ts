import { describe, expect, it } from 'vitest';
import { formatLastUpdatedHebrew, getUpcomingSundayIso } from '../lib/dateUtils';

describe('getUpcomingSundayIso', () => {
  it('returns the current sprint Sunday on Sunday and Monday, and next Sunday on Tuesday through Saturday', () => {
    const sunday = new Date(2026, 11, 13, 9, 0); // Sun 2026-12-13
    const monday = new Date(2026, 11, 14, 14, 30); // Mon 2026-12-14
    const tuesday = new Date(2026, 11, 15, 8, 0); // Tue 2026-12-15
    const wednesday = new Date(2026, 11, 16, 12, 0); // Wed 2026-12-16
    const thursday = new Date(2026, 11, 17, 16, 0); // Thu 2026-12-17
    const friday = new Date(2026, 11, 18, 10, 0); // Fri 2026-12-18
    const saturday = new Date(2026, 11, 19, 20, 0); // Sat 2026-12-19

    expect(getUpcomingSundayIso(sunday)).toBe('2026-12-13');
    expect(getUpcomingSundayIso(monday)).toBe('2026-12-13');
    expect(getUpcomingSundayIso(tuesday)).toBe('2026-12-20');
    expect(getUpcomingSundayIso(wednesday)).toBe('2026-12-20');
    expect(getUpcomingSundayIso(thursday)).toBe('2026-12-20');
    expect(getUpcomingSundayIso(friday)).toBe('2026-12-20');
    expect(getUpcomingSundayIso(saturday)).toBe('2026-12-20');
  });
});

describe('formatLastUpdatedHebrew', () => {
  it('formats same day, yesterday, and older timestamps with day and time in Hebrew', () => {
    const now = new Date(2026, 11, 14, 14, 0);
    const sameDay = new Date(2026, 11, 14, 10, 25).toISOString();
    const yesterday = new Date(2026, 11, 13, 18, 5).toISOString();
    const older = new Date(2026, 11, 10, 9, 15).toISOString();

    expect(formatLastUpdatedHebrew(sameDay, now)).toBe('עודכן לאחרונה: היום, 10:25');
    expect(formatLastUpdatedHebrew(yesterday, now)).toBe('עודכן לאחרונה: אתמול, 18:05');
    expect(formatLastUpdatedHebrew(older, now)).toBe('עודכן לאחרונה: יום חמישי, 10 בדצמבר, 09:15');
    expect(formatLastUpdatedHebrew(null, now)).toBe('');
  });
});
