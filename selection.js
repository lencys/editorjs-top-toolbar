import { readMark, selectionRanges } from 'editorjs-color-palette';

export const marks = {
  bold: 'b,strong',
  italic: 'i,em',
  underline: 'u',
  strikethrough: 's,strike,del',
  superscript: 'sup',
  subscript: 'sub',
  inlineCode: 'code',
  link: 'a',
};

const editable = '[contenteditable="true"],[contenteditable=""]';
const formatting = Object.values(marks).join(',');

/**
 * Capture editable ranges before a toolbar button or menu takes focus.
 * @param {HTMLElement} root Editor container.
 * @returns {{el: Element, ranges: Range[]}|null} A caret has no selected ranges.
 */
export function capture(root) {
  let selection = root.ownerDocument.getSelection();

  if (!selection?.rangeCount) return null;

  if (!root.contains(selection.anchorNode) || !root.contains(selection.focusNode)) return null;

  let range = selection.getRangeAt(0);
  let el =
    range.startContainer.nodeType === Node.ELEMENT_NODE ? range.startContainer : range.startContainer.parentElement;

  if (!el.closest('.ce-block')) return null;

  let field = el.closest(editable);
  let ranges = selection.isCollapsed ? [] : selectionRanges(field?.contains(range.endContainer) ? field : root);
  return { el, ranges };
}

/**
 * Split a selection into editable text slices across fields and nested marks.
 * @param {Range[]} ranges Selection in document order.
 * @returns {Array<{node: Text, start: number, end: number}>} Offsets within each text node.
 */
export function fragments(ranges) {
  let result = [];
  let seen = new Set();

  for (let range of ranges) {
    if (range.collapsed || !range.commonAncestorContainer.isConnected) continue;
    let root = range.commonAncestorContainer;
    let walker = root.ownerDocument.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    let node = root.nodeType === Node.TEXT_NODE ? root : walker.nextNode();

    for (; node; node = walker.nextNode()) {
      if (seen.has(node) || !node.parentElement?.isContentEditable || !range.intersectsNode(node)) continue;

      let start = node === range.startContainer ? range.startOffset : 0;
      let end = node === range.endContainer ? range.endOffset : node.length;
      if (start >= end) continue;

      seen.add(node);
      result.push({ node, start, end });
    }
  }

  return result;
}

/**
 * Find an inline ancestor without crossing the editable field boundary.
 * @param {Text} node Selected text.
 * @param {Function} matches Predicate for the desired mark.
 * @returns {Element|null} Innermost matching element.
 */
function ancestor(node, matches) {
  for (
    let el = node.parentElement;
    el?.isContentEditable && !el.hasAttribute('contenteditable');
    el = el.parentElement
  ) {
    if (matches(el)) return el;
  }
  return null;
}

/**
 * Compute toggle state for the whole selection, including mixed formatting.
 * @param {object[]} parts Text slices from fragments().
 * @returns {Record<string, boolean>} Active toolbar controls.
 */
export function markState(parts) {
  let state = {};
  for (let [key, selector] of Object.entries(marks)) {
    state[key] = parts.length > 0 && parts.every(({ node }) => ancestor(node, (el) => el.matches(selector)));
  }

  state.colorPalette = parts.some(({ node }) => ancestor(node, readMark));
  return state;
}

/**
 * Only prefill a shared URL, but allow unlinking any links in a mixed selection.
 * @param {Range[]} ranges Selected editable fields.
 * @returns {{href: string, canUnlink: boolean}} Link form state.
 */
export function linkState(ranges) {
  let urls = new Set(fragments(ranges).map(({ node }) => node.parentElement.closest('a')?.getAttribute('href')));
  let [href] = urls;

  return { href: urls.size === 1 && href ? href : '', canUnlink: [...urls].some(Boolean) };
}

/**
 * Split the enclosing branch so that unselected siblings retain their marks.
 * @param {Text} node Isolated text to unwrap.
 * @param {Function} matches Predicate for marks to remove.
 * @returns {void}
 */
function unwrap(node, matches) {
  let mark;

  while ((mark = ancestor(node, matches))) {
    for (let child = node; child !== mark; child = child.parentElement) {
      let parent = child.parentElement;

      if (child.previousSibling) {
        let before = parent.cloneNode(false);
        while (parent.firstChild !== child) before.append(parent.firstChild);
        parent.before(before);
      }

      if (child.nextSibling) {
        let after = parent.cloneNode(false);
        while (child.nextSibling) after.append(child.nextSibling);
        parent.after(after);
      }
    }

    mark.replaceWith(...mark.childNodes);
  }
}

/**
 * Accept the same absolute URL schemes from the popup and the public API.
 * @param {string} value Link destination.
 * @returns {boolean} Whether the URL is allowed.
 */
export function validLink(value) {
  return /^(https?:\/\/|mailto:)\S+$/i.test(value) && URL.canParse(value);
}

/**
 * Toggle a mark on the selected characters and restore the resulting selection.
 * @param {object[]} parts Selected text slices.
 * @param {string} key Inline command.
 * @param {string|null} value Link URL or null to unlink.
 * @returns {void}
 * @throws {TypeError} For unsupported link destinations.
 */
export function format(parts, key, value) {
  if (key === 'link' && value !== null && !validLink(value)) throw new TypeError('Invalid link');

  let selector = marks[key];
  let matches = (el) => el.matches(selector);
  let remove = key === 'link' ? value === null : selector && parts.every(({ node }) => ancestor(node, matches));
  let fields = new Set();

  for (let part of parts) {
    let { node, start, end } = part;

    if (end < node.length) node.splitText(end);

    if (start) node = node.splitText(start);

    part.node = node;
    fields.add(node.parentElement.closest(editable));

    if (key === 'clearFormatting') {
      unwrap(node, (el) => el.matches(formatting) || readMark(el));
      continue;
    }

    if (key === 'link' || remove) unwrap(node, matches);

    if (remove || ancestor(node, matches)) continue;

    if (key === 'subscript' || key === 'superscript') unwrap(node, (el) => el.matches('sup,sub'));

    let mark = node.ownerDocument.createElement(selector.split(',')[0]);
    if (key === 'underline') mark.className = 'cdx-underline';

    if (key === 'link') mark.setAttribute('href', value);

    // APPEND
    node.before(mark);
    mark.append(node);
  }

  let first = parts[0].node;
  let last = parts.at(-1).node;
  first.ownerDocument.getSelection().setBaseAndExtent(first, 0, last, last.length);
  for (let field of fields) field.dispatchEvent(new InputEvent('input', { bubbles: true }));
}
