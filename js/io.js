import { LAYOUT } from './constants.js';
import { getActiveTheme, getState, normalizeState, pushUndo, setState, validateState } from './state.js';
import { encodeStateForHash, trackEvent } from './utils.js';

export function getSafeFilename(ext) {
  const state = getState();
  const slug = (state?.title || 'miniplan').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  return `${slug || 'miniplan'}.${ext}`;
}

export function triggerDownload(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function buildStandaloneSvgString() {
  const state = getState();
  const svg = document.getElementById('timeline-svg');
  const clone = svg.cloneNode(true);
  clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
  clone.querySelectorAll('.svg-resize-handle').forEach(el => el.remove());
  // Embed raw JSON inside <metadata id="miniplan-data">
  const meta = document.createElementNS('http://www.w3.org/2000/svg', 'metadata');
  meta.setAttribute('id', 'miniplan-data');
  meta.textContent = JSON.stringify(state);
  clone.insertBefore(meta, clone.firstChild);
  return '<?xml version="1.0" encoding="UTF-8"?>\n' + new XMLSerializer().serializeToString(clone);
}

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) {
      c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
    }
    table[n] = c >>> 0;
  }
  return table;
})();

export function crc32(bytes) {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) {
    c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

export function injectPngTextChunk(pngBuffer, keyword, text) {
  const src = new Uint8Array(pngBuffer);
  const srcDv = new DataView(pngBuffer);
  const encoder = new TextEncoder();
  const decoder = new TextDecoder();
  const kwBytes = encoder.encode(keyword);
  const txtBytes = encoder.encode(text);

  // PNG iTXt chunk: keyword + 0x00 + compressionFlag(0) + compressionMethod(0) + langTag(empty) + 0x00 + translatedKeyword(empty) + 0x00 + UTF-8 text
  const chunkData = new Uint8Array(kwBytes.length + 5 + txtBytes.length);
  chunkData.set(kwBytes, 0);
  chunkData[kwBytes.length] = 0;
  chunkData[kwBytes.length + 1] = 0;
  chunkData[kwBytes.length + 2] = 0;
  chunkData[kwBytes.length + 3] = 0;
  chunkData[kwBytes.length + 4] = 0;
  chunkData.set(txtBytes, kwBytes.length + 5);

  const typeBytes = encoder.encode('iTXt');
  const crcInput = new Uint8Array(4 + chunkData.length);
  crcInput.set(typeBytes, 0);
  crcInput.set(chunkData, 4);
  const crcVal = crc32(crcInput);

  const chunk = new Uint8Array(4 + 4 + chunkData.length + 4);
  const dv = new DataView(chunk.buffer);
  dv.setUint32(0, chunkData.length, false);
  chunk.set(typeBytes, 4);
  chunk.set(chunkData, 8);
  dv.setUint32(8 + chunkData.length, crcVal, false);

  // Locate IEND chunk by scanning PNG chunks
  let iendOffset = Math.max(8, src.length - 12);
  let offset = 8;
  while (offset + 12 <= src.length) {
    const length = srcDv.getUint32(offset, false);
    const type = decoder.decode(src.subarray(offset + 4, offset + 8));
    if (type === 'IEND') {
      iendOffset = offset;
      break;
    }
    offset += 12 + length;
  }

  const out = new Uint8Array(src.length + chunk.length);
  out.set(src.subarray(0, iendOffset), 0);
  out.set(chunk, iendOffset);
  out.set(src.subarray(iendOffset), iendOffset + chunk.length);
  return out.buffer;
}

export function extractPngTextChunk(pngBuffer, keyword) {
  const bytes = new Uint8Array(pngBuffer);
  const dv = new DataView(pngBuffer);
  const decoder = new TextDecoder();
  let offset = 8; // skip 8-byte PNG signature
  while (offset + 12 <= bytes.length) {
    const length = dv.getUint32(offset, false);
    if (offset + 12 + length > bytes.length) break;
    const type = decoder.decode(bytes.subarray(offset + 4, offset + 8));
    if (type === 'iTXt') {
      const data = bytes.subarray(offset + 8, offset + 8 + length);
      const kwEnd = data.indexOf(0);
      if (kwEnd !== -1 && decoder.decode(data.subarray(0, kwEnd)) === keyword) {
        const compFlag = data[kwEnd + 1];
        const langEnd = data.indexOf(0, kwEnd + 3);
        const transEnd = langEnd !== -1 ? data.indexOf(0, langEnd + 1) : -1;
        if (compFlag === 0 && transEnd !== -1) {
          return decoder.decode(data.subarray(transEnd + 1));
        }
      }
    } else if (type === 'tEXt') {
      const data = bytes.subarray(offset + 8, offset + 8 + length);
      const nullIdx = data.indexOf(0);
      if (nullIdx !== -1 && decoder.decode(data.subarray(0, nullIdx)) === keyword) {
        return decoder.decode(data.subarray(nullIdx + 1));
      }
    }
    offset += 12 + length;
  }
  return null;
}

export function exportJson(showToast) {
  const state = getState();
  const blob = new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' });
  triggerDownload(blob, getSafeFilename('json'));
  trackEvent('export_json');
  if (showToast) showToast('Exported JSON file');
}

export function exportSvg(showToast) {
  const svgStr = buildStandaloneSvgString();
  const blob = new Blob([svgStr], { type: 'image/svg+xml;charset=utf-8' });
  triggerDownload(blob, getSafeFilename('svg'));
  trackEvent('export_svg');
  if (showToast) showToast('Exported editable SVG');
}

export function exportPng(showToast) {
  const state = getState();
  const svg = document.getElementById('timeline-svg');
  const w = Number(svg.getAttribute('width')) || LAYOUT.WIDTH;
  const h = Number(svg.getAttribute('height')) || 500;
  const scale = 2;

  const svgStr = buildStandaloneSvgString();
  const svgBlob = new Blob([svgStr], { type: 'image/svg+xml;charset=utf-8' });
  const url = URL.createObjectURL(svgBlob);

  const img = new Image();
  img.onload = () => {
    const canvas = document.createElement('canvas');
    canvas.width = w * scale;
    canvas.height = h * scale;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = getActiveTheme(state).canvasBg;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.scale(scale, scale);
    ctx.drawImage(img, 0, 0, w, h);
    URL.revokeObjectURL(url);

    canvas.toBlob(async (blob) => {
      if (!blob) return;
      const buf = await blob.arrayBuffer();
      const embeddedBuf = injectPngTextChunk(buf, 'MiniPlanData', JSON.stringify(state));
      triggerDownload(new Blob([embeddedBuf], { type: 'image/png' }), getSafeFilename('png'));
      trackEvent('export_png');
      if (showToast) showToast('Exported 2x editable PNG');
    }, 'image/png');
  };
  img.onerror = () => {
    URL.revokeObjectURL(url);
    if (showToast) showToast('Failed to render PNG', true);
  };
  img.src = url;
}

export async function copyShareLink(showToast) {
  try {
    const state = getState();
    const hash = await encodeStateForHash(state);
    const shareUrl = `${window.location.origin}${window.location.pathname}${hash}`;
    if (navigator.clipboard && navigator.clipboard.writeText) {
      await navigator.clipboard.writeText(shareUrl);
    } else {
      const temp = document.createElement('textarea');
      temp.value = shareUrl;
      document.body.appendChild(temp);
      temp.select();
      document.execCommand('copy');
      temp.remove();
    }
    trackEvent('share_link_copied', { compressed: hash.startsWith('#data=z.') });
    if (showToast) showToast('Shareable URL copied to clipboard');
  } catch (e) {
    if (showToast) showToast('Could not copy share link', true);
  }
}

export async function handleImportedFile(file, { onUpdated, showToast }) {
  const name = file.name.toLowerCase();
  try {
    let jsonText = null;
    let format = null;
    if (name.endsWith('.json')) {
      format = 'json';
      jsonText = await file.text();
    } else if (name.endsWith('.svg')) {
      format = 'svg';
      const svgText = await file.text();
      const doc = new DOMParser().parseFromString(svgText, 'image/svg+xml');
      const meta = doc.getElementById('miniplan-data');
      if (meta && meta.textContent) {
        jsonText = meta.textContent;
      }
    } else if (name.endsWith('.png')) {
      format = 'png';
      const buf = await file.arrayBuffer();
      jsonText = extractPngTextChunk(buf, 'MiniPlanData');
    }

    if (!jsonText) {
      if (showToast) showToast('No MiniPlan data found in that file', true);
      return;
    }

    const parsed = JSON.parse(jsonText);
    if (!validateState(parsed)) {
      if (showToast) showToast('Invalid roadmap format', true);
      return;
    }

    pushUndo();
    setState(normalizeState(parsed));
    if (onUpdated) onUpdated();
    if (format) trackEvent('file_imported', { format });
    if (showToast) showToast(`Restored roadmap from ${file.name}`);
  } catch (err) {
    console.error(err);
    if (showToast) showToast('Failed to import file', true);
  }
}
