// Safe markdown -> HTML rendering, ported from SBOne's
// packages/shared/src/markdown/index.ts (marked + DOMPurify, no DB/React
// deps). renderMarkdownSafely's actual pipeline mirrors SBOne's RichView
// (packages/editor/src/RichView.tsx) — the in-app markdown VIEWER — not the
// shared module's own renderMarkdownSafely, which is written for PDF/report
// generation. The two differ in one important way: RichView deliberately
// does NOT run normalizeStepList by default (that pass force-renumbers every
// list, including authored bullet lists, into "1. 2. 3." — RichView's own
// comment calls this out as the cause of a real bug, "authored bullet points
// displaying as numbers in the finding view"). It's opt-in there
// (`reportFormat` prop) for previewing how a report will render. This file
// previously ran normalizeStepList unconditionally, which is why the same
// markdown could render differently here than in SBOne's actual UI —
// normalizeStepList is kept below (completed to full parity) but is no
// longer called by default, matching RichView's real behavior.
// stripGuidanceComments, which the earlier port dropped as "report-only", is
// actually applied unconditionally by RichView too — restored here for the
// same reason (harmless no-op on content that has no `<!-- -->` markers,
// which is the common case here, but keeps this a faithful port).

import DOMPurify from 'isomorphic-dompurify';
import { marked } from 'marked';
import { normalizeUploadUrls } from '@/lib/upload-url';

// A top-level list-item marker at column 0: "- ", "* ", "+ ", "1. ", "2) ".
const LIST_MARKER = /^(\s*)([-*+]|\d+[.)])\s+(.*)$/;
const FENCE = /^\s*(```|~~~)/;

const MD_HAS_NEWLINE = /\n/;
const MD_LEADING_BLOCK = /^\s*(?:[-*+]\s|\d+[.)]\s|#{1,6}\s|>\s|```|~~~)/;

export function isBlockMarkdown(text: string): boolean {
  return MD_HAS_NEWLINE.test(text) || MD_LEADING_BLOCK.test(text);
}

// Opener: optional backslash / `&lt;` entity, then `<!--`. Closer: `-->` OR
// the tiptap-mangled `→` (RIGHTWARDS ARROW) OR an `&gt;`-ended close.
// Only relevant for content that round-tripped through a rich-text editor
// (not this app's plain-textarea MarkdownInput) — kept for parity, harmless
// no-op otherwise.
const GUIDANCE_COMMENT = /\\?(?:&lt;|<)!--[\s\S]*?(?:--\s*(?:>|&gt;)|→)/g;

export function stripGuidanceComments(text: string): string {
  if (!text.includes('!--')) return text;
  return text
    .replace(GUIDANCE_COMMENT, '')
    .replace(/[ \t]+$/gm, '')
    .replace(/\n{3,}/g, '\n\n')
    .replace(/^\s+/, '')
    .replace(/\s+$/, '');
}

/**
 * Rewrites mixed-marker (-, *, +, digits) step lists into a clean sequential
 * ordered list and indents unindented continuation lines under their parent
 * step. Leaves already-clean ordered lists, pure bullet lists, single-line
 * text, and fenced code blocks untouched. NOT called by default (see file
 * header) — exported for parity / future opt-in use (e.g. a "clean up this
 * pasted list" action), same as SBOne's report-preview mode.
 */
export function normalizeStepList(text: string): string {
  const lines = text.split('\n');
  if (lines.length === 1) return text;

  let markerCount = 0;
  let hasDash = false;
  let hasDigit = false;
  let inFence = false;

  for (const line of lines) {
    if (FENCE.test(line)) {
      inFence = !inFence;
      continue;
    }
    if (inFence) continue;
    const m = LIST_MARKER.exec(line);
    if (m && m[1] === '') {
      markerCount++;
      if (/[-*+]/.test(m[2]!)) hasDash = true;
      else hasDigit = true;
    }
  }

  if (markerCount < 2) return text;
  // A pure bullet list reflects the author's intent to render bullets —
  // never renumber dashes into an ordered list.
  if (hasDash && !hasDigit) return text;
  const hasMixedMarkers = hasDash && hasDigit;

  // Already a clean sequential ordered list (1, 2, 3, …) with no dash
  // markers and no continuation lines that need indenting — leave untouched.
  if (!hasMixedMarkers && hasDigit) {
    let seq = 1;
    let clean = true;
    let hasContinuation = false;
    inFence = false;
    let insideItem = false;
    for (const line of lines) {
      if (FENCE.test(line)) {
        inFence = !inFence;
        continue;
      }
      if (inFence) continue;
      const m = LIST_MARKER.exec(line);
      if (m && m[1] === '') {
        const num = parseInt(m[2]!, 10);
        if (num !== seq) {
          clean = false;
          break;
        }
        seq++;
        insideItem = true;
      } else if (insideItem && line.trim() !== '' && !line.startsWith('   ')) {
        hasContinuation = true;
      } else if (line.trim() === '') {
        insideItem = false;
      }
    }
    if (clean && !hasContinuation) return text;
  }

  const result: string[] = [];
  let step = 0;
  inFence = false;
  let afterBlankGap = false;

  for (const line of lines) {
    if (FENCE.test(line)) {
      inFence = !inFence;
      result.push(line);
      continue;
    }
    if (inFence) {
      result.push(line);
      continue;
    }
    if (line.trim() === '') {
      if (step > 0) afterBlankGap = true;
      result.push(line);
      continue;
    }
    if (afterBlankGap) {
      result.push(line);
      continue;
    }
    const m = LIST_MARKER.exec(line);
    if (m && m[1] === '') {
      step++;
      result.push(`${step}. ${m[3]}`);
    } else if (step > 0) {
      result.push(`   ${line}`);
    } else {
      result.push(line);
    }
  }

  return result.join('\n');
}

marked.setOptions({ gfm: true, breaks: true, pedantic: false });

// Same conservative allow-list as SBOne's RichView: inline marks + headings +
// lists + code blocks + links + tables + task-list checkboxes + images.
const ALLOWED_TAGS = [
  'a', 'p', 'br', 'strong', 'em', 's', 'del',
  'code', 'pre', 'blockquote',
  'ul', 'ol', 'li',
  'h1', 'h2', 'h3', 'h4', 'h5', 'h6',
  'hr', 'span',
  'table', 'thead', 'tbody', 'tr', 'th', 'td',
  'input', // task-list checkboxes
  'img',
];
const ALLOWED_ATTR = [
  'href', 'title', 'target', 'rel',
  'type', 'checked', 'disabled',
  'class', 'src', 'alt', 'width', 'height',
];

export function renderMarkdownSafely(text: string): string {
  // Repair legacy absolute upload URLs (host baked in at upload time) so
  // screenshots render regardless of which host/IP the app is opened from.
  const cleaned = normalizeUploadUrls(stripGuidanceComments(text));
  const html = isBlockMarkdown(cleaned)
    ? (marked.parse(cleaned, { async: false }) as string)
    : (marked.parseInline(cleaned, { async: false }) as string);

  // Harden every link before sanitizing (SBOne's RichView does the same via
  // an afterSanitizeAttributes hook) so pasted meeting-note URLs can't do a
  // reverse-tabnabbing handoff to the opened tab.
  DOMPurify.addHook('afterSanitizeAttributes', (node) => {
    if (node.nodeName === 'A') {
      node.setAttribute('rel', 'noopener noreferrer');
      if (!node.getAttribute('target')) node.setAttribute('target', '_blank');
    }
  });
  const clean = DOMPurify.sanitize(html, {
    ALLOWED_TAGS,
    ALLOWED_ATTR,
  });
  DOMPurify.removeHook('afterSanitizeAttributes');

  return clean;
}

// ── Label emphasis (ported for parity, not wired into any call site here) ──
// SBOne applies this to report finding-body sections (Background,
// Description, PoC, Impact, Remediation) to auto-bold short colon-ended
// "Label:" lines without requiring authors to type ** markers. Not applied
// to renderMarkdownSafely by default — it's a stylistic choice specific to
// that structured-section format, not a general markdown-correctness fix,
// and would change how existing plain descriptions/briefings render. Kept
// available (renderLabelledMarkdown) in case a future feature wants it for a
// similarly structured section. Runs on already-sanitised HTML and only
// inserts <strong>…</strong> around existing text, so it can never
// reintroduce markup DOMPurify stripped.
const LABEL_MAX = 120;

// Locate the FIRST colon that is OUTSIDE any "(...)" — a colon nested inside
// parens is data (e.g. "Note (see: ref)"), not the label delimiter.
function findLabelColon(text: string): number {
  let depth = 0;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (ch === '(') depth++;
    else if (ch === ')') depth = depth > 0 ? depth - 1 : 0;
    else if (ch === ':' && depth === 0) return i;
  }
  return -1;
}

function boldIfShortLabel(seg: string): string {
  const text = seg.trim();
  if (!text || text.length > LABEL_MAX) return seg;
  if (!text.endsWith(':')) return seg;
  if (/[<>]/.test(text)) return seg;
  const labelColon = findLabelColon(text);
  if (labelColon === -1) return seg;
  if (labelColon !== text.length - 1) {
    return `<strong>${text.slice(0, labelColon + 1)}</strong>${text.slice(labelColon + 1)}`;
  }
  return `<strong>${text}</strong>`;
}

function boldPointerLead(leadText: string): string {
  if (/[<>]/.test(leadText)) return leadText;
  const trimmed = leadText.replace(/\s+$/, '');
  const labelColon = findLabelColon(trimmed);
  if (labelColon === -1) return leadText;
  if (labelColon === trimmed.length - 1) {
    const lead = leadText.slice(0, trimmed.length);
    const trail = leadText.slice(trimmed.length);
    return `<strong>${lead}</strong>${trail}`;
  }
  return `<strong>${leadText.slice(0, labelColon + 1)}</strong>${leadText.slice(labelColon + 1)}`;
}

function splitPointerLead(inner: string): [string, string] {
  const m = inner.search(/<br\s*\/?>|<[a-z!/]/i);
  if (m === -1) return [inner, ''];
  return [inner.slice(0, m), inner.slice(m)];
}

export function emphasiseLabels(safeHtml: string): string {
  let html = safeHtml.replace(/<p>([\s\S]*?)<\/p>/g, (_match, inner: string) => {
    const segments = inner.split(/<br\s*\/?>/);
    const processed = segments.map((seg: string) => boldIfShortLabel(seg));
    return `<p>${processed.join('<br>')}</p>`;
  });

  html = html.replace(/<li>([\s\S]*?)<\/li>/g, (_match, inner: string) => {
    if (inner.startsWith('<p>')) {
      const processedInner = inner.replace(/<p>([\s\S]*?)<\/p>/g, (_pm, pInner: string) => {
        const [lead, rest] = splitPointerLead(pInner);
        const boldedLead = boldPointerLead(lead);
        return `<p>${boldedLead}${rest}</p>`;
      });
      return `<li>${processedInner}</li>`;
    }
    const [lead, rest] = splitPointerLead(inner);
    const boldedLead = boldPointerLead(lead);
    return `<li>${boldedLead}${rest}</li>`;
  });

  return html;
}

export function renderLabelledMarkdown(text: string): string {
  return emphasiseLabels(renderMarkdownSafely(text));
}
