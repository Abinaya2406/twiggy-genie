export interface OperatingHourEntry {
  dayOfWeek: number; // 0 (Sunday) - 6 (Saturday)
  openTime: string;  // "HH:MM" 24-hour format
  closeTime: string; // "HH:MM" 24-hour format
  isClosed?: boolean;
}

export interface RestaurantAvailabilityStatus {
  isOpenNow: boolean;
  reason: "OPEN" | "CLOSED_BY_FLAG" | "OUTSIDE_HOURS" | "SCHEDULE_UNAVAILABLE";
  nextOpeningHint?: string;
}

export interface DeliveryEstimate {
  minMinutes: number | null;
  maxMinutes: number | null;
  estimatedArrivalMinAt: string | null;
  estimatedArrivalMaxAt: string | null;
  displayText: string;
}

const TIME_PATTERN = /^([01]\d|2[0-3]):([0-5]\d)$/;

export function parseTimeToMinutes(hhmm: string): number | null {
  const match = TIME_PATTERN.exec(hhmm.trim());
  if (!match) return null;
  return Number(match[1]) * 60 + Number(match[2]);
}

function getLocalClock(now: Date, timeZone?: string): { day: number; minutes: number } {
  if (timeZone) {
    try {
      const formatter = new Intl.DateTimeFormat("en-US", {
        timeZone,
        weekday: "short",
        hour: "2-digit",
        minute: "2-digit",
        hourCycle: "h23",
      });
      const parts = formatter.formatToParts(now);
      const weekday = parts.find((p) => p.type === "weekday")?.value ?? "Sun";
      const hour = Number(parts.find((p) => p.type === "hour")?.value ?? 0);
      const minute = Number(parts.find((p) => p.type === "minute")?.value ?? 0);
      const dayMap: Record<string, number> = {
        Sun: 0,
        Mon: 1,
        Tue: 2,
        Wed: 3,
        Thu: 4,
        Fri: 5,
        Sat: 6,
      };
      return { day: dayMap[weekday] ?? now.getDay(), minutes: hour * 60 + minute };
    } catch {
      // Fall back to server local clock if timezone identifier is invalid
    }
  }
  return { day: now.getDay(), minutes: now.getHours() * 60 + now.getMinutes() };
}

/**
 * Evaluates whether a restaurant is currently open using its explicit `isOpen`
 * override flag and optional weekly opening/closing schedule (supporting overnight hours).
 */
export function evaluateRestaurantOpenStatus(
  input: {
    isOpen: boolean;
    operatingHours?: OperatingHourEntry[];
    timeZone?: string;
  },
  now: Date = new Date()
): RestaurantAvailabilityStatus {
  if (!input.isOpen) {
    return { isOpenNow: false, reason: "CLOSED_BY_FLAG" };
  }

  const schedule = input.operatingHours;
  if (!schedule || schedule.length === 0) {
    return { isOpenNow: true, reason: "SCHEDULE_UNAVAILABLE" };
  }

  const { day, minutes } = getLocalClock(now, input.timeZone);
  const prevDay = (day + 6) % 7;

  // Check if yesterday's overnight window extends into today
  const prevEntry = schedule.find((entry) => entry.dayOfWeek === prevDay);
  if (prevEntry && !prevEntry.isClosed) {
    const prevOpen = parseTimeToMinutes(prevEntry.openTime);
    const prevClose = parseTimeToMinutes(prevEntry.closeTime);
    if (prevOpen !== null && prevClose !== null && prevClose < prevOpen && minutes < prevClose) {
      return { isOpenNow: true, reason: "OPEN" };
    }
  }

  const todayEntry = schedule.find((entry) => entry.dayOfWeek === day);
  if (!todayEntry || todayEntry.isClosed) {
    return { isOpenNow: false, reason: "OUTSIDE_HOURS" };
  }

  const openMin = parseTimeToMinutes(todayEntry.openTime);
  const closeMin = parseTimeToMinutes(todayEntry.closeTime);
  if (openMin === null || closeMin === null) {
    return { isOpenNow: true, reason: "SCHEDULE_UNAVAILABLE" };
  }

  if (closeMin > openMin) {
    const open = minutes >= openMin && minutes < closeMin;
    return open
      ? { isOpenNow: true, reason: "OPEN" }
      : {
          isOpenNow: false,
          reason: "OUTSIDE_HOURS",
          nextOpeningHint: minutes < openMin ? `Opens at ${todayEntry.openTime}` : undefined,
        };
  }

  // Overnight schedule (e.g., 18:00 - 02:00)
  if (closeMin < openMin) {
    const open = minutes >= openMin || minutes < closeMin;
    return open
      ? { isOpenNow: true, reason: "OPEN" }
      : {
          isOpenNow: false,
          reason: "OUTSIDE_HOURS",
          nextOpeningHint: `Opens at ${todayEntry.openTime}`,
        };
  }

  // openMin === closeMin treated as 24-hour open
  return { isOpenNow: true, reason: "OPEN" };
}

/**
 * Computes delivery duration window and ISO estimated arrival timestamps.
 */
export function calculateDeliveryEstimate(
  minMinutes: number | null | undefined,
  maxMinutes: number | null | undefined,
  now: Date = new Date()
): DeliveryEstimate {
  if (minMinutes == null && maxMinutes == null) {
    return {
      minMinutes: null,
      maxMinutes: null,
      estimatedArrivalMinAt: null,
      estimatedArrivalMaxAt: null,
      displayText: "ETA unavailable",
    };
  }

  const minVal = Math.max(0, Math.round(minMinutes ?? maxMinutes ?? 0));
  const maxVal = Math.max(minVal, Math.round(maxMinutes ?? minVal));
  const minEta = new Date(now.getTime() + minVal * 60_000).toISOString();
  const maxEta = new Date(now.getTime() + maxVal * 60_000).toISOString();
  const displayText = minVal === maxVal ? `${minVal} mins` : `${minVal}-${maxVal} mins`;

  return {
    minMinutes: minVal,
    maxMinutes: maxVal,
    estimatedArrivalMinAt: minEta,
    estimatedArrivalMaxAt: maxEta,
    displayText,
  };
}

