export type GeoPromptStatus = "pending" | "granted" | "declined";

const GEO_PROMPT_STATUS_KEY = "groovelog_geo_prompt_status_v1";
const GEO_COORDS_CACHE_KEY = "groovelog_geo_coords_cache_v1";

export interface CachedGeoCoords {
  lat: number;
  lon: number;
  updatedAt: number;
}

export function getGeoPromptStatus(): GeoPromptStatus {
  try {
    const val = localStorage.getItem(GEO_PROMPT_STATUS_KEY);
    if (val === "granted" || val === "declined") return val;
  } catch {
    // Ignore
  }
  return "pending";
}

export function setGeoPromptStatus(status: GeoPromptStatus): void {
  try {
    localStorage.setItem(GEO_PROMPT_STATUS_KEY, status);
  } catch {
    // Ignore
  }
}

export function loadCachedGeoCoords(): CachedGeoCoords | null {
  try {
    const raw = localStorage.getItem(GEO_COORDS_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<CachedGeoCoords>;
    if (
      typeof parsed.lat === "number" &&
      typeof parsed.lon === "number" &&
      typeof parsed.updatedAt === "number" &&
      Date.now() - parsed.updatedAt < 1000 * 60 * 60 * 3
    ) {
      return parsed as CachedGeoCoords;
    }
  } catch {
    // Ignore
  }
  return null;
}

export function saveCachedGeoCoords(lat: number, lon: number): void {
  try {
    localStorage.setItem(
      GEO_COORDS_CACHE_KEY,
      JSON.stringify({ lat, lon, updatedAt: Date.now() })
    );
  } catch {
    // Ignore
  }
}

export function requestBrowserCoordinates(
  timeoutMs = 7000
): Promise<{ lat: number; lon: number } | null> {
  return new Promise((resolve) => {
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      resolve(null);
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const lat = Number(pos.coords.latitude.toFixed(4));
        const lon = Number(pos.coords.longitude.toFixed(4));
        saveCachedGeoCoords(lat, lon);
        resolve({ lat, lon });
      },
      () => resolve(null),
      {
        enableHighAccuracy: false,
        timeout: timeoutMs,
        maximumAge: 1000 * 60 * 30,
      }
    );
  });
}

// 24 Solar Terms ordered starting from 小寒 (around Jan 5)
const SOLAR_TERMS = [
  "小寒",
  "大寒",
  "立春",
  "雨水",
  "惊蛰",
  "春分",
  "清明",
  "谷雨",
  "立夏",
  "小满",
  "芒种",
  "夏至",
  "小暑",
  "大暑",
  "立秋",
  "处暑",
  "白露",
  "秋分",
  "寒露",
  "霜降",
  "立冬",
  "小雪",
  "大雪",
  "冬至",
];

// Accurate 20th/21st century C-constants for 24 solar terms
const SOLAR_TERM_C_21 = [
  5.4055, 20.12, 3.87, 18.73, 5.63, 20.646, 4.81, 20.1,
  5.52, 21.04, 5.678, 21.37, 7.108, 22.83, 7.5, 23.13,
  7.646, 23.042, 8.318, 23.438, 7.438, 22.36, 7.18, 21.94,
];

function getSolarTermDay(year: number, termIndex: number): number {
  const y = year % 100;
  const c = SOLAR_TERM_C_21[termIndex];
  let day = Math.floor(y * 0.2422 + c) - Math.floor((y - 1) / 4);
  if (year === 2026 && termIndex === 1) day -= 1;
  return day;
}

export function getChineseSolarTermInfo(date = new Date()): string {
  const year = date.getFullYear();
  const month = date.getMonth() + 1;
  const day = date.getDate();

  const firstIdx = (month - 1) * 2;
  const secondIdx = firstIdx + 1;
  const d1 = getSolarTermDay(year, firstIdx);
  const d2 = getSolarTermDay(year, secondIdx);

  if (day === d1) return `${SOLAR_TERMS[firstIdx]}当日`;
  if (day === d2) return `${SOLAR_TERMS[secondIdx]}当日`;
  if (day > d2) return `${SOLAR_TERMS[secondIdx]}时节`;
  if (day > d1) return `${SOLAR_TERMS[firstIdx]}时节`;

  const prevIdx = (firstIdx + 23) % 24;
  return `${SOLAR_TERMS[prevIdx]}时节`;
}

function getChineseLunarMonthDay(date: Date): { month: number; day: number } | null {
  try {
    const parts = new Intl.DateTimeFormat("zh-CN-u-ca-chinese", {
      month: "numeric",
      day: "numeric",
    }).formatToParts(date);
    const mPart = parts.find((p) => p.type === "month")?.value || "";
    const dPart = parts.find((p) => p.type === "day")?.value || "";
    const month = parseInt(mPart.replace(/[^\d]/g, ""), 10);
    const day = parseInt(dPart.replace(/[^\d]/g, ""), 10);
    if (!Number.isNaN(month) && !Number.isNaN(day)) {
      return { month, day };
    }
  } catch {
    // Ignore Intl errors
  }
  return null;
}

export function getHolidayContext(date = new Date()): string {
  const m = date.getMonth() + 1;
  const d = date.getDate();
  const dow = date.getDay();

  const gregorianKey = `${m}-${d}`;
  const gregorianHolidays: Record<string, string> = {
    "1-1": "元旦",
    "2-14": "情人节",
    "5-1": "劳动节",
    "10-1": "国庆节",
    "10-31": "万圣夜",
    "12-24": "平安夜",
    "12-25": "圣诞节",
    "12-31": "跨年夜",
  };
  if (gregorianHolidays[gregorianKey]) {
    return gregorianHolidays[gregorianKey];
  }

  const lunar = getChineseLunarMonthDay(date);
  if (lunar) {
    if (lunar.month === 1 && lunar.day === 1) return "春节";
    if (lunar.month === 1 && lunar.day === 15) return "元宵节";
    if (lunar.month === 5 && lunar.day === 5) return "端午节";
    if (lunar.month === 7 && lunar.day === 7) return "七夕";
    if (lunar.month === 8 && lunar.day === 15) return "中秋节";
    if (lunar.month === 9 && lunar.day === 9) return "重阳节";
    if (lunar.month === 12 && (lunar.day === 29 || lunar.day === 30)) {
      const tomorrow = new Date(date.getTime() + 86400000);
      const tLunar = getChineseLunarMonthDay(tomorrow);
      if (tLunar && tLunar.month === 1 && tLunar.day === 1) return "除夕";
    }
  }

  if (dow === 5 && date.getHours() >= 18) return "周五夜晚";
  if (dow === 0 || dow === 6) return "周末";
  return "日常工作日";
}

export function buildClientAmbientContext(date = new Date()) {
  const hour = date.getHours();
  let timeOfDay = "白天";
  if (hour >= 0 && hour < 5) timeOfDay = "凌晨深夜";
  else if (hour >= 5 && hour < 8) timeOfDay = "清晨";
  else if (hour >= 8 && hour < 12) timeOfDay = "上午";
  else if (hour >= 12 && hour < 14) timeOfDay = "午间";
  else if (hour >= 14 && hour < 17) timeOfDay = "午后";
  else if (hour >= 17 && hour < 20) timeOfDay = "傍晚黄昏";
  else timeOfDay = "夜晚";

  const weekdays = ["周日", "周一", "周二", "周三", "周四", "周五", "周六"];

  return {
    localTime: date.toLocaleString("zh-CN", {
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    }),
    weekday: weekdays[date.getDay()],
    timeOfDay,
    solarTerm: getChineseSolarTermInfo(date),
    holiday: getHolidayContext(date),
    timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || "Asia/Shanghai",
  };
}
