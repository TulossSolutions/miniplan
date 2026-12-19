import { COLOR_THEMES, CURATED_COLORS, DEFAULT_APPEARANCE, LOCALES, MAX_UNDO, SCHEMA_VERSION, STORAGE_KEY } from './constants.js';
import { addDays, decodeStateFromHash, deriveCustomThemeTokens, diffDays, parseDate, sanitizeColor, sanitizeDate, sanitizeId } from './utils.js';

let state = null;
const undoStack = [];

export function getState() {
  return state;
}

export function setState(nextState) {
  state = nextState;
}

export function cloneState(s) {
  return JSON.parse(JSON.stringify(s));
}

export function pushUndo() {
  undoStack.push(cloneState(state));
  if (undoStack.length > MAX_UNDO) undoStack.shift();
}

export function pushUndoSnapshot(snapshot) {
  undoStack.push(snapshot);
  if (undoStack.length > MAX_UNDO) undoStack.shift();
}

export function popUndo() {
  if (undoStack.length === 0) return null;
  state = undoStack.pop();
  return state;
}

export function canUndo() {
  return undoStack.length > 0;
}

export function createDemoState() {
  return {
    schemaVersion: SCHEMA_VERSION,
    locale: 'en',
    title: 'Product Launch Roadmap 2026–2027',
    scale: 'month',
    rangeStart: '2026-11-01',
    rangeEnd: '2027-11-30',
    showToday: true,
    showDependencies: false,
    showLegend: true,
    legendLabels: { ...LOCALES.en.legend },
    appearance: { ...DEFAULT_APPEARANCE },
    teams: [
      { id: 't_prod', name: 'Product & UX', color: '#2563eb' },
      { id: 't_eng', name: 'Engineering', color: '#ea580c' },
      { id: 't_sec', name: 'Security & QA', color: '#0db67f' },
      { id: 't_gtm', name: 'Go-to-Market', color: '#111827' }
    ],
    tasks: [
      // Global Milestones
      {
        id: 'ms_freeze', type: 'milestone', teamId: '', title: 'Design Freeze',
        start: '2027-02-15', end: '2027-02-15',
        icon: 'diamond', color: '#1c110a', verticalLine: true,
        predecessorId: 'task_prod_2', autoShift: true
      },
      {
        id: 'ms_beta', type: 'milestone', teamId: '', title: 'Public Beta',
        start: '2027-06-15', end: '2027-06-15',
        icon: 'star', color: '#f59b00', verticalLine: true,
        predecessorId: 'task_eng_2', autoShift: true
      },
      {
        id: 'ms_launch', type: 'milestone', teamId: '', title: 'Global Launch',
        start: '2027-10-15', end: '2027-10-15',
        icon: 'pin', color: '#ef4444', verticalLine: true,
        predecessorId: 'task_sec_3', autoShift: true
      },
      // Product & UX
      {
        id: 'task_prod_1', type: 'task', teamId: 't_prod', title: 'User Discovery',
        start: '2026-11-01', end: '2026-12-20',
        style: 'critical', row: 0, predecessorId: '', autoShift: true
      },
      {
        id: 'task_prod_2', type: 'task', teamId: 't_prod', title: 'UX Flows & Spec',
        start: '2026-12-22', end: '2027-02-14',
        style: 'normal', row: 0, predecessorId: 'task_prod_1', autoShift: true
      },
      {
        id: 'task_prod_3', type: 'task', teamId: 't_prod', title: 'Design System v2',
        start: '2026-11-15', end: '2027-03-20',
        style: 'normal', row: 1, predecessorId: '', autoShift: true
      },
      // Engineering
      {
        id: 'task_eng_1', type: 'task', teamId: 't_eng', title: 'Core Architecture',
        start: '2026-11-10', end: '2027-01-15',
        style: 'critical', row: 0, predecessorId: '', autoShift: true
      },
      {
        id: 'task_eng_2', type: 'task', teamId: 't_eng', title: 'Platform Build',
        start: '2027-01-18', end: '2027-06-10',
        style: 'normal', row: 0, predecessorId: 'task_eng_1', autoShift: true
      },
      {
        id: 'task_eng_3', type: 'task', teamId: 't_eng', title: 'API & Integrations',
        start: '2027-02-16', end: '2027-05-25',
        style: 'critical', row: 1, predecessorId: 'ms_freeze', autoShift: true
      },
      {
        id: 'task_eng_4', type: 'task', teamId: 't_eng', title: 'Scale & Polish',
        start: '2027-06-18', end: '2027-09-30',
        style: 'normal', row: 0, predecessorId: 'ms_beta', autoShift: true
      },
      // Security & QA
      {
        id: 'task_sec_1', type: 'task', teamId: 't_sec', title: 'Threat Model',
        start: '2026-12-01', end: '2027-01-31',
        style: 'normal', row: 0, predecessorId: '', autoShift: true
      },
      {
        id: 'task_sec_2', type: 'task', teamId: 't_sec', title: 'E2E Test Suite',
        start: '2027-03-01', end: '2027-06-10',
        style: 'normal', row: 0, predecessorId: 'task_sec_1', autoShift: true
      },
      {
        id: 'task_sec_3', type: 'task', teamId: 't_sec', title: 'Pen Test & SOC2',
        start: '2027-06-20', end: '2027-10-10',
        style: 'critical', row: 1, predecessorId: 'ms_beta', autoShift: true
      },
      // Go-to-Market
      {
        id: 'task_gtm_1', type: 'task', teamId: 't_gtm', title: 'Beta Cohort',
        start: '2027-06-16', end: '2027-08-31',
        style: 'normal', row: 0, predecessorId: 'ms_beta', autoShift: true
      },
      {
        id: 'task_gtm_2', type: 'task', teamId: 't_gtm', title: 'Launch Campaign',
        start: '2027-09-10', end: '2027-11-25',
        style: 'critical', row: 0, predecessorId: 'task_gtm_1', autoShift: true
      }
    ]
  };
}

export function createStarterState({ title, rangeStart, rangeEnd, teamNames, firstTaskTitle } = {}) {
  const start = sanitizeDate(rangeStart, '2026-11-01');
  let end = sanitizeDate(rangeEnd, addDays(start, 364));
  if (diffDays(start, end) < 14) {
    end = addDays(start, 90);
  }

  const parsedTeams = String(teamNames || '')
    .split(',')
    .map(s => s.trim())
    .filter(Boolean);
  const names = parsedTeams.length > 0 ? parsedTeams : ['Product', 'Engineering', 'Launch'];

  const teams = names.map((name, idx) => ({
    id: `t_start_${idx + 1}`,
    name,
    color: CURATED_COLORS[idx % CURATED_COLORS.length]
  }));

  const totalDays = Math.max(14, diffDays(start, end));
  const taskDays = Math.min(totalDays, Math.max(14, Math.round(totalDays * 0.18)));
  const taskEnd = addDays(start, taskDays - 1);
  const milestoneDate = addDays(start, Math.round(totalDays * 0.5));

  return {
    schemaVersion: SCHEMA_VERSION,
    locale: 'en',
    title: typeof title === 'string' && title.trim() ? title.trim() : 'My Project Roadmap',
    scale: totalDays <= 45 ? 'week' : 'month',
    rangeStart: start,
    rangeEnd: end,
    showToday: true,
    showDependencies: false,
    showLegend: true,
    legendLabels: { ...LOCALES.en.legend },
    appearance: { ...DEFAULT_APPEARANCE },
    teams,
    tasks: [
      {
        id: 'task_start_1',
        type: 'task',
        teamId: teams[0].id,
        title: typeof firstTaskTitle === 'string' && firstTaskTitle.trim() ? firstTaskTitle.trim() : 'Kickoff & Planning',
        start,
        end: taskEnd,
        style: 'critical',
        row: 0,
        predecessorId: '',
        autoShift: true
      },
      {
        id: 'ms_start_1',
        type: 'milestone',
        teamId: '',
        title: 'Key Milestone',
        start: milestoneDate,
        end: milestoneDate,
        icon: 'star',
        color: '#f59b00',
        verticalLine: true,
        predecessorId: 'task_start_1',
        autoShift: true
      }
    ]
  };
}

export function validateState(obj) {
  return Boolean(obj && typeof obj === 'object' && Array.isArray(obj.teams) && Array.isArray(obj.tasks));
}

export function normalizeState(obj) {
  const validScales = ['year', 'semester', 'month', 'week', 'day'];
  const validIcons = ['star', 'pin', 'dot', 'diamond'];
  const locale = obj.locale === 'fr' ? 'fr' : 'en';
  const loc = LOCALES[locale];
  const fallbackStart = '2026-11-01';
  const fallbackEnd = '2027-12-31';

  const rangeStart = sanitizeDate(obj.rangeStart, fallbackStart);
  let rangeEnd = sanitizeDate(obj.rangeEnd, fallbackEnd);
  if (rangeEnd < rangeStart) rangeEnd = rangeStart;

  const teamIdMap = new Map();
  const usedTeamIds = new Set();
  const teams = obj.teams
    .filter(tm => tm && typeof tm === 'object')
    .map((tm, idx) => {
      let id = sanitizeId(tm.id, `t_${idx}`);
      while (usedTeamIds.has(id)) {
        id = `${id}_${idx}`;
      }
      usedTeamIds.add(id);
      if (typeof tm.id === 'string') teamIdMap.set(tm.id, id);
      return {
        id,
        name: typeof tm.name === 'string' && tm.name.trim() ? tm.name.trim() : `Team ${idx + 1}`,
        color: sanitizeColor(tm.color, CURATED_COLORS[idx % CURATED_COLORS.length])
      };
    });

  if (teams.length === 0) {
    teams.push({ id: 't_default', name: 'Team 1', color: CURATED_COLORS[0] });
  }

  const taskIdMap = new Map();
  const usedTaskIds = new Set();
  const rawTasks = obj.tasks.filter(t => t && typeof t === 'object');
  const prelimTasks = rawTasks.map((t, idx) => {
    const type = t.type === 'milestone' ? 'milestone' : 'task';
    let id = sanitizeId(t.id, type === 'milestone' ? `ms_${idx}` : `task_${idx}`);
    while (usedTaskIds.has(id)) {
      id = `${id}_${idx}`;
    }
    usedTaskIds.add(id);
    if (typeof t.id === 'string') taskIdMap.set(t.id, id);

    const rawTeamId = typeof t.teamId === 'string' ? (teamIdMap.get(t.teamId) ?? t.teamId) : '';
    const teamId = usedTeamIds.has(rawTeamId) ? rawTeamId : (type === 'milestone' ? '' : teams[0].id);

    const start = sanitizeDate(t.start, rangeStart);
    let end = type === 'milestone' ? start : sanitizeDate(t.end, start);
    if (end < start) end = start;

    const normalized = {
      id,
      type,
      teamId,
      title: typeof t.title === 'string' ? t.title : '',
      start,
      end,
      style: t.style === 'critical' ? 'critical' : 'normal',
      icon: validIcons.includes(t.icon) ? t.icon : 'star',
      color: sanitizeColor(t.color, '#d97706'),
      verticalLine: Boolean(t.verticalLine),
      predecessorId: typeof t.predecessorId === 'string' ? t.predecessorId : '',
      autoShift: t.autoShift !== undefined ? Boolean(t.autoShift) : true
    };
    if (typeof t.seriesId === 'string' && t.seriesId) {
      normalized.seriesId = sanitizeId(t.seriesId, `series_${idx}`);
    }
    if (Number.isInteger(t.row) && t.row >= 0) {
      normalized.row = t.row;
    }
    return normalized;
  });

  const tasks = prelimTasks.map(t => {
    const mappedPred = t.predecessorId ? (taskIdMap.get(t.predecessorId) ?? '') : '';
    return {
      ...t,
      predecessorId: mappedPred && mappedPred !== t.id ? mappedPred : ''
    };
  });

  const validThemes = ['corporate-blue', 'modern-indigo', 'executive-slate', 'forest-sage', 'dark-slide', 'custom'];
  const validBarShapes = ['chevron', 'pill', 'rect'];
  const validLaneStyles = ['wire', 'tinted', 'alternating', 'card'];
  const validFinishes = ['shadow', 'flat'];
  const rawApp = obj.appearance && typeof obj.appearance === 'object' ? obj.appearance : {};
  const customTheme = rawApp.customTheme && typeof rawApp.customTheme === 'object'
    ? deriveCustomThemeTokens(rawApp.customTheme)
    : null;
  let themeId = validThemes.includes(rawApp.themeId) ? rawApp.themeId : DEFAULT_APPEARANCE.themeId;
  if (themeId === 'custom' && !customTheme) {
    themeId = DEFAULT_APPEARANCE.themeId;
  }

  return {
    schemaVersion: SCHEMA_VERSION,
    locale,
    title: typeof obj.title === 'string' ? obj.title : 'Untitled Roadmap',
    scale: validScales.includes(obj.scale) ? obj.scale : 'month',
    rangeStart,
    rangeEnd,
    showToday: obj.showToday !== undefined ? Boolean(obj.showToday) : true,
    showDependencies: Boolean(obj.showDependencies),
    showLegend: obj.showLegend !== undefined ? Boolean(obj.showLegend) : true,
    legendLabels: {
      hatched: typeof obj.legendLabels?.hatched === 'string' && obj.legendLabels.hatched.trim()
        ? obj.legendLabels.hatched.trim() : loc.legend.hatched,
      normal: typeof obj.legendLabels?.normal === 'string' && obj.legendLabels.normal.trim()
        ? obj.legendLabels.normal.trim() : loc.legend.normal,
      milestone: typeof obj.legendLabels?.milestone === 'string' && obj.legendLabels.milestone.trim()
        ? obj.legendLabels.milestone.trim() : loc.legend.milestone
    },
    appearance: {
      themeId,
      barShape: validBarShapes.includes(rawApp.barShape) ? rawApp.barShape : DEFAULT_APPEARANCE.barShape,
      laneStyle: validLaneStyles.includes(rawApp.laneStyle) ? rawApp.laneStyle : DEFAULT_APPEARANCE.laneStyle,
      finish: validFinishes.includes(rawApp.finish) ? rawApp.finish : DEFAULT_APPEARANCE.finish,
      customTheme
    },
    teams,
    tasks
  };
}

export function getActiveTheme(targetState = state) {
  const appearance = targetState?.appearance || DEFAULT_APPEARANCE;
  if (appearance.themeId === 'custom' && appearance.customTheme) {
    return appearance.customTheme;
  }
  return COLOR_THEMES[appearance.themeId] || COLOR_THEMES['corporate-blue'];
}

export function applyThemePaletteToTeams() {
  if (!state || !Array.isArray(state.teams)) return;
  const theme = getActiveTheme(state);
  const palette = Array.isArray(theme.teamPalette) && theme.teamPalette.length > 0
    ? theme.teamPalette
    : CURATED_COLORS;
  state.teams.forEach((team, idx) => {
    team.color = sanitizeColor(palette[idx % palette.length], team.color);
  });
}

export function saveState() {
  if (!state) return;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch (e) {
    console.warn('Could not save to localStorage:', e);
  }
}

export async function loadInitialState() {
  // 1. Check URL Hash (#data=... or legacy #plan=...)
  if (typeof window !== 'undefined' && window.location.hash && (window.location.hash.startsWith('#data=') || window.location.hash.startsWith('#plan='))) {
    try {
      const jsonStr = await decodeStateFromHash(window.location.hash);
      if (jsonStr) {
        const parsed = JSON.parse(jsonStr);
        if (validateState(parsed)) {
          state = normalizeState(parsed);
          return true;
        }
      }
    } catch (e) {
      console.warn('Invalid URL hash:', e);
    }
  }
  // 2. Check localStorage
  try {
    const saved = localStorage.getItem(STORAGE_KEY) || localStorage.getItem('miniplan_state_v1');
    if (saved) {
      const parsed = JSON.parse(saved);
      if (validateState(parsed)) {
        state = normalizeState(parsed);
        return false;
      }
    }
  } catch (e) {
    console.warn('Could not read localStorage:', e);
  }
  // 3. Fallback to Demo
  state = createDemoState();
  return false;
}

export function toggleLocale() {
  if (!state) return 'en';
  const prevLocale = state.locale === 'fr' ? 'fr' : 'en';
  const nextLocale = prevLocale === 'en' ? 'fr' : 'en';
  const prevDefaults = LOCALES[prevLocale].legend;
  const nextDefaults = LOCALES[nextLocale].legend;

  const labels = state.legendLabels || {};
  const matchesPrevDefaults =
    labels.hatched === prevDefaults.hatched &&
    labels.normal === prevDefaults.normal &&
    labels.milestone === prevDefaults.milestone;

  state.locale = nextLocale;
  if (matchesPrevDefaults) {
    state.legendLabels = { ...nextDefaults };
  }
  return nextLocale;
}

// =========================================================================
// DEPENDENCY AUTO-SHIFT & CYCLE DETECTION
// =========================================================================
export function wouldCreateCycle(taskId, candidatePredId) {
  if (!candidatePredId) return false;
  if (taskId === candidatePredId) return true;
  let curr = candidatePredId;
  const visited = new Set([taskId]);
  while (curr) {
    if (visited.has(curr)) return true;
    visited.add(curr);
    const predTask = state.tasks.find(t => t.id === curr);
    curr = predTask ? predTask.predecessorId : '';
  }
  return false;
}

export function cascadeDependencies(movedTaskId, deltaDays) {
  if (!deltaDays) return;
  const queue = [{ id: movedTaskId, delta: deltaDays }];
  const visited = new Set([movedTaskId]);
  while (queue.length > 0) {
    const { id: predId, delta: currentDelta } = queue.shift();
    const pred = state.tasks.find(t => t.id === predId);
    if (!pred) continue;
    const dependents = state.tasks.filter(t => t.predecessorId === predId && t.autoShift);
    for (const dep of dependents) {
      if (visited.has(dep.id)) continue;
      visited.add(dep.id);
      const isMs = dep.type === 'milestone';
      const dur = isMs ? 0 : Math.max(0, diffDays(dep.start, dep.end));
      const origStart = dep.start;
      let newStart = addDays(origStart, currentDelta);
      if (parseDate(newStart) <= parseDate(pred.end)) {
        newStart = addDays(pred.end, 1);
      }
      const actualDelta = diffDays(origStart, newStart);
      dep.start = newStart;
      dep.end = isMs ? newStart : addDays(newStart, dur);
      if (actualDelta !== 0) {
        queue.push({ id: dep.id, delta: actualDelta });
      }
    }
  }
}
