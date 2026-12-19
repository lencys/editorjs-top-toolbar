# Selection scenarios

## SEL-01 · Apply a saved selection from an external dropdown

**Goal** — Keep formatting scoped to the original editor when a host control takes focus.

**Prerequisites** — Two independent editors with a paragraph each, a toolbar per editor and a dropdown outside both.

**Steps**

1. Save the second editor's selection with `getRanges()`. Select the first paragraph and pass the second editor's ranges to the first toolbar's Bold command.
2. Save the first toolbar's ranges. Focus the dropdown and clear the browser selection.
3. Run Bold on the first toolbar with its saved ranges.

**Expected result** — The first call returns false and leaves both paragraphs unchanged. The second call returns true and makes only the first paragraph bold.

**Cleanup** — Close the isolated page. All content lives in memory.

## SEL-02 · Remove a link from a mixed selection

**Goal** — Remove a link even when the selection starts in plain text.

**Prerequisites** — An editor with the Link control and a paragraph containing plain text followed by a link.

**Steps**

1. Select the entire paragraph and open Link.
2. Choose Remove link.

**Expected result** — Remove link is enabled. Both parts remain in the same order as plain text in the editor and its saved output.

**Cleanup** — Close the isolated page. All content lives in memory.

## SEL-03 · Guard the editor boundary and teardown

**Goal** — Protect live documents when a host passes an incorrect root or removes a toolbar.

**Prerequisites** — Two editors with independent roots and a toolbar on each.

**Steps**

1. Select the first paragraph. Begin a bold command and immediately destroy its toolbar.
2. Attempt to attach a replacement to the first editor using the second editor's root.
3. Attach it again using the first editor's root.

**Expected result** — The pending command returns false without changing the text. An unrelated root is rejected.
The correct root works and the second editor remains unchanged.

**Cleanup** — Close the isolated page.

## SEL-04 · Customize controls while keeping keyboard and selection behavior

**Goal** — Let a host supply individual buttons, icons and dropdowns without duplicating editor commands.

**Prerequisites** — An isolated editor with string and object items, global factories and per-item overrides.

**Steps**

1. Select the paragraph and use a custom Italic button. Check the selection and pressed state.
2. Open Link using the keyboard. Dismiss it with Escape, reopen it and apply a URL.
3. Destroy the toolbar and verify that detached controls are inert. Mount a second toolbar with only Undo and Redo.
4. In the demo, compare the custom Italic icon with the tool icons and open the text style menu.

**Expected result** — Only requested, available controls invoke factories. Per-item options win over global options.
Each action runs once on the selected text. Escape restores focus. Closing and tearing down remove the panels.
The demo exposes the active text style and distinct list icons.

**Cleanup** — Close the isolated pages. No data leaves the editor.

## SEL-05 · Run a command declared on a toolbar item

**Goal** — Define and run an action from a single item while retaining localization, undo and editor isolation.

**Prerequisites** — An isolated editor with an Add paragraph item and the demo with its custom append action.

**Steps**

1. Select the paragraph and run the item's command. Inspect the selection passed to the handler and the inserted block.
2. Undo and redo the insertion. Run the same command by key with a different value and switch to read-only mode.
3. Override a menu key with an item command. Verify that only this command runs and that other toolbar translations remain active.
4. In the demo, choose Add paragraph and undo the new empty paragraph.

**Expected result** — The action needs no separate label or command map. Each activation runs once, makes one undoable edit
and respects read-only mode. Overriding a menu bypasses its popup. No shared configuration is mutated.

**Cleanup** — Close the isolated pages. All changes are in memory.

## SEL-06 · Caret and selection state in native and external controls

**Goal** — Use the same state during editing, for saved selections and with a custom renderer.

**Prerequisites** — The local demo and two isolated editor instances.

**Steps**

1. Place the caret inside nested text color, highlight and bold marks, then in plain text.
2. Select a colored word including plain punctuation. Select only that punctuation afterwards.
3. Check a heading, alignment, lists, links, legacy strikethrough, subscripts and superscripts using saved ranges.
4. Toggle a partial selection and clear formatting inside a link while preserving that link. Move to the second editor.
5. Apply bold across adjacent plain and bold text, then toggle it off. Check the mark count and selected text.

**Expected result** — The color control stays pressed while either layer is present, including at a caret.
A caret alone never enables range-only actions. The host can read the same state independently of focus.
Ordinary marks require all visible text to match. The two editors stay independent.

**Cleanup** — Close the isolated pages. All changes are in memory.
