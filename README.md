# Editor.js Top Toolbar

[Try the live editor](https://lencys.github.io/editorjs-top-toolbar/) · [npm package](https://www.npmjs.com/package/editorjs-top-toolbar) · [Demo source](https://github.com/lencys/editorjs-top-toolbar/blob/main/demo.js)

A sticky formatting toolbar for Editor.js with configurable controls and per-editor history. In the demo, select a few
words, click **A** and try several text colors and highlights. Open **View Editor.js JSON** to see the saved markup.

## Quick start

```sh
npm install @editorjs/editorjs editorjs-top-toolbar
```

Place the toolbar outside the editor.

```html
<div id="toolbar"></div>
<div id="editor"></div>
```

Import the stylesheet once and attach the toolbar when Editor.js is ready.

```js
import EditorJS from '@editorjs/editorjs';
import EditorToolbar from 'editorjs-top-toolbar';
import 'editorjs-top-toolbar/style.css';

let editor = new EditorJS({ holder: 'editor', inlineToolbar: true });

await editor.isReady;
let toolbar = new EditorToolbar({ editor, holder: 'toolbar' });
```

The toolbar shows only controls supported by the registered tools. Keep inline tools enabled so Editor.js preserves
their markup when saving. The top toolbar hides the floating inline toolbar for this editor by default.
Pass `hideInlineToolbar: false` to show both.

## Optional tools

To enable every control in the demo, install the extra block tools and underline plugin.

```sh
npm install @editorjs/header @editorjs/underline @editorjs/list@2 @editorjs/table @editorjs/delimiter
```

Use these tool keys when creating the editor. The package includes the alignment tune, extra inline marks and
[Color Palette](https://github.com/lencys/editorjs-color-palette). Setting `nativeDropdown: false` lets the top
toolbar open the palette directly.

```js
import EditorToolbar, { ColorPalette } from 'editorjs-top-toolbar';
import EditorJS from '@editorjs/editorjs';
import Header from '@editorjs/header';
import Underline from '@editorjs/underline';
import List from '@editorjs/list';
import Table from '@editorjs/table';
import Delimiter from '@editorjs/delimiter';
import 'editorjs-top-toolbar/style.css';

let editor = new EditorJS({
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
    colors: { class: ColorPalette, config: { nativeDropdown: false } },
  },
});

await editor.isReady;
let toolbar = new EditorToolbar({ editor, holder: 'toolbar' });
```

## Default controls

Each row represents one button group. Pass `items` to choose or reorder groups, for example
`items: [['bold', 'italic'], ['link'], ['undo', 'redo']]`.

| Default items | Behavior |
| --- | --- |
| `textStyle` | Switch between a paragraph and the configured heading levels. |
| `bold`, `italic`, `underline`, `moreFormatting`, `colorPalette`, `clearFormatting` | Format selected text across editable fields. Clear removes inline marks, colors and links. |
| `unorderedList`, `orderedList`, `checklist`, `alignment` | Convert the first selected block to a list, change list style or align it. Register the alignment tune in read-only views too. |
| `link`, `table`, `delimiter` | Add or remove a link, insert a two-by-two table or add a divider. Links accept HTTP, HTTPS and mailto URLs. |
| `undo`, `redo` | Undo or redo consecutive toolbar commands. |

Use `strikethrough`, `inlineCode`, `superscript` and `subscript` as individual buttons or group them under
`moreFormatting`. Use `insert` to group the table and divider controls.

## Options and lifecycle

- `holder` accepts a DOM element or its ID. Set `root` to identify the editor container explicitly.
- Set `sticky: false` for normal document flow or use `--ett-top` on the holder to offset a sticky header.
- `labels` overrides button names and menu text. `paletteLabels` goes to the color palette.
- `historyLimit` defaults to 30 toolbar commands per editor. History stores block snapshots in memory. Typing clears
  this history and uses browser undo. If the host manages undo, set `historyLimit: 0` and omit the history controls.
- Use arrow keys, Home and End inside the toolbar. Escape closes a popup. Ctrl or Cmd with B, I or U formats selected
  text. Ctrl or Cmd with Z undoes a command. Add Shift to redo.

The toolbar hides in read-only mode. When removing an editor, call `toolbar.destroy()` before `editor.destroy()`.

## External dropdowns

For a host menu such as a [WJ Elements](https://elements.webjet.sk/) dropdown, keep the trigger inside the toolbar
holder. Save the selection before moving focus to the menu, then pass the ranges to the command.

```js
// Before opening the menu
let ranges = toolbar.getRanges();

// When the user picks a color
await toolbar.run('textColor', '#1558bc', ranges);
```

Use `backgroundColor` for highlighting and pass `null` to clear either color. For a command without a value, use
`await toolbar.run('bold', undefined, ranges)`. Capture fresh ranges after each edit because formatting can split
text nodes. Ranges belong to a single editor.

## Custom actions and controls

Add a command under the same key in `items`, `labels` and `commands`. The handler receives `editor`, `toolbar`,
`block`, `ranges` and an optional `value`. Return a promise for an asynchronous edit.

```js
let toolbar = new EditorToolbar({
  editor,
  holder: 'toolbar',
  items: [['bold', 'italic'], ['append']],
  labels: { append: 'Add paragraph' },
  commands: {
    append({ editor }) {
      let blocks = editor.blocks;
      return blocks.insert('paragraph', { text: '' }, undefined, blocks.getBlocksCount());
    },
  },
});
```

To replace the [default renderer](https://github.com/lencys/editorjs-top-toolbar/blob/main/renderer.js), pass a
`renderer` object implementing these methods.

| Method | Contract |
| --- | --- |
| `mount({ holder, groups, labels, sticky, menuKeys, onAction })` | Create the controls. Preserve selection on mousedown. Call `onAction(key, buttonElement)` for built-in actions and popups. |
| `update({ hidden, textStyle, enabled, pressed })` | Update the controls in place. The two state maps use command keys. |
| `destroy()` | Remove the controls and their listeners. |

## Local development

```sh
npm ci
npx playwright install chromium
npm run prettier:check
npm test
python3 -m http.server 8080 --bind 127.0.0.1
```

Run `npm run prettier` to format the JavaScript, CSS and demo HTML. Generated bundles are excluded.
`npm test` rebuilds the demo before running the browser tests. Use `npm run build:demo` to rebuild it separately.
Open the [local demo](http://127.0.0.1:8080/). The [third-party notices](https://github.com/lencys/editorjs-top-toolbar/blob/main/demo-licenses.txt)
cover the bundled demo dependencies.
