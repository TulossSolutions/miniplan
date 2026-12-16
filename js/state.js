import { CURATED_COLORS, LOCALES, MAX_UNDO, SCHEMA_VERSION, STORAGE_KEY } from './constants.js';
import { addDays, decodeStateFromHash, diffDays, parseDate, sanitizeColor, sanitizeDate, sanitizeId } from './utils.js';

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
    title: 'Project Roadmap 2026–2027',
    scale: 'month',
    rangeStart: '2026-11-01',
    rangeEnd: '2027-12-31',
    showToday: true,
    showDependencies: false,
    showLegend: true,
    legendLabels: { ...LOCALES.en.legend },
    teams: [
      { id: 't_moa', name: 'MOA', color: '#2563eb' },
      { id: 't_moe', name: 'MOE', color: '#ea580c' },
      { id: 't_ref', name: 'Réf. Métier', color: '#65a30d' },
      { id: 't_usr', name: 'Utilisateurs', color: '#111827' }
    ],
    tasks: [
      // Global Milestones
      {
        id: 'ms_copil', type: 'milestone', teamId: '', title: 'COPIL Validation',
        start: '2027-05-03', end: '2027-05-03',
        icon: 'star', color: '#d97706', verticalLine: true,
        predecessorId: 'task_moa_1b', autoShift: true
      },
      {
        id: 'ms_mep', type: 'milestone', teamId: '', title: 'Mise en prod (MEP)',
        start: '2027-12-01', end: '2027-12-01',
        icon: 'pin', color: '#dc2626', verticalLine: true,
        predecessorId: 'task_ref_1b', autoShift: true
      },
      // MOA
      {
        id: 'task_moa_1a', type: 'task', teamId: 't_moa', title: '',
        start: '2026-11-01', end: '2026-11-22',
        style: 'critical', predecessorId: '', autoShift: true
      },
      {
        id: 'task_moa_1b', type: 'task', teamId: 't_moa', title: 'Conception fonctionnelle',
        start: '2026-11-24', end: '2027-04-30',
        style: 'normal', predecessorId: 'task_moa_1a', autoShift: true
      },
      {
        id: 'task_moa_2a', type: 'task', teamId: 't_moa', title: '',
        start: '2026-11-01', end: '2027-01-31',
        style: 'critical', predecessorId: '', autoShift: true
      },
      {
        id: 'task_moa_2b', type: 'task', teamId: 't_moa', title: 'Recette',
        start: '2027-02-02', end: '2027-07-31',
        style: 'normal', predecessorId: 'task_moa_2a', autoShift: true
      },
      // MOE
      {
        id: 'task_moe_1a', type: 'task', teamId: 't_moe', title: '',
        start: '2026-11-01', end: '2026-12-18',
        style: 'critical', predecessorId: '', autoShift: true
      },
      {
        id: 'task_moe_1b', type: 'task', teamId: 't_moe', title: 'Conception technique',
        start: '2026-12-20', end: '2027-05-31',
        style: 'normal', predecessorId: 'task_moe_1a', autoShift: true
      },
      {
        id: 'task_moe_2a', type: 'task', teamId: 't_moe', title: '',
        start: '2026-11-01', end: '2026-12-30',
        style: 'critical', predecessorId: '', autoShift: true
      },
      {
        id: 'task_moe_2b', type: 'task', teamId: 't_moe', title: 'Réalisation',
        start: '2027-01-01', end: '2027-06-30',
        style: 'normal', predecessorId: 'task_moe_2a', autoShift: true
      },
      // Réf. Métier
      {
        id: 'task_ref_1a', type: 'task', teamId: 't_ref', title: '',
        start: '2027-02-01', end: '2027-05-05',
        style: 'critical', predecessorId: '', autoShift: true
      },
      {
        id: 'task_ref_1b', type: 'task', teamId: 't_ref', title: 'Déploiement',
        start: '2027-05-07', end: '2027-11-30',
        style: 'normal', predecessorId: 'task_ref_1a', autoShift: true
      },
      // Utilisateurs
      {
        id: 'task_usr_1', type: 'task', teamId: 't_usr', title: 'Go-Live',
        start: '2027-12-01', end: '2027-12-30',
        style: 'normal', predecessorId: 'ms_mep', autoShift: true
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
    teams,
    tasks
  };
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
