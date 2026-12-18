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

let sample = [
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
  { type: 'header', data: { text: 'Sunday plans', level: 3 } },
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
 * Demonstrate toolbar-wide factories and overrides on individual controls.
 * @returns {Promise<void>} Resolves after the first preview update.
 */
async function startDemo() {
  let json = document.querySelector('#json');
  let output = document.querySelector('#output');
  let words = document.querySelector('#words');

  let release = document.querySelector('#release');
  release.textContent = 'npm v' + version;
  release.href = 'https://www.npmjs.com/package/editorjs-top-toolbar/v/' + version;

  let editor = new EditorJS({
    holder: 'editor',
    minHeight: 40,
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
    data: { blocks: sample },
    onChange: updatePreview,
  });

  await editor.isReady;
  new EditorToolbar({
    editor,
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

  json.addEventListener('toggle', updatePreview);
  document.querySelector('#reset').addEventListener('click', () => {
    location.reload();
  });

  await updatePreview();

  /**
   * Counts words in the editor and serializes blocks only while the JSON panel is open.
   * @returns {Promise<void>} Resolves when the visible preview is current.
   */
  async function updatePreview() {
    let blocks = document.querySelectorAll('#editor .ce-block__content');
    let text = Array.from(blocks, (block) => block.innerText).join(' ');
    let count = text.match(/\S+/g)?.length ?? 0;

    words.textContent = count === 1 ? '1 word' : `${count} words`;

    if (json.open) {
      output.textContent = JSON.stringify(await editor.save(), null, 2);
    }
  }
}

startDemo().catch((error) => {
  let message = document.querySelector('#message');
  message.textContent = 'The editor could not start. Reload the page to try again.';
  console.error(error);
});
