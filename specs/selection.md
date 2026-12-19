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

## SEL-07 · Share controls between two editors

**Goal** — Switch the active editor while keeping selections, shortcuts and command history independent.

**Prerequisites** — Two isolated editors with the same tools and one toolbar.

**Steps**

1. Make the first paragraph bold. Save the selected ranges and open Link.
2. Switch to the second editor twice. Try the old ranges, select the second paragraph and press Ctrl+I.
3. Send input to the inactive editor. Switch back and undo Bold, then return to the second editor and undo Italic.
4. On a fresh page, undo Bold and queue Redo. Switch during the render and return to the first editor.

**Expected result** — The same buttons stay mounted. The popup closes and old ranges are rejected.
Only the active editor hides its inline toolbar. Each Undo affects only the intended document.
Switching cancels the queued action. Redo remains available in the original editor after Undo completes.

**Cleanup** — Close the isolated page.

## SEL-08 · Activate an editor with different tools during initialization

**Goal** — Wait for the new editor and use its read-only state and heading configuration.

**Prerequisites** — A bare editor and a second editor with Heading 2 enabled.

**Steps**

1. Pass the second editor to `setEditor()` immediately after creating it in read-only mode.
2. Enable editing, open Text style and choose Heading 2. Switch back to the first editor.

**Expected result** — The toolbar stays hidden in read-only mode. The menu offers Paragraph and Heading 2.
The first editor has no Text style control and its paragraph stays intact.

**Cleanup** — Close the isolated page.

## SEL-09 · Reject conflicting targets and ignore outdated switches

**Goal** — Keep the current binding valid after a failed or superseded switch.

**Prerequisites** — Two isolated editors and a second toolbar for the conflict case.

**Steps**

1. Request an invalid editor and one that already owns a toolbar. Use the original toolbar again.
2. Request an initializing editor, then immediately reselect the current editor.
3. Repeat with a fresh page and destroy the toolbar while initialization is pending.
4. Reject initialization or throw from a button factory when building a new control. Use Bold in the first editor.

**Expected result** — Invalid requests leave the original binding usable. A late initialization cannot override
the latest request or restore a destroyed toolbar. A new toolbar can attach to the unused destination.

**Cleanup** — Close the isolated pages.

## SEL-10 · Switch a shared toolbar in the demo and inside a block

**Goal** — Keep the shared controls and commands scoped to the active editor.

**Prerequisites** — The two-editor demo and an isolated page with an editor nested in another block.

**Steps**

1. Make part of the journal bold, expand the JSON preview, switch to the planner and italicize a phrase.
2. Switch between documents, inspect the preview, and undo each command in its own document.
3. In the isolated page select a word in the nested editor. Switch to it, save the ranges and return to the parent.
4. Try to reuse the child ranges from the parent, including through a custom command.
5. Switch away while an asynchronous command is running, then finish it. Destroy the toolbar.
6. Open the color palette in the journal and focus the planner. Reopen the palette and apply a color there.
7. At a viewport width of 375 px, focus a paragraph in each editor and check the block controls beside the text.

**Expected result** — One visible toolbar controls the active document. The preview, history and formatting
follow that document. A parent cannot format a nested selection. An earlier command cannot reset the next
editor's state. Destruction releases the active editor. Mobile block controls leave the next block readable.

**Cleanup** — Close the isolated pages.

## SEL-11 · Use configured block data only where the tool is registered

**Goal** — Share an insertion menu between editors with different block tools.

**Prerequisites** — An editor with Header and Table, a second editor with neither tool and one shared toolbar.

**Steps**

1. Configure a level-three heading and a three-by-three table as insertions.
2. Select the first paragraph. Insert the heading from the menu command and the table by key.
3. Switch to the second editor and repeat both commands.

**Expected result** — The first editor contains the configured heading and nine table cells. Both calls in the
second editor return false and leave the document intact.

**Cleanup** — Close the isolated page.

## SEL-12 · Run a built-in command without mounting controls

**Goal** — Allow a host to record one edit around a built-in command while keeping the native editor UI.

**Prerequisites** — A toolbar with no renderer, no internal history and a host command hook.

**Steps**

1. Capture the paragraph selection, clear the browser selection and restore it from the toolbar.
2. Run Bold. Record the saved paragraph before and after the command inside the hook.
3. Request an unsupported command and destroy the toolbar.

**Expected result** — The toolbar restores the selected text and mounts no controls. The hook runs once, records the
plain and bold versions of the same paragraph, and skips the rejected command.

**Cleanup** — Close the isolated page.

## SEL-13 · Restrict block operations across a selection

**Goal** — Check that an external control follows the same permissions as the command API.

**Steps**

1. Enable single-block conversions on an editor with two paragraphs and the Header tool. Disable italic.
2. Select both paragraphs, move focus to an external button and try to change the selection to a heading.
3. Apply bold, clear formatting, then place the caret in one paragraph.

**Expected result** — Both paragraphs keep their types. Italic stays unavailable. Bold applies to both paragraphs.
Clearing keeps the link required by the host. A caret enables typing styles and the heading control again.

**Cleanup** — Close the isolated page.
