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
  redo: 'Redo'
};

export const defaultItems = [
  ['textStyle'],
  ['bold', 'italic', 'underline', 'moreFormatting', 'colorPalette', 'clearFormatting'],
  ['unorderedList', 'orderedList', 'checklist', 'alignment'],
  ['link', 'table', 'delimiter'],
  ['undo', 'redo']
];

const lists = { unorderedList: 'unordered', orderedList: 'ordered', checklist: 'checklist' };
const extra = ['strikethrough', 'inlineCode', 'superscript', 'subscript'];
const insertions = ['table', 'delimiter'];
const inline = {
  bold: 'bold',
  italic: 'italic',
  underline: 'underline',
  link: 'link',
  colorPalette: 'colors',
  ...Object.fromEntries(extra.map(key => [key, 'marks']))
};

export function menus(tools) {
  const levels = tools.get('header')?.settings.levels ?? [1, 2, 3, 4, 5, 6];
  return {
    textStyle: ['paragraph', ...levels.map(level => 'header' + level)],
    moreFormatting: extra,
    alignment: ['left', 'center', 'right'],
    insert: insertions.filter(key => tools.has(key))
  };
}

export function supported(key, tools) {
  if (key === 'textStyle') return tools.has('header');
  if (key === 'alignment') return [...tools.values()].some(tool => tool.tunes.has('alignment'));
  if (Object.hasOwn(lists, key)) return tools.has('list');
  if (insertions.includes(key)) return tools.has(key);
  if (key === 'insert') return insertions.some(name => tools.has(name));
  if (key === 'moreFormatting') return supported('strikethrough', tools);
  if (Object.hasOwn(inline, key)) {
    return [...tools.values()].some(tool => tool.inlineTools.has(inline[key]));
  }
  return ['clearFormatting', 'undo', 'redo'].includes(key);
}

/** Controls follow the tools registered on every selected block. */
export function controlState({ editor, block, ranges, tools, history, commands }) {
  const parts = fragments(ranges);
  const pressed = markState(parts);
  const enabled = {};
  const blocks = new Set(ranges.map(range => editor.blocks.getBlockByElement(range.startContainer)?.name));
  const isText = block?.name === 'paragraph' || block?.name === 'header';
  const heading = block?.holder.querySelector('h1,h2,h3,h4,h5,h6');
  const textStyle = block?.name === 'header' && heading ? 'header' + heading.tagName[1] : 'paragraph';

  for (const [key, tool] of Object.entries(inline)) {
    enabled[key] = parts.length > 0 && [...blocks].every(name => tools.get(name)?.inlineTools.has(tool));
  }

  enabled.moreFormatting = enabled.strikethrough;
  enabled.clearFormatting = parts.length > 0;
  enabled.textStyle = isText && tools.has('header');
  enabled.alignment = (isText || block?.name === 'list') && tools.get(block.name).tunes.has('alignment');
  const alignment = block?.holder.querySelector('[data-ett-alignment]')?.dataset.ettAlignment;
  for (const option of ['left', 'center', 'right']) pressed[option] = alignment === option;
  enabled.undo = history.canUndo;
  enabled.redo = history.canRedo;

  for (const [key, style] of Object.entries(lists)) {
    enabled[key] = tools.has('list') && (isText || block?.name === 'list');
    pressed[key] = Boolean(block?.holder.querySelector('.cdx-list-' + style));
  }

  for (const key of insertions) enabled[key] = tools.has(key);
  enabled.insert = insertions.some(key => enabled[key]);
  for (const key of Object.keys(commands)) enabled[key] = true;

  return { hidden: editor.readOnly.isEnabled, textStyle, enabled, pressed };
}

/** Keep the block identity and sanitize inline HTML against the destination's tools. */
async function replaceBlock({ editor, toolbar, block }, type, data, saved) {
  const { blocks, sanitizer } = editor;
  const source = saved.data;
  const html = block.name === 'list' ? source.items[0].content : source.text;
  const text = sanitizer.clean(html, { br: true, ...toolbar.tools.get(type).baseSanitizeConfig });

  if (type === 'list') {
    data.meta = {};
    data.items = [{ content: text, meta: {}, items: [] }];
  } else {
    data.text = text;
  }

  const index = blocks.getBlockIndex(block.id);
  const target = blocks.insert(type, data, undefined, index, true, true, block.id);
  if (!saved.tunes || !Object.keys(saved.tunes).length) return target;
  return blocks.update(target.id, undefined, saved.tunes);
}

/** The block commands operate on the block at the start of the selection. */
export async function execute(key, value, context) {
  const { editor, toolbar, block, ranges } = context;
  const { blocks, caret } = editor;
  if (Object.hasOwn(toolbar.commands, key)) return toolbar.commands[key]({ ...context, value });

  if (key === 'textColor' || key === 'backgroundColor') return applyColor(ranges, key, value);
  if (Object.hasOwn(marks, key) || key === 'clearFormatting') return format(ranges, key, value);

  let target;
  if (key === 'alignment') {
    const { tunes } = await block.save();
    target = await blocks.update(block.id, undefined, { ...tunes, alignment: { alignment: value } });
  } else if (key === 'textStyle') {
    const type = value === 'paragraph' ? 'paragraph' : 'header';
    const data = type === 'header' ? { level: Number(value.slice(-1)) } : {};
    if (type !== block.name) target = await replaceBlock(context, type, data, await block.save());
    else if (type === 'header') target = await blocks.update(block.id, data, (await block.save()).tunes);
  } else if (Object.hasOwn(lists, key)) {
    const style = lists[key];
    const saved = await block.save();
    if (block.name !== 'list') {
      target = await replaceBlock(context, 'list', { style }, saved);
    } else {
      const { data } = saved;
      if (data.style !== style) target = await blocks.update(block.id, { style }, saved.tunes);
      else if (data.items.length === 1 && !data.items[0].items.length) {
        target = await replaceBlock(context, 'paragraph', {}, saved);
      }
    }
  } else if (insertions.includes(key)) {
    const index = block ? blocks.getBlockIndex(block.id) + 1 : blocks.getBlocksCount();
    const data = key === 'table' ? { withHeadings: false, content: [['', ''], ['', '']] } : {};
    target = blocks.insert(key, data, undefined, index, true);
  }

  if (target && target.name !== 'delimiter') caret.setToBlock(target.id, 'end');
  return target;
}
