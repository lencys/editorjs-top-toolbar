import { expect, test } from '@playwright/test';
import { build } from 'esbuild';

let script;
let styles;

test.beforeAll(async () => {
  // Resolve the public package exports as a consumer would. Keep the bundle in memory.
  const { outputFiles } = await build({
    bundle: true,
    write: false,
    outdir: 'out',
    stdin: {
      resolveDir: process.cwd(),
      contents: `
        import EditorJS from '@editorjs/editorjs';
        import EditorToolbar, { getSelectionState, formatSelection } from 'editorjs-top-toolbar';
        window.getSelectionState = getSelectionState;
        window.formatSelection = formatSelection;
        import 'editorjs-top-toolbar/style.css';

        window.attach = (editor, holder, options) => new EditorToolbar({ editor, holder, ...options });
        window.start = async (id, options) => {
          const editor = new EditorJS({
            holder: id,
            data: { blocks: [{ type: 'paragraph', data: { text: id } }] }
          });
          await editor.isReady;
          return { editor, toolbar: window.attach(editor, id + '-bar', options) };
        };
      `,
    },
  });

  script = outputFiles.find((file) => file.path.endsWith('.js')).text;
  styles = outputFiles.find((file) => file.path.endsWith('.css')).text;
});

test.beforeEach(async ({ page }) => {
  page.on('pageerror', (error) => {
    throw error;
  });
  await page.setContent(`
    <div id="north-bar"></div><div id="north"></div>
    <div id="south-bar"></div><div id="south"></div>
  `);
  await page.addStyleTag({ content: styles });
  await page.addScriptTag({ content: script });
});

async function select(page, id) {
  await page.locator('#' + id + ' .ce-paragraph').evaluate((field) => {
    field.focus();
    getSelection().selectAllChildren(field);
  });
}

test('two bare editors expose only registered tools and keep selections separate', async ({ page }) => {
  await page.evaluate(async () => {
    window.first = await start('north');
    window.second = await start('south');
  });
  const north = page.locator('#north-bar');
  const south = page.locator('#south-bar');
  const bold = { name: 'Bold' };

  await expect(north).toHaveCSS('position', 'sticky');
  await expect(
    north.locator('[data-action="table"], [data-action="underline"], [data-action="colorPalette"]'),
  ).toHaveCount(0);
  await select(page, 'north');
  await expect(north.getByRole('button', bold)).toBeEnabled();
  await expect(south.getByRole('button', bold)).toBeDisabled();
  await select(page, 'south');
  await expect(north.getByRole('button', bold)).toBeDisabled();
  await south.getByRole('button', bold).click();
  await expect(south.getByRole('button', { name: 'Undo' })).toBeEnabled();
  await expect(north.getByRole('button', { name: 'Undo' })).toBeDisabled();

  const texts = await page.evaluate(async () => {
    const saved = await Promise.all([first.editor.save(), second.editor.save()]);
    return saved.map((data) => data.blocks[0].data.text);
  });
  expect(texts).toEqual(['north', '<b>south</b>']);
});

test('SEL-05 read-only mode hides the toolbar and rejects item commands until editing resumes', async ({ page }) => {
  await page.evaluate(async () => {
    window.first = await start('north', {
      items: [
        [
          {
            key: 'append',
            label: 'Add paragraph',
            command({ editor: { blocks }, value = 'New' }) {
              return blocks.insert('paragraph', { text: value }, undefined, blocks.getBlocksCount());
            },
          },
        ],
      ],
      labels: { toolbar: 'Actions' },
    });
  });
  const bar = page.getByRole('toolbar', { name: 'Actions' });
  await expect(bar.getByRole('button', { name: 'Add paragraph' })).toBeVisible();

  await page.evaluate(() => first.editor.readOnly.toggle(true));
  await expect(page.locator('#north-bar [role="toolbar"]')).toBeHidden();
  expect(await page.evaluate(() => first.toolbar.run('append', 'Blocked'))).toBe(false);
  await expect(page.locator('#north .ce-paragraph')).toHaveCount(1);

  await page.evaluate(() => first.editor.readOnly.toggle(false));
  await expect(bar).toBeVisible();
  expect(await page.evaluate(() => first.toolbar.run('append', 'Added'))).toBe(true);
  await bar.getByRole('button', { name: 'Add paragraph' }).click();
  await expect(page.locator('#north .ce-paragraph')).toHaveText(['north', 'Added', 'New']);
});

test('a host renderer receives actions and state and releases its controls on destroy', async ({ page }) => {
  await page.evaluate(async () => {
    window.first = await start('north', {
      items: [['bold']],
      labels: { bold: 'Strong' },
      renderer: {
        mount({ holder, groups, labels, onAction }) {
          const key = groups[0][0];
          this.button = document.createElement('button');
          this.button.textContent = labels[key];
          this.button.onmousedown = (event) => event.preventDefault();
          this.button.onclick = () => onAction(key, this.button);
          holder.append(this.button);
        },
        update({ enabled, pressed }) {
          this.button.disabled = !enabled.bold;
          this.button.setAttribute('aria-pressed', String(pressed.bold));
        },
        destroy() {
          this.button.remove();
        },
      },
    });
  });

  const strong = page.getByRole('button', { name: 'Strong' });
  await expect(strong).toBeDisabled();
  await select(page, 'north');
  await strong.click();
  await expect(strong).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('#north b')).toHaveText('north');

  await page.evaluate(() => {
    first.toolbar.destroy();
    window.replacement = attach(first.editor, 'north-bar');
  });
  await expect(strong).toHaveCount(0);
  await expect(page.getByRole('toolbar')).toHaveCount(1);
  expect(await page.evaluate(() => first.toolbar.run('bold'))).toBe(false);
  await select(page, 'north');
  await page.getByRole('button', { name: 'Bold' }).click();
  await expect(page.locator('#north b')).toHaveCount(0);
});

test('SEL-01 a host dropdown can apply saved ranges only within their original editor', async ({ page }) => {
  await page.evaluate(async () => {
    window.first = await start('north');
    window.second = await start('south');
    document.body.append(document.createElement('select'));
  });

  const bold = page.locator('#north-bar').getByRole('button', { name: 'Bold' });
  await select(page, 'south');
  await expect(page.locator('#south-bar').getByRole('button', { name: 'Bold' })).toBeEnabled();
  const foreign = await page.evaluateHandle(() => second.toolbar.getRanges());
  await select(page, 'north');
  await expect(bold).toBeEnabled();
  expect(await page.evaluate((ranges) => first.toolbar.run('bold', undefined, ranges), foreign)).toBe(false);
  await expect(page.locator('.ce-paragraph b')).toHaveCount(0);

  const saved = await page.evaluateHandle(() => first.toolbar.getRanges());
  await page.getByRole('combobox').focus();
  await page.evaluate(() => getSelection().removeAllRanges());
  await expect(bold).toBeDisabled();

  expect(await page.evaluate((ranges) => first.toolbar.run('bold', undefined, ranges), saved)).toBe(true);
  await expect(page.locator('#north .ce-paragraph b')).toHaveText('north');
  await expect(page.locator('#south .ce-paragraph b')).toHaveCount(0);
});

test('SEL-02 remove a link when the selection starts in plain text', async ({ page }) => {
  await page.evaluate(async () => {
    window.first = await start('north');
    await first.editor.blocks.render({
      blocks: [{ type: 'paragraph', data: { text: 'Read the <a href="https://example.org/">guide</a>' } }],
    });
  });
  const paragraph = page.locator('#north .ce-paragraph');
  await expect(paragraph.getByRole('link')).toHaveText('guide');
  await select(page, 'north');
  await page.locator('#north-bar').getByRole('button', { name: 'Link' }).click();
  const remove = page.getByRole('button', { name: 'Remove link' });
  await expect(remove).toBeEnabled();
  await remove.click();

  await expect(paragraph.locator('a')).toHaveCount(0);
  await expect(paragraph).toHaveText('Read the guide');
  expect(await page.evaluate(async () => (await first.editor.save()).blocks[0].data.text)).toBe('Read the guide');
});

test('SEL-03 reject unrelated editor roots and cancel pending commands on teardown', async ({ page }) => {
  await page.evaluate(async () => {
    window.first = await start('north');
    window.second = await start('south');
  });
  await select(page, 'north');
  await expect(page.locator('#north-bar [data-action="bold"]')).toBeEnabled();

  let pending = await page.evaluate(async () => {
    let result = first.toolbar.run('bold');
    first.toolbar.destroy();

    return result;
  });

  expect(pending).toBe(false);
  await expect(page.evaluate(() => attach(first.editor, 'north-bar', { root: 'south' }))).rejects.toThrow(/root/);
  await page.evaluate(() => {
    first.toolbar = attach(first.editor, 'north-bar', { root: 'north' });
  });
  await expect(page.getByRole('toolbar')).toHaveCount(2);
  await expect(page.locator('.ce-paragraph b')).toHaveCount(0);
});

test('SEL-04 item hooks override toolbar factories and preserve keyboard formatting', async ({ page }) => {
  await page.evaluate(async () => {
    window.calls = [];
    window.first = await start('north', {
      items: [
        [
          'bold',
          {
            key: 'italic',
            label: 'Kurzíva',
            showLabel: true,
            icon({ key }) {
              calls.push('item icon ' + key);
              return document.createElement('i');
            },
            createButton({ key }) {
              calls.push('item button ' + key);
              return document.createElement('host-button');
            },
            updateButton(button, { active }) {
              button.toggleAttribute('active', active);
            },
          },
          'table',
        ],
      ],
      createIcon({ key }) {
        calls.push('icon ' + key);
        return document.createElement('b');
      },
      createButton({ key, icon }) {
        calls.push('button ' + key);
        let button = document.createElement('button');
        button.append(icon);
        return button;
      },
    });
  });
  const bar = page.locator('#north-bar');
  const italic = bar.getByRole('button', { name: 'Kurzíva' });
  await expect(bar.locator('button b')).toHaveCount(1);
  await expect(bar.locator('host-button i')).toHaveCount(1);
  await expect(italic).toHaveText('Kurzíva');
  await expect(italic).toHaveAttribute('aria-disabled', 'true');

  await select(page, 'north');
  await expect(italic).toHaveAttribute('aria-disabled', 'false');
  await bar.getByRole('button', { name: 'Bold' }).focus();
  await page.keyboard.press('ArrowRight');
  await expect(italic).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.locator('#north .ce-paragraph i')).toHaveText('north');
  await expect(italic).toHaveAttribute('aria-pressed', 'true');
  await expect(italic).toHaveAttribute('active', '');
  expect(await page.evaluate(() => getSelection().toString())).toBe('north');
  expect(await page.evaluate(() => calls)).toEqual([
    'icon bold',
    'button bold',
    'item icon italic',
    'item button italic',
  ]);
});

test('SEL-04 a custom link panel can be dismissed and reopened without losing its selection', async ({ page }) => {
  await page.evaluate(async () => {
    window.first = await start('north', {
      items: [
        [
          {
            key: 'link',
            label: 'Add URL',
            createDropdown({ button, key, label }) {
              let panel = document.createElement('section');
              panel.className = 'link-panel';
              panel.dataset.owner = button.dataset.action;
              panel.dataset.title = key + '-' + label;
              return panel;
            },
          },
        ],
      ],
      createDropdown() {
        throw new Error('An item factory takes precedence.');
      },
    });
  });
  await select(page, 'north');
  const link = page.getByRole('button', { name: 'Add URL' });
  const panel = page.getByRole('dialog', { name: 'Add URL' });
  await link.click();
  await expect(panel).toHaveClass(/link-panel/);
  await expect(panel).toHaveAttribute('data-owner', 'link');
  await expect(panel).toHaveAttribute('data-title', 'link-Add URL');
  await expect(panel.locator('input')).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(panel).toHaveCount(0);
  await expect(link).toBeFocused();
  await page.keyboard.press('Enter');
  await panel.locator('input').fill('https://example.com');
  await panel.getByRole('button', { name: 'Apply' }).click();
  await expect(page.locator('#north a')).toHaveText('north');
  await expect(panel).toHaveCount(0);
  await select(page, 'north');
  await link.click();
  await expect(panel).toHaveCount(1);
  await page.evaluate(() => {
    const button = document.querySelector('#north-bar [data-action="link"]');
    first.toolbar.destroy();
    first.toolbar.activate = () => {
      throw new Error('A detached button invoked a command.');
    };
    button.click();
  });
  await expect(panel).toHaveCount(0);
  await expect(link).toHaveCount(0);
});

test('SEL-04 a history-only toolbar requests icons for its two buttons only', async ({ page }) => {
  let requested = await page.evaluate(async () => {
    let keys = [];
    window.first = await start('north', {
      items: [['undo', 'redo']],
      createIcon({ key }) {
        keys.push(key);
      },
    });
    return keys;
  });
  expect(requested).toEqual(['undo', 'redo']);
  await expect(page.locator('#north-bar .ett-button svg')).toHaveCount(2);
  await expect(page.locator('#north-bar .ett-button')).toHaveCount(2);
});

test('SEL-05 an item command receives the selection and works with undo, redo and run', async ({ page }) => {
  await page.evaluate(async () => {
    window.calls = [];
    let append = Object.freeze({
      key: 'append',
      label: 'Add paragraph',
      async command({ editor, toolbar, ranges, block, value }) {
        calls.push({ text: ranges.map(String).join(''), type: block?.name, owner: toolbar.editor === editor });
        let blocks = editor.blocks;
        return blocks.insert('paragraph', { text: value ?? 'New' }, undefined, blocks.getBlocksCount());
      },
    });
    window.first = await start('north', { items: [['bold', 'italic'], [append], ['undo', 'redo']] });
  });

  await select(page, 'north');
  const bar = page.locator('#north-bar');
  const append = bar.getByRole('button', { name: 'Add paragraph' });
  const paragraphs = page.locator('#north .ce-paragraph');
  await expect(append).toHaveText('Add paragraph');
  await append.click();
  await expect(paragraphs).toHaveText(['north', 'New']);
  expect(await page.evaluate(() => calls)).toEqual([{ text: 'north', type: 'paragraph', owner: true }]);
  await bar.getByRole('button', { name: 'Undo' }).click();
  await expect(paragraphs).toHaveText(['north']);
  await bar.getByRole('button', { name: 'Redo' }).click();
  await expect(paragraphs).toHaveText(['north', 'New']);
  await expect(bar.getByRole('button', { name: 'Undo' })).toBeEnabled();
  expect(await page.evaluate(() => first.toolbar.run('append', 'From API'))).toBe(true);
  await expect(paragraphs).toHaveText(['north', 'New', 'From API']);
  expect(await page.evaluate(() => calls.length)).toBe(2);
});

test('SEL-05 replacing a menu with a command skips the popup and preserves translations', async ({ page }) => {
  await page.evaluate(async () => {
    window.calls = 0;
    window.first = await start('north', {
      labels: { toolbar: 'Nástroje', bold: 'Tučné' },
      items: [
        [
          'bold',
          {
            key: 'link',
            label: 'Vlastná akcia',
            command() {
              window.calls++;
            },
          },
        ],
      ],
    });
    window.second = await start('south', { items: [['link']] });
  });

  const bar = page.getByRole('toolbar', { name: 'Nástroje' });
  await expect(bar.getByRole('button', { name: 'Tučné' })).toBeVisible();
  const custom = bar.getByRole('button', { name: 'Vlastná akcia' });
  await expect(custom).not.toHaveAttribute('aria-haspopup', 'dialog');
  await custom.click();
  await expect.poll(() => page.evaluate(() => calls)).toBe(1);
  await expect(page.getByRole('dialog')).toHaveCount(0);

  await select(page, 'south');
  await page.locator('#south-bar').getByRole('button', { name: 'Link' }).click();
  await expect(page.getByRole('dialog', { name: 'Link' })).toBeVisible();
});

test('SEL-06 host reads saved ranges and toggles marks without splitting a nested link', async ({ page }) => {
  await page.evaluate(async () => {
    window.first = await start('north');
    window.second = await start('south');
    const field = document.querySelector('#north .ce-paragraph');
    field.innerHTML = '<b><a href="/news"><span style="background-color: #f8e988;">North</span></a></b>, star';
    const node = field.querySelector('span').firstChild;
    const range = document.createRange();
    range.setStart(node, 1);
    range.setEnd(node, 4);
    window.saved = range;
    field.focus();
    getSelection().collapse(node, 2);
  });
  const button = page.locator('#north-bar [data-action="bold"]');
  await expect(button).toHaveAttribute('aria-pressed', 'true');
  await select(page, 'south');
  await expect(button).toHaveAttribute('aria-pressed', 'false');
  const state = await page.evaluate(() => getSelectionState({ ranges: [saved] }));
  expect(state.pressed).toMatchObject({ bold: true, colorPalette: true, link: true });
  await page.evaluate(() => formatSelection([saved], 'clearFormatting', { preserveLinks: true }));
  const link = page.locator('#north a');
  await expect(link).toHaveText('North');
  await expect(link.locator('b')).toHaveText(['N', 'h']);
  await expect(link.locator('span')).toHaveText(['N', 'h']);
  expect(await page.evaluate(() => getSelection().toString())).toBe('ort');
  await expect(button).toHaveAttribute('aria-pressed', 'false');
  await expect(page.locator('#south .ce-paragraph')).toHaveText('south');
});

test('SEL-06 reads block and caret state with no toolbar instance', async ({ page }) => {
  const states = await page.evaluate(() => {
    const holder = document.getElementById('north');
    holder.innerHTML =
      '<div class="ce-tune-alignment--right"><h3 contenteditable="true"><span class="cdx-strikethrough"><sub><i><u><code>North</code></u></i></sub></span></h3></div>';
    let caret = document.createRange();
    caret.setStart(holder.querySelector('code').firstChild, 2);
    caret.collapse(true);
    let heading = getSelectionState({ block: { name: 'header', holder }, caret });
    holder.innerHTML = '<ul class="cdx-list-unordered"><li><ol class="cdx-list-ordered"></ol></li></ul>';
    let list = getSelectionState({ block: { name: 'list', holder } });
    return { heading, list };
  });
  expect(states.heading).toMatchObject({
    textStyle: 'header3',
    alignment: 'right',
    pressed: {
      italic: true,
      underline: true,
      strikethrough: true,
      subscript: true,
      superscript: false,
      inlineCode: true,
    },
  });
  expect(states.list.pressed).toMatchObject({ unorderedList: true, orderedList: false, checklist: false });
});

test('SEL-06 bold unifies adjacent runs and toggles off without moving the selection', async ({ page }) => {
  const result = await page.evaluate(() => {
    const field = document.getElementById('north');
    field.contentEditable = 'true';
    field.innerHTML = '<b>One</b> two <b>three</b> four';
    const range = document.createRange();
    range.setStart(field.firstChild.firstChild, 0);
    range.setEnd(field.querySelectorAll('b')[1].firstChild, 5);
    formatSelection([range], 'bold');
    const html = field.innerHTML;
    formatSelection([getSelection().getRangeAt(0)], 'bold');
    return { html, plain: field.innerHTML, selection: getSelection().toString() };
  });
  expect(result).toEqual({
    html: '<b>One two three</b> four',
    plain: 'One two three four',
    selection: 'One two three',
  });
});
