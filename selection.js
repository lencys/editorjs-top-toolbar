import { readMark, selectionRanges } from 'editorjs-color-palette';

export const marks = {
  bold: 'b,strong',
  italic: 'i,em',
  underline: 'u',
  strikethrough: 's,strike,del',
  superscript: 'sup',
  subscript: 'sub',
  inlineCode: 'code',
  link: 'a'
};

const editable = '[contenteditable="true"],[contenteditable=""]';
const formatting = Object.values(marks).join(',');

/** Save native ranges before an input, menu or toolbar button takes focus. */
export function capture(root) {
  const selection = root.ownerDocument.getSelection();
  if (!selection?.rangeCount || !root.contains(selection.anchorNode) ||
      !root.contains(selection.focusNode)) return null;

  const range = selection.getRangeAt(0);
  const el = range.startContainer.nodeType === Node.ELEMENT_NODE
    ? range.startContainer
    : range.startContainer.parentElement;

  if (!el.closest('.ce-block')) return null;
  const field = el.closest(editable);
  const ranges = selection.isCollapsed ? [] : selectionRanges(field?.contains(range.endContainer) ? field : root);
  return { el, ranges };
}

/** A range can cross several nested marks, blocks and editable fields. */
export function fragments(ranges) {
  const result = [];
  const seen = new Set();

  for (const range of ranges) {
    if (range.collapsed || !range.commonAncestorContainer.isConnected) continue;
    const root = range.commonAncestorContainer;
    const walker = root.ownerDocument.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    let node = root.nodeType === Node.TEXT_NODE ? root : walker.nextNode();

    for (; node; node = walker.nextNode()) {
      if (seen.has(node) || !node.parentElement?.isContentEditable || !range.intersectsNode(node)) continue;

      const start = node === range.startContainer ? range.startOffset : 0;
      const end = node === range.endContainer ? range.endOffset : node.length;
      if (start >= end) continue;

      seen.add(node);
      result.push({ node, start, end });
    }
  }

  return result;
}

function ancestor(node, matches) {
  for (let el = node.parentElement; el?.isContentEditable && !el.hasAttribute('contenteditable'); el = el.parentElement) {
    if (matches(el)) return el;
  }
  return null;
}

function marked({ node }, selector) {
  return Boolean(ancestor(node, el => el.matches(selector)));
}

export function markState(parts) {
  const state = {};
  for (const [key, selector] of Object.entries(marks)) {
    state[key] = parts.length > 0 && parts.every(part => marked(part, selector));
  }
  state.colorPalette = parts.some(({ node }) => ancestor(node, readMark));
  return state;
}

/** Isolate one leaf in its own branch so both unselected edges keep their formatting. */
function unwrap(node, matches) {
  let mark;
  while ((mark = ancestor(node, matches))) {
    for (let child = node; child !== mark; child = child.parentElement) {
      const parent = child.parentElement;
      if (child.previousSibling) {
        const before = parent.cloneNode(false);
        while (parent.firstChild !== child) before.append(parent.firstChild);
        parent.before(before);
      }

      if (child.nextSibling) {
        const after = parent.cloneNode(false);
        while (child.nextSibling) after.append(child.nextSibling);
        parent.after(after);
      }
    }
    mark.replaceWith(...mark.childNodes);
  }
}

export function validLink(value) {
  try {
    return ['https:', 'http:', 'mailto:'].includes(new URL(value).protocol);
  } catch {
    return false;
  }
}

/** Toggle a mark over exactly the selected characters. A mixed selection becomes uniform. */
export function format(ranges, key, value) {
  const parts = fragments(ranges);
  if (!parts.length) return;
  if (key === 'link' && value !== null && !validLink(value)) throw new TypeError('Invalid link');

  const selector = marks[key];
  const remove = key === 'link' ? value === null : selector && parts.every(part => marked(part, selector));
  const fields = new Set();

  for (const part of parts) {
    let { node, start, end } = part;
    if (end < node.length) node.splitText(end);
    if (start) node = node.splitText(start);
    part.node = node;
    fields.add(node.parentElement.closest(editable));

    if (key === 'clearFormatting') {
      unwrap(node, el => el.matches(formatting) || readMark(el));
      continue;
    }

    if (key === 'link' || remove) unwrap(node, el => el.matches(selector));
    if (remove || marked(part, selector)) continue;
    if (key === 'subscript' || key === 'superscript') unwrap(node, el => el.matches('sup,sub'));

    const mark = node.ownerDocument.createElement(selector.split(',')[0]);
    if (key === 'underline') mark.className = 'cdx-underline';
    if (key === 'link') mark.setAttribute('href', value.trim());
    node.before(mark);
    mark.append(node);
  }

  const first = parts[0].node;
  const last = parts.at(-1).node;
  first.ownerDocument.getSelection().setBaseAndExtent(first, 0, last, last.length);
  for (const field of fields) field.dispatchEvent(new InputEvent('input', { bubbles: true }));
}
