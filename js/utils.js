import { CURATED_COLORS, DAY_MS, SVG_FONT_FAMILY } from './constants.js';

// =========================================================================
// DATE UTILITIES (UTC-safe YYYY-MM-DD math)
// =========================================================================
export function parseDate(str) {
  const [y, m, d] = str.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}

export function formatDate(date) {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, '0');
  const d = String(date.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function addDays(dateStr, days) {
  const dt = parseDate(dateStr);
  dt.setUTCDate(dt.getUTCDate() + days);
  return formatDate(dt);
}

export function addMonths(dateStr, months) {
  const dt = parseDate(dateStr);
  const origDay = dt.getUTCDate();
  dt.setUTCDate(1);
  dt.setUTCMonth(dt.getUTCMonth() + months);
  const maxDay = new Date(Date.UTC(dt.getUTCFullYear(), dt.getUTCMonth() + 1, 0)).getUTCDate();
  dt.setUTCDate(Math.min(origDay, maxDay));
  return formatDate(dt);
}

export function addDuration(dateStr, value, unit) {
  const n = Math.max(1, Number(value) || 1);
  if (unit === 'weeks') return addDays(dateStr, n * 7 - 1);
  if (unit === 'months') return addDays(addMonths(dateStr, n), -1);
  return addDays(dateStr, n - 1);
}

export function stepByInterval(dateStr, value, unit) {
  const n = Math.max(1, Number(value) || 1);
  if (unit === 'weeks') return addDays(dateStr, n * 7);
  if (unit === 'months') return addMonths(dateStr, n);
  return addDays(dateStr, n);
}

export function diffDays(startStr, endStr) {
  return Math.round((parseDate(endStr) - parseDate(startStr)) / DAY_MS);
}

export function todayStr() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getISOWeek(date) {
  const tmp = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
  const dayNum = tmp.getUTCDay() || 7;
  tmp.setUTCDate(tmp.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(tmp.getUTCFullYear(), 0, 1));
  return Math.ceil((((tmp - yearStart) / DAY_MS) + 1) / 7);
}

// =========================================================================
// COLOR, SANITIZATION & TEXT MEASUREMENT
// =========================================================================
export function getColorLuminance(hex) {
  const clean = String(hex || '#000000').replace('#', '');
  const r = parseInt(clean.substring(0, 2), 16) || 0;
  const g = parseInt(clean.substring(2, 4), 16) || 0;
  const b = parseInt(clean.substring(4, 6), 16) || 0;
  return (0.299 * r + 0.587 * g + 0.114 * b) / 255;
}

export function isDarkColor(hex) {
  return getColorLuminance(hex) < 0.45;
}

export function getContrastTextColor(hex) {
  return getColorLuminance(hex) > 0.62 ? '#1e293b' : '#ffffff';
}

export function deriveCustomThemeTokens(partial = {}) {
  const canvasBg = sanitizeColor(partial.canvasBg, '#ffffff');
  const headerTier1Bg = sanitizeColor(partial.headerTier1Bg, '#3b6cc4');
  const headerTier2Bg = sanitizeColor(partial.headerTier2Bg, '#d9e2f3');
  const todayColor = sanitizeColor(partial.todayColor, '#ef4444');
  const dark = isDarkColor(canvasBg);

  const rawPalette = Array.isArray(partial.teamPalette) ? partial.teamPalette : [];
  const teamPalette = [];
  for (let i = 0; i < 6; i++) {
    teamPalette.push(sanitizeColor(rawPalette[i], CURATED_COLORS[i % CURATED_COLORS.length]));
  }

  return {
    id: 'custom',
    name: typeof partial.name === 'string' && partial.name.trim() ? partial.name.trim() : 'Custom',
    canvasBg,
    headerTier1Bg,
    headerTier1Text: getContrastTextColor(headerTier1Bg),
    headerTier2Bg,
    headerTier2Text: getContrastTextColor(headerTier2Bg),
    gridLine: dark ? '#334155' : '#cbd5e1',
    textPrimary: dark ? '#f8fafc' : '#0f172a',
    textMuted: dark ? '#94a3b8' : '#64748b',
    trackBg: dark ? '#1e293b' : '#f8fafc',
    trackBorder: dark ? '#334155' : '#e2e8f0',
    todayColor,
    hatchStroke: dark ? canvasBg : '#ffffff',
    teamPalette
  };
}

export function escapeXml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

export function sanitizeColor(val, fallback = '#3b6cc4') {
  return typeof val === 'string' && /^#[0-9a-fA-F]{6}$/.test(val.trim())
    ? val.trim().toLowerCase()
    : fallback;
}

export function sanitizeId(val, prefix) {
  const cleaned = typeof val === 'string' ? val.replace(/[^a-zA-Z0-9_-]/g, '') : '';
  return cleaned || `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
}

export function sanitizeDate(val, fallback) {
  if (typeof val !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(val)) return fallback;
  const [y, m, d] = val.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) {
    return fallback;
  }
  return val;
}

let _measureCtx = null;

export function measureTextWidth(text, fontSize, fontWeight = 500) {
  const str = String(text || '');
  if (!str) return 0;
  if (typeof document !== 'undefined') {
    if (!_measureCtx) {
      const c = document.createElement('canvas');
      _measureCtx = c.getContext('2d');
    }
    if (_measureCtx) {
      _measureCtx.font = `${fontWeight} ${fontSize}px ${SVG_FONT_FAMILY}`;
      return _measureCtx.measureText(str).width;
    }
  }
  return str.length * fontSize * 0.58;
}

export function truncateTextToWidth(text, maxWidth, fontSize, fontWeight = 600) {
  const str = String(text || '');
  if (!str || maxWidth <= 0) return '';
  if (measureTextWidth(str, fontSize, fontWeight) <= maxWidth) return str;
  const ellipsis = '…';
  const ellipsisW = measureTextWidth(ellipsis, fontSize, fontWeight);
  if (maxWidth <= ellipsisW) return '';
  let lo = 0;
  let hi = str.length;
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2);
    if (measureTextWidth(str.slice(0, mid), fontSize, fontWeight) + ellipsisW <= maxWidth) {
      lo = mid;
    } else {
      hi = mid - 1;
    }
  }
  return lo > 0 ? str.slice(0, lo).trimEnd() + ellipsis : '';
}

// =========================================================================
// BASE64 & COMPRESSED URL HASH HELPERS
// =========================================================================
export function encodeBase64Utf8(str) {
  const bytes = new TextEncoder().encode(str);
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

export function decodeBase64Utf8(base64) {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new TextDecoder().decode(bytes);
}

export function bytesToBase64Url(bytes) {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function base64UrlToBytes(b64url) {
  const padded = b64url.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((b64url.length + 3) % 4);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export async function encodeStateForHash(stateObj) {
  const jsonStr = JSON.stringify(stateObj);
  if (typeof CompressionStream !== 'undefined') {
    const stream = new Blob([jsonStr]).stream().pipeThrough(new CompressionStream('deflate-raw'));
    const compressed = new Uint8Array(await new Response(stream).arrayBuffer());
    return `#data=z.${bytesToBase64Url(compressed)}`;
  }
  return `#data=${encodeBase64Utf8(jsonStr)}`;
}

export async function decodeStateFromHash(hash) {
  if (!hash || (!hash.startsWith('#data=') && !hash.startsWith('#plan='))) {
    return null;
  }
  const payload = hash.slice(6);
  if (payload.startsWith('z.')) {
    if (typeof DecompressionStream === 'undefined') {
      throw new Error('DecompressionStream is not supported in this browser');
    }
    const bytes = base64UrlToBytes(payload.slice(2));
    const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
    const decompressed = await new Response(stream).arrayBuffer();
    return new TextDecoder().decode(decompressed);
  }
  return decodeBase64Utf8(payload);
}

// =========================================================================
// UMAMI ANALYTICS HELPER (Privacy-safe, non-blocking)
// =========================================================================
export function trackEvent(name, data) {
  try {
    if (typeof window === 'undefined' || !window.umami || typeof window.umami.track !== 'function') {
      return;
    }
    if (data && typeof data === 'object' && Object.keys(data).length > 0) {
      window.umami.track(name, data);
    } else {
      window.umami.track(name);
    }
  } catch (e) {
    // Ignore analytics failures (adblockers, offline, restricted contexts)
  }
}
