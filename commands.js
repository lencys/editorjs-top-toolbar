import { applyColor } from 'editorjs-color-palette';
import { format, fragments, marks, markState, validLink } from './selection.js';

export const labels = {
  toolbar: 'Text formatting',
  textStyle: 'Text style',
  paragraph: 'Paragraph',
  header1: 'Heading 1',
  header2: 'Heading 2',
  header3: 'Heading 3',
  header4: 'Heading 4',
  header5: 'Heading 5',
  header6: 'Heading 6',
  bold: 'Bold',
  italic: 'Italic',
  underline: 'Underline',
  strikethrough: 'Strikethrough',
  inlineCode: 'Inline code',
  superscript: 'Superscript',
  subscript: 'Subscript',
  moreFormatting: 'More formatting',
  colorPalette: 'Text color and highlight',
  clearFormatting: 'Clear formatting',
  link: 'Link',
  apply: 'Apply',
  unlink: 'Remove link',
  invalidLink: 'Use an https, http or mailto address.',
  unorderedList: 'Bulleted list',
  orderedList: 'Numbered list',
  checklist: 'Checklist',
  indent: 'Increase indent',
  outdent: 'Decrease indent',
  alignment: 'Text alignment',
  left: 'Align left',
  center: 'Center',
  right: 'Align right',
  insert: 'Insert block',
  table: 'Table',
  delimiter: 'Divider',
  undo: 'Undo',
  redo: 'Redo',
};

export const defaultItems = [
  ['textStyle'],
  ['bold', 'italic', 'underline', 'moreFormatting', 'colorPalette', 'clearFormatting'],
  ['unorderedList', 'orderedList', 'checklist', 'alignment'],
  ['link', 'table', 'delimiter'],
  ['undo', 'redo'],
];

export const lists = { unorderedList: 'unordered', orderedList: 'ordered', checklist: 'checklist' };
const extra = ['strikethrough', 'inlineCode', 'superscript', 'subscript'];
const caretActions = ['bold', 'italic', 'underline', 'superscript', 'subscript', 'link'];
const editable = '[contenteditable="true"],[contenteditable=""]';
const inline = {
  bold: 'bold',
  italic: 'italic',
  underline: 'underline',
  link: 'link',
  colorPalette: 'colors',
  ...Object.fromEntries(extra.map((key) => [key, 'marks'])),
};

const alignments = ['left', 'center', 'right'];

/**
 * Build menus from the tools and heading levels configured on this editor.
 * @param {Map} tools Registered block tools.
 * @param {object} [insertions] Additional block names and initial data.
 * @param {Set} [disabledTools] Tool names excluded by the host.
 * @returns {Record<string, string[]>} Allowed values for each menu.
 */
export function menus(tools, insertions = {}, disabledTools = new Set()) {
  let levels = tools.get('header')?.settings.levels ?? [1, 2, 3, 4, 5, 6];
  let names = new Set(['table', 'delimiter', ...Object.keys(insertions)]);

  return {
    textStyle: ['paragraph', ...levels.map((level) => 'header' + level)],
    moreFormatting: extra,
    alignment: alignments,
    insert: [...names].filter((key) => tools.has(key) && !disabledTools.has(key)),
  };
}

/**
 * Omit controls unavailable on every block, retaining host commands.
 * @param {object} toolbar Editor toolbar instance.
 * @param {(string|object)[][]} items Grouped keys and control overrides.
 * @returns {object[][]} Nonempty groups in the requested order.
 */
export function groupsFor(toolbar, items) {
  let { tools, itemCommands, menus, disabledTools } = toolbar;
  let available = new Set(['clearFormatting', 'undo', 'redo', ...itemCommands.keys(), ...menus.insert]);

  if (tools.has('header') && !disabledTools.has('header')) available.add('textStyle');

  if (tools.has('list') && !disabledTools.has('list')) {
    for (let key of [...Object.keys(lists), 'indent', 'outdent']) available.add(key);
  }

  if (menus.insert.length) available.add('insert');

  for (let tool of tools.values()) {
    if (tool.tunes.has('alignment')) available.add('alignment');

    for (let [key, fallback] of Object.entries(inline)) {
      let name = toolbar.inlineTools[key] ?? fallback;
      if (!disabledTools.has(name) && tool.inlineTools.has(name)) available.add(key);
    }
  }

  if (extra.some((key) => available.has(key))) available.add('moreFormatting');

  return items
    .map((group) =>
      group
        .map((item) => (typeof item === 'string' ? { key: item } : item))
        .filter(({ key, alwaysVisible }) => (alwaysVisible || available.has(key)) && !disabledTools.has(key))
        .map((item) => ({
          ...item,
          label: item.label ?? toolbar.labels[item.key] ?? item.key,
          showLabel: item.showLabel ?? item.key === 'textStyle',
          hasPopup: toolbar.panelKeys.has(item.key),
        })),
    )
    .filter((group) => group.length);
}

/**
 * Keep block conversions inside one block when requested by the host.
 * @param {object} context Active selection and first block.
 * @returns {boolean} Whether a block action can target the first block.
 */
function singleTarget({ toolbar, block, range, ranges }) {
  let end = ranges.at(-1)?.endContainer ?? range?.endContainer;
  return !toolbar.singleBlock || !end || !!block?.holder.contains(end);
}

/**
 * Require inline tools on every selected block. Block actions use the first one.
 * @param {object} context Host, selected tools, first block and text slices.
 * @returns {Record<string, boolean>} Commands applicable to this selection.
 */
export function enabledControls(context) {
  let { toolbar, block, selected, parts, caret, ranges } = context;
  let { tools, itemCommands, history, disabledTools } = toolbar;
  let tool = tools.get(block?.name);
  let single = singleTarget(context);
  let isText =
    ['paragraph', 'header'].includes(block?.name) ||
    (block?.name === 'code' && typeof tool?.conversionConfig?.export === 'function');
  let list =
    single && tools.has('list') && !disabledTools.has('list') && (isText || ['quote', 'list'].includes(block?.name));
  let indent = list && block.name === 'list' && !!(caret || ranges.length);
  let enabled = {
    undo: history.canUndo,
    redo: history.canRedo,
    clearFormatting: parts.length > 0,
    textStyle: single && isText && tools.has('header') && !disabledTools.has('header'),
    alignment:
      single && ['paragraph', 'header', 'list', 'table', 'quote'].includes(block?.name) && tool.tunes.has('alignment'),
    indent,
    outdent: indent,
    insert: toolbar.menus.insert.length > 0,
  };

  for (let [key, fallback] of Object.entries(inline)) {
    let name = toolbar.inlineTools[key] ?? fallback;
    enabled[key] =
      !disabledTools.has(name) &&
      (parts.length
        ? selected.every((type) => type?.inlineTools.has(name))
        : !!(toolbar.allowCaret && caret && caretActions.includes(key) && tool?.inlineTools.has(name)));
  }

  if (toolbar.singleBlock) {
    enabled.link &&= single;
    enabled.inlineCode &&= single && ranges.length === 1;
  }

  for (let key of Object.keys(lists)) enabled[key] = list;
  for (let key of ['table', 'delimiter', ...Object.keys(toolbar.insertions)]) {
    enabled[key] = toolbar.menus.insert.includes(key);
  }
  enabled.textColor = enabled.backgroundColor = enabled.colorPalette;
  enabled.moreFormatting = extra.some((key) => enabled[key]);
  for (let key of itemCommands.keys()) enabled[key] = true;
  for (let key of disabledTools) enabled[key] = false;

  for (let [key, actions] of toolbar.commandGroups) {
    if (!itemCommands.has(key)) enabled[key] = !disabledTools.has(key) && actions.some((action) => enabled[action]);
  }

  return enabled;
}

/**
 * Inspect saved ranges or a caret without mounting a toolbar.
 * @param {object} options Selection from a single editor.
 * @param {object} [options.block] First Editor.js block.
 * @param {Range[]} [options.ranges] Nonempty ranges clipped to editable fields.
 * @param {Range|null} [options.caret] A collapsed range when there is no selection.
 * @returns {object} Active marks, block style and alignment.
 */
export function getSelectionState({ block, ranges = [], caret, parts = fragments(ranges) } = {}) {
  let pressed = markState(parts, caret);
  let holder = block?.holder;
  let heading = block?.name === 'header' && holder.querySelector('h1,h2,h3,h4,h5,h6');
  let textStyle = heading ? 'header' + heading.tagName.slice(1) : 'paragraph';
  let alignment = holder?.querySelector('[data-ett-alignment]')?.dataset.ettAlignment;
  alignment ??= alignments.find((option) => holder?.querySelector('.ce-tune-alignment--' + option)) ?? 'left';

  for (let option of alignments) pressed[option] = alignment === option;
  let list =
    block?.name === 'list' && holder.querySelector('.cdx-list-ordered, .cdx-list-unordered, .cdx-list-checklist');
  for (let [key, style] of Object.entries(lists)) {
    pressed[key] = !!list && list.classList.contains('cdx-list-' + style);
  }

  return { pressed, textStyle, alignment };
}

/**
 * Read display state without changing the selection or moving focus.
 * @param {object} context Current editor and editable selection.
 * @returns {object} Renderer state.
 */
export function controlState(context) {
  let selection = getSelectionState(context);
  if (!singleTarget(context)) selection.textStyle = 'mixed';
  else if (context.block?.name === 'code') selection.textStyle = 'code';

  return {
    ...selection,
    hidden: context.editor.readOnly.isEnabled,
    enabled: enabledControls(context),
  };
}

/**
 * Preserve block identity, inline markup allowed by the destination and block tunes.
 * @param {object} context Current editor, toolbar and block.
 * @param {string} type Destination block tool.
 * @param {object} data Destination settings.
 * @param {object} saved Source block snapshot.
 * @returns {Promise<object>} Replacement block.
 */
async function replaceBlock({ editor, toolbar, block }, type, data, saved) {
  let { blocks, sanitizer } = editor;
  let source = saved.data;
  let html = block.name === 'list' ? source.items[0].content : source.text;
  if (block.name === 'code') html = toolbar.tools.get(block.name).conversionConfig.export(source);
  let text = sanitizer.clean(html, { br: true, ...toolbar.tools.get(type).baseSanitizeConfig });

  if (type === 'list') {
    data.meta = {};
    data.items = [{ content: text, meta: {}, items: [] }];
  } else {
    data.text = text;
  }

  let index = blocks.getBlockIndex(block.id);
  let target = blocks.insert(type, data, undefined, index, true, true, block.id);

  if (!saved.tunes || !Object.keys(saved.tunes).length) return target;

  return blocks.update(target.id, undefined, saved.tunes);
}

/**
 * Edit the first target block, reusing its pre-command history snapshot.
 * @param {string} key Block command.
 * @param {string} value Style or alignment.
 * @param {object} context Editor and selection.
 * @param {object} [saved] Snapshot when toolbar history is enabled.
 * @returns {Promise<object|undefined>} Changed block, if any.
 */
async function editBlock(key, value, context, saved) {
  let { block, editor } = context;
  let { blocks } = editor;

  if (context.toolbar.menus.insert.includes(key)) {
    let index = block ? blocks.getBlockIndex(block.id) + 1 : blocks.getBlocksCount();
    let data = structuredClone(context.toolbar.insertions[key] ?? {});
    return blocks.insert(key, data, undefined, index, true);
  }

  if (key === 'indent' || key === 'outdent') {
    let field = currentField(context);
    if (!field) return false;
    field.dispatchEvent(
      new KeyboardEvent('keydown', {
        key: 'Tab',
        code: 'Tab',
        bubbles: true,
        cancelable: true,
        shiftKey: key === 'outdent',
      }),
    );
    return;
  }

  if (!block || (key !== 'alignment' && key !== 'textStyle' && !Object.hasOwn(lists, key))) return false;

  saved ??= await block.save();
  if (context.signal.aborted) return false;

  if (key === 'alignment') {
    return blocks.update(block.id, undefined, { ...saved.tunes, alignment: { alignment: value } });
  }

  if (key === 'textStyle') {
    let type = value === 'paragraph' ? 'paragraph' : 'header';
    let data = type === 'header' ? { level: Number(value.slice(-1)) } : {};

    if (type !== block.name) return replaceBlock(context, type, data, saved);

    if (type === 'header' && saved.data.level !== data.level) return blocks.update(block.id, data, saved.tunes);

    return;
  }

  if (!Object.hasOwn(lists, key)) return false;
  let style = lists[key];

  if (block.name !== 'list') return replaceBlock(context, 'list', { style }, saved);

  if (saved.data.style !== style) {
    let meta = style === 'ordered' ? { start: 1, counterType: 'numeric' } : {};
    return blocks.update(block.id, { style, meta }, saved.tunes);
  }

  // Toggling a list off must never discard additional or nested items.
  let { items } = saved.data;

  if (items.length === 1 && !items[0].items.length) return replaceBlock(context, 'paragraph', {}, saved);
}

/**
 * Resolve the field owning a caret or the beginning of a selected run.
 * @param {object} context Saved selection.
 * @returns {HTMLElement|undefined} Editable field.
 */
function currentField({ caret, ranges }) {
  let node = (ranges[0] ?? caret)?.startContainer;
  let element = node?.nodeType === Node.ELEMENT_NODE ? node : node?.parentElement;
  return element?.closest(editable);
}

/**
 * Apply the browser's typing style at a restored caret.
 * @param {string} key Inline command.
 * @param {string|null} value Link destination.
 * @param {object} context Saved selection and toolbar.
 * @returns {boolean} Whether the browser accepted the command.
 */
function formatCaret(key, value, context) {
  let field = currentField(context);
  let selection = field?.ownerDocument.getSelection();
  if (!selection?.isCollapsed || !field.contains(selection.anchorNode)) return false;

  let { formatOptions } = context.toolbar;
  if (key === 'link') {
    if (value !== null && !(formatOptions.link?.validate ?? validLink)(value)) return false;
    key = value === null ? 'unlink' : 'createLink';
  }

  // Browser index toggles recognize plain <sub> elements. Restore the tool's class afterwards.
  let className = ['subscript', 'superscript'].includes(key) && formatOptions.subscript?.className;
  if (className) {
    for (let mark of field.querySelectorAll('.' + CSS.escape(className))) {
      mark.classList.remove(className);
      if (!mark.className) mark.removeAttribute('class');
    }
  }

  let changed = field.ownerDocument.execCommand(key, false, value);
  if (className) {
    for (let mark of field.querySelectorAll('sub')) mark.classList.add(className);
  }

  return changed;
}

/**
 * Dispatch a validated command without leaking internal text slices to host handlers.
 * @param {string} key Command identifier.
 * @param {*} value Command argument.
 * @param {object} context Selection with toolbar and editor references.
 * @param {object} [saved] Existing history snapshot for the target block.
 * @returns {Promise<*>} Command result or updated block.
 */
export async function execute(key, value, context, saved) {
  let { editor, toolbar, block, ranges, parts } = context;

  let command = toolbar.itemCommands.get(key);
  if (command) return command({ toolbar, editor, block, ranges, value });

  if (key === 'textColor' || key === 'backgroundColor') return applyColor(ranges, key, value);

  if (Object.hasOwn(marks, key) || key === 'clearFormatting') {
    if (!parts.length) return formatCaret(key, value, context);

    let options = { ...toolbar.formatOptions.defaults, ...toolbar.formatOptions[key] };
    return format(parts, key, value, options);
  }

  let target = await editBlock(key, value, context, saved);

  let input = target?.holder?.querySelector(editable + ',textarea,input');
  if (!context.signal.aborted && input?.closest('.codex-editor') === toolbar.root) {
    editor.caret.setToBlock(target.id, 'end');
  }

  return target;
}
