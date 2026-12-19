import { applyColor } from 'editorjs-color-palette';
import { format, fragments, marks, markState } from './selection.js';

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
const insertions = ['table', 'delimiter'];
const inline = {
  bold: 'bold',
  italic: 'italic',
  underline: 'underline',
  link: 'link',
  colorPalette: 'colors',
  moreFormatting: 'marks',
  ...Object.fromEntries(extra.map((key) => [key, 'marks'])),
};

const alignments = ['left', 'center', 'right'];

/**
 * Build menus from the tools and heading levels configured on this editor.
 * @param {Map} tools Registered block tools.
 * @returns {Record<string, string[]>} Allowed values for each menu.
 */
export function menus(tools) {
  let levels = tools.get('header')?.settings.levels ?? [1, 2, 3, 4, 5, 6];

  return {
    textStyle: ['paragraph', ...levels.map((level) => 'header' + level)],
    moreFormatting: extra,
    alignment: alignments,
    insert: insertions.filter((key) => tools.has(key)),
  };
}

/**
 * Omit controls unavailable on every block, retaining host commands.
 * @param {object} toolbar Editor toolbar instance.
 * @param {(string|object)[][]} items Grouped keys and control overrides.
 * @returns {object[][]} Nonempty groups in the requested order.
 */
export function groupsFor(toolbar, items) {
  let { tools, itemCommands, menus } = toolbar;
  let available = new Set(['clearFormatting', 'undo', 'redo', ...itemCommands.keys(), ...menus.insert]);

  if (tools.has('header')) available.add('textStyle');

  if (tools.has('list')) Object.keys(lists).forEach((key) => available.add(key));

  if (menus.insert.length) available.add('insert');

  for (let tool of tools.values()) {
    if (tool.tunes.has('alignment')) available.add('alignment');

    for (let [key, name] of Object.entries(inline)) {
      if (tool.inlineTools.has(name)) available.add(key);
    }
  }

  return items
    .map((group) =>
      group
        .map((item) => (typeof item === 'string' ? { key: item } : item))
        .filter(({ key }) => available.has(key))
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
 * Require inline tools on every selected block. Block actions use the first one.
 * @param {object} context Host, selected tools, first block and text slices.
 * @returns {Record<string, boolean>} Commands applicable to this selection.
 */
export function enabledControls({ toolbar, block, selected, parts }) {
  let { tools, itemCommands, history } = toolbar;
  let isText = block?.name === 'paragraph' || block?.name === 'header';
  let supportsListsAndAlignment = isText || block?.name === 'list';
  let enabled = {
    undo: history.canUndo,
    redo: history.canRedo,
    clearFormatting: parts.length > 0,
    textStyle: isText && tools.has('header'),
    alignment: supportsListsAndAlignment && tools.get(block.name).tunes.has('alignment'),
    insert: toolbar.menus.insert.length > 0,
  };

  for (let [key, tool] of Object.entries(inline)) {
    enabled[key] = parts.length > 0 && selected.every((type) => type?.inlineTools.has(tool));
  }

  for (let key of Object.keys(lists)) enabled[key] = tools.has('list') && supportsListsAndAlignment;
  for (let key of insertions) enabled[key] = tools.has(key);
  for (let key of itemCommands.keys()) enabled[key] = true;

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
  return {
    ...getSelectionState(context),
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

  if (insertions.includes(key)) {
    let index = block ? blocks.getBlockIndex(block.id) + 1 : blocks.getBlocksCount();
    let data = {};

    if (key === 'table') {
      data.withHeadings = false;
      data.content = [
        ['', ''],
        ['', ''],
      ];
    }

    return blocks.insert(key, data, undefined, index, true);
  }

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

  let style = lists[key];

  if (block.name !== 'list') return replaceBlock(context, 'list', { style }, saved);

  if (saved.data.style !== style) return blocks.update(block.id, { style }, saved.tunes);

  // Toggling a list off must never discard additional or nested items.
  let { items } = saved.data;

  if (items.length === 1 && !items[0].items.length) return replaceBlock(context, 'paragraph', {}, saved);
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

  if (Object.hasOwn(marks, key) || key === 'clearFormatting') return format(parts, key, value);

  let target = await editBlock(key, value, context, saved);

  if (target && !context.signal.aborted && target.name !== 'delimiter') editor.caret.setToBlock(target.id, 'end');

  return target;
}
