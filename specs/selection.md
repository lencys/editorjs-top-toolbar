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
