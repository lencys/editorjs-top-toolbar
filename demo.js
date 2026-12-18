import EditorJS from '@editorjs/editorjs';
import Header from '@editorjs/header';
import Underline from '@editorjs/underline';
import List from '@editorjs/list';
import Table from '@editorjs/table';
import Delimiter from '@editorjs/delimiter';
import ColorPalette from 'editorjs-color-palette';
import EditorToolbar from './index.js';
import './style.css';
import './demo.css';

const sample = [
  { type: 'header', data: { text: 'Two days in Lisbon', level: 2 } },
  {
    type: 'paragraph',
    data: {
      text: 'We spent Saturday getting lost in <span style="color: #1558bc;"><b>Alfama</b></span>. By ' +
        '<span style="background-color: #f8e988;">golden hour</span>, every tiled wall on the street had turned pink.'
    }
  },
  {
    type: 'paragraph',
    data: {
      text: 'My favorite find was a tiny café with <i>just three tables</i> overlooking the river.'
    }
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
        { content: 'Send a postcard home', meta: { checked: false }, items: [] }
      ]
    }
  }
];

const json = document.querySelector('#json');
const output = document.querySelector('#output');
const words = document.querySelector('#words');
const message = document.querySelector('#message');

document.querySelector('#reset').addEventListener('click', () => location.reload());

async function startDemo() {
  const editor = new EditorJS({
    holder: 'editor',
    minHeight: 40,
    tunes: ['alignment'],
    inlineToolbar: true,
    tools: {
      header: { class: Header, inlineToolbar: true },
      underline: Underline,
      marks: EditorToolbar.Marks,
      alignment: EditorToolbar.Alignment,
      list: { class: List, inlineToolbar: true },
      table: { class: Table, inlineToolbar: true },
      delimiter: Delimiter,
      colors: { class: ColorPalette, config: { nativeDropdown: false } }
    },
    data: { blocks: sample },
    onChange: updatePreview
  });

  await editor.isReady;

  new EditorToolbar({
    editor,
    holder: 'toolbar',
    sticky: true,
    items: [
      ['textStyle'],
      ['bold', 'italic', 'underline', 'moreFormatting', 'colorPalette', 'clearFormatting'],
      ['unorderedList', 'orderedList', 'checklist', 'alignment'],
      ['link', 'table', 'delimiter'],
      ['undo', 'redo']
    ]
  });

  json.addEventListener('toggle', updatePreview);
  updatePreview();

  async function updatePreview() {
    const blocks = document.querySelectorAll('#editor .ce-block__content');
    const text = Array.from(blocks, (block) => block.innerText).join(' ');
    const count = (text.match(/\S+/g) || []).length;

    words.textContent = count === 1 ? '1 word' : `${count} words`;

    if (json.open) {
      output.textContent = JSON.stringify(await editor.save(), null, 2);
    }
  }
}

startDemo().catch((error) => {
  message.textContent = 'The editor could not start. Reload the page to try again.';
  console.error(error);
});
