import EditorToolbar, { ColorPalette } from './index.js';
import EditorJS from '@editorjs/editorjs';
import Header from '@editorjs/header';
import Underline from '@editorjs/underline';
import List from '@editorjs/list';
import Table from '@editorjs/table';
import Delimiter from '@editorjs/delimiter';
import './style.css';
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
 * Mounts the default toolbar once the sample blocks are ready.
 * @returns {Promise<void>} Resolves after the first preview update.
 */
async function startDemo() {
  let json = document.querySelector('#json');
  let output = document.querySelector('#output');
  let words = document.querySelector('#words');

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
  new EditorToolbar({ editor, holder: 'toolbar' });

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
