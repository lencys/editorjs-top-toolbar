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
        import EditorToolbar from 'editorjs-top-toolbar';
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
      `
    }
  });

  script = outputFiles.find(file => file.path.endsWith('.js')).text;
  styles = outputFiles.find(file => file.path.endsWith('.css')).text;
});

test.beforeEach(async ({ page }) => {
  page.on('pageerror', error => { throw error; });
  await page.setContent(`
    <div id="north-bar"></div><div id="north"></div>
    <div id="south-bar"></div><div id="south"></div>
  `);
  await page.addStyleTag({ content: styles });
  await page.addScriptTag({ content: script });
});

async function select(page, id) {
  await page.locator('#' + id + ' .ce-paragraph').evaluate(field => {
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
  await expect(north.locator('[data-action="table"], [data-action="underline"], [data-action="colorPalette"]')).toHaveCount(0);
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
    return saved.map(data => data.blocks[0].data.text);
  });
  expect(texts).toEqual(['north', '<b>south</b>']);
});

test('read-only mode hides the toolbar and rejects direct commands until editing resumes', async ({ page }) => {
  await page.evaluate(async () => {
    window.first = await start('north', {
      items: [['append']],
      labels: { toolbar: 'Actions', append: 'Add paragraph' },
      commands: {
        append({ editor: { blocks }, value = 'New' }) {
          return blocks.insert('paragraph', { text: value }, undefined, blocks.getBlocksCount());
        }
      }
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
          this.button.onmousedown = event => event.preventDefault();
          this.button.onclick = () => onAction(key, this.button);
          holder.append(this.button);
        },
        update({ enabled, pressed }) {
          this.button.disabled = !enabled.bold;
          this.button.setAttribute('aria-pressed', String(pressed.bold));
        },
        destroy() {
          this.button.remove();
        }
      }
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
