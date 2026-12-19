export const STORAGE_KEY = 'miniplan_state_v2';
export const ONBOARDING_KEY = 'miniplan_onboarded_v1';
export const SCHEMA_VERSION = 2;
export const MAX_UNDO = 40;
export const DAY_MS = 86400000;

export const CURATED_COLORS = [
  '#2563eb', '#ea580c', '#65a30d', '#111827',
  '#8b5cf6', '#0ea5e9', '#ec4899', '#d97706',
  '#14b8a6', '#ef4444'
];

export const DEFAULT_APPEARANCE = {
  themeId: 'corporate-blue',
  barShape: 'chevron',
  laneStyle: 'wire',
  finish: 'shadow',
  customTheme: null
};

export const COLOR_THEMES = {
  'corporate-blue': {
    id: 'corporate-blue',
    name: 'Corporate Blue',
    canvasBg: '#ffffff',
    headerTier1Bg: '#3b6cc4',
    headerTier1Text: '#ffffff',
    headerTier2Bg: '#d9e2f3',
    headerTier2Text: '#1e293b',
    gridLine: '#cbd5e1',
    textPrimary: '#0f172a',
    textMuted: '#64748b',
    trackBg: '#f8fafc',
    trackBorder: '#e2e8f0',
    todayColor: '#ef4444',
    hatchStroke: '#ffffff',
    teamPalette: ['#2563eb', '#ea580c', '#65a30d', '#111827', '#8b5cf6', '#0ea5e9']
  },
  'modern-indigo': {
    id: 'modern-indigo',
    name: 'Modern Indigo',
    canvasBg: '#ffffff',
    headerTier1Bg: '#4f46e5',
    headerTier1Text: '#ffffff',
    headerTier2Bg: '#e0e7ff',
    headerTier2Text: '#312e81',
    gridLine: '#cbd5e1',
    textPrimary: '#0f172a',
    textMuted: '#64748b',
    trackBg: '#f8fafc',
    trackBorder: '#e2e8f0',
    todayColor: '#f43f5e',
    hatchStroke: '#ffffff',
    teamPalette: ['#4f46e5', '#06b6d4', '#10b981', '#f59e0b', '#ec4899', '#6366f1']
  },
  'executive-slate': {
    id: 'executive-slate',
    name: 'Executive Slate',
    canvasBg: '#ffffff',
    headerTier1Bg: '#1e293b',
    headerTier1Text: '#ffffff',
    headerTier2Bg: '#e2e8f0',
    headerTier2Text: '#1e293b',
    gridLine: '#cbd5e1',
    textPrimary: '#0f172a',
    textMuted: '#64748b',
    trackBg: '#f8fafc',
    trackBorder: '#e2e8f0',
    todayColor: '#dc2626',
    hatchStroke: '#ffffff',
    teamPalette: ['#334155', '#0f766e', '#b45309', '#475569', '#1d4ed8', '#64748b']
  },
  'forest-sage': {
    id: 'forest-sage',
    name: 'Forest & Sage',
    canvasBg: '#ffffff',
    headerTier1Bg: '#166534',
    headerTier1Text: '#ffffff',
    headerTier2Bg: '#dcfce7',
    headerTier2Text: '#14532d',
    gridLine: '#cbd5e1',
    textPrimary: '#0f172a',
    textMuted: '#64748b',
    trackBg: '#f8fafc',
    trackBorder: '#e2e8f0',
    todayColor: '#e11d48',
    hatchStroke: '#ffffff',
    teamPalette: ['#15803d', '#0d9488', '#ca8a04', '#1e3a5f', '#65a30d', '#b45309']
  },
  'dark-slide': {
    id: 'dark-slide',
    name: 'Dark Slide',
    canvasBg: '#0f172a',
    headerTier1Bg: '#1e293b',
    headerTier1Text: '#f8fafc',
    headerTier2Bg: '#334155',
    headerTier2Text: '#e2e8f0',
    gridLine: '#334155',
    textPrimary: '#f8fafc',
    textMuted: '#94a3b8',
    trackBg: '#1e293b',
    trackBorder: '#334155',
    todayColor: '#f87171',
    hatchStroke: '#0f172a',
    teamPalette: ['#3b82f6', '#fb923c', '#4ade80', '#a78bfa', '#22d3ee', '#f472b6']
  }
};

export const DESIGN_TEMPLATES = [
  {
    id: 'classic',
    name: 'PowerPoint Classic',
    desc: 'Chevrons, guide wires, soft shadows',
    barShape: 'chevron',
    laneStyle: 'wire',
    finish: 'shadow'
  },
  {
    id: 'saas',
    name: 'Modern SaaS',
    desc: 'Rounded pills, tinted lanes, crisp flat',
    barShape: 'pill',
    laneStyle: 'tinted',
    finish: 'flat'
  },
  {
    id: 'consulting',
    name: 'Executive Consulting',
    desc: 'Clean rectangles, alternating rows, flat',
    barShape: 'rect',
    laneStyle: 'alternating',
    finish: 'flat'
  },
  {
    id: 'cards',
    name: 'Structured Cards',
    desc: 'Chevrons inside framed lane cards',
    barShape: 'chevron',
    laneStyle: 'card',
    finish: 'shadow'
  }
];

export const SVG_FONT_FAMILY = "Inter, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif";

export const LAYOUT = {
  WIDTH: 1200,
  LEFT_COL: 175,
  RIGHT_PAD: 24,
  TOP_PAD: 16,
  TITLE_H: 36,
  HEADER_H: 74,
  SUBROW_H: 36,
  SUBROW_GAP: 8,
  LANE_PAD_Y: 16,
  MIN_LANE_H: 72,
  LEGEND_H: 48
};

export const LOCALES = {
  en: {
    months: ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'],
    s1: 'S1 (Jan–Jun)',
    s2: 'S2 (Jul–Dec)',
    milestones: 'MILESTONES',
    today: 'TODAY',
    legend: {
      hatched: 'Critical path',
      normal: 'Normal path',
      milestone: 'Milestone'
    }
  },
  fr: {
    months: ['Jan', 'Fév', 'Mar', 'Avr', 'Mai', 'Juin', 'Juil', 'Aoû', 'Sep', 'Oct', 'Nov', 'Déc'],
    s1: 'S1 (Jan–Juin)',
    s2: 'S2 (Juil–Déc)',
    milestones: 'JALONS',
    today: "AUJOURD'HUI",
    legend: {
      hatched: 'Chemin critique',
      normal: 'Chemin normal',
      milestone: 'Jalon'
    }
  }
};
