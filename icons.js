// Each glyph uses the same 20 × 20 grid. Labels are supplied by the owning buttons.
let paths = {
  textStyle: 'M3.5 6V3.5h13V6M10 3.5v13M7.5 16.5h5',
  chevron: 'M4.5 7.5 10 13l5.5-5.5',
  bold: 'M5.5 3.5H11a3.15 3.15 0 0 1 0 6.3H5.5m0 0h6.2a3.35 3.35 0 0 1 0 6.7H5.5zM5.5 3.5v6.3',
  italic: 'M8.5 3.5h7m-11 13h7M12 3.5l-4 13',
  underline: 'M5 3v6a5 5 0 0 0 10 0V3M3.5 17h13',
  strikethrough:
    'M14.4 5.2C13.7 3.8 12.2 3 10 3 6.2 3 4.7 5.6 6.1 7.6M3 10h14m-3.1 2.4C15.5 15 13.2 17 10 17c-2.5 0-4.1-1.1-4.8-2.8',
  colorPalette: 'M3.5 16.5 9.4 3.8a.65.65 0 0 1 1.2 0l5.9 12.7M5.7 12h8.6',
  clearFormatting: 'M4 3.5h12M10.5 3.5 6 16.5M11.5 11.5l5 5m0-5-5 5',
  unorderedList: 'M3 4.5h.3M3 10h.3M3 15.5h.3M7 4.5h10M7 10h10M7 15.5h10',
  orderedList: 'M2.4 4 4 3v5M2 12.4c.5-1.6 3.7-1.5 3 .6-.25.8-1.8 2-3 3.5h3.5M8.5 5.5H17m-8.5 8.6H17',
  checklist: 'M2 5.3 3.7 7 6.8 3.5M2 13.8l1.7 1.7L6.8 12m3.2-6.5h7m-7 8.5h7',
  link: 'M7.5 12.5l5-5M8 6l2-2a4.25 4.25 0 0 1 6 6l-2 2M6 8l-2 2a4.25 4.25 0 0 0 6 6l2-2',
  table:
    'M4.5 3h11A1.5 1.5 0 0 1 17 4.5v11a1.5 1.5 0 0 1-1.5 1.5h-11A1.5 1.5 0 0 1 3 15.5v-11A1.5 1.5 0 0 1 4.5 3ZM3 7.5h14M8 7.5V17',
  delimiter: 'M2.5 10h15M6 4.5h8M6 15.5h8',
  undo: 'M7 4 2.5 8.5 7 13M3 8.5h10a4 4 0 0 1 0 8h-2',
  redo: 'M13 4l4.5 4.5L13 13m4-4.5H7a4 4 0 0 0 0 8h2',
  alignment: 'M2.5 4h15m-15 4h10m-10 4h15m-15 4h10',
  image: 'M5 3h10q2 0 2 2v10q0 2-2 2H5q-2 0-2-2V5q0-2 2-2Zm-2 11 4-4 3 3 4-4 3 3M7 6.5v.1',
  annotation: 'M5 3h10a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H8l-4.5 2 .5-2.3A2 2 0 0 1 3 13V5a2 2 0 0 1 2-2Zm2 5h6m-6 3h4',
  moreFormatting: 'M4 10h.1m5.85 0h.1m5.85 0h.1',
  insert: 'M10 3v14M3 10h14',
  inlineCode: 'M5.5 6 2 10l3.5 4m9-8 3.5 4-3.5 4M12 3 8 17',
  superscript: 'M2.5 7l7 9m-7 0 7-9m3-2.5c.6-2.5 5.4-2 4.4.6-.4 1.1-3.4 3-4.4 4.4H17',
  subscript: 'M2.5 4l7 9m-7 0 7-9m3 8c.6-2.5 5.4-2 4.4.6-.4 1.1-3.4 3-4.4 4.4H17',
};

let weights = { bold: 2.6, chevron: 2.2, moreFormatting: 2.7 };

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
