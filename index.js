import { capture, fragments } from './selection.js';
import { controlState, defaultItems, execute, labels, menus, supported } from './commands.js';
import { enableTextDrag } from './drag.js';
import History from './history.js';
import Popup from './popup.js';
import DefaultRenderer from './renderer.js';

export { DefaultRenderer };
export { default as ColorPalette } from 'editorjs-color-palette';

/** Optional block tune for text alignment in edit and read-only views. */
export class Alignment {
  static isTune = true;

  constructor({ data }) {
    this.alignment = ['center', 'right'].includes(data?.alignment) ? data.alignment : 'left';
  }

  wrap(content) {
    content.dataset.ettAlignment = this.alignment;
    content.style.textAlign = this.alignment;
    return content;
  }

  render() {
    return [];
  }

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

  render() {
    return [];
  }
}

function element(value) {
  return typeof value === 'string' ? document.getElementById(value) : value;
}

/** One toolbar per ready Editor.js instance, mounted outside the editable content. */
export default class EditorToolbar {
  static Marks = Marks;
  static Alignment = Alignment;

  constructor({
    editor,
    holder,
    root,
    items = defaultItems,
    sticky = true,
    commands = {},
    labels: translations = {},
    paletteLabels,
    renderer = new DefaultRenderer(),
    historyLimit = 30,
    hideInlineToolbar = true
  }) {
    if (!editor?.blocks || !element(holder)) {
      throw new Error('Provide a ready Editor.js instance and a toolbar holder.');
    }

    this.editor = editor;
    this.holder = element(holder);
    this.root = element(root) ?? editor.blocks.getBlockByIndex(0)?.holder.closest('.codex-editor');
    if (!this.root || this.root.contains(this.holder) || this.holder.ownerDocument !== this.root.ownerDocument) {
      throw new Error('Mount the toolbar outside the Editor.js root in the same document.');
    }
    if (attached.has(editor)) throw new Error('This editor already has a top toolbar.');

    this.renderer = renderer;
    this.commands = commands;
    this.labels = { ...labels, ...translations };
    this.tools = new Map(editor.tools.getBlockTools().map(tool => [tool.name, tool]));
    this.menus = menus(this.tools);
    this.history = new History(editor, historyLimit);
    this.listeners = new AbortController();
    this.popup = new Popup({
      root: this.root,
      labels: this.labels,
      paletteLabels,
      getRanges: () => this.getRanges(),
      onSelect: (key, value, ranges) => this.run(key, value, ranges)
    });

    const groups = items.map(group => group.filter(key =>
      Object.hasOwn(commands, key) || supported(key, this.tools)
    )).filter(group => group.length);
    this.keys = new Set(groups.flat());

    renderer.mount({
      holder: this.holder,
      sticky,
      groups,
      labels: this.labels,
      onAction: (key, button) => this.activate(key, button)
    });

    this.hideInlineToolbar = hideInlineToolbar && !this.root.classList.contains('ett-editor');
    if (this.hideInlineToolbar) this.root.classList.add('ett-editor');
    attached.add(editor);
    this.listen();
    this.refresh();
  }

  listen() {
    const { signal } = this.listeners;
    const doc = this.root.ownerDocument;
    enableTextDrag(this.root, signal);
    const refresh = () => this.refresh();
    doc.addEventListener('selectionchange', refresh, { signal });
    doc.addEventListener('pointerdown', event => {
      const path = event.composedPath();
      if (path.includes(this.holder) || path.includes(this.popup.element)) return;
      this.saved = null;
      this.activeBlock = null;
    }, { capture: true, signal });

    this.root.addEventListener('input', event => {
      if (!this.busy || event.isTrusted) this.history.clear();
      this.refresh();
    }, { signal });
    doc.addEventListener('keydown', event => {
      if (event.composedPath().includes(this.root) || (this.restoring && event.target === doc.body)) {
        this.shortcut(event);
      }
    }, { capture: true, signal });
    this.root.addEventListener('focusin', event => {
      if (event.target.closest('.ce-block')) {
        this.activeBlock = this.editor.blocks.getBlockByElement(event.target);
      }
    }, { signal });

    this.observer = new MutationObserver(refresh);
    this.observer.observe(this.root, { subtree: true, childList: true, attributeFilter: ['contenteditable'] });
  }

  shortcut(event) {
    if (!(event.metaKey || event.ctrlKey) || event.altKey || event.isComposing) return;
    const key = event.key.toLowerCase();
    const action = event.shiftKey ? (key === 'z' && 'redo') : shortcuts[key];
    if (!this.keys.has(action) || this.state.hidden) return;
    if (!this.state.enabled[action] && !(this.restoring && ['undo', 'redo'].includes(action))) return;
    event.preventDefault();
    event.stopPropagation();
    this.run(action);
  }

  getRanges() {
    return (this.saved?.ranges ?? [])
      .filter(range => !range.collapsed && this.root.contains(range.commonAncestorContainer))
      .map(range => range.cloneRange());
  }

  get block() {
    const blocks = this.editor.blocks;
    if (this.activeBlock && this.root.contains(this.activeBlock.holder)) return this.activeBlock;
    const index = blocks.getCurrentBlockIndex();
    return index >= 0 && index < blocks.getBlocksCount() ? blocks.getBlockByIndex(index) : undefined;
  }

  /** Keep selection while a toolbar control or a popup owns keyboard focus. */
  refresh() {
    if (this.destroyed) return;
    const focus = this.root.ownerDocument.activeElement;
    const current = capture(this.root);
    if (current) {
      this.saved = current;
      this.activeBlock = this.editor.blocks.getBlockByElement(current.el);
    } else if (!this.busy && !this.holder.contains(focus) && !this.popup.element?.contains(focus)) {
      this.saved = null;
    }

    this.state = controlState({
      editor: this.editor,
      tools: this.tools,
      history: this.history,
      commands: this.commands,
      block: this.block,
      ranges: this.getRanges()
    });
    if (this.state.hidden) this.popup.close();
    this.renderer.update(this.state);
  }

  activate(key, button) {
    if (this.destroyed || this.busy || this.state.hidden || !this.state.enabled[key]) return;
    if (Object.hasOwn(this.commands, key) || !(Object.hasOwn(this.menus, key) || key === 'link' || key === 'colorPalette')) {
      this.popup.close();
      return this.run(key);
    }

    const { textStyle, pressed } = this.state;
    const choices = this.menus[key];
    const selected = key === 'textStyle'
      ? Object.fromEntries(choices.map(choice => [choice, choice === textStyle]))
      : pressed;
    const first = key === 'link' && fragments(this.getRanges())[0];
    const href = first && first.node.parentElement.closest('a')?.getAttribute('href');
    this.popup.show(key, button, { choices, pressed: selected, href });
  }

  /** Execute a command directly, including from a host's own menu or renderer. */
  async run(key, value, ranges = this.getRanges()) {
    // Editor.js removes the current DOM before render() resolves. Keep rapid history
    // shortcuts in order during that interval instead of targeting the detached block.
    if (this.restoring && (key === 'undo' || key === 'redo')) {
      await this.restoring;
      return this.run(key);
    }
    if (this.destroyed || this.busy || this.editor.readOnly.isEnabled) return false;

    const custom = Object.hasOwn(this.commands, key);
    if (!custom && Object.hasOwn(this.menus, key)) {
      if (!this.menus[key].includes(value)) return false;
      if (key === 'moreFormatting' || key === 'insert') key = value;
    }

    const control = key === 'textColor' || key === 'backgroundColor' ? 'colorPalette' : key;
    if (!this.state.enabled[control]) return false;
    if (ranges.some(range => !this.root.contains(range.commonAncestorContainer))) return false;

    this.busy = true;
    try {
      if (!custom && (key === 'undo' || key === 'redo')) {
        this.popup.close();
        this.saved = null;
        const index = this.editor.blocks.getCurrentBlockIndex();
        this.restoring = this.history[key]();
        const restored = await this.restoring;
        if (restored && !this.destroyed && this.root.ownerDocument.activeElement === this.root.ownerDocument.body) {
          const last = this.editor.blocks.getBlocksCount() - 1;
          if (last >= 0) this.editor.caret.setToBlock(Math.max(0, Math.min(index, last)), 'end');
        }
        return restored;
      }

      const context = { toolbar: this, editor: this.editor, ranges, block: this.block };
      const target = await this.history.record(() => execute(key, value, context));
      if (target?.holder && this.root.contains(target.holder)) this.activeBlock = target;
      return true;
    } finally {
      this.restoring = null;
      this.busy = false;
      this.refresh();
    }
  }

  destroy() {
    if (this.destroyed) return;
    this.destroyed = true;
    this.listeners.abort();
    this.observer.disconnect();
    this.popup.destroy();
    this.renderer.destroy();
    this.history.clear();
    this.saved = null;
    if (this.hideInlineToolbar) this.root.classList.remove('ett-editor');
    attached.delete(this.editor);
  }
}
