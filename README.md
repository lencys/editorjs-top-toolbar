# Editor.js Top Toolbar

[Try the live editor](https://lencys.github.io/editorjs-top-toolbar/) · [npm package](https://www.npmjs.com/package/editorjs-top-toolbar) · [Demo source](https://github.com/lencys/editorjs-top-toolbar/blob/main/demo.js)

A sticky formatting toolbar for Editor.js with configurable controls and per-editor history.

![Apply bold, text color and a highlight in one editor, then center a heading and undo the change in the other](./docs/editorjs-top-toolbar.gif)

In the demo, select text in either editor to [switch the shared toolbar](#share-one-toolbar-between-editors).
Apply a color with **A** or add a paragraph with **+¶**. Open **View Editor.js JSON** to inspect the active document.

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

## Share one toolbar between editors

Give each document its own Editor.js instance. Mount the toolbar once, outside both editors.
Use `focusin` to switch on mouse clicks and keyboard navigation. The host decides when to switch.

```html
<div id="toolbar"></div>
<div id="journal"></div>
<div id="planner"></div>
```

```js
import EditorJS from '@editorjs/editorjs';
import EditorToolbar from 'editorjs-top-toolbar';
import 'editorjs-top-toolbar/style.css';

const documents = ['journal', 'planner'].map((id) => {
  const holder = document.getElementById(id);
  return { holder, editor: new EditorJS({ holder, inlineToolbar: true }) };
});

await Promise.all(documents.map(({ editor }) => editor.isReady));
const toolbar = new EditorToolbar({ holder: 'toolbar', editor: documents[0].editor });

for (const { holder, editor } of documents) {
  holder.addEventListener('focusin', () => toolbar.setEditor(editor));
}

async function saveActiveDocument() {
  return toolbar.getEditor().save();
}
```

- `await toolbar.setEditor(editor)` waits for `editor.isReady` and returns `true` when the requested instance is
  active. Passing the active instance again keeps its selection and controls. Switching leaves keyboard focus in place.
- `toolbar.getEditor()` synchronously returns the active instance. It keeps returning the previous editor while
  a switch is pending and returns `null` after `toolbar.destroy()`.
- The latest request wins. A superseded request or a call on a destroyed toolbar resolves to `false`.
  An invalid target, a failed initialization or an editor already bound to another toolbar rejects the request
  and leaves the current editor attached. Both editors and the toolbar must share a document.
- Switching closes open panels, clears saved ranges and updates tools, shortcuts and read-only state.
  Undo and redo follow each Editor.js instance. Use the `editor` passed to a [custom action](#custom-actions-and-controls)
  to edit the document that started it.

For nested editors, handle `focusin` at the closest editor holder only. For a lazily created editor,
pass the instance to `setEditor` as soon as you create it. The [demo source](https://github.com/lencys/editorjs-top-toolbar/blob/main/demo.js) also shows how to
refresh a JSON preview after a successful switch.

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
| `link`, `table`, `delimiter` | Add or remove a link, insert a table using the registered tool settings or add a divider. Links accept HTTP, HTTPS and mailto URLs. |
| `undo`, `redo` | Undo or redo consecutive toolbar commands. |

Use `strikethrough`, `inlineCode`, `superscript` and `subscript` as individual buttons or group them under
`moreFormatting`. Use `insert` to group the table and divider controls. Add `indent` and `outdent` for lists.
These commands use the list tool's Tab and Shift+Tab behavior.

## Custom buttons, icons and dropdowns

Use a string to keep the default control. To customize one button, replace that string with an object containing
the same `key`. The command, selection handling, shortcuts and history stay with the toolbar. Try **Italic** and
the first dropdown in the [live demo](https://lencys.github.io/editorjs-top-toolbar/) or read its
[complete configuration](https://github.com/lencys/editorjs-top-toolbar/blob/main/demo.js).

```js
// Use this instead of the Quick start constructor, after editor.isReady.
let toolbar = new EditorToolbar({
  editor,
  holder: 'toolbar',
  items: [
    [
      'bold',
      {
        key: 'italic',
        label: 'Kurzíva',
        showLabel: true,
        icon({ document }) {
          let glyph = document.createElement('i');
          glyph.textContent = 'I';
          return glyph;
        },
      },
    ],
    ['link'],
    ['undo', 'redo'],
  ],
  createButton({ document }) {
    let button = document.createElement('button');
    button.className = 'my-command';
    return button;
  },
  createDropdown({ document, label }) {
    let panel = document.createElement('section');
    let heading = document.createElement('strong');
    heading.textContent = label;
    panel.append(heading);
    return panel;
  },
});
```

### How the hooks work

| Hook | What it receives | What to return |
| --- | --- | --- |
| `createIcon` or item `icon` | `{ key, label, showLabel, document }` | A fresh SVG or HTML element. Return `undefined` to continue icon lookup. |
| `createButton` | `{ key, label, showLabel, icon, document }` | A detached HTML element. Leave it empty for automatic content or supply its children yourself. |
| `createDropdown` | `{ key, label, button, document }` | A fresh, detached panel for each opening. The toolbar appends its choices, link form or color palette. |
| `updateButton(button, state)` | The existing element and `{ key, label, active, disabled, textStyle }` | No return value. Use this to reflect command state in a component-specific attribute. |

- A control's `label` overrides `labels[key]` for its tooltip and accessible name. `showLabel` defaults to true for
  `textStyle` and false for the other controls. Text style shows the current paragraph or heading.
- For `createButton`, `createDropdown` and `updateButton`, an item hook takes precedence over the toolbar hook.
  For example, `{ key: 'link', createDropdown: createLinkPanel }` customizes only Link.
- Icon lookup stops at the first result from the item's `icon`, the global `createIcon`, the registered Editor.js tool
  or a built-in toolbar glyph. A button without an icon displays its label. Each list icon follows the tool's list style.
- Only supported items in `items` create controls. With `items: [['undo', 'redo']]`, only those two buttons request
  icons. This limits DOM work at runtime. The JavaScript bundle can still include the toolbar's own glyphs and commands.

### Use a custom element

A host can supply a [WJ Elements](https://elements.webjet.sk/) button after registering it in the application.
For example, set this factory on the toolbar or on a single item. A populated button owns all its visible content,
including any menu indicator. The toolbar sets its accessible name, handles activation and updates disabled and
pressed states. Use a single focusable control.

```js
function createButton({ document, label, icon, showLabel }) {
  let button = document.createElement('wje-button');
  button.setAttribute('variant', 'text');
  if (icon) button.append(icon);
  if (showLabel || !icon) button.append(label);
  return button;
}
```

`createDropdown` supplies the panel for `textStyle`, `moreFormatting`, `alignment`, `insert`, `link` and `colorPalette`.
The toolbar attaches the panel to the document body, positions it by the trigger, manages focus and removes it on
close. Escape returns focus to the trigger. If your component manages its own trigger, positioning and open state,
use the [external dropdown API](#external-dropdowns).

## Options and lifecycle

- `holder` accepts a DOM element or its ID. Set `root` to identify the initial editor container explicitly.
  The toolbar finds subsequent roots from the target editor's first block.
- Set `sticky: false` for normal document flow or use `--ett-top` on the holder to offset a sticky header.
- `labels` is optional. Use it for shared translations such as `toolbar`, `header1`, `apply`, `unlink` and `invalidLink`.
  Set `label` on the item for an individual button. `paletteLabels` goes to the color palette.
- `historyLimit` defaults to 30 toolbar commands per editor. History stores block snapshots in memory. Typing clears
  this history and uses browser undo. If the host manages undo, set `historyLimit: 0` and omit the history controls.
- Use arrow keys, Home and End inside the toolbar. Escape closes a popup. Ctrl or Cmd with B, I or U formats selected
  text. Ctrl or Cmd with Z undoes a command. Add Shift to redo.

The toolbar hides in read-only mode. Before destroying the active editor, switch to another editor or call
`toolbar.destroy()`. The toolbar leaves the Editor.js instances under the host's control.

## Use the commands with your own controls

You can mount a [custom renderer](#custom-actions-and-controls) or pass `renderer: null` to keep the native
Editor.js controls and use the same commands from another surface. In this mode the toolbar needs no holder.
This example assumes that the editor has the Header and Table tools and that the host provides a button.

```js
const commands = new EditorToolbar({
  editor,
  renderer: null,
  historyLimit: 0,
  singleBlock: true,
  allowCaret: true,
  insertions: { table: { withHeadings: false, content: [['', ''], ['', '']] } },
  ownsControl: (node) => node === button,
  onStateChange: ({ hidden, enabled }) => {
    button.disabled = hidden || !enabled.textStyle;
  },
  async onCommand({ editor }, execute) {
    const before = await editor.save();
    const result = await execute();
    if (result !== false) recordEdit(before, await editor.save());
    return result;
  },
});

button.addEventListener('click', () => commands.run('textStyle', 'header2'));
```

- Omit `onCommand` and `historyLimit` for built-in history. A host that owns history supplies its own
  `recordEdit`. The hook receives `{ key, value, editor, block, signal }` and a function that runs the validated
  edit. Call it once and return its result. The signal aborts when the toolbar switches editors or is destroyed.
  For nested editors, save the parent document in this hook to keep one undo step per change.
- `ownsControl(node)` identifies external panels in the event path. Read `state` or subscribe with
  `onStateChange(state)`. Use `captureSelection()` to save the current selection, `range` to read it,
  `restoreSelection()` to return focus and `clearSelection()` to forget it. `getLink()` expands a caret
  inside a link and returns `{ href, canUnlink }`. Save `getRanges()` before opening a modal and pass
  those ranges to `run('link', url, ranges)` or `run('link', null, ranges)` after it closes.
- `insertions` maps block names to initial data. The plugin checks the active editor's registered tools
  before running `run('insert', name)`. Use `disabledTools` to exclude individual tools or commands.
  A custom renderer can keep an unavailable button visible with `alwaysVisible: true` and use
  `enabled[key]` to disable it. For a menu of independent actions, provide `options` with their command keys.
- `allowCaret: true` enables typing styles at the caret. `singleBlock: true` disables block conversions,
  alignment and links across blocks. Inline formatting can still span several blocks.
- `inlineTools` maps command keys to registered inline tool names, for example
  `{ colorPalette: 'color', subscript: 'subscript' }`. Use `formatOptions` to configure the saved markup,
  for example `{ defaults: { preserveLinks: true }, subscript: { className: 'cdx-subscript' } }`.
  Each command accepts the options of `formatSelection`. A custom link form can supply its URL policy as
  `formatOptions.link.validate(url)`.

## Saved selections

The renderer receives `pressed.colorPalette` for both text color and highlight. It is true when the caret is
inside either mark or any visible part of the selection has one. A caret does not enable commands that need
selected text. Other inline controls report a match when all visible text shares that format.

Hosts that save their own selection can read the same state without moving focus or mounting a toolbar.

```js
import { getSelectionState, formatSelection } from 'editorjs-top-toolbar';

const { pressed, alignment, textStyle } = getSelectionState({ block, ranges, caret });
colorButton.setAttribute('aria-pressed', String(pressed.colorPalette));

// Inside a host-managed undo transaction
formatSelection(ranges, 'clearFormatting', { preserveLinks: true });
```

Pass the first Editor.js block and nonempty ranges clipped to editable fields of the same editor. For a caret,
pass a collapsed `Range` as `caret` and an empty `ranges` array. Read the state again after each edit.
The result includes list styles (`unorderedList`, `orderedList`, `checklist`), heading level and alignment.

`formatSelection(ranges, key, options)` toggles bold, italic, underline, strikethrough, inlineCode, superscript
or subscript, or runs clearFormatting. It returns false for unsupported keys or empty selections. Use
`className` for an inline tool's markup or `wrap(range)` to wrap each isolated text node with that tool.
Clearing honors `preserveLinks` and `preserveColors`. The host owns permissions, history and persistence
when calling this function directly. Use `toolbar.run()` for the toolbar's own checks and undo stack.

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

Define the button and its `command` together in `items`. For example, select **+¶** in the
[live demo](https://lencys.github.io/editorjs-top-toolbar/) to add a paragraph at the end of the document.
This example works with a plain Editor.js instance and needs no separate translation or callback map.

```js
let toolbar = new EditorToolbar({
  editor,
  holder: 'toolbar',
  items: [
    ['bold', 'italic'],
    [
      {
        key: 'append',
        label: 'Add paragraph',
        command({ editor, value = '' }) {
          let blocks = editor.blocks;
          return blocks.insert('paragraph', { text: value }, undefined, blocks.getBlocksCount());
        },
      },
    ],
    ['undo', 'redo'],
  ],
});
```

- Each `command` receives `{ editor, toolbar, block, ranges, value }`. A click supplies no value. Use
  `await toolbar.run('append', 'New paragraph')` to supply one from application code.
- A command can run without a text selection. Check `ranges` if your action needs selected text. Return a
  promise for asynchronous edits. The toolbar handles read-only mode and records the edit as one undo step.
- Define one command per key. A command on a built-in key replaces its action, including any popup,
  for this toolbar instance. Omit `command` to change presentation only.

### Custom renderer

To replace the [default renderer](https://github.com/lencys/editorjs-top-toolbar/blob/main/renderer.js), pass a
`renderer` object implementing these methods. A replacement renderer manages its own buttons and icons.
`groups` contains the original string keys. `items` contains the resolved objects in the same order.

| Method | Contract |
| --- | --- |
| `mount({ holder, groups, items, labels, sticky, menuKeys, onAction })` | Create the controls. Preserve selection on mousedown. Call `onAction(key, buttonElement, item)` for built-in actions and popups. The optional third argument passes per-item dropdown settings. |
| `setItems(options)` (optional) | Replace the controls when a switch changes the supported groups. Receives the same options as `mount`. Without this method the toolbar calls `destroy` and `mount` for changed groups. |
| `update({ hidden, textStyle, enabled, pressed })` | Update the controls in place. The two state maps use command keys. |
| `destroy()` | Remove the controls and their listeners. |

When the button groups stay the same, switching editors reuses the existing controls and calls `update`.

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

## License

[MIT](./LICENSE) © 2026 Lukáš Ondrejček. The bundled demo dependencies retain their
[respective licenses](./demo-licenses.txt).
