import { capture, fragments, linkState, ownsRange } from './selection.js';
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

/** A toolbar mounted outside the editable content, controlling one editor at a time. */
export default class EditorToolbar {
  static Marks = Marks;
  static Alignment = Alignment;
  ranges = [];
  #histories = new WeakMap();
  #request = 0;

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
    hideInlineToolbar = renderer !== null,
    insertions = {},
    inlineTools = {},
    formatOptions = {},
    disabledTools = [],
    allowCaret = false,
    singleBlock = false,
    ownsControl,
    onCommand,
    onStateChange,
  }) {
    this.holder = element(holder);

    this.renderer = renderer;
    this.insertions = insertions;
    this.inlineTools = inlineTools;
    this.formatOptions = formatOptions;
    this.disabledTools = new Set(disabledTools);
    this.allowCaret = allowCaret;
    this.singleBlock = singleBlock;
    this.ownsControl = ownsControl;
    this.onCommand = onCommand;
    this.onStateChange = onStateChange;
    this.items = items;
    this.historyLimit = historyLimit;
    this.hideInlineToolbar = hideInlineToolbar;
    this.itemCommands = new Map();
    this.commandGroups = new Map();

    for (let item of items.flat()) {
      if (item.alwaysVisible && Array.isArray(item.options)) {
        this.commandGroups.set(
          item.key,
          item.options.filter(Boolean).map(({ key }) => key),
        );
      }
      if (typeof item === 'string' || item.command === undefined) continue;

      let { key, command } = item;
      if (typeof key !== 'string' || !key || typeof command !== 'function') {
        throw new TypeError('A custom action requires a key and a command function.');
      }
      if (this.itemCommands.has(key)) throw new Error('Duplicate toolbar command: ' + key);

      this.itemCommands.set(key, command);
    }

    this.labels = { ...labels, ...translations };
    this.renderOptions = {
      holder: this.holder,
      sticky,
      createIcon,
      createButton,
      updateButton,
      labels: this.labels,
      onAction: (key, button, item) => this.activate(key, button, item),
    };
    this.popupOptions = {
      labels: this.labels,
      paletteLabels,
      createDropdown,
      getRanges: () => this.getRanges(),
      onSelect: (key, value, ranges) => this.run(key, value, ranges),
    };

    this.#connect(editor, root);
  }

  /**
   * Return the editor currently receiving toolbar commands.
   * @returns {object|null} Active Editor.js instance, or null after destruction.
   */
  getEditor() {
    return this.editor;
  }

  /**
   * Switch to an editor once it is ready, without moving the user's focus.
   * @param {object} editor Editor.js instance in the toolbar's document.
   * @returns {Promise<boolean>} False if superseded or destroyed before attachment.
   * @throws {Error} If the editor cannot be attached.
   */
  async setEditor(editor) {
    if (this.destroyed) return false;

    let request = ++this.#request;
    if (editor === this.editor) return true;

    try {
      await editor?.isReady;
    } catch (error) {
      if (this.destroyed || request !== this.#request) return false;
      throw error;
    }

    if (this.destroyed || request !== this.#request) return false;

    this.#connect(editor);
    return true;
  }

  /**
   * Check the destination before releasing the previous editor.
   * @param {object} editor Ready Editor.js instance.
   * @param {HTMLElement|string} [root] Optional initial editor container.
   * @returns {void}
   */
  #connect(editor, root) {
    if (!editor?.blocks || (this.renderer && !this.holder)) {
      throw new Error('Provide a ready Editor.js instance and a toolbar holder.');
    }

    let host = element(root);
    let first = editor.blocks.getBlockByIndex(0)?.holder;
    let target = first ? first.closest('.codex-editor') : host;

    if (root != null && !host?.contains(target)) {
      throw new Error('The specified root must contain this Editor.js instance.');
    }

    if (
      !target ||
      (this.holder && (target.contains(this.holder) || this.holder.ownerDocument !== target.ownerDocument))
    ) {
      throw new Error('Mount the toolbar outside the Editor.js root in the same document.');
    }

    if (attached.has(editor)) throw new Error('This editor already has a top toolbar.');

    let history = this.#histories.get(editor) ?? new History(editor, this.historyLimit);
    let tools = new Map(editor.tools.getBlockTools().map((tool) => [tool.name, tool]));
    let choices = menus(tools, this.insertions, this.disabledTools);
    let { labels, itemCommands, inlineTools, disabledTools } = this;
    let panelKeys = new Set([...Object.keys(choices), 'link', 'colorPalette'].filter((key) => !itemCommands.has(key)));
    let controls = groupsFor(
      { tools, menus: choices, panelKeys, labels, itemCommands, inlineTools, disabledTools },
      this.items,
    );
    let groups = controls.map((group) => group.map((item) => item.key));
    let layout = JSON.stringify(groups);
    if (this.layout !== layout) {
      let options = {
        ...this.renderOptions,
        groups,
        items: controls,
        tools,
        menuKeys: Object.keys(choices).filter((key) => panelKeys.has(key)),
      };

      if (this.keys && this.renderer?.setItems) {
        this.renderer.setItems(options);
      } else {
        if (this.keys) this.renderer?.destroy();
        this.renderer?.mount(options);
      }

      this.keys = new Set(groups.flat());
      this.layout = layout;
    }

    if (this.editor) this.#disconnect();

    this.editor = editor;
    this.root = target;
    this.history = history;
    this.#histories.set(editor, history);
    this.tools = tools;
    this.menus = choices;
    this.panelKeys = panelKeys;
    this.listeners = new AbortController();
    this.popup = new Popup({ ...this.popupOptions, root: target });
    this.addedClass = this.hideInlineToolbar && !target.classList.contains('ett-editor');
    if (this.addedClass) target.classList.add('ett-editor');

    attached.add(editor);
    this.listen();
    this.refresh();
  }

  /**
   * Release the current binding while keeping controls and completed history.
   * @returns {void}
   */
  #disconnect() {
    this.listeners.abort();
    this.observer.disconnect();
    this.popup.close();
    this.clearSelection();
    this.busy = false;
    this.restoring = null;
    if (this.addedClass) this.root.classList.remove('ett-editor');
    attached.delete(this.editor);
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
      if (event.composedPath().some((node) => this.isControl(node))) return;
      this.clearSelection();
    };

    let onInput = (event) => {
      if (event.target.closest('.codex-editor') !== this.root) return;
      if (!this.busy || event.isTrusted) this.history.clear();

      this.refresh();
    };

    let onBlock = (event) => {
      let target = event.target;
      if (target.closest('.codex-editor') !== this.root || !target.closest('.ce-block')) return;
      let block = this.editor.blocks.getBlockByElement(target);
      if (!block || block.holder.closest('.codex-editor') !== this.root) return;
      if (!target.isContentEditable && !target.closest('.ce-inline-toolbar')) {
        this.clearSelection();
        this.activeBlock = block;
        this.updateState();
      } else {
        this.activeBlock = block;
        this.refresh();
      }
    };

    enableTextDrag(this.root, signal);
    this.root.addEventListener('focusin', onBlock, { signal });
    this.root.addEventListener('pointerup', onBlock, { signal });
    this.root.addEventListener('keyup', refresh, { signal });
    this.root.addEventListener('input', onInput, { signal });
    doc.addEventListener('selectionchange', refresh, { signal });
    doc.addEventListener('pointerdown', reset, { capture: true, signal });
    doc.addEventListener(
      'focusin',
      (event) => {
        this.externalFocus = event.composedPath().some((node) => this.isControl(node));
      },
      { capture: true, signal },
    );
    doc.defaultView.addEventListener('keydown', this.shortcut.bind(this), { capture: true, signal });

    this.observer = new MutationObserver(refresh);
    this.observer.observe(this.root, { subtree: true, childList: true, attributeFilter: ['contenteditable'] });
  }

  /**
   * Intercept only enabled shortcuts, leaving ordinary text undo to the browser.
   * @param {KeyboardEvent} event Document key press.
   * @returns {void}
   */
  shortcut(event) {
    if (
      event.defaultPrevented ||
      !(event.metaKey || event.ctrlKey) ||
      event.altKey ||
      event.isComposing ||
      this.state.hidden
    )
      return;

    let restoring = this.restoring && event.target === this.root.ownerDocument.body;

    let host = event.target !== this.root.ownerDocument.body && event.target.contains?.(this.root);
    if (!restoring && event.target.closest?.('.codex-editor') !== this.root && !(host && capture(this.root))) return;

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
      .filter((range) => !range.collapsed && ownsRange(this.root, range))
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

    return {
      toolbar: this,
      editor,
      block,
      ranges,
      range: this.range,
      caret: this.range?.collapsed ? this.range : null,
      parts: fragments(ranges),
      selected: [...selected],
      signal: this.listeners.signal,
    };
  }

  /**
   * Recognize both mounted controls and host menus rendered elsewhere in the document.
   * @param {EventTarget} node Node in the composed event path.
   * @returns {boolean} Whether this control belongs to the toolbar.
   */
  isControl(node) {
    return node === this.holder || node === this.popup.element || !!this.ownsControl?.(node);
  }

  /** Forget saved editor state without changing the browser selection. */
  clearSelection() {
    this.ranges = [];
    this.range = null;
    this.activeBlock = null;
    this.externalFocus = false;
  }

  /**
   * Save a live selection before a host control takes focus.
   * @returns {boolean} Whether the current selection belongs to this editor.
   */
  captureSelection() {
    if (this.destroyed) return false;
    let current = capture(this.root);
    if (!current) return false;

    this.ranges = current.ranges;
    this.range = current.range;
    this.activeBlock = this.editor.blocks.getBlockByElement(current.el);
    return true;
  }

  /**
   * Restore the original selection, including a caret or a range across fields.
   * @returns {boolean} Whether the saved range still belongs to the active editor.
   */
  restoreSelection() {
    let range = this.range;
    if (!range || this.destroyed || !ownsRange(this.root, range)) return false;
    let node = range.startContainer;
    let field = node.nodeType === Node.ELEMENT_NODE ? node : node.parentElement;
    let selection = this.root.ownerDocument.getSelection();
    let saved = range.cloneRange();
    field.closest('[contenteditable]')?.focus({ preventScroll: true });
    selection.removeAllRanges();
    selection.addRange(saved);
    return true;
  }

  /**
   * Expand a caret in a link before opening an external link editor.
   * @returns {{href: string, canUnlink: boolean}} Current link information.
   */
  getLink() {
    let node = this.range?.startContainer;
    if (node && this.range.collapsed) {
      let element = node.nodeType === Node.ELEMENT_NODE ? node : node.parentElement;
      let link = element?.closest('a');
      if (link && this.root.contains(link)) {
        this.range.selectNodeContents(link);
        this.ranges = [this.range.cloneRange()];
      }
    }
    return linkState(this.getRanges());
  }

  /** Keep selection while a toolbar control or an external panel has focus. */
  refresh() {
    if (this.destroyed) return;
    let focus = this.root.ownerDocument.activeElement;

    if (
      !this.captureSelection() &&
      !this.busy &&
      !this.holder?.contains(focus) &&
      !this.popup.element?.contains(focus) &&
      !this.isControl(focus) &&
      !this.externalFocus
    ) {
      this.ranges = [];
      this.range = null;
    }

    this.updateState();
  }

  /** Publish the toolbar state without reading a new browser selection. */
  updateState() {
    this.state = controlState(this.context(this.ranges));
    if (this.state.hidden) this.popup.close();
    this.renderer?.update(this.state);
    this.onStateChange?.(this.state);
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

    let link = key === 'link' ? this.getLink() : undefined;
    this.popup.show(key, button, { choices, pressed, link, item });
  }

  /**
   * Recover the caret only if render removed the focused editable field.
   * @param {'undo'|'redo'} key History direction.
   * @returns {Promise<boolean>} Whether a snapshot was restored.
   */
  async restore(key) {
    this.popup.close();
    this.clearSelection();
    let { blocks, caret } = this.editor;
    let { signal } = this.listeners;
    let doc = this.root.ownerDocument;
    let index = blocks.getCurrentBlockIndex();

    let restored = await this.history.restore(key, signal);

    if (restored && !signal.aborted && doc.activeElement === doc.body) {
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
    let { signal } = this.listeners;

    // During render() the editor temporarily has no blocks. Queue rapid undo/redo.
    if (this.restoring && history) {
      await this.restoring;
      return !signal.aborted && this.run(key);
    }

    if (this.destroyed || this.busy || this.editor.readOnly.isEnabled) return false;

    if (ranges.some((range) => range.collapsed || !ownsRange(this.root, range))) return false;

    let custom = this.itemCommands.has(key);

    if (!custom && Object.hasOwn(this.menus, key)) {
      if (!this.menus[key].includes(value)) return false;

      if (key === 'moreFormatting' || key === 'insert') key = value;
    }

    let context = this.context(ranges);
    let enabled = enabledControls(context);

    if (!Object.hasOwn(enabled, key) || !enabled[key]) return false;
    if (!custom && (key === 'colorPalette' || this.commandGroups.has(key))) return false;

    if (
      !custom &&
      (key === 'textColor' || key === 'backgroundColor') &&
      value !== null &&
      !/^#[0-9a-f]{6}(?:[0-9a-f]{2})?$/i.test(value)
    ) {
      return false;
    }

    this.busy = true;

    try {
      if (!custom && history) {
        this.restoring = this.restore(key);
        return await this.restoring;
      }

      let apply = () => {
        if (signal.aborted || this.editor.readOnly.isEnabled) return false;
        if (this.allowCaret && !custom) this.restoreSelection();
        return this.history.record((saved) => execute(key, value, context, saved), context.block, signal);
      };
      let target = this.onCommand
        ? await this.onCommand({ key, value, editor: context.editor, block: context.block, signal }, apply)
        : await apply();

      if (signal.aborted) return false;
      if (target?.holder && this.root.contains(target.holder)) this.activeBlock = target;

      return target !== false;
    } finally {
      if (!signal.aborted) {
        this.restoring = null;
        this.busy = false;
        this.refresh();
      }
    }
  }

  /**
   * Detach controls, event listeners, DOM observers and editor-specific state.
   * @returns {void}
   */
  destroy() {
    if (this.destroyed) return;

    this.destroyed = true;
    this.#disconnect();
    this.renderer?.destroy();
    this.history.clear();
    this.#histories = new WeakMap();
    this.editor = null;
  }
}
