import type {
  DaySchedule,
  EnergySlot,
  HatType,
  MidweekDayKey,
  NightGuardSettings,
  NightSlipTrigger,
  NotificationSettings,
  TaskBankCategory,
  TaskLocation,
  TaskTier,
  UserSettings,
  WeekdayIndex,
  WeekdayKey,
  WeeklySchedule,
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

export const PICKUP_BLOCK_DURATION_MINUTES = 30;

export const WEEKDAY_ORDER: readonly WeekdayKey[] = [
  'sunday',
  'monday',
  'tuesday',
  'wednesday',
  'thursday',
  'friday',
  'saturday',
];

export const WORK_WEEKDAY_ORDER: readonly WeekdayKey[] = [
  'sunday',
  'monday',
  'tuesday',
  'wednesday',
  'thursday',
  'friday',
];

export const WEEKDAY_LABELS: Record<WeekdayKey, string> = {
  sunday: 'ראשון',
  monday: 'שני',
  tuesday: 'שלישי',
  wednesday: 'רביעי',
  thursday: 'חמישי',
  friday: 'שישי',
  saturday: 'שבת',
};

export const WEEKDAY_FULL_LABELS: Record<WeekdayKey, string> = {
  sunday: 'יום ראשון',
  monday: 'יום שני',
  tuesday: 'יום שלישי',
  wednesday: 'יום רביעי',
  thursday: 'יום חמישי',
  friday: 'יום שישי',
  saturday: 'שבת',
};

export const DEFAULT_WEEKLY_SCHEDULE: WeeklySchedule = {
  sunday: {
    school: { enabled: false, start: '08:00', end: '14:00' },
    pickup: { enabled: true, time: '15:45' },
    fixed_events: [],
  },
  monday: {
    school: { enabled: false, start: '08:00', end: '14:00' },
    pickup: { enabled: true, time: '15:45' },
    fixed_events: [],
  },
  tuesday: {
    school: { enabled: true, start: '08:00', end: '14:00' },
    pickup: { enabled: true, time: '15:45' },
    fixed_events: [
      {
        id: 'fixed-tue-studies',
        title: 'לימודים',
        start: '16:30',
        end: '21:30',
      },
    ],
  },
  wednesday: {
    school: { enabled: true, start: '08:00', end: '14:00' },
    pickup: { enabled: true, time: '15:45' },
    fixed_events: [],
  },
  thursday: {
    school: { enabled: true, start: '08:00', end: '14:00' },
    pickup: { enabled: true, time: '15:45' },
    fixed_events: [],
  },
  friday: {
    school: { enabled: true, start: '08:00', end: '14:00' },
    pickup: { enabled: true, time: '15:45' },
    fixed_events: [],
  },
  saturday: {
    school: { enabled: false, start: '08:00', end: '14:00' },
    pickup: { enabled: false, time: '15:45' },
    fixed_events: [],
  },
};

export function cloneDaySchedule(source: DaySchedule): DaySchedule {
  return {
    school: { ...source.school },
    pickup: { ...source.pickup },
    fixed_events: source.fixed_events.map((ev) => ({ ...ev })),
  };
}

export function cloneWeeklySchedule(source: WeeklySchedule): WeeklySchedule {
  return {
    sunday: cloneDaySchedule(source.sunday),
    monday: cloneDaySchedule(source.monday),
    tuesday: cloneDaySchedule(source.tuesday),
    wednesday: cloneDaySchedule(source.wednesday),
    thursday: cloneDaySchedule(source.thursday),
    friday: cloneDaySchedule(source.friday),
    saturday: cloneDaySchedule(source.saturday),
  };
}

export function cloneDefaultWeeklySchedule(): WeeklySchedule {
  return cloneWeeklySchedule(DEFAULT_WEEKLY_SCHEDULE);
}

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

export const DEFAULT_NOTIFICATION_SETTINGS: NotificationSettings = {
  enabled: false,
  daycare_pickup_enabled: true,
  motzash_planning_enabled: true,
  motzash_planning_time: '20:00',
  night_guard_enabled: true,
  focus_start_enabled: false,
  focus_start_time: '08:30',
};

export function cloneDefaultNotificationSettings(): NotificationSettings {
  return { ...DEFAULT_NOTIFICATION_SETTINGS };
}

export const LEGACY_DEFAULT_SCHOOL_TASK_KEYWORDS: readonly string[] = [
  'שהייה',
  'שעת שהייה',
  'הכנת חומרים',
  'הכנה',
  'בניית חומרים',
  'תכנון',
];

export const DEFAULT_SCHOOL_TASK_KEYWORDS: readonly string[] = [
  'שהייה',
  'שעת שהייה',
  'הכנת חומרים',
  'בניית חומרים',
  'הכנה לבגרות',
];

export function cloneDefaultSchoolTaskKeywords(): string[] {
  return [...DEFAULT_SCHOOL_TASK_KEYWORDS];
}

export const SCHOOL_TASK_BLOCK_STYLE = {
  bgClass: 'bg-[#E1F0F0]',
  borderClass: 'border-[#7FB2B3]',
  textClass: 'text-[#1F5658]',
  badgeBgClass: 'bg-[#CBE4E4]',
  mutedTextClass: 'text-[#396B6D]',
} as const;

export const DEFAULT_SETTINGS: UserSettings = {
  user_id: DEFAULT_USER_ID,
  morning_peak_start: '08:30',
  morning_peak_end: '13:00',
  afternoon_end: '19:00',
  daily_home_errands_cap_minutes: 30,
  selected_calendar_ids: ['primary'],
  write_calendar_id: null,
  os_focus_shortcut_url: '',
  weekly_schedule: cloneDefaultWeeklySchedule(),
  midweek_work_start: '08:00',
  midweek_pickup_time: '15:45',
  midweek_friday_end: '15:45',
  midweek_min_pocket_minutes: 20,
  night_guard: cloneDefaultNightGuardSettings(),
  notifications: cloneDefaultNotificationSettings(),
  school_task_keywords: cloneDefaultSchoolTaskKeywords(),
  focus_pause_on_leave: false,
  focus_keep_screen_awake: true,
  focus_sound_enabled: true,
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

export const TASK_BANK_CATEGORY_ORDER: readonly TaskBankCategory[] = [
  'school',
  'studio',
  'personal',
];

export const TASK_BANK_CATEGORY_LABELS: Record<TaskBankCategory, string> = {
  school: 'בית ספר',
  studio: 'אולפן',
  personal: 'אישי וניהול',
};

export const TASK_BANK_DEFAULT_HAT: Record<TaskBankCategory, HatType> = {
  school: 'teaching',
  studio: 'studio',
  personal: 'home_errands',
};

export interface TaskLocationMetaItem {
  id: TaskLocation;
  label: string;
  shortLabel: string;
  description: string;
}

export const TASK_LOCATION_META: Record<TaskLocation, TaskLocationMetaItem> = {
  home: {
    id: 'home',
    label: 'בבית בלבד',
    shortLabel: 'בבית',
    description: 'דורש ציוד אולפן, סביבת בית או ריכוז ארוך בראשון–שני',
  },
  school: {
    id: 'school',
    label: 'בבית ספר / שהייה',
    shortLabel: 'בית ספר',
    description: 'עדיף בשעות שהייה או חלונות שלישי–שישי',
  },
  anywhere: {
    id: 'anywhere',
    label: 'מכל מקום / נייד',
    shortLabel: 'נייד',
    description: 'אפשר לבצע בבית או בחלון פנוי בהמשך השבוע',
  },
};
