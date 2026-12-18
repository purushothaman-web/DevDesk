export type DayKey = 'sun' | 'mon' | 'tue' | 'wed' | 'thu' | 'fri' | 'sat';

export interface DailyWindow {
  start: string; // "HH:MM"
  end: string;   // "HH:MM"
}

export type WeeklyWindows = Partial<Record<DayKey, DailyWindow | null>>;

export interface BusinessSlaInput {
  createdAt: Date;
  slaHours: number;
  timezone?: string;
  weeklyWindows?: WeeklyWindows | null;
  holidays?: readonly string[];
}

export interface PreviewTicket {
  id: string;
  organizationId: string;
  priority: 'LOW' | 'MEDIUM' | 'HIGH';
  status: string;
  createdAt: Date;
  slaDueAt: Date | null;
}

const DAY_MAP: Record<string, DayKey> = {
  Sun: 'sun',
  Mon: 'mon',
  Tue: 'tue',
  Wed: 'wed',
  Thu: 'thu',
  Fri: 'fri',
  Sat: 'sat',
};

function parseHm(hm: string): number {
  const [h, m] = hm.split(':').map((n) => Number.parseInt(n, 10));
  if (Number.isNaN(h) || Number.isNaN(m) || h < 0 || h > 23 || m < 0 || m > 59) {
    throw new Error(`Invalid time window value: ${hm}`);
  }
  return h * 60 + m;
}

export function validateWeeklyWindows(windows: WeeklyWindows): boolean {
  for (const key of Object.keys(windows) as DayKey[]) {
    const w = windows[key];
    if (!w) continue;
    const start = parseHm(w.start);
    const end = parseHm(w.end);
    if (end <= start) return false;
  }
  return true;
}

function getLocalParts(utcMs: number, timeZone: string): {
  dateStr: string;
  dayKey: DayKey;
  minuteOfDay: number;
} {
  const fmt = new Intl.DateTimeFormat('en-US', {
    timeZone,
    weekday: 'short',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
  const parts = fmt.formatToParts(new Date(utcMs));
  const map = new Map<string, string>();
  for (const p of parts) {
    map.set(p.type, p.value);
  }
  const hour = Number.parseInt(map.get('hour') || '0', 10) % 24;
  const minute = Number.parseInt(map.get('minute') || '0', 10);
  const year = map.get('year') || '1970';
  const month = map.get('month') || '01';
  const day = map.get('day') || '01';
  const weekday = map.get('weekday') || 'Mon';
  return {
    dateStr: `${year}-${month}-${day}`,
    dayKey: DAY_MAP[weekday] || 'mon',
    minuteOfDay: hour * 60 + minute,
  };
}

/**
 * Computes SLA due instant in UTC across IANA timezone business hours,
 * holiday closures, and daylight-saving boundaries.
 */
export function computeBusinessSlaDueAt(input: BusinessSlaInput): Date {
  const { createdAt, slaHours, timezone = 'UTC', weeklyWindows = null, holidays = [] } = input;
  if (!weeklyWindows || Object.keys(weeklyWindows).length === 0) {
    return new Date(createdAt.getTime() + slaHours * 60 * 60 * 1000);
  }

  const holidaySet = new Set(holidays);
  let remainingMinutes = Math.max(1, Math.round(slaHours * 60));
  let cursorMs = createdAt.getTime();
  // Align to next whole minute if seconds/ms are non-zero
  const remMs = cursorMs % 60_000;
  if (remMs !== 0) {
    cursorMs += 60_000 - remMs;
  }

  // Safety cap: max 365 days of scanning
  const maxSteps = 365 * 24 * 60;
  let steps = 0;

  while (remainingMinutes > 0 && steps < maxSteps) {
    const local = getLocalParts(cursorMs, timezone);
    const window = holidaySet.has(local.dateStr) ? null : weeklyWindows[local.dayKey];

    if (!window) {
      // Jump 15 minutes at a time when closed, or 1 minute near midnight
      cursorMs += 15 * 60_000;
      steps += 15;
      continue;
    }

    const startMin = parseHm(window.start);
    const endMin = parseHm(window.end);

    if (local.minuteOfDay >= startMin && local.minuteOfDay < endMin) {
      const availableInWindow = endMin - local.minuteOfDay;
      const consume = Math.min(remainingMinutes, availableInWindow);
      cursorMs += consume * 60_000;
      remainingMinutes -= consume;
      steps += consume;
    } else if (local.minuteOfDay < startMin) {
      const waitMins = startMin - local.minuteOfDay;
      cursorMs += waitMins * 60_000;
      steps += waitMins;
    } else {
      cursorMs += 15 * 60_000;
      steps += 15;
    }
  }

  return new Date(cursorMs);
}

/**
 * Read-only SLA policy preview: evaluates open tenant tickets against proposed
 * priority targets at a single clock snapshot without mutating existing deadlines.
 */
export function simulateSlaPreview(input: {
  openTickets: readonly PreviewTicket[];
  organizationId: string;
  currentHours: { LOW: number; MEDIUM: number; HIGH: number };
  proposedHours: { LOW: number; MEDIUM: number; HIGH: number };
  asOf: Date;
  policyVersion: number;
  timezone?: string;
  weeklyWindows?: WeeklyWindows | null;
  holidays?: readonly string[];
}) {
  const {
    openTickets,
    organizationId,
    currentHours,
    proposedHours,
    asOf,
    policyVersion,
    timezone = 'UTC',
    weeklyWindows = null,
    holidays = [],
  } = input;

  const byPriority = {
    HIGH: { total: 0, currentBreached: 0, proposedBreached: 0 },
    MEDIUM: { total: 0, currentBreached: 0, proposedBreached: 0 },
    LOW: { total: 0, currentBreached: 0, proposedBreached: 0 },
  };

  let excludedCount = 0;
  let currentBreachedCount = 0;
  let proposedBreachedCount = 0;

  for (const t of openTickets) {
    if (t.organizationId !== organizationId || (t.status !== 'OPEN' && t.status !== 'IN_PROGRESS')) {
      excludedCount++;
      continue;
    }
    const p = t.priority;
    byPriority[p].total++;

    const currentDue =
      t.slaDueAt ??
      computeBusinessSlaDueAt({
        createdAt: t.createdAt,
        slaHours: currentHours[p],
        timezone,
        weeklyWindows,
        holidays,
      });
    const proposedDue = computeBusinessSlaDueAt({
      createdAt: t.createdAt,
      slaHours: proposedHours[p],
      timezone,
      weeklyWindows,
      holidays,
    });

    if (currentDue.getTime() < asOf.getTime()) {
      currentBreachedCount++;
      byPriority[p].currentBreached++;
    }
    if (proposedDue.getTime() < asOf.getTime()) {
      proposedBreachedCount++;
      byPriority[p].proposedBreached++;
    }
  }

  return {
    asOf: asOf.toISOString(),
    policyVersion,
    currentBreachedCount,
    proposedBreachedCount,
    excludedCount,
    byPriority,
  };
}
