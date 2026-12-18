/**
 * Editor.js turns a drag between blocks into a whole-block selection. Let the
 * browser handle selection within each field, and bridge the editable boundary
 * only when a text drag actually reaches another field of this editor.
 */
export function enableTextDrag(root, signal) {
  const doc = root.ownerDocument;
  let origin = null;

  function stop() {
    origin = null;
  }

  function field(target) {
    if (!target.isContentEditable || !target.closest('.ce-block')) return null;
    return target.closest('[contenteditable]');
  }

  root.addEventListener('mousedown', event => {
    stop();
    if (event.button !== 0 || event.detail !== 1 || event.defaultPrevented) return;
    origin = field(event.target);
  }, { signal });

  // Prevent the document-level block selector from claiming this transition.
  root.addEventListener('mouseover', event => {
    if (!origin || !(event.buttons & 1)) return;
    const block = event.target.closest('.ce-block');
    if (block && !block.contains(event.relatedTarget)) event.stopPropagation();
  }, { signal });

  root.addEventListener('mousemove', event => {
    if (!origin || !(event.buttons & 1) || origin.contains(event.target)) return;
    const destination = field(event.target);
    if (!destination || destination.closest('.codex-editor') !== origin.closest('.codex-editor')) return;

    const selection = doc.getSelection();
    if (!origin.contains(selection.anchorNode)) return;
    const point = doc.caretPositionFromPoint(event.clientX, event.clientY);
    if (!point || !destination.contains(point.offsetNode)) return;

    event.preventDefault();
    selection.setBaseAndExtent(selection.anchorNode, selection.anchorOffset, point.offsetNode, point.offset);
  }, { signal });

  doc.addEventListener('mouseup', stop, { capture: true, signal });
  root.addEventListener('dragstart', stop, { signal });
  doc.defaultView.addEventListener('blur', stop, { signal });
}
