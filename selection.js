import { readMark, selectionRanges } from 'editorjs-color-palette';

export const marks = {
  bold: 'b,strong',
  italic: 'i,em',
  underline: 'u',
  strikethrough: 's,strike,del,span.cdx-strikethrough',
  superscript: 'sup',
  subscript: 'sub',
  inlineCode: 'code',
  link: 'a',
};

const editable = '[contenteditable="true"],[contenteditable=""]';
const formatting = Object.values(marks).join(',');

/**
 * Keep nested editors outside the parent's saved selection.
 * @param {HTMLElement} root Active Editor.js root.
 * @param {Range} range Browser range to check.
 * @returns {boolean} Whether the selection belongs exclusively to this editor.
 */
export function ownsRange(root, range) {
  for (let node of [range.startContainer, range.endContainer]) {
    let element = node.nodeType === Node.ELEMENT_NODE ? node : node.parentElement;
    if (element?.closest('.codex-editor') !== root) return false;
  }

  let container = range.commonAncestorContainer;
  if (container.nodeType === Node.ELEMENT_NODE) {
    for (let nested of container.querySelectorAll('.codex-editor')) {
      if (range.intersectsNode(nested)) return false;
    }
  }

  return true;
}

/**
 * Capture editable ranges before a toolbar button or menu takes focus.
 * @param {HTMLElement} root Editor container.
 * @returns {{el: Element, ranges: Range[], range: Range|null}|null} A caret has no selected ranges.
 */
export function capture(root) {
  let selection = root.ownerDocument.getSelection();

  if (!selection?.rangeCount) return null;

  let range = selection.getRangeAt(0);
  if (!ownsRange(root, range)) return null;
  let el =
    range.startContainer.nodeType === Node.ELEMENT_NODE ? range.startContainer : range.startContainer.parentElement;

  if (el.closest('.ce-block')?.closest('.codex-editor') !== root) return null;

  let field = el.closest(editable);
  let ranges = selection.isCollapsed ? [] : selectionRanges(field?.contains(range.endContainer) ? field : root);
  ranges = ranges.filter((part) => {
    let node = part.startContainer;
    let input = node.nodeType === Node.ELEMENT_NODE ? node : node.parentElement;
    return (
      !input.closest('[hidden]') &&
      part
        .toString()
        .replace(/[\u200B\uFEFF]/g, '')
        .trim()
    );
  });

  return { el, ranges, range: field || ranges.length ? range.cloneRange() : null };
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
 * @param {Node} node Text or caret container.
 * @param {Function} matches Predicate for the desired mark.
 * @returns {Element|null} Innermost matching element.
 */
function ancestor(node, matches) {
  for (
    let el = node.nodeType === Node.ELEMENT_NODE ? node : node.parentElement;
    el?.isContentEditable && !el.hasAttribute('contenteditable');
    el = el.parentElement
  ) {
    if (matches(el)) return el;
  }
  return null;
}

/**
 * Detect explicit marks and inherited bold in headings and table headers.
 * @param {Node} node Text or caret container.
 * @param {string} key Inline command.
 * @returns {boolean} Whether the mark applies here.
 */
function marked(node, key) {
  if (ancestor(node, (el) => el.matches(marks[key]))) return true;

  let el = node.nodeType === Node.ELEMENT_NODE ? node : node.parentElement;
  return key === 'bold' && Number(el.ownerDocument.defaultView.getComputedStyle(el).fontWeight) >= 600;
}

/**
 * Ignore whitespace-only runs at formatting boundaries, without dropping them from edits.
 * @param {object} part Selected text slice.
 * @returns {boolean} Whether this slice contains visible text.
 */
function visible({ node, start, end }) {
  return !!node.data
    .slice(start, end)
    .replace(/[\u200B\uFEFF]/g, '')
    .trim();
}

/**
 * Report the active marks without moving focus or changing the saved selection.
 * @param {object[]} parts Selected text slices.
 * @param {Range|null} caret Optional collapsed range, independent of actionable ranges.
 * @returns {Record<string, boolean>} Active toolbar controls.
 */
export function markState(parts, caret) {
  let nodes = parts.filter(visible).map(({ node }) => node);
  let state = {};
  let live = false;

  if (!parts.length && caret?.collapsed && caret.startContainer.isConnected) {
    let node = caret.startContainer;
    let el = node.nodeType === Node.ELEMENT_NODE ? node : node.parentElement;
    if (el?.isContentEditable) {
      nodes.push(node);
      let selection = el.ownerDocument.getSelection();
      live = selection?.isCollapsed && selection.anchorNode === node && selection.anchorOffset === caret.startOffset;
    }
  }

  for (let key of Object.keys(marks)) {
    // At a live caret a keyboard toggle can precede the first typed character.
    if (live && ['bold', 'italic', 'underline', 'superscript', 'subscript'].includes(key)) {
      state[key] = nodes[0].ownerDocument.queryCommandState(key);
    } else {
      state[key] = nodes.length > 0 && nodes.every((node) => marked(node, key));
    }
  }

  state.colorPalette = nodes.some((node) => ancestor(node, readMark));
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
    // Split only the removed mark. Cloning the entire path would split links and annotations.
    for (let child = node; child !== mark; child = child.parentElement) {
      for (let side of ['before', 'after']) {
        if (side === 'before' ? !child.previousSibling : !child.nextSibling) continue;

        let outside = node.ownerDocument.createRange();
        outside.selectNodeContents(child.parentElement);
        if (side === 'before') outside.setEndBefore(child);
        else outside.setStartAfter(child);

        outside.surroundContents(mark.cloneNode(false));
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
 * Format saved ranges when a host owns command history and the toolbar is optional.
 * @param {Range[]} ranges Selected portions of editable fields from a single editor.
 * @param {string} key Inline command or clearFormatting.
 * @param {object} [options] Mark class, custom wrapping or clearing policy.
 * @param {string} [options.className] Class required by the registered inline tool.
 * @param {Function} [options.wrap] Wrap one isolated text node via an inline tool's Range API.
 * @param {boolean} [options.preserveLinks] Leave links intact when clearing marks.
 * @param {boolean} [options.preserveColors] Leave colors intact when clearing marks.
 * @returns {boolean} Whether a supported command had editable text to format.
 */
export function formatSelection(ranges, key, options = {}) {
  if (key === 'link' || (!Object.hasOwn(marks, key) && key !== 'clearFormatting')) return false;

  let parts = fragments(ranges);
  if (!parts.length) return false;

  format(parts, key, undefined, options);
  return true;
}

/**
 * Toggle a mark on the selected characters and restore the resulting selection.
 * @param {object[]} parts Selected text slices.
 * @param {string} key Inline command.
 * @param {string|null} value Link URL or null to unlink.
 * @param {object} [options] Host formatting options.
 * @returns {void}
 * @throws {TypeError} For unsupported link destinations.
 */
export function format(parts, key, value, options = {}) {
  if (key === 'link' && value !== null && !(options.validate ?? validLink)(value)) throw new TypeError('Invalid link');

  let selector = marks[key];
  let matches = (el) => el.matches(selector);
  let selected = parts.filter(visible);
  let remove =
    key === 'link' ? value === null : selector && selected.length && selected.every(({ node }) => marked(node, key));
  let fields = new Set();

  for (let part of parts) {
    let { node, start, end } = part;

    if (end < node.length) node.splitText(end);

    if (start) node = node.splitText(start);

    part.node = node;
    fields.add(node.parentElement.closest(editable));

    if (key === 'clearFormatting') {
      unwrap(node, (el) => {
        if (options.preserveLinks && el.matches('a')) return false;

        return el.matches(formatting) || (!options.preserveColors && readMark(el));
      });
      continue;
    }

    if (key === 'link' || remove) unwrap(node, matches);

    if (remove || marked(node, key)) continue;

    if (key === 'subscript' || key === 'superscript') unwrap(node, (el) => el.matches('sup,sub'));

    if (options.wrap) {
      let range = node.ownerDocument.createRange();
      range.selectNode(node);
      options.wrap(range);
      continue;
    }

    let mark = node.ownerDocument.createElement(selector.split(',')[0]);
    if (options.className) mark.className = options.className;
    else if (key === 'underline') mark.className = 'cdx-underline';

    if (key === 'link') mark.setAttribute('href', value);

    // APPEND
    node.before(mark);
    mark.append(node);

    // Keep a mixed selection in one run without merging links or different attributes.
    if (key !== 'link') {
      let previous = mark.previousSibling;
      let next = mark.nextSibling;
      let template = mark.cloneNode(false);
      if (template.isEqualNode(previous?.cloneNode(false))) {
        mark.prepend(...previous.childNodes);
        previous.remove();
      }
      if (template.isEqualNode(next?.cloneNode(false))) {
        mark.append(...next.childNodes);
        next.remove();
      }
    }
  }

  // Older strikethrough tools stored spans. Preserve the unselected edges when saving with a newer tool.
  if (key === 'strikethrough' && options.className) {
    for (let field of fields) {
      for (let legacy of field.querySelectorAll('span.cdx-strikethrough, strike')) {
        let mark = field.ownerDocument.createElement('s');
        mark.className = options.className;
        mark.append(...legacy.childNodes);
        legacy.replaceWith(mark);
      }
    }
  }

  let first = parts[0].node;
  let last = parts.at(-1).node;
  first.ownerDocument.getSelection().setBaseAndExtent(first, 0, last, last.length);
  for (let field of fields) field.dispatchEvent(new InputEvent('input', { bubbles: true }));
}
