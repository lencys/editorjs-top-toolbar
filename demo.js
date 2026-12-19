import { version } from './package.json';
import EditorToolbar, { ColorPalette } from 'editorjs-top-toolbar';
import EditorJS from '@editorjs/editorjs';
import Header from '@editorjs/header';
import Underline from '@editorjs/underline';
import List from '@editorjs/list';
import Table from '@editorjs/table';
import Delimiter from '@editorjs/delimiter';
import 'editorjs-top-toolbar/style.css';
import './demo.css';

let journal = [
  { type: 'header', data: { text: 'Two days in Lisbon', level: 2 } },
  {
    type: 'paragraph',
    data: {
      text:
        'We spent Saturday getting lost in <span style="color: #1558bc;"><b>Alfama</b></span>. By ' +
        '<span style="background-color: #f8e988;">golden hour</span>, every tiled wall on the street had turned pink.',
    },
  },
  {
    type: 'paragraph',
    data: {
      text: 'My favorite find was a tiny café with <i>just three tables</i> overlooking the river.',
    },
  },
];

let plans = [
  { type: 'header', data: { text: 'Sunday plans', level: 3 } },
  { type: 'paragraph', data: { text: 'Meet outside the café at nine.' } },
  {
    type: 'list',
    data: {
      style: 'checklist',
      meta: {},
      items: [
        { content: 'Catch tram 28 before breakfast', meta: { checked: true }, items: [] },
        { content: 'Pick up pastries in Belém', meta: { checked: false }, items: [] },
        { content: 'Send a postcard home', meta: { checked: false }, items: [] },
      ],
    },
  },
];

/**
 * Create an independent document with the same set of formatting tools.
 * @param {string} id Editor container ID.
 * @param {object[]} blocks Initial document content.
 * @param {Function} onChange Refresh the preview after an edit.
 * @returns {object} Editor instance and its container.
 */
function createEditor(id, blocks, onChange) {
  let holder = document.getElementById(id);
  let editor = new EditorJS({
    holder,
    minHeight: 24,
    inlineToolbar: true,
    tunes: ['alignment'],
    tools: {
      header: { class: Header, inlineToolbar: true },
      list: { class: List, inlineToolbar: true },
      table: { class: Table, inlineToolbar: true },
      delimiter: Delimiter,
      underline: Underline,
      marks: EditorToolbar.Marks,
      alignment: EditorToolbar.Alignment,
      colors: { class: ColorPalette, config: { nativeDropdown: false } },
    },
    data: { blocks },
    onChange,
  });

  return { editor, holder };
}

/**
 * Share a single toolbar between the travel journal and the itinerary.
 * @returns {Promise<void>} Resolves after the first preview update.
 */
async function startDemo() {
  let json = document.querySelector('#json');
  let output = document.querySelector('#output');
  let words = document.querySelector('#words');
  let previewLabel = document.querySelector('#preview-label');
  let release = document.querySelector('#release');
  release.textContent = 'npm v' + version;
  release.href = 'https://www.npmjs.com/package/editorjs-top-toolbar/v/' + version;

  let toolbar;
  let documents = [createEditor('editor', journal, updatePreview), createEditor('planner', plans, updatePreview)];
  await Promise.all(documents.map(({ editor }) => editor.isReady));

  toolbar = new EditorToolbar({
    editor: documents[0].editor,
    holder: 'toolbar',
    items: [
      [
        {
          key: 'textStyle',
          createDropdown({ label }) {
            let panel = document.createElement('section');
            panel.className = 'demo-styles';

            let heading = document.createElement('strong');
            heading.textContent = label;
            panel.append(heading);
            return panel;
          },
        },
      ],
      [
        'bold',
        {
          key: 'italic',
          showLabel: true,
          icon() {
            let glyph = document.createElement('i');
            glyph.textContent = 'I';
            return glyph;
          },
        },
        'underline',
        'moreFormatting',
        'colorPalette',
        'clearFormatting',
      ],
      ['unorderedList', 'orderedList', 'checklist', 'alignment'],
      [
        'link',
        'table',
        'delimiter',
        {
          key: 'append',
          label: 'Add paragraph',
          icon({ document }) {
            let glyph = document.createElement('span');
            glyph.textContent = '+¶';
            return glyph;
          },
          command({ editor }) {
            let blocks = editor.blocks;
            return blocks.insert('paragraph', { text: '' }, undefined, blocks.getBlocksCount());
          },
        },
      ],
      ['undo', 'redo'],
    ],
    createButton() {
      let button = document.createElement('button');
      button.className = 'demo-command';
      return button;
    },
    createDropdown() {
      let panel = document.createElement('div');
      panel.className = 'demo-panel';
      return panel;
    },
  });

  for (let { editor, holder } of documents) {
    holder.addEventListener('focusin', async () => {
      if (await toolbar.setEditor(editor)) await updatePreview();
    });
  }

  json.addEventListener('toggle', updatePreview);
  document.querySelector('#reset').addEventListener('click', () => {
    location.reload();
  });

  await updatePreview();

  /**
   * Show the active document's word count and, when expanded, its saved JSON.
   * @returns {Promise<void>} Resolves when the visible preview is current.
   */
  async function updatePreview() {
    if (!toolbar) return;
    let active = toolbar.getEditor();
    let { holder } = documents.find(({ editor }) => editor === active);

    for (let entry of documents) {
      entry.holder.parentElement.setAttribute('aria-current', String(entry.editor === active));
    }

    previewLabel.textContent = holder.parentElement.querySelector('header').textContent;
    let blocks = holder.querySelectorAll('.ce-block__content');
    let text = Array.from(blocks, (block) => block.innerText).join(' ');
    let count = text.match(/\S+/g)?.length ?? 0;

    words.textContent = count === 1 ? '1 word' : `${count} words`;

    if (json.open) {
      let data = await active.save();
      if (toolbar.getEditor() === active) output.textContent = JSON.stringify(data, null, 2);
    }
  }
}

startDemo().catch((error) => {
  let message = document.querySelector('#message');
  message.textContent = 'The editor could not start. Reload the page to try again.';
  console.error(error);
});
