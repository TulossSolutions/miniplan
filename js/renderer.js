import { DAY_MS, DEFAULT_APPEARANCE, LAYOUT, LOCALES, SVG_FONT_FAMILY } from './constants.js';
import { getActiveTheme, getState, saveState } from './state.js';
import {
  addDays,
  escapeXml,
  formatDate,
  getColorLuminance,
  getContrastTextColor,
  getISOWeek,
  isDarkColor,
  measureTextWidth,
  parseDate,
  sanitizeColor,
  todayStr,
  truncateTextToWidth
} from './utils.js';

// Cache geometry for interactive dragging
export let currentGeometry = {
  chartX: LAYOUT.LEFT_COL,
  chartW: LAYOUT.WIDTH - LAYOUT.LEFT_COL - LAYOUT.RIGHT_PAD,
  startMs: 0,
  endMs: 1,
  msTrackBounds: { y: 0, h: 0 },
  laneBounds: [],
  taskRects: {}
};

export function collectSnapTargets(excludeIds = new Set()) {
  const state = getState();
  if (!state) return [];
  const targets = new Map();
  const minX = currentGeometry.chartX - 1;
  const maxX = currentGeometry.chartX + currentGeometry.chartW + 1;

  const addTarget = (dateStr) => {
    if (!dateStr || targets.has(dateStr)) return;
    const x = dateToX(dateStr);
    if (x >= minX && x <= maxX) {
      targets.set(dateStr, x);
    }
  };

  // Tier 2 calendar period boundaries
  const locale = state.locale === 'fr' ? 'fr' : 'en';
  const { tier2 } = buildHeaderBuckets(state.rangeStart, state.rangeEnd, state.scale, locale);
  for (const b of tier2) {
    addTarget(formatDate(b.start));
  }
  if (tier2.length > 0) {
    addTarget(formatDate(tier2[tier2.length - 1].end));
  }

  // Other tasks & milestones borders
  for (const t of state.tasks) {
    if (excludeIds.has(t.id)) continue;
    addTarget(t.start);
    if (t.type !== 'milestone') {
      addTarget(addDays(t.end, 1));
    }
  }

  return Array.from(targets.entries()).map(([dateStr, x]) => ({ dateStr, x }));
}

export function dateToX(dateStr) {
  const ms = parseDate(dateStr).getTime();
  const ratio = (ms - currentGeometry.startMs) / (currentGeometry.endMs - currentGeometry.startMs);
  return currentGeometry.chartX + ratio * currentGeometry.chartW;
}

export function xToDateStr(x) {
  const ratio = (x - currentGeometry.chartX) / currentGeometry.chartW;
  const ms = currentGeometry.startMs + ratio * (currentGeometry.endMs - currentGeometry.startMs);
  const dt = new Date(ms);
  return formatDate(new Date(Date.UTC(dt.getUTCFullYear(), dt.getUTCMonth(), dt.getUTCDate())));
}

export function buildHeaderBuckets(startStr, endStr, scale, locale = 'en') {
  const loc = LOCALES[locale === 'fr' ? 'fr' : 'en'];
  const start = parseDate(startStr);
  const end = parseDate(endStr);
  const tier1 = [];
  const tier2 = [];
  const majorLines = [];

  if (scale === 'year') {
    let y = start.getUTCFullYear();
    const endY = end.getUTCFullYear();
    while (y <= endY) {
      const s = new Date(Date.UTC(y, 0, 1));
      const e = new Date(Date.UTC(y + 1, 0, 1));
      tier1.push({ label: String(y), start: s, end: e });
      tier2.push({ label: 'S1', start: s, end: new Date(Date.UTC(y, 6, 1)) });
      tier2.push({ label: 'S2', start: new Date(Date.UTC(y, 6, 1)), end: e });
      majorLines.push(s);
      y++;
    }
  } else if (scale === 'semester') {
    let y = start.getUTCFullYear();
    const endY = end.getUTCFullYear();
    while (y <= endY) {
      const s = new Date(Date.UTC(y, 0, 1));
      const mid = new Date(Date.UTC(y, 6, 1));
      const e = new Date(Date.UTC(y + 1, 0, 1));
      tier1.push({ label: String(y), start: s, end: e });
      tier2.push({ label: loc.s1, start: s, end: mid });
      tier2.push({ label: loc.s2, start: mid, end: e });
      majorLines.push(s, mid);
      y++;
    }
  } else if (scale === 'month') {
    let y = start.getUTCFullYear();
    const endY = end.getUTCFullYear();
    while (y <= endY) {
      const ys = new Date(Date.UTC(y, 0, 1));
      const ye = new Date(Date.UTC(y + 1, 0, 1));
      tier1.push({ label: String(y), start: ys, end: ye });
      majorLines.push(ys, new Date(Date.UTC(y, 6, 1)));
      for (let m = 0; m < 12; m++) {
        const ms = new Date(Date.UTC(y, m, 1));
        const me = new Date(Date.UTC(y, m + 1, 1));
        if (me > start && ms <= end) {
          tier2.push({ label: loc.months[m], start: ms, end: me });
        }
      }
      y++;
    }
  } else if (scale === 'week') {
    // Tier 1: Months, Tier 2: ISO Weeks
    let curM = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth(), 1));
    while (curM <= end) {
      const nextM = new Date(Date.UTC(curM.getUTCFullYear(), curM.getUTCMonth() + 1, 1));
      tier1.push({ label: `${loc.months[curM.getUTCMonth()]} ${curM.getUTCFullYear()}`, start: new Date(curM), end: nextM });
      majorLines.push(new Date(curM));
      curM = nextM;
    }
    // Align to Monday
    let curW = new Date(start);
    const day = curW.getUTCDay() || 7;
    curW.setUTCDate(curW.getUTCDate() - (day - 1));
    while (curW <= end) {
      const nextW = new Date(curW.getTime() + 7 * DAY_MS);
      tier2.push({ label: `W${getISOWeek(curW)}`, start: new Date(curW), end: nextW });
      curW = nextW;
    }
  } else {
    // Day scale: Tier 1 = Months, Tier 2 = Days
    let curM = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth(), 1));
    while (curM <= end) {
      const nextM = new Date(Date.UTC(curM.getUTCFullYear(), curM.getUTCMonth() + 1, 1));
      tier1.push({ label: `${loc.months[curM.getUTCMonth()]} ${curM.getUTCFullYear()}`, start: new Date(curM), end: nextM });
      majorLines.push(new Date(curM));
      curM = nextM;
    }
    let curD = new Date(start);
    while (curD <= end) {
      const nextD = new Date(curD.getTime() + DAY_MS);
      tier2.push({ label: String(curD.getUTCDate()), start: new Date(curD), end: nextD });
      curD = nextD;
    }
  }
  return { tier1, tier2, majorLines };
}

export function packTasksIntoRows(tasks, activeDragTaskId = null) {
  const overlaps = (a, b) => {
    const aStart = parseDate(a.start).getTime();
    const aEnd = parseDate(a.end).getTime();
    const bStart = parseDate(b.start).getTime();
    const bEnd = parseDate(b.end).getTime();
    return !(aEnd < bStart || aStart > bEnd);
  };

  const draggedTask = activeDragTaskId ? tasks.find(t => t.id === activeDragTaskId) || null : null;
  const fixedTasks = draggedTask ? tasks.filter(t => t.id !== activeDragTaskId) : tasks;

  // Group fixed tasks sharing a seriesId into non-overlapping packing units
  // so all occurrences of a series stay on the same horizontal row.
  const seriesBuckets = new Map();
  const pinnedUnits = [];
  const unpinnedUnits = [];

  for (const task of fixedTasks) {
    if (task.seriesId) {
      if (!seriesBuckets.has(task.seriesId)) seriesBuckets.set(task.seriesId, []);
      seriesBuckets.get(task.seriesId).push(task);
    } else if (Number.isInteger(task.row) && task.row >= 0) {
      pinnedUnits.push([task]);
    } else {
      unpinnedUnits.push([task]);
    }
  }

  for (const bucket of seriesBuckets.values()) {
    bucket.sort((a, b) => parseDate(a.start) - parseDate(b.start));
    const subRows = [];
    for (const task of bucket) {
      let placed = false;
      for (const sr of subRows) {
        if (!sr.some(existing => overlaps(existing, task))) {
          sr.push(task);
          placed = true;
          break;
        }
      }
      if (!placed) subRows.push([task]);
    }
    for (const sr of subRows) {
      const prefRow = sr.find(t => Number.isInteger(t.row) && t.row >= 0)?.row;
      if (prefRow !== undefined) {
        pinnedUnits.push(sr);
      } else {
        unpinnedUnits.push(sr);
      }
    }
  }

  const rows = [];
  const canFitInRow = (rowIdx, unit) => {
    if (!rows[rowIdx]) return true;
    return !unit.some(t => rows[rowIdx].some(existing => overlaps(existing, t)));
  };
  const placeAtRow = (rowIdx, unit) => {
    while (rows.length <= rowIdx) rows.push([]);
    rows[rowIdx].push(...unit);
  };
  const findNearestFreeRow = (preferredRow, unit) => {
    const startRow = Math.max(0, preferredRow);
    if (canFitInRow(startRow, unit)) return startRow;
    for (let offset = 1; offset <= rows.length + 1; offset++) {
      if (canFitInRow(startRow + offset, unit)) return startRow + offset;
      if (startRow - offset >= 0 && canFitInRow(startRow - offset, unit)) return startRow - offset;
    }
    return rows.length;
  };

  // 1. Place explicitly pinned non-dragged items at their preferred row (or nearest free row)
  pinnedUnits.sort((uA, uB) => {
    const rA = uA.find(t => Number.isInteger(t.row) && t.row >= 0)?.row ?? 0;
    const rB = uB.find(t => Number.isInteger(t.row) && t.row >= 0)?.row ?? 0;
    return rA !== rB ? rA - rB : parseDate(uA[0].start) - parseDate(uB[0].start);
  });
  for (const unit of pinnedUnits) {
    const prefRow = unit.find(t => Number.isInteger(t.row) && t.row >= 0)?.row ?? 0;
    const targetIdx = findNearestFreeRow(prefRow, unit);
    placeAtRow(targetIdx, unit);
  }

  // 2. Place remaining unpinned non-dragged items top-down by start date
  unpinnedUnits.sort((uA, uB) => parseDate(uA[0].start) - parseDate(uB[0].start));
  for (const unit of unpinnedUnits) {
    let placed = false;
    for (let r = 0; r < rows.length; r++) {
      if (canFitInRow(r, unit)) {
        placeAtRow(r, unit);
        placed = true;
        break;
      }
    }
    if (!placed) {
      placeAtRow(rows.length, unit);
    }
  }

  // 3. Place the actively dragged task last so other tasks stay rock-solid
  if (draggedTask) {
    const prefRow = Number.isInteger(draggedTask.row) && draggedTask.row >= 0 ? draggedTask.row : 0;
    const targetIdx = findNearestFreeRow(prefRow, [draggedTask]);
    placeAtRow(targetIdx, [draggedTask]);
  }

  // Filter empty rows after drop so lanes stay compact, but keep row indices stable during drag
  const finalRows = draggedTask ? rows : rows.filter(r => r && r.length > 0);
  for (const row of finalRows) {
    row.sort((a, b) => parseDate(a.start) - parseDate(b.start));
  }
  return finalRows;
}

export function buildChevronPath(x, y, w, h) {
  const tip = Math.min(14, Math.max(6, w * 0.28));
  const safeW = Math.max(w, tip + 4);
  return `M ${x.toFixed(1)},${y.toFixed(1)} ` +
         `L ${(x + safeW - tip).toFixed(1)},${y.toFixed(1)} ` +
         `L ${(x + safeW).toFixed(1)},${(y + h / 2).toFixed(1)} ` +
         `L ${(x + safeW - tip).toFixed(1)},${(y + h).toFixed(1)} ` +
         `L ${x.toFixed(1)},${(y + h).toFixed(1)} Z`;
}

export function renderMilestoneIconSvg(icon, cx, cy, color, stroke = '#ffffff', filterAttr = ' filter="url(#bar-shadow)"') {
  if (icon === 'pin') {
    return `<g transform="translate(${(cx - 10).toFixed(1)}, ${(cy - 12).toFixed(1)}) scale(0.85)">
      <path class="milestone-icon-shape" d="M12 2C8.13 2 5 5.13 5 9c0 5.25 7 13 7 13s7-7.75 7-13c0-3.87-3.13-7-7-7zm0 9.5a2.5 2.5 0 110-5 2.5 2.5 0 010 5z" fill="${color}" stroke="${stroke}" stroke-width="1.4"${filterAttr} />
    </g>`;
  }
  if (icon === 'dot') {
    return `<circle class="milestone-icon-shape" cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="7.5" fill="${color}" stroke="${stroke}" stroke-width="2"${filterAttr} />`;
  }
  if (icon === 'diamond') {
    return `<polygon class="milestone-icon-shape" points="${cx.toFixed(1)},${(cy - 9).toFixed(1)} ${(cx + 9).toFixed(1)},${cy.toFixed(1)} ${cx.toFixed(1)},${(cy + 9).toFixed(1)} ${(cx - 9).toFixed(1)},${cy.toFixed(1)}" fill="${color}" stroke="${stroke}" stroke-width="1.5"${filterAttr} />`;
  }
  // Default: star
  return `<g transform="translate(${(cx - 10).toFixed(1)}, ${(cy - 10).toFixed(1)}) scale(0.84)">
    <path class="milestone-icon-shape" d="M12 2l2.9 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l7.1-1.01L12 2z" fill="${color}" stroke="${stroke}" stroke-width="1.3"${filterAttr} />
  </g>`;
}

export function packGlobalMilestones(milestones) {
  const sorted = [...milestones].sort((a, b) => parseDate(a.start) - parseDate(b.start));
  const rows = [];
  for (const ms of sorted) {
    const cx = dateToX(ms.start);
    const labelW = ms.title ? measureTextWidth(ms.title, 11.5, 600) + 24 : 24;
    const msLeft = cx - 12;
    const msRight = cx + labelW;
    let placed = false;
    for (const row of rows) {
      const last = row[row.length - 1];
      if (msLeft > last.right + 10) {
        row.push({ ms, cx, right: msRight });
        placed = true;
        break;
      }
    }
    if (!placed) {
      rows.push([{ ms, cx, right: msRight }]);
    }
  }
  return rows;
}

export function renderTimeline(options = {}) {
  const {
    save = true,
    syncToolbar = true,
    onSyncToolbar = null,
    snapGuideX = null,
    dragHighlight = null
  } = options;
  const state = getState();
  if (!state) return;

  const locale = state.locale === 'fr' ? 'fr' : 'en';
  const loc = LOCALES[locale];
  const appearance = state.appearance || DEFAULT_APPEARANCE;
  const theme = getActiveTheme(state);
  const darkCanvas = isDarkColor(theme.canvasBg);
  const canvasLum = getColorLuminance(theme.canvasBg);
  const barShape = appearance.barShape || 'chevron';
  const laneStyle = appearance.laneStyle || 'wire';
  const isFlat = appearance.finish === 'flat';
  const barFilterAttr = isFlat ? '' : ' filter="url(#bar-shadow)"';
  const dragFilterAttr = isFlat ? '' : ' filter="url(#bar-shadow-hover)"';
  const svg = document.getElementById('timeline-svg');
  const chartX = LAYOUT.LEFT_COL;
  const chartW = LAYOUT.WIDTH - LAYOUT.LEFT_COL - LAYOUT.RIGHT_PAD;
  const startMs = parseDate(state.rangeStart).getTime();
  const endMs = parseDate(state.rangeEnd).getTime() + DAY_MS;

  currentGeometry = {
    chartX,
    chartW,
    startMs,
    endMs: Math.max(endMs, startMs + DAY_MS),
    msTrackBounds: { y: 0, h: 0 },
    laneBounds: [],
    taskRects: {}
  };

  const titleText = (state.title || '').trim();
  const titleOffset = titleText ? LAYOUT.TITLE_H : 0;

  // Global milestones (teamId === '')
  const globalMilestones = state.tasks.filter(t => t.type === 'milestone' && !t.teamId);
  const msRows = packGlobalMilestones(globalMilestones);
  const msTrackY = LAYOUT.TOP_PAD + titleOffset + LAYOUT.HEADER_H + 20;
  const msRowH = 26;
  const msTrackH = Math.max(30, msRows.length * msRowH + 8);
  currentGeometry.msTrackBounds = { y: msTrackY, h: msTrackH };

  // Compute lane heights & sub-rows
  let cursorY = msTrackY + msTrackH + 10;
  const rowStep = LAYOUT.SUBROW_H + LAYOUT.SUBROW_GAP;
  const activeDragTaskId = dragHighlight?.taskId || null;
  const laneLayouts = state.teams.map(team => {
    const teamItems = state.tasks.filter(t => t.teamId === team.id);
    const rows = packTasksIntoRows(teamItems, activeDragTaskId);
    const numRows = Math.max(1, rows.length);
    const contentH = numRows * LAYOUT.SUBROW_H + (numRows - 1) * LAYOUT.SUBROW_GAP;
    const laneH = Math.max(LAYOUT.MIN_LANE_H, contentH + LAYOUT.LANE_PAD_Y * 2);
    const startY = cursorY + (laneH - contentH) / 2;
    const layout = { team, rows, y: cursorY, h: laneH, contentH, startY };
    currentGeometry.laneBounds.push({
      teamId: team.id,
      y: cursorY,
      h: laneH,
      startY,
      rowCount: numRows,
      rowStep
    });
    cursorY += laneH + 10;
    return layout;
  });

  const gridBottomY = cursorY + 6;
  const totalHeight = gridBottomY + (state.showLegend ? LAYOUT.LEGEND_H : 16);

  svg.setAttribute('viewBox', `0 0 ${LAYOUT.WIDTH} ${totalHeight}`);
  svg.setAttribute('width', LAYOUT.WIDTH);
  svg.setAttribute('height', totalHeight);

  const parts = [];

  // 1. DEFS (Drop shadows + Hatched patterns per team + Arrowhead + ClipPath)
  const shadowOpacity = darkCanvas ? '0.45' : '0.14';
  const shadowHoverOpacity = darkCanvas ? '0.6' : '0.24';
  parts.push(`<defs>`);
  parts.push(`
    <filter id="bar-shadow" x="-6%" y="-12%" width="114%" height="135%">
      <feDropShadow dx="0" dy="2" stdDeviation="2" flood-color="#0f172a" flood-opacity="${shadowOpacity}"/>
    </filter>
    <filter id="bar-shadow-hover" x="-6%" y="-12%" width="114%" height="135%">
      <feDropShadow dx="0" dy="4" stdDeviation="3.5" flood-color="#0f172a" flood-opacity="${shadowHoverOpacity}"/>
    </filter>
    <clipPath id="chart-clip">
      <rect x="${chartX}" y="${LAYOUT.TOP_PAD + titleOffset}" width="${chartW}" height="${totalHeight}" />
    </clipPath>
    <marker id="dep-arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
      <path d="M 0 1.5 L 9 5 L 0 8.5 z" fill="${escapeXml(theme.textMuted)}" />
    </marker>
  `);

  // Cross-hatch pattern for each team + generic gray for legend
  const hatchColors = [...state.teams.map(t => ({ id: t.id, color: sanitizeColor(t.color, '#3b6cc4') })), { id: 'legend', color: theme.textMuted }];
  for (const hc of hatchColors) {
    parts.push(`
      <pattern id="hatch-${escapeXml(hc.id)}" width="8" height="8" patternUnits="userSpaceOnUse">
        <rect width="8" height="8" fill="${escapeXml(hc.color)}" fill-opacity="0.88" />
        <path d="M 0 0 L 8 8 M 8 0 L 0 8" stroke="${escapeXml(theme.hatchStroke)}" stroke-width="1.35" stroke-opacity="0.82" />
      </pattern>
    `);
  }
  parts.push(`</defs>`);

  // Theme canvas background (so PNG/SVG exports match the active theme seamlessly)
  parts.push(`<rect x="0" y="0" width="${LAYOUT.WIDTH}" height="${totalHeight}" fill="${escapeXml(theme.canvasBg)}" />`);

  // 1B. ROADMAP TITLE (Included in SVG & PNG/SVG exports)
  if (titleText) {
    const displayRoadmapTitle = truncateTextToWidth(titleText, LAYOUT.WIDTH - 32, 18, 700);
    parts.push(`<text x="16" y="${LAYOUT.TOP_PAD + 16}" dominant-baseline="middle" fill="${escapeXml(theme.textPrimary)}" font-family="${SVG_FONT_FAMILY}" font-size="18" font-weight="700">${escapeXml(displayRoadmapTitle)}</text>`);
  }

  // 2. HEADER (2-Tier Calendar)
  const { tier1, tier2, majorLines } = buildHeaderBuckets(state.rangeStart, state.rangeEnd, state.scale, locale);
  const hY1 = LAYOUT.TOP_PAD + titleOffset;
  const hH1 = 36;
  const hY2 = hY1 + hH1 + 2;
  const hH2 = 34;

  // Render Tier 1
  parts.push(`<g class="header-tier-1" clip-path="url(#chart-clip)">`);
  for (const b of tier1) {
    const x1 = Math.max(chartX, dateToX(formatDate(b.start)));
    const x2 = Math.min(chartX + chartW, dateToX(formatDate(b.end)));
    const w = x2 - x1;
    if (w <= 1) continue;
    parts.push(`<rect x="${x1.toFixed(1)}" y="${hY1}" width="${w.toFixed(1)}" height="${hH1}" fill="${escapeXml(theme.headerTier1Bg)}" stroke="${escapeXml(theme.canvasBg)}" stroke-width="1.5" />`);
    if (w > 28) {
      parts.push(`<text x="${(x1 + w / 2).toFixed(1)}" y="${hY1 + hH1 / 2 + 1}" text-anchor="middle" dominant-baseline="middle" fill="${escapeXml(theme.headerTier1Text)}" font-family="${SVG_FONT_FAMILY}" font-size="14" font-weight="700">${escapeXml(b.label)}</text>`);
    }
  }
  parts.push(`</g>`);

  // Render Tier 2
  parts.push(`<g class="header-tier-2" clip-path="url(#chart-clip)">`);
  for (const b of tier2) {
    const x1 = Math.max(chartX, dateToX(formatDate(b.start)));
    const x2 = Math.min(chartX + chartW, dateToX(formatDate(b.end)));
    const w = x2 - x1;
    if (w <= 1) continue;
    parts.push(`<rect x="${x1.toFixed(1)}" y="${hY2}" width="${w.toFixed(1)}" height="${hH2}" fill="${escapeXml(theme.headerTier2Bg)}" stroke="${escapeXml(theme.canvasBg)}" stroke-width="1.5" />`);
    if (w > 18) {
      const fontSize = w < 30 ? 10 : 12.5;
      parts.push(`<text x="${(x1 + w / 2).toFixed(1)}" y="${hY2 + hH2 / 2 + 1}" text-anchor="middle" dominant-baseline="middle" fill="${escapeXml(theme.headerTier2Text)}" font-family="${SVG_FONT_FAMILY}" font-size="${fontSize}" font-weight="500">${escapeXml(b.label)}</text>`);
    }
  }
  parts.push(`</g>`);

  // 2B. GLOBAL MILESTONE TRACK BACKGROUND
  parts.push(`
    <g class="milestone-track-bg">
      <rect class="ms-track-hit" x="${chartX}" y="${msTrackY}" width="${chartW}" height="${msTrackH}" rx="4" fill="${escapeXml(theme.trackBg)}" stroke="${escapeXml(theme.trackBorder)}" stroke-width="1" />
      <text x="16" y="${(msTrackY + msTrackH / 2 + 1).toFixed(1)}" dominant-baseline="middle" fill="${escapeXml(theme.textMuted)}" font-family="${SVG_FONT_FAMILY}" font-size="11" font-weight="600" letter-spacing="0.04em">${escapeXml(loc.milestones)}</text>
    </g>
  `);

  // 3. SWIMLANES (4 styles: wire | tinted | alternating | card + Drag Horizon Highlight)
  laneLayouts.forEach((lane, laneIdx) => {
    const midY = lane.y + lane.h / 2;
    const boxW = 138;
    const boxH = 38;
    const boxX = 16;
    const boxY = midY - boxH / 2;
    const fullLaneW = LAYOUT.WIDTH - 16 - LAYOUT.RIGHT_PAD;
    const teamColor = sanitizeColor(lane.team.color, '#3b6cc4');
    const safeTeamId = escapeXml(lane.team.id);
    const lowContrastTeam = Math.abs(getColorLuminance(teamColor) - canvasLum) < 0.12;
    const borderColor = lowContrastTeam ? theme.textPrimary : teamColor;

    parts.push(`<g class="swimlane-row">`);

    if (laneStyle === 'tinted') {
      const displayTeamName = truncateTextToWidth(lane.team.name, boxW - 14, 13.5, 600);
      parts.push(`<rect x="16" y="${lane.y}" width="${fullLaneW}" height="${lane.h}" rx="6" fill="${escapeXml(teamColor)}" fill-opacity="${darkCanvas ? '0.14' : '0.07'}" />`);
      parts.push(`<rect x="16" y="${lane.y}" width="4" height="${lane.h}" rx="2" fill="${escapeXml(borderColor)}" />`);
      parts.push(`<text x="30" y="${(midY + 1).toFixed(1)}" dominant-baseline="middle" fill="${escapeXml(theme.textPrimary)}" font-family="${SVG_FONT_FAMILY}" font-size="13.5" font-weight="600">${escapeXml(displayTeamName)}<title>${escapeXml(lane.team.name)}</title></text>`);
    } else if (laneStyle === 'alternating') {
      const displayTeamName = truncateTextToWidth(lane.team.name, boxW - 28, 13, 600);
      if (laneIdx % 2 === 1) {
        parts.push(`<rect x="16" y="${lane.y}" width="${fullLaneW}" height="${lane.h}" rx="4" fill="${escapeXml(theme.textPrimary)}" fill-opacity="${darkCanvas ? '0.06' : '0.035'}" />`);
      }
      parts.push(`<rect x="${boxX}" y="${(midY - 16).toFixed(1)}" width="${boxW}" height="32" rx="16" fill="${escapeXml(teamColor)}" fill-opacity="${darkCanvas ? '0.22' : '0.14'}" stroke="${escapeXml(borderColor)}" stroke-opacity="${lowContrastTeam ? '0.5' : '0.35'}" stroke-width="1" />`);
      parts.push(`<circle cx="${boxX + 14}" cy="${midY.toFixed(1)}" r="4.5" fill="${escapeXml(borderColor)}" />`);
      parts.push(`<text x="${boxX + 25}" y="${(midY + 1).toFixed(1)}" dominant-baseline="middle" fill="${escapeXml(theme.textPrimary)}" font-family="${SVG_FONT_FAMILY}" font-size="13" font-weight="600">${escapeXml(displayTeamName)}<title>${escapeXml(lane.team.name)}</title></text>`);
    } else if (laneStyle === 'card') {
      const displayTeamName = truncateTextToWidth(lane.team.name, boxW - 24, 13, 600);
      const pillText = getContrastTextColor(teamColor);
      parts.push(`<rect x="16" y="${lane.y}" width="${fullLaneW}" height="${lane.h}" rx="8" fill="${escapeXml(theme.trackBg)}" stroke="${escapeXml(theme.gridLine)}" stroke-width="1" />`);
      parts.push(`<rect x="${boxX + 10}" y="${(midY - 17).toFixed(1)}" width="${boxW - 10}" height="34" rx="6" fill="${escapeXml(teamColor)}"${lowContrastTeam ? ` stroke="${escapeXml(theme.textPrimary)}" stroke-opacity="0.35" stroke-width="1"` : ''}${barFilterAttr} />`);
      parts.push(`<text x="${(boxX + 10 + (boxW - 10) / 2).toFixed(1)}" y="${(midY + 1).toFixed(1)}" text-anchor="middle" dominant-baseline="middle" fill="${pillText}" font-family="${SVG_FONT_FAMILY}" font-size="13" font-weight="600">${escapeXml(displayTeamName)}<title>${escapeXml(lane.team.name)}</title></text>`);
    } else {
      // Classic wire style
      const displayTeamName = truncateTextToWidth(lane.team.name, boxW - 16, 14, 500);
      parts.push(`<line x1="${boxX + boxW}" y1="${midY.toFixed(1)}" x2="${(chartX + chartW).toFixed(1)}" y2="${midY.toFixed(1)}" stroke="${escapeXml(borderColor)}" stroke-width="1.3" stroke-opacity="0.7" />`);
      parts.push(`<rect x="${boxX}" y="${boxY.toFixed(1)}" width="${boxW}" height="${boxH}" rx="2" fill="${escapeXml(theme.canvasBg)}" stroke="${escapeXml(borderColor)}" stroke-width="1.8" />`);
      parts.push(`<text x="${(boxX + boxW / 2).toFixed(1)}" y="${(midY + 1).toFixed(1)}" text-anchor="middle" dominant-baseline="middle" fill="${escapeXml(theme.textPrimary)}" font-family="${SVG_FONT_FAMILY}" font-size="14" font-weight="500">${escapeXml(displayTeamName)}<title>${escapeXml(lane.team.name)}</title></text>`);
    }

    // Clickable lane background for double-click to add task
    parts.push(`<rect class="lane-bg" data-team-id="${safeTeamId}" x="${chartX}" y="${lane.y}" width="${chartW}" height="${lane.h}" fill="transparent" />`);
    parts.push(`</g>`);

    if (dragHighlight && dragHighlight.teamId === lane.team.id && Number.isInteger(dragHighlight.row)) {
      const targetBarY = lane.startY + dragHighlight.row * rowStep;
      const hlFill = darkCanvas ? '#3b82f6' : '#eff6ff';
      const hlOpacity = darkCanvas ? '0.18' : '0.72';
      const hlStroke = darkCanvas ? '#60a5fa' : '#93c5fd';
      parts.push(`<rect x="${(chartX + 2).toFixed(1)}" y="${(targetBarY - 2).toFixed(1)}" width="${(chartW - 4).toFixed(1)}" height="${LAYOUT.SUBROW_H + 4}" rx="6" fill="${hlFill}" fill-opacity="${hlOpacity}" stroke="${hlStroke}" stroke-width="1" stroke-dasharray="4,3" pointer-events="none" />`);
    }
  });

  // 3B. MAJOR GRID LINES & FULL-HEIGHT MILESTONE VERTICAL GUIDE LINES (Rendered above lane backgrounds, below task bars)
  parts.push(`<g class="major-grid-lines" clip-path="url(#chart-clip)" pointer-events="none">`);
  for (const dt of majorLines) {
    const lx = dateToX(formatDate(dt));
    if (lx > chartX + 1 && lx < chartX + chartW - 1) {
      parts.push(`<line x1="${lx.toFixed(1)}" y1="${hY2 + hH2}" x2="${lx.toFixed(1)}" y2="${gridBottomY}" stroke="${escapeXml(theme.gridLine)}" stroke-width="1.2" stroke-dasharray="4,4" />`);
    }
  }
  // Right boundary dashed line
  parts.push(`<line x1="${(chartX + chartW - 1).toFixed(1)}" y1="${hY2 + hH2}" x2="${(chartX + chartW - 1).toFixed(1)}" y2="${gridBottomY}" stroke="${escapeXml(theme.gridLine)}" stroke-width="1.2" stroke-dasharray="4,4" />`);
  parts.push(`</g>`);

  parts.push(`<g class="milestone-vlines" clip-path="url(#chart-clip)" pointer-events="none">`);
  for (const ms of state.tasks.filter(t => t.type === 'milestone' && t.verticalLine)) {
    const mx = dateToX(ms.start);
    const team = state.teams.find(tm => tm.id === ms.teamId);
    const col = sanitizeColor(team ? team.color : ms.color, '#d97706');
    parts.push(`<line x1="${mx.toFixed(1)}" y1="${msTrackY}" x2="${mx.toFixed(1)}" y2="${gridBottomY}" stroke="${escapeXml(col)}" stroke-width="1.3" stroke-opacity="0.55" stroke-dasharray="4,3" />`);
  }
  parts.push(`</g>`);

  // 4. TASK BARS & TEAM MILESTONES
  parts.push(`<g class="tasks-layer" clip-path="url(#chart-clip)">`);
  for (const lane of laneLayouts) {
    const startY = lane.startY;
    const teamColor = sanitizeColor(lane.team.color, '#3b6cc4');
    const safeTeamId = escapeXml(lane.team.id);
    const lowContrastBar = Math.abs(getColorLuminance(teamColor) - canvasLum) < 0.12;
    lane.rows.forEach((row, rIdx) => {
      const barY = startY + rIdx * rowStep;
      for (const task of row) {
        const safeTaskId = escapeXml(task.id);
        if (task.type === 'milestone') {
          const cx = dateToX(task.start);
          const cy = barY + LAYOUT.SUBROW_H / 2;
          currentGeometry.taskRects[task.id] = { x: cx - 10, y: cy - 10, w: 20, h: 20, row: rIdx };

          parts.push(`<g class="svg-milestone-group" data-task-id="${safeTaskId}">`);
          parts.push(renderMilestoneIconSvg(task.icon, cx, cy, escapeXml(teamColor), escapeXml(theme.canvasBg), barFilterAttr));
          if (task.title) {
            parts.push(`<text x="${(cx + 13).toFixed(1)}" y="${(cy + 1).toFixed(1)}" dominant-baseline="middle" fill="${escapeXml(theme.textPrimary)}" font-family="${SVG_FONT_FAMILY}" font-size="11.5" font-weight="600" pointer-events="none">${escapeXml(task.title)}</text>`);
          }
          parts.push(`</g>`);
          continue;
        }

        const rawX1 = dateToX(task.start);
        const rawX2 = dateToX(addDays(task.end, 1)); // inclusive end
        const w = Math.max(18, rawX2 - rawX1);
        const barH = LAYOUT.SUBROW_H;

        // Save rect for dependency arrows & drag geometry
        currentGeometry.taskRects[task.id] = { x: rawX1, y: barY, w, h: barH, row: rIdx };

        const isCritical = task.style === 'critical';
        const isDragged = dragHighlight?.taskId === task.id;
        const fillAttr = isCritical ? `url(#hatch-${safeTeamId})` : escapeXml(teamColor);
        const strokeAttr = isCritical
          ? escapeXml(lowContrastBar ? theme.textPrimary : teamColor)
          : (lowContrastBar ? escapeXml(theme.textPrimary) : 'none');
        const strokeW = isCritical ? '1' : (lowContrastBar ? '1' : '0');
        const strokeOpacityAttr = !isCritical && lowContrastBar ? ' stroke-opacity="0.35"' : '';
        const textColor = isCritical ? theme.textPrimary : getContrastTextColor(teamColor);
        const activeFilter = isDragged ? dragFilterAttr : barFilterAttr;

        parts.push(`<g class="svg-task-group" data-task-id="${safeTaskId}"${isDragged ? ' opacity="0.92"' : ''}>`);
        if (task.title) {
          parts.push(`<title>${escapeXml(task.title)} (${escapeXml(task.start)} → ${escapeXml(task.end)})</title>`);
        }

        if (barShape === 'pill') {
          const r = barH / 2;
          parts.push(`<rect class="task-chevron-shape" x="${rawX1.toFixed(1)}" y="${barY.toFixed(1)}" width="${w.toFixed(1)}" height="${barH}" rx="${r}" ry="${r}" fill="${fillAttr}" stroke="${strokeAttr}" stroke-width="${strokeW}"${strokeOpacityAttr}${activeFilter} />`);
        } else if (barShape === 'rect') {
          parts.push(`<rect class="task-chevron-shape" x="${rawX1.toFixed(1)}" y="${barY.toFixed(1)}" width="${w.toFixed(1)}" height="${barH}" rx="4" ry="4" fill="${fillAttr}" stroke="${strokeAttr}" stroke-width="${strokeW}"${strokeOpacityAttr}${activeFilter} />`);
        } else {
          const pathD = buildChevronPath(rawX1, barY, w, barH);
          parts.push(`<path class="task-chevron-shape" d="${pathD}" fill="${fillAttr}" stroke="${strokeAttr}" stroke-width="${strokeW}"${strokeOpacityAttr}${activeFilter} />`);
        }

        // Task Label (centered accurately per bar shape)
        const labelPad = barShape === 'chevron' ? 22 : (barShape === 'pill' ? 20 : 16);
        const displayTitle = task.title ? truncateTextToWidth(task.title, w - labelPad, 12, 600) : '';
        if (displayTitle) {
          const labelX = barShape === 'chevron' ? rawX1 + (w - 8) / 2 : rawX1 + w / 2;
          const labelY = barY + barH / 2 + 1;
          if (isCritical) {
            const approxW = Math.min(w - (barShape === 'chevron' ? 18 : 12), measureTextWidth(displayTitle, 12, 600) + 14);
            parts.push(`<rect x="${(labelX - approxW / 2).toFixed(1)}" y="${(barY + 7).toFixed(1)}" width="${Math.max(0, approxW).toFixed(1)}" height="${barH - 14}" rx="4" fill="${escapeXml(theme.canvasBg)}" fill-opacity="0.88" />`);
          }
          parts.push(`<text x="${labelX.toFixed(1)}" y="${labelY.toFixed(1)}" text-anchor="middle" dominant-baseline="middle" fill="${escapeXml(textColor)}" font-family="${SVG_FONT_FAMILY}" font-size="12" font-weight="600" pointer-events="none">${escapeXml(displayTitle)}</text>`);
        }

        // Left & Right Resize Handles (inset slightly for pill bars)
        const inset = barShape === 'pill' ? 4 : 0;
        const handleRx = barShape === 'pill' ? 4 : 2;
        parts.push(`<rect class="svg-resize-handle" data-resize="left" data-task-id="${safeTaskId}" x="${(rawX1 + inset).toFixed(1)}" y="${barY.toFixed(1)}" width="8" height="${barH}" fill="#ffffff" fill-opacity="0.45" rx="${handleRx}" />`);
        parts.push(`<rect class="svg-resize-handle" data-resize="right" data-task-id="${safeTaskId}" x="${(rawX1 + w - 10 - inset).toFixed(1)}" y="${barY.toFixed(1)}" width="10" height="${barH}" fill="#ffffff" fill-opacity="0.45" rx="${handleRx}" />`);

        parts.push(`</g>`);
      }
    });
  }
  parts.push(`</g>`);

  // 4B. GLOBAL MILESTONES ON TOP TRACK
  parts.push(`<g class="global-milestones-layer" clip-path="url(#chart-clip)">`);
  msRows.forEach((row, rIdx) => {
    const cy = msTrackY + 16 + rIdx * msRowH;
    for (const item of row) {
      const ms = item.ms;
      const cx = item.cx;
      const col = sanitizeColor(ms.color, '#d97706');
      const safeMsId = escapeXml(ms.id);
      currentGeometry.taskRects[ms.id] = { x: cx - 10, y: cy - 10, w: 20, h: 20 };

      parts.push(`<g class="svg-milestone-group" data-task-id="${safeMsId}">`);
      parts.push(renderMilestoneIconSvg(ms.icon, cx, cy, escapeXml(col), escapeXml(theme.canvasBg), barFilterAttr));
      if (ms.title) {
        const alignRight = cx > chartX + chartW - 140;
        const tx = alignRight ? cx - 13 : cx + 13;
        const anchor = alignRight ? 'end' : 'start';
        parts.push(`<text x="${tx.toFixed(1)}" y="${(cy + 1).toFixed(1)}" text-anchor="${anchor}" dominant-baseline="middle" fill="${escapeXml(theme.textPrimary)}" font-family="${SVG_FONT_FAMILY}" font-size="11.5" font-weight="600" pointer-events="none">${escapeXml(ms.title)}</text>`);
      }
      parts.push(`</g>`);
    }
  });
  parts.push(`</g>`);

  // 5. DEPENDENCY ARROWS (Optional Toggle)
  if (state.showDependencies) {
    parts.push(`<g class="dependencies-layer" clip-path="url(#chart-clip)" pointer-events="none">`);
    for (const task of state.tasks) {
      if (!task.predecessorId) continue;
      const fromRect = currentGeometry.taskRects[task.predecessorId];
      const toRect = currentGeometry.taskRects[task.id];
      if (!fromRect || !toRect) continue;

      const x1 = fromRect.x + fromRect.w;
      const y1 = fromRect.y + fromRect.h / 2;
      const x2 = toRect.x;
      const y2 = toRect.y + toRect.h / 2;

      let d;
      if (Math.abs(y1 - y2) < 2 && x2 >= x1 - 4) {
        d = `M ${x1.toFixed(1)},${y1.toFixed(1)} L ${(x2 - 2).toFixed(1)},${y2.toFixed(1)}`;
      } else {
        const midX = x2 > x1 + 14 ? (x1 + x2) / 2 : x1 + 10;
        d = `M ${x1.toFixed(1)},${y1.toFixed(1)} L ${midX.toFixed(1)},${y1.toFixed(1)} L ${midX.toFixed(1)},${y2.toFixed(1)} L ${(x2 - 2).toFixed(1)},${y2.toFixed(1)}`;
      }
      parts.push(`<path d="${d}" fill="none" stroke="${escapeXml(theme.textMuted)}" stroke-width="1.4" marker-end="url(#dep-arrow)" />`);
    }
    parts.push(`</g>`);
  }

  // 6. TODAY VERTICAL BAR (Optional Toggle)
  if (state.showToday) {
    const today = todayStr();
    const tx = dateToX(today);
    if (tx >= chartX && tx <= chartX + chartW) {
      const todayLabelW = Math.max(48, Math.ceil(measureTextWidth(loc.today, 9.5, 700) + 14));
      const badgeY = hY2 + hH2 + 3;
      const todayText = getContrastTextColor(theme.todayColor);
      parts.push(`<g class="today-marker-layer" pointer-events="none">`);
      parts.push(`<line x1="${tx.toFixed(1)}" y1="${hY2 + hH2}" x2="${tx.toFixed(1)}" y2="${gridBottomY}" stroke="${escapeXml(theme.todayColor)}" stroke-width="2" stroke-dasharray="5,3" />`);
      parts.push(`<rect x="${(tx - todayLabelW / 2).toFixed(1)}" y="${badgeY.toFixed(1)}" width="${todayLabelW}" height="16" rx="4" fill="${escapeXml(theme.todayColor)}" />`);
      parts.push(`<text x="${tx.toFixed(1)}" y="${(badgeY + 8.5).toFixed(1)}" text-anchor="middle" dominant-baseline="middle" fill="${todayText}" font-family="${SVG_FONT_FAMILY}" font-size="9.5" font-weight="700">${escapeXml(loc.today)}</text>`);
      parts.push(`</g>`);
    }
  }

  // 6B. MAGNETIC SNAP GUIDE LINE (Active during drag/resize)
  if (typeof snapGuideX === 'number' && Number.isFinite(snapGuideX)) {
    const snapCol = darkCanvas ? '#60a5fa' : '#2563eb';
    parts.push(`<g class="snap-guide-layer" pointer-events="none">`);
    parts.push(`<line x1="${snapGuideX.toFixed(1)}" y1="${hY2 + hH2}" x2="${snapGuideX.toFixed(1)}" y2="${gridBottomY}" stroke="${snapCol}" stroke-width="1.5" stroke-dasharray="3,3" />`);
    parts.push(`<circle cx="${snapGuideX.toFixed(1)}" cy="${(hY2 + hH2).toFixed(1)}" r="3.5" fill="${snapCol}" stroke="${escapeXml(theme.canvasBg)}" stroke-width="1.2" />`);
    parts.push(`</g>`);
  }

  // 7. LEGEND (Bottom Right, dynamically spaced & clickable to edit)
  if (state.showLegend) {
    const labels = state.legendLabels || loc.legend;
    const lHatched = labels.hatched || '';
    const lNormal = labels.normal || '';
    const lMilestone = labels.milestone || '';

    const estTextW = (txt) => Math.max(32, measureTextWidth(txt, 12, 500));
    const itemGap = 24;
    const w1 = 26 + estTextW(lHatched);
    const w2 = 26 + estTextW(lNormal);
    const w3 = 26 + estTextW(lMilestone);
    const totalLegW = w1 + itemGap + w2 + itemGap + w3;

    const legY = gridBottomY + 14;
    const legX = Math.max(LAYOUT.LEFT_COL, LAYOUT.WIDTH - LAYOUT.RIGHT_PAD - totalLegW);
    const x1 = legX;
    const x2 = x1 + w1 + itemGap;
    const x3 = x2 + w2 + itemGap;

    parts.push(`
      <g class="legend-layer">
        <title>Click to edit legend descriptions</title>
        <rect class="legend-hit-bg" x="${(legX - 10).toFixed(1)}" y="${(legY - 6).toFixed(1)}" width="${(totalLegW + 20).toFixed(1)}" height="30" rx="6" fill="transparent" stroke="transparent" stroke-width="1" />
        <rect x="${x1.toFixed(1)}" y="${legY}" width="18" height="18" rx="4" fill="url(#hatch-legend)" stroke="${escapeXml(theme.textMuted)}" stroke-width="1"${barFilterAttr} />
        <text x="${(x1 + 26).toFixed(1)}" y="${legY + 10}" dominant-baseline="middle" fill="${escapeXml(theme.textPrimary)}" font-family="${SVG_FONT_FAMILY}" font-size="12" font-weight="500">${escapeXml(lHatched)}</text>
        <rect x="${x2.toFixed(1)}" y="${legY}" width="18" height="18" rx="4" fill="${escapeXml(theme.textMuted)}"${barFilterAttr} />
        <text x="${(x2 + 26).toFixed(1)}" y="${legY + 10}" dominant-baseline="middle" fill="${escapeXml(theme.textPrimary)}" font-family="${SVG_FONT_FAMILY}" font-size="12" font-weight="500">${escapeXml(lNormal)}</text>
        <g transform="translate(${x3.toFixed(1)}, ${legY - 1}) scale(0.8)">
          <path d="M12 2l2.9 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l7.1-1.01L12 2z" fill="#d97706" />
        </g>
        <text x="${(x3 + 26).toFixed(1)}" y="${legY + 10}" dominant-baseline="middle" fill="${escapeXml(theme.textPrimary)}" font-family="${SVG_FONT_FAMILY}" font-size="12" font-weight="500">${escapeXml(lMilestone)}</text>
      </g>
    `);
  }

  svg.innerHTML = parts.join('\n');
  if (syncToolbar && onSyncToolbar) onSyncToolbar();
  if (save) saveState();
}
