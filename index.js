import { capture, fragments, linkState } from './selection.js';
import { controlState, defaultItems, enabledControls, execute, groupsFor, labels, menus } from './commands.js';
import { enableTextDrag } from './drag.js';
import History from './history.js';
import Popup from './popup.js';
import DefaultRenderer from './renderer.js';

export { DefaultRenderer };
export { formatSelection } from './selection.js';
export { getSelectionState } from './commands.js';
export { default as ColorPalette } from 'editorjs-color-palette';

/** Optional block tune for text alignment in edit and read-only views. */
export class Alignment {
  static isTune = true;

  /**
   * Load the saved alignment for this block.
   * @param {object} options Editor.js tune data.
   */
  constructor({ data }) {
    this.alignment = ['center', 'right'].includes(data?.alignment) ? data.alignment : 'left';
  }

  /**
   * Apply the alignment in both editing and read-only views.
   * @param {HTMLElement} content Block content.
   * @returns {HTMLElement} Aligned content.
   */
  wrap(content) {
    content.dataset.ettAlignment = this.alignment;
    content.style.textAlign = this.alignment;
    return content;
  }

  /**
   * Leave the controls to the top toolbar.
   * @returns {Array} No additional native menu items.
   */
  render() {
    return [];
  }

  /**
   * Persist the alignment with the block.
   * @returns {{alignment: string}} Editor.js tune data.
   */
  save() {
    return { alignment: this.alignment };
  }
}

const attached = new WeakSet();
const shortcuts = { b: 'bold', i: 'italic', u: 'underline', z: 'undo', y: 'redo' };

/** Register as tools.marks to keep additional inline markup through editor.save(). */
export class Marks {
  static isInline = true;
  static sanitize = { s: {}, code: {}, sub: {}, sup: {} };

  /**
   * Leave the controls to the top toolbar.
   * @returns {Array} No additional native menu items.
   */
  render() {
    return [];
  }
}

/**
 * Resolve a host element or its DOM ID.
 * @param {HTMLElement|string} value Toolbar holder or editor root.
 * @returns {HTMLElement|null|undefined} Resolved host.
 */
function element(value) {
  return typeof value === 'string' ? document.getElementById(value) : value;
}

/** One toolbar per ready Editor.js instance, mounted outside the editable content. */
export default class EditorToolbar {
  static Marks = Marks;
  static Alignment = Alignment;
  ranges = [];

  /**
   * Bind one toolbar to an initialized Editor.js instance.
   * @param {object} options Editor, mount point and optional controls.
   * @throws {Error} For an invalid host or an editor already in use.
   */
  constructor({
    editor,
    holder,
    root,
    items = defaultItems,
    sticky = true,
    labels: translations = {},
    paletteLabels,
    createIcon,
    createButton,
    createDropdown,
    updateButton,
    renderer = new DefaultRenderer(),
    historyLimit,
    hideInlineToolbar = true,
  }) {
    this.holder = element(holder);

    if (!editor?.blocks || !this.holder) {
      throw new Error('Provide a ready Editor.js instance and a toolbar holder.');
    }

    this.editor = editor;
    let host = element(root);
    let first = editor.blocks.getBlockByIndex(0)?.holder;
    this.root = first ? first.closest('.codex-editor') : host;

    if (root != null && !host?.contains(this.root)) {
      throw new Error('The specified root must contain this Editor.js instance.');
    }

    if (!this.root || this.root.contains(this.holder) || this.holder.ownerDocument !== this.root.ownerDocument) {
      throw new Error('Mount the toolbar outside the Editor.js root in the same document.');
    }

    if (attached.has(editor)) throw new Error('This editor already has a top toolbar.');

    this.renderer = renderer;
    this.itemCommands = new Map();

    for (let item of items.flat()) {
      if (typeof item === 'string' || item.command === undefined) continue;

      let { key, command } = item;
      if (typeof key !== 'string' || !key || typeof command !== 'function') {
        throw new TypeError('A custom action requires a key and a command function.');
      }
      if (this.itemCommands.has(key)) throw new Error('Duplicate toolbar command: ' + key);

      this.itemCommands.set(key, command);
    }

    this.labels = { ...labels, ...translations };
    this.tools = new Map(editor.tools.getBlockTools().map((tool) => [tool.name, tool]));
    this.menus = menus(this.tools);
    this.panelKeys = new Set(
      [...Object.keys(this.menus), 'link', 'colorPalette'].filter((key) => !this.itemCommands.has(key)),
    );
    this.history = new History(editor, historyLimit);
    this.listeners = new AbortController();
    this.popup = new Popup({
      root: this.root,
      labels: this.labels,
      paletteLabels,
      createDropdown,
      getRanges: () => this.getRanges(),
      onSelect: (key, value, ranges) => this.run(key, value, ranges),
    });

    let controls = groupsFor(this, items);
    let groups = controls.map((group) => group.map((item) => item.key));
    this.keys = new Set(groups.flat());

    renderer.mount({
      holder: this.holder,
      sticky,
      groups,
      items: controls,
      tools: this.tools,
      createIcon,
      createButton,
      updateButton,
      menuKeys: Object.keys(this.menus).filter((key) => this.panelKeys.has(key)),
      labels: this.labels,
      onAction: (key, button, item) => this.activate(key, button, item),
    });

    this.hideInlineToolbar = hideInlineToolbar && !this.root.classList.contains('ett-editor');

    if (this.hideInlineToolbar) this.root.classList.add('ett-editor');

    attached.add(editor);
    this.listen();
    this.refresh();
  }

  /**
   * Prefer the last editable block while a toolbar control has focus.
   * @returns {object|undefined} Current Editor.js block.
   */
  get block() {
    if (this.activeBlock && this.root.contains(this.activeBlock.holder)) return this.activeBlock;

    let blocks = this.editor.blocks;
    let index = blocks.getCurrentBlockIndex();

    if (index >= 0 && index < blocks.getBlocksCount()) return blocks.getBlockByIndex(index);
  }

  /**
   * Track focus, editing, read-only changes and keyboard commands for this editor.
   * @returns {void}
   */
  listen() {
    let { signal } = this.listeners;
    let doc = this.root.ownerDocument;
    let refresh = () => this.refresh();
    let reset = (event) => {
      let path = event.composedPath();

      if (path.includes(this.holder) || path.includes(this.popup.element)) return;

      this.ranges = [];
      this.caret = null;
      this.activeBlock = null;
    };

    let onInput = (event) => {
      if (!this.busy || event.isTrusted) this.history.clear();

      this.refresh();
    };

    let onFocus = (event) => {
      if (event.target.closest('.ce-block')) {
        this.activeBlock = this.editor.blocks.getBlockByElement(event.target);
      }
    };

    enableTextDrag(this.root, signal);
    this.root.addEventListener('focusin', onFocus, { signal });
    this.root.addEventListener('input', onInput, { signal });
    doc.addEventListener('selectionchange', refresh, { signal });
    doc.addEventListener('pointerdown', reset, { capture: true, signal });
    doc.addEventListener('keydown', this.shortcut.bind(this), { capture: true, signal });

    this.observer = new MutationObserver(refresh);
    this.observer.observe(this.root, { subtree: true, childList: true, attributeFilter: ['contenteditable'] });
  }

  /**
   * Intercept only enabled shortcuts, leaving ordinary text undo to the browser.
   * @param {KeyboardEvent} event Document key press.
   * @returns {void}
   */
  shortcut(event) {
    if (!(event.metaKey || event.ctrlKey) || event.altKey || event.isComposing || this.state.hidden) return;

    let restoring = this.restoring && event.target === this.root.ownerDocument.body;

    if (!restoring && !event.composedPath().includes(this.root)) return;

    let key = event.key.toLowerCase();
    let action = event.shiftKey ? key === 'z' && 'redo' : shortcuts[key];
    let queued = this.restoring && (action === 'undo' || action === 'redo');

    if (!this.keys.has(action) || (!this.state.enabled[action] && !queued)) return;

    event.preventDefault();
    event.stopPropagation();
    this.run(action);
  }

  /**
   * Capture independent ranges for a host menu before moving keyboard focus.
   * @returns {Range[]} Live copies of the editable selection.
   */
  getRanges() {
    return this.ranges
      .filter((range) => !range.collapsed && this.root.contains(range.commonAncestorContainer))
      .map((range) => range.cloneRange());
  }

  /**
   * Resolve the selected block tools once for both the renderer and direct commands.
   * @param {Range[]} ranges Selection in this editor.
   * @returns {object} Command context for the first block and all selected text.
   */
  context(ranges) {
    let editor = this.editor;
    let blocks = ranges.map((range) => editor.blocks.getBlockByElement(range.startContainer));
    let block = blocks[0] ?? this.block;
    let selected = new Set(blocks.map((item) => this.tools.get(item?.name)));

    return { toolbar: this, editor, block, ranges, parts: fragments(ranges), selected: [...selected] };
  }

  /**
   * Keep the last editable selection while a toolbar control or panel has focus.
   * @returns {void}
   */
  refresh() {
    if (this.destroyed) return;

    let focus = this.root.ownerDocument.activeElement;
    let current = capture(this.root);

    if (current) {
      this.ranges = current.ranges;
      this.caret = current.caret;
      this.activeBlock = this.editor.blocks.getBlockByElement(current.el);
    } else if (!this.busy && !this.holder.contains(focus) && !this.popup.element?.contains(focus)) {
      this.ranges = [];
      this.caret = null;
    }

    this.state = controlState({ ...this.context(this.ranges), caret: this.caret });

    if (this.state.hidden) this.popup.close();

    this.renderer.update(this.state);
  }

  /**
   * Open a built-in panel or execute a button command directly.
   * @param {string} key Control identifier.
   * @param {HTMLElement} button Anchor supplied by the renderer.
   * @param {object} [item] Options for this particular button.
   * @returns {Promise<boolean>|undefined} Result for a direct action.
   */
  activate(key, button, item) {
    if (this.destroyed || this.busy || this.state.hidden || !this.state.enabled[key]) return;

    if (!this.panelKeys.has(key)) {
      this.popup.close();
      return this.run(key);
    }

    let choices = this.menus[key];
    let { textStyle, pressed } = this.state;

    if (key === 'textStyle') {
      pressed = Object.fromEntries(choices.map((choice) => [choice, choice === textStyle]));
    }

    let link = key === 'link' ? linkState(this.getRanges()) : undefined;
    this.popup.show(key, button, { choices, pressed, link, item });
  }

  /**
   * Recover the caret only if render removed the focused editable field.
   * @param {'undo'|'redo'} key History direction.
   * @returns {Promise<boolean>} Whether a snapshot was restored.
   */
  async restore(key) {
    this.popup.close();
    this.ranges = [];
    this.caret = null;
    let { blocks, caret } = this.editor;
    let doc = this.root.ownerDocument;
    let index = blocks.getCurrentBlockIndex();

    let restored = await this.history.restore(key);

    if (restored && !this.destroyed && doc.activeElement === doc.body) {
      let last = blocks.getBlocksCount() - 1;

      if (last >= 0) caret.setToBlock(Math.max(0, Math.min(index, last)), 'end');
    }

    return restored;
  }

  /**
   * Execute a command against the supplied selection, even after the host took focus.
   * @param {string} key Button or command identifier.
   * @param {*} [value] Menu selection or custom argument.
   * @param {Range[]} [ranges] Selection captured by getRanges().
   * @returns {Promise<boolean>} False when the command cannot be applied.
   */
  async run(key, value, ranges = this.getRanges()) {
    let history = key === 'undo' || key === 'redo';

    // During render() the editor temporarily has no blocks. Queue rapid undo/redo.
    if (this.restoring && history) {
      await this.restoring;
      return this.run(key);
    }

    if (this.destroyed || this.busy || this.editor.readOnly.isEnabled) return false;

    if (ranges.some((range) => range.collapsed || !this.root.contains(range.commonAncestorContainer))) return false;

    let custom = this.itemCommands.has(key);

    if (!custom && Object.hasOwn(this.menus, key)) {
      if (!this.menus[key].includes(value)) return false;

      if (key === 'moreFormatting' || key === 'insert') key = value;
    }

    let context = this.context(ranges);
    let control = !custom && (key === 'textColor' || key === 'backgroundColor') ? 'colorPalette' : key;
    let enabled = enabledControls(context);

    if (!Object.hasOwn(enabled, control) || !enabled[control] || (!custom && key === 'colorPalette')) return false;

    this.busy = true;

    try {
      if (!custom && history) {
        this.restoring = this.restore(key);
        return await this.restoring;
      }

      let target = await this.history.record((saved) => execute(key, value, context, saved), context.block);

      if (target?.holder && this.root.contains(target.holder)) this.activeBlock = target;

      return target !== false;
    } finally {
      this.restoring = null;
      this.busy = false;
      this.refresh();
    }
  }

  /**
   * Detach controls, event listeners, DOM observers and editor-specific state.
   * @returns {void}
   */
  destroy() {
    if (this.destroyed) return;

    this.destroyed = true;
    this.listeners.abort();
    this.observer.disconnect();
    this.popup.close();
    this.renderer.destroy();
    this.history.clear();
    this.ranges = [];
    this.caret = null;

    if (this.hideInlineToolbar) this.root.classList.remove('ett-editor');

    attached.delete(this.editor);
  }
}
