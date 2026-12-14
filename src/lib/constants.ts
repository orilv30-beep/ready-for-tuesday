import type {
  EnergySlot,
  HatType,
  MidweekDayKey,
  NightGuardSettings,
  NightSlipTrigger,
  TaskTier,
  UserSettings,
  WeekdayIndex,
} from '../types';

export const DEFAULT_USER_ID = 'local-user';

export const SPRINT_CALENDAR_NAME = 'מוכן לשלישי – ספרינט';
export const FOCUS_EXTENSION_MINUTES = 15;
export const ROLLOVER_WARNING_THRESHOLD = 2;
export const ERRANDS_CAP_MIN = 20;
export const ERRANDS_CAP_MAX = 45;

export const MIDWEEK_DAY_ORDER: readonly MidweekDayKey[] = [
  'tuesday',
  'wednesday',
  'thursday',
  'friday',
];

export const MIDWEEK_DAY_LABELS: Record<MidweekDayKey, string> = {
  tuesday: 'יום שלישי',
  wednesday: 'יום רביעי',
  thursday: 'יום חמישי',
  friday: 'יום שישי',
};

export const MIDWEEK_DAY_SHORT_LABELS: Record<MidweekDayKey, string> = {
  tuesday: 'שלישי',
  wednesday: 'רביעי',
  thursday: 'חמישי',
  friday: 'שישי',
};

export const DEFAULT_NIGHT_GUARD_SETTINGS: NightGuardSettings = {
  enabled: true,
  active_days: [0, 1, 2, 3, 4],
  warning_time: '23:00',
  lock_time: '23:15',
  sleep_time: '23:30',
  unlock_time: '06:30',
  repeat_interval_minutes: 15,
  blocked_domains: [
    'youtube.com',
    'm.youtube.com',
    'youtu.be',
    'reddit.com',
    'twitch.tv',
    'x.com',
    'instagram.com',
    'facebook.com',
    'tiktok.com',
  ],
  blocked_apps: ['IINA', 'VLC', 'QuickTime Player', 'Steam'],
  enable_hosts_block: true,
  enable_forced_sleep: true,
  google_calendar_event_id: null,
  override_password_salt: null,
  override_password_hash: null,
  active_override_until: null,
};

export function cloneDefaultNightGuardSettings(): NightGuardSettings {
  return {
    ...DEFAULT_NIGHT_GUARD_SETTINGS,
    active_days: [...DEFAULT_NIGHT_GUARD_SETTINGS.active_days],
    blocked_domains: [...DEFAULT_NIGHT_GUARD_SETTINGS.blocked_domains],
    blocked_apps: [...DEFAULT_NIGHT_GUARD_SETTINGS.blocked_apps],
  };
}

export const HEBREW_WEEKDAY_SHORT: Record<WeekdayIndex, string> = {
  0: 'א׳',
  1: 'ב׳',
  2: 'ג׳',
  3: 'ד׳',
  4: 'ה׳',
  5: 'ו׳',
  6: 'ש׳',
};

export const NIGHT_SLIP_TRIGGER_LABELS: Record<NightSlipTrigger, string> = {
  youtube: 'יוטיוב',
  browsing: 'גלילה במחשב',
  local_series: 'סדרה שהורדתי',
  gaming: 'משחקים',
  work_spillover: 'עבודה שנגררה',
  other: 'אחר',
};

export const DEFAULT_SETTINGS: UserSettings = {
  user_id: DEFAULT_USER_ID,
  morning_peak_start: '08:30',
  morning_peak_end: '13:00',
  afternoon_end: '19:00',
  daily_home_errands_cap_minutes: 30,
  selected_calendar_ids: ['primary'],
  write_calendar_id: null,
  os_focus_shortcut_url: '',
  midweek_work_start: '08:00',
  midweek_pickup_time: '15:30',
  midweek_friday_end: '12:30',
  midweek_min_pocket_minutes: 20,
  night_guard: cloneDefaultNightGuardSettings(),
};

export const HAT_ORDER: readonly HatType[] = [
  'teaching',
  'studio',
  'home_errands',
  'personal_projects',
];

export interface HatMetaItem {
  id: HatType;
  label: string;
  shortLabel: string;
  description: string;
  priorityLabel: string;
  bgClass: string;
  textClass: string;
  borderClass: string;
  dotColor: string;
  defaultTier: TaskTier;
  defaultEnergySlot: EnergySlot;
}

export const HAT_META: Record<HatType, HatMetaItem> = {
  teaching: {
    id: 'teaching',
    label: 'הוראה ובית ספר',
    shortLabel: 'הוראה',
    description: 'הכנת שיעורים, דפי עבודה, בדיקת מבחנים ומשו"ב',
    priorityLabel: 'עדיפות 1 • מסה עיקרית',
    bgClass: 'bg-[#E6ECE1]',
    textClass: 'text-[#5A6E4D]',
    borderClass: 'border-[#5A6E4D]/30',
    dotColor: '#5A6E4D',
    defaultTier: 'must_this_week',
    defaultEnergySlot: 'morning_peak',
  },
  studio: {
    id: 'studio',
    label: 'אולפן',
    shortLabel: 'אולפן',
    description: 'הפקה, עריכה, מיקס, שיווק ולקוחות',
    priorityLabel: 'עדיפות 2 • דינמית',
    bgClass: 'bg-[#F4E1D5]',
    textClass: 'text-[#A65E3E]',
    borderClass: 'border-[#A65E3E]/30',
    dotColor: '#A65E3E',
    defaultTier: 'must_this_week',
    defaultEnergySlot: 'morning_peak',
  },
  home_errands: {
    id: 'home_errands',
    label: 'בית וסידורים',
    shortLabel: 'בית וסידורים',
    description: 'כביסה, דואר, בירוקרטיה וסדר בבית',
    priorityLabel: 'עדיפות 3 • חלון צהריים',
    bgClass: 'bg-[#EFE6D5]',
    textClass: 'text-[#7D6548]',
    borderClass: 'border-[#7D6548]/30',
    dotColor: '#7D6548',
    defaultTier: 'errand',
    defaultEnergySlot: 'afternoon_light',
  },
  personal_projects: {
    id: 'personal_projects',
    label: 'פרויקטים אישיים',
    shortLabel: 'פרויקטים',
    description: 'יוזמות צדדיות ופיתוח אישי',
    priorityLabel: 'עדיפות 4 • שער החובה',
    bgClass: 'bg-[#EAE6EE]',
    textClass: 'text-[#5C5266]',
    borderClass: 'border-[#5C5266]/30',
    dotColor: '#5C5266',
    defaultTier: 'bonus_project',
    defaultEnergySlot: 'afternoon_light',
  },
};

export interface TierMetaItem {
  id: TaskTier;
  label: string;
  shortLabel: string;
  bgClass: string;
  textClass: string;
  borderClass: string;
}

export const TIER_META: Record<TaskTier, TierMetaItem> = {
  must_this_week: {
    id: 'must_this_week',
    label: 'חובה לשבוע הקרוב',
    shortLabel: 'חובה',
    bgClass: 'bg-[#E6ECE1]',
    textClass: 'text-[#5A6E4D]',
    borderClass: 'border-[#5A6E4D]/30',
  },
  buffer_next_week: {
    id: 'buffer_next_week',
    label: 'מקדמה לשבוע הבא (בופר)',
    shortLabel: 'בופר',
    bgClass: 'bg-[#F5E8C7]',
    textClass: 'text-[#9E7623]',
    borderClass: 'border-[#9E7623]/30',
  },
  errand: {
    id: 'errand',
    label: 'סידור ובית',
    shortLabel: 'סידור',
    bgClass: 'bg-[#EFE6D5]',
    textClass: 'text-[#7D6548]',
    borderClass: 'border-[#7D6548]/30',
  },
  bonus_project: {
    id: 'bonus_project',
    label: 'פרויקט אישי (בונוס)',
    shortLabel: 'בונוס',
    bgClass: 'bg-[#EAE6EE]',
    textClass: 'text-[#5C5266]',
    borderClass: 'border-[#5C5266]/30',
  },
};
