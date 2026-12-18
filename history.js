/**
 * Capture each block before validation. Editor.js normally drops empty paragraphs
 * from editor.save(), but deleting one would move the user's editing position.
 * Serialize once so plugins cannot mutate saved states through shared objects.
 */
async function snapshot(blocks) {
  const values = await Promise.all(Array.from({ length: blocks.getBlocksCount() }, async (_, index) => {
    const block = blocks.getBlockByIndex(index);
    const saved = await block.save();

    if (!saved || saved.data === undefined) {
      throw new Error('Cannot record a partial Editor.js document.');
    }

    return { id: block.id, type: block.name, data: saved.data, tunes: saved.tunes };
  }));

  return JSON.stringify(values);
}

/** Per-editor, in-memory history of toolbar commands. */
export default class History {
  #blocks;
  #limit;
  #states = [];
  #position = 0;
  #generation = 0;

  constructor(editor, limit = 30) {
    if (!Number.isSafeInteger(limit) || limit < 0) {
      throw new RangeError('History limit must be a non-negative integer.');
    }

    this.#blocks = editor.blocks;
    this.#limit = limit;
  }

  get canUndo() {
    return this.#position > 0;
  }

  get canRedo() {
    return this.#position + 1 < this.#states.length;
  }

  /** Invalidate pending snapshots as well as completed commands. */
  clear() {
    this.#generation++;
    this.#states = [];
    this.#position = 0;
  }

  /** Record one command, even when it operates on multiple blocks. */
  async record(callback) {
    if (!this.#limit) return callback();

    const generation = this.#generation;
    const before = await snapshot(this.#blocks);
    if (generation !== this.#generation) return;

    const result = await callback();
    if (generation !== this.#generation) return result;

    const after = await snapshot(this.#blocks);
    if (generation !== this.#generation) return result;

    // A programmatic change may have bypassed the editor's input listeners.
    if (before !== this.#states[this.#position]) {
      this.#states = [before];
      this.#position = 0;
    }

    if (before !== after) {
      this.#states.splice(this.#position + 1, Infinity, after);

      if (this.#position === this.#limit) {
        this.#states.shift();
      } else {
        this.#position++;
      }
    }

    return result;
  }

  async undo() {
    return this.canUndo && this.#restore(this.#position - 1);
  }

  async redo() {
    return this.canRedo && this.#restore(this.#position + 1);
  }

  async #restore(position) {
    const generation = this.#generation;
    const current = await snapshot(this.#blocks);
    if (generation !== this.#generation) return false;

    // Never replay over a document edited outside the toolbar.
    if (current !== this.#states[this.#position]) {
      this.clear();
      return false;
    }

    await this.#blocks.render({ blocks: JSON.parse(this.#states[position]) });
    if (generation !== this.#generation) return false;

    this.#position = position;
    this.#blocks.getBlockByIndex(0)?.dispatchChange();
    return true;
  }
}
