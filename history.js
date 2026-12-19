/**
 * Save blocks individually to preserve empty paragraphs that editor.save() filters out.
 * Serialize before running a command so changes to tool data cannot alter history.
 * @param {object} blocks Editor.js block API.
 * @param {object} [active] Block whose data the command can reuse.
 * @returns {Promise<{state: string, selected: object|undefined}>} Serialized document and optional active block data.
 * @throws {Error} If any block fails to provide its data.
 */
async function snapshot(blocks, active) {
  let selected;
  let pending = Array.from({ length: blocks.getBlocksCount() }, async (_, index) => {
    let block = blocks.getBlockByIndex(index);
    let saved = await block?.save();

    if (saved?.data === undefined) throw new Error('Cannot record a partial Editor.js document.');

    if (block.id === active?.id) selected = saved;

    return { id: block.id, type: block.name, data: saved.data, tunes: saved.tunes };
  });

  let values = await Promise.all(pending);

  return { state: JSON.stringify(values), selected };
}

/**
 * Keep a bounded undo and redo history for one editor's toolbar commands.
 */
export default class History {
  #blocks;
  #limit;
  #states = [];
  #position = 0;
  #generation = 0;

  /**
   * Configure how many consecutive toolbar edits this editor can undo.
   * @param {object} editor Ready Editor.js instance.
   * @param {number} [limit=30] Maximum command count. Zero disables snapshots.
   * @throws {RangeError} If the limit is negative or is not a safe integer.
   */
  constructor(editor, limit = 30) {
    if (!Number.isSafeInteger(limit) || limit < 0) {
      throw new RangeError('History limit must be a non-negative integer.');
    }

    this.#blocks = editor.blocks;
    this.#limit = limit;
  }

  /**
   * Check for a document state before the current command.
   * @returns {boolean} Whether undo is available.
   */
  get canUndo() {
    return this.#position > 0;
  }

  /**
   * Check for a document state after the current command.
   * @returns {boolean} Whether redo is available.
   */
  get canRedo() {
    return this.#position + 1 < this.#states.length;
  }

  /**
   * Invalidate both completed commands and in-flight snapshots when typing resumes.
   * @returns {void}
   */
  clear() {
    this.#generation++;
    this.#states = [];
    this.#position = 0;
  }

  /**
   * Record a command as one edit, even when it affects multiple blocks.
   * @param {Function} callback Command receiving the saved active block when available.
   * @param {object} [block] Active Editor.js block.
   * @param {AbortSignal} signal Released when the toolbar leaves this editor.
   * @returns {Promise<unknown>} Command result, or false if invalidated before execution.
   */
  async record(callback, block, signal) {
    if (!this.#limit) return callback();

    let generation = this.#generation;
    let { state: before, selected } = await snapshot(this.#blocks, block);
    if (signal.aborted || generation !== this.#generation) return false;

    let result = await callback(selected);
    if (signal.aborted || generation !== this.#generation) return result;

    let { state: after } = await snapshot(this.#blocks);
    if (generation !== this.#generation) return result;

    // A programmatic change may have bypassed the editor's input listeners.
    if (before !== this.#states[this.#position]) {
      this.#states = [before];
      this.#position = 0;
    }

    if (before === after) return result;

    this.#states.splice(this.#position + 1, Infinity, after);

    if (this.#position === this.#limit) this.#states.shift();
    else this.#position++;

    return result;
  }

  /**
   * Restore a snapshot only while the live document matches the current history entry.
   * @param {'undo'|'redo'} direction Requested history step.
   * @param {AbortSignal} signal Cancel before render. Once started, render must update the history position.
   * @returns {Promise<boolean>} Whether the restore completed without invalidation.
   */
  async restore(direction, signal) {
    let position = this.#position + (direction === 'undo' ? -1 : 1);

    if (position < 0 || position >= this.#states.length) return false;

    let generation = this.#generation;
    let { state } = await snapshot(this.#blocks);
    if (signal.aborted || generation !== this.#generation) return false;

    if (state !== this.#states[this.#position]) {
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
