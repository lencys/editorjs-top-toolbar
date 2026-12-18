import { lists } from './commands.js';

// Only toolbar-owned commands need local artwork.
let paths = {
  chevron: 'M4.5 7.5 10 13l5.5-5.5',
  strikethrough:
    'M14.4 5.2C13.7 3.8 12.2 3 10 3 6.2 3 4.7 5.6 6.1 7.6M3 10h14m-3.1 2.4C15.5 15 13.2 17 10 17c-2.5 0-4.1-1.1-4.8-2.8',
  colorPalette: 'M3.5 16.5 9.4 3.8a.65.65 0 0 1 1.2 0l5.9 12.7M5.7 12h8.6',
  clearFormatting: 'M4 3.5h12M10.5 3.5 6 16.5M11.5 11.5l5 5m0-5-5 5',
  undo: 'M7 4 2.5 8.5 7 13M3 8.5h10a4 4 0 0 1 0 8h-2',
  redo: 'M13 4l4.5 4.5L13 13m4-4.5H7a4 4 0 0 0 0 8h2',
  alignment: 'M2.5 4h15m-15 4h10m-10 4h15m-15 4h10',
  moreFormatting: 'M4 10h.1m5.85 0h.1m5.85 0h.1',
  insert: 'M10 3v14M3 10h14',
  inlineCode: 'M5.5 6 2 10l3.5 4m9-8 3.5 4-3.5 4M12 3 8 17',
  superscript: 'M2.5 7l7 9m-7 0 7-9m3-2.5c.6-2.5 5.4-2 4.4.6-.4 1.1-3.4 3-4.4 4.4H17',
  subscript: 'M2.5 4l7 9m-7 0 7-9m3 8c.6-2.5 5.4-2 4.4.6-.4 1.1-3.4 3-4.4 4.4H17',
};

let weights = { chevron: 2.2, moreFormatting: 2.7 };

/**
 * Draw an icon using the current text color of its button.
 * @param {Document} doc Document containing the toolbar.
 * @param {string} key Command or glyph name.
 * @returns {SVGElement|null} A decorative icon, or null for a text-only action.
 */
export function icon(doc, key) {
  if (!Object.hasOwn(paths, key)) return null;

  let namespace = 'http://www.w3.org/2000/svg';
  let size = key === 'chevron' ? '13' : '18';

  let htmlIcon = doc.createElementNS(namespace, 'svg');
  htmlIcon.setAttribute('viewBox', '0 0 20 20');
  htmlIcon.setAttribute('aria-hidden', 'true');
  htmlIcon.setAttribute('width', size);
  htmlIcon.setAttribute('height', size);
  htmlIcon.setAttribute('fill', 'none');
  htmlIcon.setAttribute('stroke', 'currentColor');
  htmlIcon.setAttribute('stroke-width', weights[key] || 1.8);
  htmlIcon.setAttribute('stroke-linecap', 'round');
  htmlIcon.setAttribute('stroke-linejoin', 'round');

  let htmlPath = doc.createElementNS(namespace, 'path');
  htmlPath.setAttribute('d', paths[key]);

  // APPEND
  htmlIcon.append(htmlPath);

  return htmlIcon;
}

/**
 * Read artwork from the registered block or inline tool only when its button is mounted.
 * @param {Document} doc Toolbar document.
 * @param {string} key Command name.
 * @param {Map} tools Block tools registered with this editor.
 * @returns {SVGElement|null} A detached glyph without any Editor.js button handlers.
 */
export function toolIcon(doc, key, tools) {
  let source;
  if (Object.hasOwn(lists, key)) {
    source = tools.get('list')?.toolbox?.find((entry) => entry.data?.style === lists[key])?.icon;
  } else if (['bold', 'italic', 'underline', 'link'].includes(key)) {
    for (let block of tools.values()) {
      let adapter = block.inlineTools.get(key);
      if (!adapter) continue;

      let tool = adapter.create();
      let view = tool.toolboxIcon ?? tool.render();
      source = view?.icon ?? view;
      break;
    }
  } else {
    let name = key === 'textStyle' ? 'paragraph' : key;
    source = tools.get(name)?.toolbox?.[0]?.icon;
  }

  // Editor.js supplies trusted SVG strings, menu definitions or detached buttons.
  if (typeof source === 'string') {
    let template = doc.createElement('template');
    template.innerHTML = source;
    source = template.content;
  }

  let svg = source?.matches?.('svg') ? source : source?.querySelector?.('svg');
  if (!svg) return null;

  let glyph = doc.importNode(svg, true);
  glyph.setAttribute('width', '24');
  glyph.setAttribute('height', '24');
  return glyph;
}
