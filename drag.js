/**
 * Identify an editable field inside an Editor.js block, excluding block controls.
 * @param {Element} target Element under the pointer.
 * @returns {HTMLElement|null} The field containing the text or null outside editable content.
 */
function field(target) {
  if (!target.isContentEditable || !target.closest('.ce-block')) return null;

  return target.closest('[contenteditable]');
}

/**
 * Preserve native text selection within a field and extend it across editable fields
 * without letting Editor.js turn the drag into a whole-block selection.
 * @param {HTMLElement} root Container of the editor being controlled.
 * @param {AbortSignal} signal Toolbar lifetime used to release all drag listeners.
 * @returns {void}
 */
export function enableTextDrag(root, signal) {
  let doc = root.ownerDocument;
  let origin = null;
  let manual = false;

  /**
   * Track a single primary mouse press that starts on editable text.
   * @param {MouseEvent} event Mouse down inside this editor.
   * @returns {void}
   */
  function start(event) {
    origin = null;

    if (event.button !== 0 || event.detail !== 1 || event.defaultPrevented) return;
    if (event.target.closest('.codex-editor') !== root) return;

    origin = field(event.target);
    manual = false;
    // In Firefox the native drag can overwrite a selection extended into a different editing host.
    if (
      !origin ||
      !doc.defaultView.navigator.userAgent.includes('Firefox/') ||
      event.shiftKey ||
      event.ctrlKey ||
      event.metaKey ||
      event.altKey
    )
      return;

    let point = doc.caretPositionFromPoint(event.clientX, event.clientY);
    if (!point || !origin.contains(point.offsetNode)) return;
    manual = true;
    event.preventDefault();
    origin.focus({ preventScroll: true });
    doc.getSelection().collapse(point.offsetNode, point.offset);
  }

  /**
   * Prevent the document-level block selector from claiming a text drag.
   * @param {MouseEvent} event Mouse transition inside this editor.
   * @returns {void}
   */
  function enter(event) {
    if (!origin || !(event.buttons & 1)) return;

    let block = event.target.closest('.ce-block');
    if (block && !block.contains(event.relatedTarget)) event.stopPropagation();
  }

  /**
   * Extend the native selection to the pointer while retaining its original anchor.
   * @param {MouseEvent} event Mouse movement during selection.
   * @returns {void}
   */
  function extend(event) {
    if (!origin || !(event.buttons & 1) || (!manual && origin.contains(event.target))) return;

    let destination = field(event.target);
    if (!destination || destination.closest('.codex-editor') !== origin.closest('.codex-editor')) return;

    let selection = doc.getSelection();
    if (!origin.contains(selection.anchorNode)) return;

    let point = doc.caretPositionFromPoint(event.clientX, event.clientY);
    if (!point || !destination.contains(point.offsetNode)) return;

    event.preventDefault();
    selection.setBaseAndExtent(selection.anchorNode, selection.anchorOffset, point.offsetNode, point.offset);
  }

  /**
   * Release the anchor on mouseup, native drag and drop, or window focus loss.
   * @returns {void}
   */
  function stop() {
    origin = null;
  }

  root.addEventListener('mousedown', start, { signal });
  root.addEventListener('mouseover', enter, { signal });
  root.addEventListener('mousemove', extend, { signal });
  root.addEventListener('dragstart', stop, { signal });
  doc.addEventListener('mouseup', stop, { capture: true, signal });
  doc.defaultView.addEventListener('blur', stop, { signal });
}
