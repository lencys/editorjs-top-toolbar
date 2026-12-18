# Editor.js Top Toolbar

[Try the live editor](https://lencys.github.io/editorjs-top-toolbar/) · [npm package](https://www.npmjs.com/package/editorjs-top-toolbar) · [Demo source](https://github.com/lencys/editorjs-top-toolbar/blob/main/demo.js)

A sticky, configurable toolbar for Editor.js. Select a few words, choose **A** and apply a text color and a highlight without leaving the palette. Open **View Editor.js JSON** in the demo to see how Editor.js saves the result.

The toolbar attaches to an existing editor after it becomes ready. Each instance owns its selection, menus and command history. The default controls use standard HTML and SVG. Hosts can supply their own renderer.

## Quick start

```sh
npm install @editorjs/editorjs editorjs-top-toolbar
```

Place the two containers next to each other in your page.

```html
<div id="toolbar"></div>
<div id="editor"></div>
```

Use a bundler that supports CSS imports.

```js
import EditorJS from '@editorjs/editorjs';
import EditorToolbar from 'editorjs-top-toolbar';
import 'editorjs-top-toolbar/style.css';

const editor = new EditorJS({
  holder: 'editor',
  inlineToolbar: true,
  tools: { marks: EditorToolbar.Marks }
});

await editor.isReady;
const toolbar = new EditorToolbar({ editor, holder: 'toolbar' });
```

Keep inline tools enabled so Editor.js includes their sanitizer rules when saving. The stylesheet hides the floating inline toolbar only inside this editor. Pass `hideInlineToolbar: false` to show both. Controls that require unregistered tools are omitted.

## Full toolbar

Install the optional tools used in the [demo](https://lencys.github.io/editorjs-top-toolbar/).

```sh
npm install @editorjs/header @editorjs/underline @editorjs/list@2 @editorjs/table @editorjs/delimiter
```

```js
import EditorJS from '@editorjs/editorjs';
import Header from '@editorjs/header';
import Underline from '@editorjs/underline';
import List from '@editorjs/list';
import Table from '@editorjs/table';
import Delimiter from '@editorjs/delimiter';
import EditorToolbar, { ColorPalette } from 'editorjs-top-toolbar';
import 'editorjs-top-toolbar/style.css';

const editor = new EditorJS({
  holder: 'editor',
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
    colors: { class: ColorPalette, config: { nativeDropdown: false } }
  }
});

await editor.isReady;
const toolbar = new EditorToolbar({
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
```

Use the tool keys shown above. The toolbar checks those keys for availability. The [Color Palette](https://github.com/lencys/editorjs-color-palette) plugin is included as a dependency. Its native dropdown is disabled in this example. The top toolbar opens the palette directly, including contrast previews, independent resets and immediate previews over selected text.

| Control | Behavior |
| --- | --- |
| `textStyle` | Switch the current paragraph or heading to a paragraph or configured heading level. |
| `bold`, `italic`, `underline`, `link` | Edit the selected text. Links accept HTTP, HTTPS and mailto URLs. |
| `moreFormatting` | Open strikethrough, inline code, superscript and subscript. Register `marks` to preserve them. They also work as standalone buttons named `strikethrough`, `inlineCode`, `superscript` and `subscript`. |
| `colorPalette`, `clearFormatting` | Color or highlight selected text. Clear removes the supported inline marks, links and colors. |
| `alignment` | Set left, center or right alignment. Register the alignment tune in edit and read-only views. |
| `unorderedList`, `orderedList`, `checklist` | Convert a text block to a list or switch list style. Repeat on a single, unnested item to return to a paragraph. |
| `table`, `delimiter`, `insert` | Insert a two-by-two table or divider. Use `insert` to group these controls. |
| `undo`, `redo` | Replay consecutive toolbar commands. Typing starts a new history and uses browser undo. |

## Configuration and lifecycle

- `editor` is a ready Editor.js instance. `holder` accepts a DOM element or its ID outside the editor. The optional `root` identifies the editor container explicitly.
- `items` is an array of button groups. Omit it for the default layout. Set `sticky: false` for normal document flow, or set `--ett-top` on the holder to offset a sticky header.
- `labels` overrides button names and menu text, for example `{ toolbar: 'Formátovanie', bold: 'Tučné' }`. `paletteLabels` goes to the palette.
- `historyLimit` defaults to 30. Each step stores serialized block data in memory. Set it to 0 and omit the history controls if the host manages undo. A document changed outside the toolbar is never replaced with an older history entry.
- Use arrow keys, Home and End inside the toolbar. Escape dismisses a popup. Ctrl or Cmd with B, I or U acts on selected text. Ctrl or Cmd with Z undoes a command. Add Shift to redo.
- Inline edits work across selected editable fields. Block actions target the first selected block. The toolbar hides in read-only mode.

```js
// In the host's teardown hook
toolbar.destroy();
editor.destroy();
```

## Custom actions and controls

Add a host command for application-specific behavior such as an image picker or annotations. The handler receives `editor`, `toolbar`, the current `block`, the selected `ranges` and an optional `value`. Return a promise for an asynchronous edit.

```js
const toolbar = new EditorToolbar({
  editor,
  holder: 'toolbar',
  items: [['bold', 'italic'], ['append']],
  labels: { append: 'Add paragraph' },
  commands: {
    append({ editor }) {
      const blocks = editor.blocks;
      return blocks.insert('paragraph', { text: '' }, undefined, blocks.getBlocksCount());
    }
  }
});
```

To use an external menu such as a [WJ Elements](https://elements.webjet.sk/) dropdown, pass a `renderer` object implementing these three methods.

| Method | Contract |
| --- | --- |
| `mount({ holder, groups, labels, sticky, onAction })` | Create the host controls. Preserve selection on mousedown. Call `onAction(key, buttonElement)` to use the built-in actions and popups. |
| `update({ hidden, textStyle, enabled, pressed })` | Update the existing controls. The two state maps are indexed by command key. |
| `destroy()` | Detach the controls and their listeners. |

For a host-owned menu, capture `const ranges = toolbar.getRanges()` before moving focus. On selection call `await toolbar.run('textColor', '#1558bc', ranges)` or `await toolbar.run('textStyle', 'header2')` directly. Pass `null` to reset either `textColor` or `backgroundColor`. After each edit read fresh ranges because formatting can split text nodes. The [default renderer](https://github.com/lencys/editorjs-top-toolbar/blob/main/renderer.js) is a working example.

## Local development

```sh
npm ci
npx playwright install chromium
npm test
npm run build:demo
```

Serve the project directory over HTTP and open `index.html`. The demo bundles Editor.js and its tools locally. Its [third-party notices](https://github.com/lencys/editorjs-top-toolbar/blob/main/demo-licenses.txt) apply to the bundled demo. The npm package contains the toolbar modules, stylesheet and documentation.
