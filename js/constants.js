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
