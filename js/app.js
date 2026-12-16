import { CURATED_COLORS, DAY_MS, LAYOUT, LOCALES, ONBOARDING_KEY } from './constants.js';
import { copyShareLink, exportJson, exportPng, exportSvg, handleImportedFile } from './io.js';
import { collectSnapTargets, currentGeometry, dateToX, renderTimeline, xToDateStr } from './renderer.js';
import {
  canUndo,
  cascadeDependencies,
  cloneState,
  createDemoState,
  createStarterState,
  getState,
  loadInitialState,
  popUndo,
  pushUndo,
  pushUndoSnapshot,
  saveState,
  setState,
  toggleLocale,
  wouldCreateCycle
} from './state.js';
import { addDays, addDuration, diffDays, escapeXml, formatDate, parseDate, sanitizeColor, stepByInterval, trackEvent } from './utils.js';

function updateUndoButton() {
  document.getElementById('btn-undo').disabled = !canUndo();
}

function syncToolbarUI() {
  const state = getState();
  const titleEl = document.getElementById('chart-title-input');
  if (document.activeElement !== titleEl) {
    titleEl.value = state.title || '';
  }
  document.getElementById('range-start').value = state.rangeStart;
  document.getElementById('range-end').value = state.rangeEnd;

  document.querySelectorAll('.scale-btn').forEach(btn => {
    const active = btn.dataset.scale === state.scale;
    btn.className = `scale-btn px-2.5 py-1 text-xs font-medium rounded-md transition ${
      active ? 'bg-white text-[#3b6cc4] shadow-sm font-semibold' : 'text-slate-600 hover:text-slate-900'
    }`;
  });

  const setToggle = (id, on) => {
    const el = document.getElementById(id);
    el.className = `px-2 py-1 rounded-md font-medium transition ${
      on ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-400 hover:text-slate-600'
    }`;
  };
  setToggle('toggle-today', state.showToday);
  setToggle('toggle-arrows', state.showDependencies);
  setToggle('toggle-legend', state.showLegend);

  const localeBtn = document.getElementById('toggle-locale');
  const activeLocale = state.locale === 'fr' ? 'FR' : 'EN';
  localeBtn.textContent = activeLocale;
  localeBtn.title = activeLocale === 'FR'
    ? 'Canvas language: French (click to switch to English)'
    : 'Canvas language: English (click to switch to French)';
}

function render(options = {}) {
  renderTimeline({ ...options, onSyncToolbar: syncToolbarUI });
  updateUndoButton();
}

// =========================================================================
// CONFIRM MODAL & TOAST HELPERS
// =========================================================================
let confirmCallback = null;
const confirmModal = document.getElementById('confirm-modal');

function openConfirm(title, message, onOk) {
  document.getElementById('confirm-title').textContent = title;
  document.getElementById('confirm-message').textContent = message;
  confirmCallback = onOk;
  confirmModal.classList.remove('hidden');
}

confirmModal.addEventListener('click', (e) => {
  if (e.target === confirmModal) {
    confirmModal.classList.add('hidden');
    confirmCallback = null;
  }
});
document.getElementById('confirm-cancel').addEventListener('click', () => {
  confirmModal.classList.add('hidden');
  confirmCallback = null;
});
document.getElementById('confirm-ok').addEventListener('click', () => {
  confirmModal.classList.add('hidden');
  if (confirmCallback) confirmCallback();
  confirmCallback = null;
});

let toastTimer = null;
function showToast(msg, isError = false) {
  const toast = document.getElementById('toast');
  const inner = document.getElementById('toast-inner');
  inner.className = `${isError ? 'bg-red-600' : 'bg-slate-900'} text-white text-xs font-medium px-4 py-2.5 rounded-xl shadow-lg flex items-center gap-2`;
  inner.textContent = msg;
  toast.classList.remove('translate-y-20', 'opacity-0');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    toast.classList.add('translate-y-20', 'opacity-0');
  }, 2800);
}

// =========================================================================
// DIRECT MANIPULATION ON SVG (DRAG, RESIZE, CLICK, DOUBLE-CLICK)
// =========================================================================
let dragCtx = null;
const SNAP_THRESHOLD_PX = 8;

function clientToSvgPoint(clientX, clientY) {
  const svg = document.getElementById('timeline-svg');
  const rect = svg.getBoundingClientRect();
  const svgH = Number(svg.getAttribute('height')) || rect.height || 1;
  return {
    x: ((clientX - rect.left) / rect.width) * LAYOUT.WIDTH,
    y: ((clientY - rect.top) / rect.height) * svgH
  };
}

function getAutoShiftDescendants(rootId) {
  const state = getState();
  const excluded = new Set([rootId]);
  const queue = [rootId];
  while (queue.length > 0) {
    const pid = queue.shift();
    for (const t of state.tasks) {
      if (t.predecessorId === pid && t.autoShift && !excluded.has(t.id)) {
        excluded.add(t.id);
        queue.push(t.id);
      }
    }
  }
  return excluded;
}

function findTargetLane(svgY, currentTeamId) {
  const lanes = currentGeometry.laneBounds;
  if (!lanes.length) return null;
  for (const lane of lanes) {
    if (svgY >= lane.y && svgY <= lane.y + lane.h) return lane;
  }
  // Hysteresis in gaps between lanes to prevent flicker
  if (currentTeamId) {
    const curr = lanes.find(l => l.teamId === currentTeamId);
    if (curr && svgY >= curr.y - 14 && svgY <= curr.y + curr.h + 14) {
      return curr;
    }
  }
  let nearest = lanes[0];
  let bestDist = Infinity;
  for (const lane of lanes) {
    const cy = lane.y + lane.h / 2;
    const d = Math.abs(svgY - cy);
    if (d < bestDist) {
      bestDist = d;
      nearest = lane;
    }
  }
  return nearest;
}

function findMagneticSnap(rawStart, rawEnd, origStart, origEnd, mode, isMs, excludeIds, bypassSnap) {
  if (bypassSnap) {
    return { start: rawStart, end: rawEnd, snapGuideX: null };
  }
  const targets = collectSnapTargets(excludeIds);
  if (targets.length === 0) {
    return { start: rawStart, end: rawEnd, snapGuideX: null };
  }

  let bestDist = SNAP_THRESHOLD_PX + 0.001;
  let bestKind = null;
  let bestTarget = null;

  if (mode === 'move') {
    const leftX = dateToX(rawStart);
    const rightX = isMs ? null : dateToX(addDays(rawEnd, 1));
    for (const target of targets) {
      const dLeft = Math.abs(leftX - target.x);
      if (dLeft < bestDist) {
        bestDist = dLeft;
        bestKind = 'left';
        bestTarget = target;
      }
      if (!isMs && rightX !== null) {
        const dRight = Math.abs(rightX - target.x);
        if (dRight < bestDist) {
          bestDist = dRight;
          bestKind = 'right';
          bestTarget = target;
        }
      }
    }
    if (!bestTarget) {
      return { start: rawStart, end: rawEnd, snapGuideX: null };
    }
    const dur = isMs ? 0 : Math.max(0, diffDays(origStart, origEnd));
    if (bestKind === 'left') {
      const s = bestTarget.dateStr;
      return { start: s, end: isMs ? s : addDays(s, dur), snapGuideX: bestTarget.x };
    }
    const e = addDays(bestTarget.dateStr, -1);
    return { start: addDays(e, -dur), end: e, snapGuideX: bestTarget.x };
  }

  if (mode === 'resize-left' && !isMs) {
    const leftX = dateToX(rawStart);
    for (const target of targets) {
      if (parseDate(target.dateStr) > parseDate(origEnd)) continue;
      const d = Math.abs(leftX - target.x);
      if (d < bestDist) {
        bestDist = d;
        bestTarget = target;
      }
    }
    if (bestTarget) {
      return { start: bestTarget.dateStr, end: origEnd, snapGuideX: bestTarget.x };
    }
  }

  if (mode === 'resize-right' && !isMs) {
    const rightX = dateToX(addDays(rawEnd, 1));
    for (const target of targets) {
      const candidateEnd = addDays(target.dateStr, -1);
      if (parseDate(candidateEnd) < parseDate(origStart)) continue;
      const d = Math.abs(rightX - target.x);
      if (d < bestDist) {
        bestDist = d;
        bestTarget = target;
      }
    }
    if (bestTarget) {
      return { start: origStart, end: addDays(bestTarget.dateStr, -1), snapGuideX: bestTarget.x };
    }
  }

  return { start: rawStart, end: rawEnd, snapGuideX: null };
}

const svgEl = document.getElementById('timeline-svg');

svgEl.addEventListener('pointerdown', (e) => {
  const state = getState();
  const resizeHandle = e.target.closest('.svg-resize-handle');
  const itemGroup = e.target.closest('.svg-task-group, .svg-milestone-group');
  if (!itemGroup) return;

  const taskId = itemGroup.dataset.taskId;
  const task = state.tasks.find(t => t.id === taskId);
  if (!task) return;

  e.preventDefault();
  svgEl.setPointerCapture(e.pointerId);

  const pt = clientToSvgPoint(e.clientX, e.clientY);
  const origRow = currentGeometry.taskRects[taskId]?.row ?? (Number.isInteger(task.row) ? task.row : 0);

  dragCtx = {
    mode: resizeHandle ? `resize-${resizeHandle.dataset.resize}` : 'move',
    taskId,
    startSvgX: pt.x,
    startSvgY: pt.y,
    origStart: task.start,
    origEnd: task.end,
    origTeamId: task.teamId || '',
    origRow,
    excludeIds: getAutoShiftDescendants(taskId),
    snapshotBefore: cloneState(state),
    moved: false,
    didSnap: false
  };
});

svgEl.addEventListener('pointermove', (e) => {
  if (!dragCtx) return;
  const pt = clientToSvgPoint(e.clientX, e.clientY);
  const dx = pt.x - dragCtx.startSvgX;
  const dy = pt.y - dragCtx.startSvgY;
  if (!dragCtx.moved && Math.hypot(dx, dy) < 4) return;
  dragCtx.moved = true;

  const totalDays = (currentGeometry.endMs - currentGeometry.startMs) / DAY_MS;
  const deltaDays = Math.round((dx / currentGeometry.chartW) * totalDays);

  // Restore clean snapshot before applying new delta to avoid drift
  const restored = cloneState(dragCtx.snapshotBefore);
  setState(restored);
  const task = restored.tasks.find(t => t.id === dragCtx.taskId);
  if (!task) return;

  const isMs = task.type === 'milestone';
  let rawStart = dragCtx.origStart;
  let rawEnd = dragCtx.origEnd;

  if (dragCtx.mode === 'move') {
    rawStart = addDays(dragCtx.origStart, deltaDays);
    rawEnd = isMs ? rawStart : addDays(dragCtx.origEnd, deltaDays);
  } else if (dragCtx.mode === 'resize-left' && !isMs) {
    rawStart = addDays(dragCtx.origStart, deltaDays);
    if (parseDate(rawStart) > parseDate(dragCtx.origEnd)) rawStart = dragCtx.origEnd;
  } else if (dragCtx.mode === 'resize-right' && !isMs) {
    rawEnd = addDays(dragCtx.origEnd, deltaDays);
    if (parseDate(rawEnd) < parseDate(dragCtx.origStart)) rawEnd = dragCtx.origStart;
  }

  const snapped = findMagneticSnap(
    rawStart,
    rawEnd,
    dragCtx.origStart,
    dragCtx.origEnd,
    dragCtx.mode,
    isMs,
    dragCtx.excludeIds,
    e.altKey
  );

  task.start = snapped.start;
  task.end = snapped.end;
  if (snapped.snapGuideX !== null) {
    dragCtx.didSnap = true;
  }

  if (dragCtx.mode === 'move') {
    const startDelta = diffDays(dragCtx.origStart, task.start);
    if (startDelta !== 0) cascadeDependencies(task.id, startDelta);

    if (isMs) {
      const msBounds = currentGeometry.msTrackBounds;
      if (pt.y >= msBounds.y && pt.y <= msBounds.y + msBounds.h) {
        task.teamId = '';
        delete task.row;
      } else {
        const hoveredLane = currentGeometry.laneBounds.find(l => pt.y >= l.y && pt.y <= l.y + l.h);
        if (hoveredLane) {
          task.teamId = hoveredLane.teamId;
          const targetRow = Math.max(
            0,
            Math.min(hoveredLane.rowCount, Math.floor((pt.y - hoveredLane.startY + LAYOUT.SUBROW_GAP / 2) / hoveredLane.rowStep))
          );
          task.row = targetRow;
        }
      }
    } else {
      const targetLane = findTargetLane(pt.y, dragCtx.origTeamId);
      if (targetLane) {
        if (targetLane.teamId !== dragCtx.origTeamId) {
          task.teamId = targetLane.teamId;
          delete task.seriesId;
        }
        const verticalMoved = Math.abs(dy) >= 6 || targetLane.teamId !== dragCtx.origTeamId;
        if (verticalMoved) {
          const targetRow = Math.max(
            0,
            Math.min(targetLane.rowCount, Math.floor((pt.y - targetLane.startY + LAYOUT.SUBROW_GAP / 2) / targetLane.rowStep))
          );
          task.row = targetRow;
        } else {
          task.row = dragCtx.origRow;
        }
      }
    }
  } else if (dragCtx.mode === 'resize-right' && !isMs) {
    const endDelta = diffDays(dragCtx.origEnd, task.end);
    if (endDelta !== 0) cascadeDependencies(task.id, endDelta);
    task.row = dragCtx.origRow;
  } else if (dragCtx.mode === 'resize-left' && !isMs) {
    task.row = dragCtx.origRow;
  }

  render({
    save: false,
    syncToolbar: false,
    snapGuideX: snapped.snapGuideX,
    dragHighlight: !isMs && dragCtx.mode === 'move' ? { taskId: task.id, teamId: task.teamId, row: task.row } : null
  });
});

function finishPointerDrag() {
  if (!dragCtx) return;
  const ctx = dragCtx;
  dragCtx = null;

  if (ctx.moved) {
    const state = getState();
    const task = state.tasks.find(t => t.id === ctx.taskId);
    if (task && task.type !== 'milestone') {
      const resolvedDuringDrag = currentGeometry.taskRects[ctx.taskId]?.row;
      if (Number.isInteger(resolvedDuringDrag) && resolvedDuringDrag >= 0) {
        task.row = resolvedDuringDrag;
      }
    }
    pushUndoSnapshot(ctx.snapshotBefore);
    render({ save: false, syncToolbar: false });
    if (task && task.type !== 'milestone') {
      const finalRow = currentGeometry.taskRects[ctx.taskId]?.row;
      if (Number.isInteger(finalRow) && finalRow >= 0) {
        task.row = finalRow;
      }
    }
    saveState();
    trackEvent('item_dragged', {
      mode: ctx.mode,
      type: task?.type || 'task',
      snapped: Boolean(ctx.didSnap),
      changedTeam: Boolean(task && task.teamId !== ctx.origTeamId)
    });
  } else {
    openTaskModal(ctx.taskId);
  }
}

svgEl.addEventListener('pointerup', finishPointerDrag);
svgEl.addEventListener('pointercancel', finishPointerDrag);

// Click legend on canvas to edit legend descriptions
svgEl.addEventListener('click', (e) => {
  if (e.target.closest('.legend-layer')) {
    openLegendModal();
  }
});

// Double-click empty swimlane or milestone track to add item
svgEl.addEventListener('dblclick', (e) => {
  const pt = clientToSvgPoint(e.clientX, e.clientY);
  const msTrack = e.target.closest('.ms-track-hit');
  if (msTrack) {
    const clickDate = xToDateStr(pt.x);
    openTaskModal(null, { type: 'milestone', teamId: '', start: clickDate, end: clickDate });
    return;
  }
  const laneBg = e.target.closest('.lane-bg');
  if (!laneBg) return;
  const teamId = laneBg.dataset.teamId;
  const clickDate = xToDateStr(pt.x);
  openTaskModal(null, { type: 'task', teamId, start: clickDate, end: addDays(clickDate, 30) });
});

// =========================================================================
// TASK & MILESTONE MODAL + GENERATE SERIES LOGIC
// =========================================================================
const taskModal = document.getElementById('task-modal');
const taskForm = document.getElementById('task-form');

function syncMilestoneSwatchHighlight() {
  const currentColor = (document.getElementById('milestone-color').value || '').toLowerCase();
  document.querySelectorAll('#milestone-palette-swatches [data-ms-swatch]').forEach(btn => {
    const active = btn.dataset.msSwatch.toLowerCase() === currentColor;
    btn.className = `w-5 h-5 rounded-full border transition ${
      active ? 'border-slate-900 ring-2 ring-slate-700 scale-110' : 'border-black/10 hover:scale-110'
    }`;
  });
}

function updateMilestoneColorState() {
  const state = getState();
  const teamId = document.getElementById('task-team').value;
  const colorInput = document.getElementById('milestone-color');
  const swatchesWrap = document.getElementById('milestone-palette-swatches');
  const hint = document.getElementById('milestone-color-hint');
  if (teamId) {
    const team = state.teams.find(t => t.id === teamId);
    if (team) colorInput.value = team.color;
    colorInput.disabled = true;
    colorInput.classList.add('opacity-50');
    swatchesWrap.classList.add('opacity-40', 'pointer-events-none');
    hint.textContent = 'Inherits assigned team color';
  } else {
    colorInput.disabled = false;
    colorInput.classList.remove('opacity-50');
    swatchesWrap.classList.remove('opacity-40', 'pointer-events-none');
    hint.textContent = 'Custom color for Global Track';
  }
  syncMilestoneSwatchHighlight();
}

const msSwatchesEl = document.getElementById('milestone-palette-swatches');
msSwatchesEl.innerHTML = CURATED_COLORS.map(c =>
  `<button type="button" data-ms-swatch="${c}" class="w-5 h-5 rounded-full border border-black/10 hover:scale-110 transition" style="background:${c}" title="${c}"></button>`
).join('');
msSwatchesEl.querySelectorAll('[data-ms-swatch]').forEach(btn => {
  btn.addEventListener('click', () => {
    if (document.getElementById('task-team').value) return;
    document.getElementById('milestone-color').value = btn.dataset.msSwatch;
    syncMilestoneSwatchHighlight();
  });
});
document.getElementById('milestone-color').addEventListener('input', syncMilestoneSwatchHighlight);

function setModalItemType(type, isEdit) {
  const state = getState();
  document.getElementById('item-type').value = type;
  const isMs = type === 'milestone';

  const btnT = document.getElementById('type-btn-task');
  const btnM = document.getElementById('type-btn-milestone');
  btnT.className = `px-2.5 py-1 rounded-md font-semibold transition ${!isMs ? 'bg-white text-blue-600 shadow-sm' : 'text-slate-500 hover:text-slate-700'}`;
  btnM.className = `px-2.5 py-1 rounded-md font-semibold transition ${isMs ? 'bg-white text-amber-600 shadow-sm' : 'text-slate-500 hover:text-slate-700'}`;

  document.getElementById('task-modal-title').textContent = isEdit
    ? (isMs ? 'Edit Milestone' : 'Edit Task')
    : (isMs ? 'Add Milestone' : 'Add Task');

  document.getElementById('field-task-style').classList.toggle('hidden', isMs);
  document.getElementById('field-milestone-color').classList.toggle('hidden', !isMs);
  document.getElementById('field-milestone-options').classList.toggle('hidden', !isMs);
  document.getElementById('quick-span-group').classList.toggle('hidden', isMs);
  document.getElementById('field-task-end').classList.toggle('hidden', isMs);
  document.getElementById('label-task-start').textContent = isMs ? 'Milestone Date' : 'Start Date';
  document.getElementById('dates-box-label').textContent = isMs ? 'Date (Single Day)' : 'Dates';
  document.getElementById('task-end').required = !isMs;

  document.getElementById('repeat-section').classList.toggle('hidden', isMs || isEdit);
  if (isMs || isEdit) {
    document.getElementById('repeat-enabled').checked = false;
    document.getElementById('repeat-body').classList.add('hidden');
    document.getElementById('field-dates-box').classList.remove('hidden');
  }

  const teamSelect = document.getElementById('task-team');
  const prevVal = teamSelect.value;
  const opts = [];
  if (isMs) {
    opts.push('<option value="">— None (Global Track) —</option>');
  }
  state.teams.forEach(t => {
    opts.push(`<option value="${escapeXml(t.id)}">${escapeXml(t.name)}</option>`);
  });
  teamSelect.innerHTML = opts.join('');
  if (isMs && !prevVal) {
    teamSelect.value = '';
  } else if (state.teams.some(t => t.id === prevVal)) {
    teamSelect.value = prevVal;
  } else {
    teamSelect.value = isMs ? '' : (state.teams[0]?.id || '');
  }
  updateMilestoneColorState();
}

document.getElementById('type-btn-task').addEventListener('click', () => {
  const isEdit = Boolean(document.getElementById('task-id').value);
  setModalItemType('task', isEdit);
});
document.getElementById('type-btn-milestone').addEventListener('click', () => {
  const isEdit = Boolean(document.getElementById('task-id').value);
  setModalItemType('milestone', isEdit);
});
document.getElementById('task-team').addEventListener('change', updateMilestoneColorState);

function computeSeriesOccurrences() {
  const state = getState();
  const mode = document.querySelector('input[name="repeat-mode"]:checked').value;
  const durVal = Math.max(1, Number(document.getElementById('rep-dur-val').value) || 1);
  const durUnit = document.getElementById('rep-dur-unit').value;
  const results = [];
  let overlapWarning = false;

  if (mode === 'interval') {
    const startBase = document.getElementById('rep-int-start').value || state.rangeStart;
    const intVal = Math.max(1, Number(document.getElementById('rep-int-val').value) || 1);
    const intUnit = document.getElementById('rep-int-unit').value;
    const stopType = document.getElementById('rep-stop-type').value;
    const maxCount = Math.min(50, Math.max(1, Number(document.getElementById('rep-count').value) || 4));
    const untilDate = document.getElementById('rep-until').value || state.rangeEnd;

    let curStart = startBase;
    for (let i = 0; i < 50; i++) {
      if (stopType === 'count' && i >= maxCount) break;
      if (stopType === 'until' && parseDate(curStart) > parseDate(untilDate)) break;
      const curEnd = addDuration(curStart, durVal, durUnit);
      results.push({ start: curStart, end: curEnd });
      curStart = stepByInterval(curStart, intVal, intUnit);
    }
  } else {
    const gStart = document.getElementById('rep-dist-start').value || state.rangeStart;
    const gEnd = document.getElementById('rep-dist-end').value || state.rangeEnd;
    const count = Math.min(50, Math.max(2, Number(document.getElementById('rep-dist-count').value) || 4));
    const sampleEnd = addDuration(gStart, durVal, durUnit);
    const durDays = Math.max(1, diffDays(gStart, sampleEnd) + 1);
    const windowDays = Math.max(1, diffDays(gStart, gEnd) + 1);

    if (count * durDays > windowDays) {
      overlapWarning = true;
    }
    const availSpan = Math.max(0, windowDays - durDays);
    const step = count > 1 ? availSpan / (count - 1) : 0;

    for (let i = 0; i < count; i++) {
      const offset = Math.round(i * step);
      const s = addDays(gStart, offset);
      const e = addDays(s, durDays - 1);
      results.push({ start: s, end: e });
    }
  }
  return { occurrences: results, overlapWarning };
}

function updateRepeatUI() {
  const enabled = document.getElementById('repeat-enabled').checked;
  const isMs = document.getElementById('item-type').value === 'milestone';
  document.getElementById('repeat-body').classList.toggle('hidden', !enabled);
  const mode = document.querySelector('input[name="repeat-mode"]:checked').value;

  document.getElementById('rep-interval-start-row').classList.toggle('hidden', mode !== 'interval');
  document.getElementById('rep-stop-type-field').classList.toggle('hidden', mode !== 'interval');
  document.getElementById('rep-stop-row').classList.toggle('hidden', mode !== 'interval');
  document.getElementById('rep-dist-count-field').classList.toggle('hidden', mode !== 'distribute');
  document.getElementById('rep-dist-window').classList.toggle('hidden', mode !== 'distribute');

  document.getElementById('field-dates-box').classList.toggle('hidden', enabled);
  document.getElementById('task-start').required = !enabled;
  document.getElementById('task-end').required = !enabled && !isMs;

  const stopType = document.getElementById('rep-stop-type').value;
  document.getElementById('rep-stop-count-wrap').classList.toggle('hidden', stopType !== 'count');
  document.getElementById('rep-stop-until-wrap').classList.toggle('hidden', stopType !== 'until');

  if (!enabled) return;
  const { occurrences, overlapWarning } = computeSeriesOccurrences();
  const previewEl = document.getElementById('rep-preview');
  if (occurrences.length === 0) {
    previewEl.className = 'rounded-lg bg-amber-50 border border-amber-200 px-3 py-2 text-[11px] text-amber-800 font-medium';
    previewEl.textContent = 'No tasks will be generated with the current date range.';
  } else {
    const first = occurrences[0].start;
    const last = occurrences[occurrences.length - 1].end;
    previewEl.className = overlapWarning
      ? 'rounded-lg bg-amber-50 border border-amber-200 px-3 py-2 text-[11px] text-amber-800 font-medium'
      : 'rounded-lg bg-blue-50 border border-blue-200/80 px-3 py-2 text-[11px] text-blue-800 font-medium';
    previewEl.textContent = `Will create ${occurrences.length} independent tasks (${first} → ${last})` +
      (overlapWarning ? ' — Warning: total duration exceeds window, bars will overlap.' : '');
  }
}

['repeat-enabled', 'rep-int-start', 'rep-dur-val', 'rep-dur-unit', 'rep-int-val', 'rep-int-unit',
 'rep-stop-type', 'rep-count', 'rep-until', 'rep-dist-count', 'rep-dist-start', 'rep-dist-end']
  .forEach(id => {
    document.getElementById(id).addEventListener('input', updateRepeatUI);
    document.getElementById(id).addEventListener('change', updateRepeatUI);
  });
document.querySelectorAll('input[name="repeat-mode"]').forEach(r => r.addEventListener('change', updateRepeatUI));

function openTaskModal(taskId = null, defaults = {}) {
  const state = getState();
  const isEdit = Boolean(taskId);
  const task = isEdit ? state.tasks.find(t => t.id === taskId) : null;
  const itemType = isEdit ? (task.type || 'task') : (defaults.type || 'task');

  document.getElementById('task-id').value = isEdit ? task.id : '';
  document.getElementById('task-title').value = isEdit ? task.title : '';

  setModalItemType(itemType, isEdit);

  const teamSelect = document.getElementById('task-team');
  teamSelect.value = isEdit ? (task.teamId || '') : (defaults.teamId !== undefined ? defaults.teamId : (itemType === 'milestone' ? '' : (state.teams[0]?.id || '')));
  updateMilestoneColorState();

  const styleVal = isEdit ? (task.style || 'normal') : 'normal';
  document.querySelectorAll('input[name="task-style"]').forEach(r => {
    r.checked = r.value === styleVal;
  });

  const iconVal = isEdit ? (task.icon || 'star') : 'star';
  document.querySelectorAll('input[name="milestone-icon"]').forEach(r => {
    r.checked = r.value === iconVal;
  });
  document.getElementById('milestone-color').value = isEdit ? (task.color || '#d97706') : '#d97706';
  syncMilestoneSwatchHighlight();
  document.getElementById('milestone-vline').checked = isEdit ? Boolean(task.verticalLine) : true;

  const startVal = isEdit ? task.start : (defaults.start || state.rangeStart);
  const endVal = isEdit ? task.end : (defaults.end || (itemType === 'milestone' ? startVal : addDays(startVal, 30)));
  document.getElementById('task-start').value = startVal;
  document.getElementById('task-end').value = endVal;

  document.getElementById('rep-int-start').value = startVal;
  document.getElementById('rep-until').value = state.rangeEnd;
  document.getElementById('rep-dist-start').value = state.rangeStart;
  document.getElementById('rep-dist-end').value = state.rangeEnd;
  document.getElementById('repeat-enabled').checked = false;
  updateRepeatUI();

  const predSelect = document.getElementById('task-predecessor');
  const options = ['<option value="">— None —</option>'];
  for (const t of state.tasks) {
    if (isEdit && (t.id === task.id || wouldCreateCycle(task.id, t.id))) continue;
    const prefix = t.type === 'milestone' ? '★ ' : '';
    const teamName = state.teams.find(tm => tm.id === t.teamId)?.name || 'Global';
    const label = t.title || `(${t.style === 'critical' ? 'Hatched bar' : 'Unlabeled'} ${t.start})`;
    options.push(`<option value="${escapeXml(t.id)}">${prefix}[${escapeXml(teamName)}] ${escapeXml(label)}</option>`);
  }
  predSelect.innerHTML = options.join('');
  predSelect.value = isEdit ? (task.predecessorId || '') : '';
  document.getElementById('task-lockdates').checked = isEdit ? !task.autoShift : false;

  const delBtn = document.getElementById('btn-delete-task');
  delBtn.classList.toggle('hidden', !isEdit);

  taskModal.classList.remove('hidden');
  document.getElementById('task-title').focus();
}

function closeTaskModal() {
  taskModal.classList.add('hidden');
}

document.getElementById('btn-close-task-modal').addEventListener('click', closeTaskModal);
document.getElementById('btn-cancel-task').addEventListener('click', closeTaskModal);
taskModal.addEventListener('click', (e) => {
  if (e.target === taskModal) closeTaskModal();
});

document.querySelectorAll('.quick-span-btn').forEach(btn => {
  btn.addEventListener('click', () => {
    const state = getState();
    const startVal = document.getElementById('task-start').value || state.rangeStart;
    const span = btn.dataset.span;
    const daysMap = { week: 6, month: 30, quarter: 90, semester: 180, year: 364 };
    document.getElementById('task-end').value = addDays(startVal, daysMap[span] || 30);
  });
});

taskForm.addEventListener('submit', (e) => {
  e.preventDefault();
  const state = getState();
  const id = document.getElementById('task-id').value;
  const itemType = document.getElementById('item-type').value;
  const title = document.getElementById('task-title').value.trim();
  const teamId = document.getElementById('task-team').value;
  const style = document.querySelector('input[name="task-style"]:checked').value;
  const icon = document.querySelector('input[name="milestone-icon"]:checked').value;
  const color = document.getElementById('milestone-color').value;
  const verticalLine = document.getElementById('milestone-vline').checked;
  let start = document.getElementById('task-start').value;
  let end = itemType === 'milestone' ? start : document.getElementById('task-end').value;
  const predecessorId = document.getElementById('task-predecessor').value;
  const autoShift = !document.getElementById('task-lockdates').checked;
  const repeatEnabled = !id && itemType === 'task' && document.getElementById('repeat-enabled').checked;

  if (parseDate(end) < parseDate(start)) {
    end = start;
  }

  if (repeatEnabled) {
    const { occurrences } = computeSeriesOccurrences();
    if (occurrences.length === 0) {
      showToast('No occurrences generated', true);
      return;
    }
    pushUndo();
    const autoNum = document.getElementById('rep-autonumber').checked;
    const chain = document.getElementById('rep-chain').checked;
    const mode = document.querySelector('input[name="repeat-mode"]:checked').value;
    const seriesId = 'series_' + Date.now() + '_' + Math.random().toString(36).slice(2, 5);
    let prevId = predecessorId;

    occurrences.forEach((occ, idx) => {
      const occId = 'task_' + Date.now() + '_' + idx + '_' + Math.random().toString(36).slice(2, 5);
      const occTitle = title ? (autoNum ? `${title} #${idx + 1}` : title) : (autoNum ? `#${idx + 1}` : '');
      state.tasks.push({
        id: occId,
        seriesId,
        type: 'task',
        teamId,
        title: occTitle,
        start: occ.start,
        end: occ.end,
        style,
        predecessorId: idx === 0 ? predecessorId : (chain ? prevId : ''),
        autoShift
      });
      prevId = occId;
    });
    trackEvent('series_created', { mode, count: occurrences.length, chained: chain });
    showToast(`Created ${occurrences.length} independent tasks`);
  } else if (id) {
    pushUndo();
    const task = state.tasks.find(t => t.id === id);
    if (task) {
      const oldEnd = task.end;
      task.type = itemType;
      task.title = title;
      task.teamId = teamId;
      task.style = style;
      task.icon = icon;
      task.color = color;
      task.verticalLine = verticalLine;
      task.start = start;
      task.end = end;
      task.predecessorId = predecessorId;
      task.autoShift = autoShift;
      const delta = diffDays(oldEnd, end);
      if (delta !== 0) cascadeDependencies(task.id, delta);
    }
    showToast(itemType === 'milestone' ? 'Milestone updated' : 'Task updated');
  } else {
    pushUndo();
    const newTask = {
      id: (itemType === 'milestone' ? 'ms_' : 'task_') + Date.now() + '_' + Math.random().toString(36).slice(2, 6),
      type: itemType,
      teamId, title, start, end,
      style, icon, color, verticalLine,
      predecessorId, autoShift
    };
    state.tasks.push(newTask);
    if (itemType === 'milestone') {
      trackEvent('milestone_created', { icon, scope: teamId ? 'team' : 'global' });
    } else {
      trackEvent('task_created', { style });
    }
    showToast(itemType === 'milestone' ? 'Milestone added' : 'Task added');
  }

  closeTaskModal();
  render();
});

document.getElementById('btn-delete-task').addEventListener('click', () => {
  const state = getState();
  const id = document.getElementById('task-id').value;
  if (!id) return;
  const deletedType = state.tasks.find(t => t.id === id)?.type || 'task';
  pushUndo();
  state.tasks = state.tasks.filter(t => t.id !== id);
  state.tasks.forEach(t => {
    if (t.predecessorId === id) t.predecessorId = '';
  });
  closeTaskModal();
  render();
  trackEvent('item_deleted', { type: deletedType });
  showToast('Task deleted');
});

// =========================================================================
// TEAMS DRAWER LOGIC
// =========================================================================
const teamsDrawer = document.getElementById('teams-drawer');

function renderTeamsList() {
  const state = getState();
  const list = document.getElementById('teams-list');
  list.innerHTML = state.teams.map((team, idx) => {
    const safeId = escapeXml(team.id);
    const safeColor = escapeXml(sanitizeColor(team.color, '#3b6cc4'));
    return `
      <div class="flex items-center gap-2 p-2.5 rounded-xl border border-slate-200 bg-white shadow-sm">
        <input type="color" value="${safeColor}" data-team-color="${safeId}" class="w-8 h-8 rounded-lg border border-slate-200 cursor-pointer p-0.5 shrink-0" title="Change color" />
        <input type="text" value="${escapeXml(team.name)}" data-team-name="${safeId}" class="flex-1 text-xs font-semibold text-slate-800 bg-transparent hover:bg-slate-50 focus:bg-white focus:ring-2 focus:ring-blue-500/20 focus:outline-none rounded-md px-2 py-1.5" />
        <div class="flex items-center gap-0.5">
          <button type="button" data-move-up="${idx}" ${idx === 0 ? 'disabled' : ''} class="p-1 text-slate-400 hover:text-slate-700 disabled:opacity-30 rounded" title="Move up">▲</button>
          <button type="button" data-move-down="${idx}" ${idx === state.teams.length - 1 ? 'disabled' : ''} class="p-1 text-slate-400 hover:text-slate-700 disabled:opacity-30 rounded" title="Move down">▼</button>
          <button type="button" data-delete-team="${safeId}" class="p-1 text-slate-400 hover:text-red-600 rounded ml-1" title="Delete team">✕</button>
        </div>
      </div>
    `;
  }).join('');

  list.querySelectorAll('[data-team-color]').forEach(inp => {
    let pendingUndoSnapshot = null;
    const captureSnapshot = () => {
      if (!pendingUndoSnapshot) pendingUndoSnapshot = cloneState(getState());
    };
    inp.addEventListener('pointerdown', captureSnapshot);
    inp.addEventListener('focus', captureSnapshot);
    inp.addEventListener('input', (e) => {
      const state = getState();
      const t = state.teams.find(tm => tm.id === e.target.dataset.teamColor);
      if (!t) return;
      if (pendingUndoSnapshot) {
        pushUndoSnapshot(pendingUndoSnapshot);
        updateUndoButton();
        pendingUndoSnapshot = null;
      }
      t.color = sanitizeColor(e.target.value, t.color);
      render({ save: false, syncToolbar: false });
    });
    inp.addEventListener('change', () => {
      pendingUndoSnapshot = null;
      saveState();
    });
  });

  list.querySelectorAll('[data-team-name]').forEach(inp => {
    inp.addEventListener('change', (e) => {
      const state = getState();
      const t = state.teams.find(tm => tm.id === e.target.dataset.teamName);
      const nextName = e.target.value.trim();
      if (t && nextName && nextName !== t.name) {
        pushUndo();
        t.name = nextName;
        render();
      }
    });
  });

  list.querySelectorAll('[data-move-up]').forEach(btn => {
    btn.addEventListener('click', () => {
      const state = getState();
      const i = Number(btn.dataset.moveUp);
      if (i <= 0) return;
      pushUndo();
      [state.teams[i - 1], state.teams[i]] = [state.teams[i], state.teams[i - 1]];
      renderTeamsList();
      render();
    });
  });

  list.querySelectorAll('[data-move-down]').forEach(btn => {
    btn.addEventListener('click', () => {
      const state = getState();
      const i = Number(btn.dataset.moveDown);
      if (i >= state.teams.length - 1) return;
      pushUndo();
      [state.teams[i + 1], state.teams[i]] = [state.teams[i], state.teams[i + 1]];
      renderTeamsList();
      render();
    });
  });

  list.querySelectorAll('[data-delete-team]').forEach(btn => {
    btn.addEventListener('click', () => {
      const state = getState();
      if (state.teams.length <= 1) {
        showToast('At least one team is required', true);
        return;
      }
      const tid = btn.dataset.deleteTeam;
      const count = state.tasks.filter(t => t.teamId === tid).length;
      openConfirm(
        'Delete Team?',
        count > 0 ? `This will also delete ${count} task(s) assigned to this team.` : 'Remove this team from the roadmap?',
        () => {
          pushUndo();
          const current = getState();
          const deletedTaskIds = new Set(current.tasks.filter(t => t.teamId === tid).map(t => t.id));
          current.teams = current.teams.filter(t => t.id !== tid);
          current.tasks = current.tasks
            .filter(t => t.teamId !== tid)
            .map(t => (deletedTaskIds.has(t.predecessorId) ? { ...t, predecessorId: '' } : t));
          renderTeamsList();
          render();
          trackEvent('team_deleted');
          showToast('Team deleted');
        }
      );
    });
  });
}

const swatchesEl = document.getElementById('palette-swatches');
swatchesEl.innerHTML = CURATED_COLORS.map(c =>
  `<button type="button" data-swatch="${c}" class="w-5 h-5 rounded-full border border-black/10 hover:scale-110 transition" style="background:${c}"></button>`
).join('');
swatchesEl.querySelectorAll('[data-swatch]').forEach(btn => {
  btn.addEventListener('click', () => {
    document.getElementById('new-team-color').value = btn.dataset.swatch;
  });
});

document.getElementById('btn-manage-teams').addEventListener('click', () => {
  renderTeamsList();
  teamsDrawer.classList.remove('hidden');
});
document.getElementById('btn-close-teams').addEventListener('click', () => {
  teamsDrawer.classList.add('hidden');
});
teamsDrawer.addEventListener('click', (e) => {
  if (e.target === teamsDrawer) teamsDrawer.classList.add('hidden');
});

document.getElementById('add-team-form').addEventListener('submit', (e) => {
  e.preventDefault();
  const state = getState();
  const nameInp = document.getElementById('new-team-name');
  const colorInp = document.getElementById('new-team-color');
  const name = nameInp.value.trim();
  if (!name) return;
  pushUndo();
  state.teams.push({
    id: 't_' + Date.now(),
    name,
    color: colorInp.value
  });
  nameInp.value = '';
  colorInp.value = CURATED_COLORS[state.teams.length % CURATED_COLORS.length];
  renderTeamsList();
  render();
  trackEvent('team_added');
  showToast(`Added team "${name}"`);
});

// =========================================================================
// TOOLBAR EVENT LISTENERS
// =========================================================================
const chartTitleInput = document.getElementById('chart-title-input');
let titleSnapshotBeforeEdit = null;
chartTitleInput.addEventListener('focus', () => {
  titleSnapshotBeforeEdit = cloneState(getState());
});
chartTitleInput.addEventListener('input', (e) => {
  getState().title = e.target.value;
  render({ save: false, syncToolbar: false });
});
chartTitleInput.addEventListener('change', (e) => {
  const state = getState();
  const nextTitle = e.target.value.trim() || 'Untitled Roadmap';
  if (titleSnapshotBeforeEdit && titleSnapshotBeforeEdit.title !== nextTitle) {
    pushUndoSnapshot(titleSnapshotBeforeEdit);
  }
  titleSnapshotBeforeEdit = null;
  state.title = nextTitle;
  render();
});

document.querySelectorAll('.scale-btn').forEach(btn => {
  btn.addEventListener('click', () => {
    getState().scale = btn.dataset.scale;
    render();
    trackEvent('scale_changed', { scale: btn.dataset.scale });
  });
});

document.getElementById('range-start').addEventListener('change', (e) => {
  if (!e.target.value) return;
  const state = getState();
  pushUndo();
  state.rangeStart = e.target.value;
  if (parseDate(state.rangeEnd) <= parseDate(state.rangeStart)) {
    state.rangeEnd = addDays(state.rangeStart, 30);
  }
  render();
});

document.getElementById('range-end').addEventListener('change', (e) => {
  if (!e.target.value) return;
  const state = getState();
  pushUndo();
  state.rangeEnd = e.target.value;
  if (parseDate(state.rangeEnd) <= parseDate(state.rangeStart)) {
    state.rangeStart = addDays(state.rangeEnd, -30);
  }
  render();
});

document.getElementById('btn-fit-range').addEventListener('click', () => {
  const state = getState();
  if (state.tasks.length === 0) return;
  pushUndo();
  let minS = state.tasks[0].start;
  let maxE = state.tasks[0].end;
  for (const t of state.tasks) {
    if (t.start < minS) minS = t.start;
    if (t.end > maxE) maxE = t.end;
  }
  const sDt = parseDate(minS);
  const eDt = parseDate(maxE);
  state.rangeStart = formatDate(new Date(Date.UTC(sDt.getUTCFullYear(), sDt.getUTCMonth(), 1)));
  state.rangeEnd = formatDate(new Date(Date.UTC(eDt.getUTCFullYear(), eDt.getUTCMonth() + 1, 0)));
  render();
  trackEvent('range_fitted');
  showToast('Fitted timeline range to tasks');
});

document.getElementById('toggle-today').addEventListener('click', () => {
  const state = getState();
  state.showToday = !state.showToday;
  render();
  trackEvent('toggle_display', { control: 'today', enabled: state.showToday });
});
document.getElementById('toggle-arrows').addEventListener('click', () => {
  const state = getState();
  state.showDependencies = !state.showDependencies;
  render();
  trackEvent('toggle_display', { control: 'arrows', enabled: state.showDependencies });
});
document.getElementById('toggle-legend').addEventListener('click', () => {
  const state = getState();
  state.showLegend = !state.showLegend;
  render();
  trackEvent('toggle_display', { control: 'legend', enabled: state.showLegend });
});
document.getElementById('toggle-locale').addEventListener('click', () => {
  pushUndo();
  const next = toggleLocale();
  render();
  trackEvent('locale_toggled', { locale: next });
  showToast(next === 'fr' ? 'Canvas language: Français' : 'Canvas language: English');
});

// =========================================================================
// LEGEND EDITOR MODAL LOGIC
// =========================================================================
const legendModal = document.getElementById('legend-modal');

function openLegendModal() {
  const state = getState();
  const loc = LOCALES[state.locale === 'fr' ? 'fr' : 'en'];
  const labels = state.legendLabels || loc.legend;
  document.getElementById('legend-hatched-input').value = labels.hatched;
  document.getElementById('legend-normal-input').value = labels.normal;
  document.getElementById('legend-milestone-input').value = labels.milestone;
  legendModal.classList.remove('hidden');
  document.getElementById('legend-hatched-input').focus();
}

function closeLegendModal() {
  legendModal.classList.add('hidden');
}

document.getElementById('btn-edit-legend').addEventListener('click', openLegendModal);
document.getElementById('btn-close-legend-modal').addEventListener('click', closeLegendModal);
document.getElementById('btn-cancel-legend').addEventListener('click', closeLegendModal);
legendModal.addEventListener('click', (e) => {
  if (e.target === legendModal) closeLegendModal();
});
document.getElementById('legend-form').addEventListener('submit', (e) => {
  e.preventDefault();
  const state = getState();
  pushUndo();
  state.legendLabels = {
    hatched: document.getElementById('legend-hatched-input').value.trim() || 'Hatched',
    normal: document.getElementById('legend-normal-input').value.trim() || 'Normal',
    milestone: document.getElementById('legend-milestone-input').value.trim() || 'Milestone'
  };
  state.showLegend = true;
  closeLegendModal();
  render();
  showToast('Legend descriptions updated');
});

document.getElementById('btn-add-task').addEventListener('click', () => openTaskModal(null, { type: 'task' }));
document.getElementById('btn-add-milestone').addEventListener('click', () => openTaskModal(null, { type: 'milestone', teamId: '' }));

function performUndo() {
  if (!popUndo()) return;
  render();
  showToast('Undone');
}

document.getElementById('btn-undo').addEventListener('click', performUndo);

const ioDropdown = document.getElementById('io-dropdown');
document.getElementById('btn-io-menu').addEventListener('click', (e) => {
  e.stopPropagation();
  ioDropdown.classList.toggle('hidden');
});
document.addEventListener('click', () => ioDropdown.classList.add('hidden'));

// =========================================================================
// QUICK-START ONBOARDING MODAL
// =========================================================================
const onboardingModal = document.getElementById('onboarding-modal');

function openOnboardingModal() {
  const startInp = document.getElementById('onb-start');
  const endInp = document.getElementById('onb-end');
  if (!startInp.value || !endInp.value) {
    const now = new Date();
    const s = new Date(Date.UTC(now.getFullYear(), now.getMonth(), 1));
    const e = new Date(Date.UTC(now.getFullYear() + 1, now.getMonth() + 1, 0));
    startInp.value = formatDate(s);
    endInp.value = formatDate(e);
  }
  onboardingModal.classList.remove('hidden');
}

function closeOnboardingModal(markDone = true) {
  onboardingModal.classList.add('hidden');
  if (markDone) {
    try {
      localStorage.setItem(ONBOARDING_KEY, '1');
    } catch (e) {
      console.warn('Could not persist onboarding flag:', e);
    }
  }
}

document.getElementById('btn-open-onboarding').addEventListener('click', openOnboardingModal);
document.getElementById('btn-close-onboarding').addEventListener('click', () => closeOnboardingModal(true));
document.getElementById('btn-onboarding-demo').addEventListener('click', () => {
  const current = getState();
  const demo = createDemoState();
  if (!current || JSON.stringify(current) !== JSON.stringify(demo)) {
    if (current) pushUndo();
    setState(demo);
    render();
  }
  closeOnboardingModal(true);
  trackEvent('onboarding_demo');
});
onboardingModal.addEventListener('click', (e) => {
  if (e.target === onboardingModal) closeOnboardingModal(true);
});

document.getElementById('onboarding-form').addEventListener('submit', (e) => {
  e.preventDefault();
  pushUndo();
  const nextState = createStarterState({
    title: document.getElementById('onb-title').value,
    rangeStart: document.getElementById('onb-start').value,
    rangeEnd: document.getElementById('onb-end').value,
    teamNames: document.getElementById('onb-teams').value,
    firstTaskTitle: document.getElementById('onb-first-task').value
  });
  setState(nextState);
  closeOnboardingModal(true);
  render();
  trackEvent('onboarding_starter', { teams: nextState.teams.length });
  showToast('Starter roadmap created — double-click any lane to add more');
});

window.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    if (!onboardingModal.classList.contains('hidden')) {
      closeOnboardingModal(true);
      return;
    }
    if (!confirmModal.classList.contains('hidden')) {
      confirmModal.classList.add('hidden');
      confirmCallback = null;
      return;
    }
    if (!legendModal.classList.contains('hidden')) {
      closeLegendModal();
      return;
    }
    if (!taskModal.classList.contains('hidden')) {
      closeTaskModal();
      return;
    }
    if (!teamsDrawer.classList.contains('hidden')) {
      teamsDrawer.classList.add('hidden');
      return;
    }
    ioDropdown.classList.add('hidden');
    return;
  }
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && !e.shiftKey) {
    if (document.activeElement.tagName !== 'INPUT' && document.activeElement.tagName !== 'TEXTAREA') {
      e.preventDefault();
      performUndo();
    }
  }
});

// =========================================================================
// EXPORT / IMPORT & DRAG-AND-DROP
// =========================================================================
document.getElementById('act-export-json').addEventListener('click', () => exportJson(showToast));
document.getElementById('act-export-svg').addEventListener('click', () => exportSvg(showToast));
document.getElementById('act-export-png').addEventListener('click', () => exportPng(showToast));
document.getElementById('act-share-link').addEventListener('click', () => copyShareLink(showToast));

document.getElementById('act-reset-demo').addEventListener('click', () => {
  openConfirm(
    'Reset to Showcase Roadmap?',
    'This will replace your current roadmap with the default showcase roadmap. You can still Undo afterwards.',
    () => {
      pushUndo();
      setState(createDemoState());
      render();
      trackEvent('reset_demo');
      showToast('Reset to showcase roadmap');
    }
  );
});

const fileInput = document.getElementById('file-import-input');
document.getElementById('act-import-file').addEventListener('click', () => {
  fileInput.value = '';
  fileInput.click();
});
fileInput.addEventListener('change', (e) => {
  if (e.target.files && e.target.files[0]) {
    handleImportedFile(e.target.files[0], { onUpdated: render, showToast });
  }
});

const dropOverlay = document.getElementById('drop-overlay');
let dragDepth = 0;

window.addEventListener('dragenter', (e) => {
  if (e.dataTransfer && Array.from(e.dataTransfer.types).includes('Files')) {
    dragDepth++;
    dropOverlay.classList.remove('hidden');
  }
});
window.addEventListener('dragover', (e) => {
  if (e.dataTransfer && Array.from(e.dataTransfer.types).includes('Files')) {
    e.preventDefault();
  }
});
window.addEventListener('dragleave', () => {
  dragDepth = Math.max(0, dragDepth - 1);
  if (dragDepth === 0) dropOverlay.classList.add('hidden');
});
window.addEventListener('drop', (e) => {
  e.preventDefault();
  dragDepth = 0;
  dropOverlay.classList.add('hidden');
  if (e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0]) {
    handleImportedFile(e.dataTransfer.files[0], { onUpdated: render, showToast });
  }
});

// =========================================================================
// BOOTSTRAP
// =========================================================================
(async () => {
  const loadedFromLink = await loadInitialState();
  render();
  if (loadedFromLink) {
    showToast('Loaded roadmap from shared link');
    trackEvent('shared_link_loaded');
  } else {
    try {
      if (!localStorage.getItem(ONBOARDING_KEY)) {
        openOnboardingModal();
      }
    } catch (e) {
      // Ignore storage access errors in restricted contexts
    }
  }
})();
