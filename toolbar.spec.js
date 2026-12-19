import { resolve } from 'node:path';
import { expect, test } from '@playwright/test';

const files = new Set(['/index.html', '/demo.css', '/demo.bundle.js', '/demo.bundle.css']);
const phrase = 'North star rises';

test.beforeEach(async ({ page }) => {
  // Exercise the same built page as GitHub Pages without a web server or network access.
  await page.route('**/*', (route) => route.abort());
  await page.route('http://toolbar.test/**', (route) => {
    const { pathname } = new URL(route.request().url());
    if (!files.has(pathname)) return route.abort();

    return route.fulfill({ path: resolve(pathname.slice(1)) });
  });

  page.on('pageerror', (error) => {
    throw error;
  });
  await page.goto('http://toolbar.test/index.html');
  await expect(control(page, 'bold')).toBeVisible();
  await paragraph(page).fill(phrase);
});

function control(page, action) {
  return page.locator('#toolbar [data-action="' + action + '"]');
}

function paragraph(page, index = 0) {
  return page.locator('#editor .ce-paragraph').nth(index);
}

/** Select a range using the same events as keyboard editing. */
async function select(page, start = 6, end = 10) {
  const field = paragraph(page);
  await field.press('Home');

  for (let i = 0; i < start; i++) {
    await page.keyboard.press('ArrowRight');
  }

  for (let i = start; i < end; i++) {
    await page.keyboard.press('Shift+ArrowRight');
  }

  await expect.poll(() => page.evaluate(() => getSelection().toString())).toBe(phrase.slice(start, end));
}

test('bold preserves the range, updates button state and supports undo and redo', async ({ page }) => {
  const field = paragraph(page);
  const mark = field.locator('b, strong');
  const bold = control(page, 'bold');

  await select(page);
  await bold.click();
  await expect(mark).toHaveText('star');
  await expect(bold).toHaveAttribute('aria-pressed', 'true');
  expect(await page.evaluate(() => getSelection().toString())).toBe('star');

  await control(page, 'undo').click();
  await expect(mark).toHaveCount(0);
  await expect(field).toHaveText(phrase);

  await control(page, 'redo').click();
  await expect(mark).toHaveText('star');
  await expect(field).toHaveText(phrase);
});

test('SEL-10 one toolbar follows focus and previews the active document with its own undo history', async ({
  page,
}) => {
  const first = paragraph(page);
  const second = page.locator('#planner .ce-paragraph').first();
  const preview = page.locator('#output');
  const label = page.locator('#preview-label');
  const undo = control(page, 'undo');

  await select(page);
  await control(page, 'bold').click();
  await page.locator('#json summary').click();
  await expect(label).toHaveText('Editor 1');
  await expect(preview).toContainText('North <b>star</b> rises');

  await second.fill('Sunday ferry');
  await second.selectText();
  await expect.poll(() => page.evaluate(() => getSelection().toString())).toBe('Sunday ferry');
  await expect(label).toHaveText('Editor 2');
  await expect(undo).toBeDisabled();
  await control(page, 'italic').click();
  await expect(second.locator('i')).toHaveText('Sunday ferry');
  await expect(preview).toContainText('<i>Sunday ferry</i>');
  await expect(preview).not.toContainText('North');

  await first.click();
  await expect(label).toHaveText('Editor 1');
  await expect(preview).toContainText('North <b>star</b> rises');
  await undo.click();
  await expect(first).toHaveText(phrase);
  await expect(first.locator('b')).toHaveCount(0);
  await expect(second.locator('i')).toHaveText('Sunday ferry');

  await second.click();
  await undo.click();
  await expect(second).toHaveText('Sunday ferry');
  await expect(second.locator('i')).toHaveCount(0);
  await expect(page.locator('.ett-toolbar')).toHaveCount(1);
});

test('SEL-10 switching editors closes the old palette and colors only the new selection', async ({ page }) => {
  const second = page.locator('#planner .ce-paragraph').first();
  const palette = page.locator('.ett-popup .ecp-palette');
  await select(page);
  await control(page, 'colorPalette').click();
  await expect(palette).toBeVisible();
  await second.focus();
  await expect(palette).toHaveCount(0);
  await second.selectText();
  await control(page, 'colorPalette').click();
  await palette.locator('[data-palette="textColor"] [data-color="#1558bc"]').click();
  await expect(second.locator('span')).toHaveCSS('color', 'rgb(21, 88, 188)');
  await expect(paragraph(page).locator('span')).toHaveCount(0);
});

test('clearing a partial selection preserves both formatted edges', async ({ page }) => {
  const field = paragraph(page);
  await select(page, 0, phrase.length);
  await control(page, 'underline').click();
  await expect(field.locator('u')).toHaveText(phrase);

  await select(page);
  await control(page, 'clearFormatting').click();
  await expect(field.locator('u')).toHaveText(['North', 'rises']);
  await expect(field).toHaveText(phrase);
});

test('formatting across paragraphs respects both boundaries and uses one undo step', async ({ page }) => {
  const first = paragraph(page);
  const second = paragraph(page, 1);
  await second.fill('Sun goes down');

  await page.evaluate(() => {
    const [a, b] = document.querySelectorAll('#editor .ce-paragraph');
    a.focus();
    const range = document.createRange();
    range.setStart(a.firstChild, 6);
    range.setEnd(b.firstChild, 8);
    const selection = document.getSelection();
    selection.removeAllRanges();
    selection.addRange(range);
  });

  await control(page, 'italic').click();
  await expect(first.locator('i, em')).toHaveText('star rises');
  await expect(second.locator('i, em')).toHaveText('Sun goes');

  await control(page, 'undo').click();
  await expect(first.locator('i, em')).toHaveCount(0);
  await expect(second.locator('i, em')).toHaveCount(0);
  await expect(first).toHaveText(phrase);
  await expect(second).toHaveText('Sun goes down');
});

test('palette stays open across edits and a new selection restores the normal selection color', async ({ page }) => {
  const field = paragraph(page);
  const palette = page.locator('.ett-popup .ecp-palette');
  const selectedBackground = (element) => getComputedStyle(element, '::selection').backgroundColor;

  await select(page);
  const normal = await field.evaluate(selectedBackground);
  await control(page, 'colorPalette').click();

  for (const [layer, hex] of [
    ['textColor', '#1558bc'],
    ['backgroundColor', '#f8e988'],
  ]) {
    const swatch = palette.locator('[data-palette="' + layer + '"] [data-color="' + hex + '"]');
    await swatch.click();
    await expect(palette).toBeVisible();
    await expect(swatch).toHaveAttribute('aria-pressed', 'true');
    expect(await page.evaluate(() => getSelection().toString())).toBe('star');
  }

  const highlighted = field.locator('span[style^="background-color:"]');
  await expect(highlighted).toHaveText('star');
  await expect(highlighted).toHaveCSS('color', 'rgb(21, 88, 188)');
  await expect(highlighted).toHaveCSS('background-color', 'rgb(248, 233, 136)');
  await expect.poll(() => highlighted.evaluate(selectedBackground)).toBe('rgba(0, 0, 0, 0)');

  await page.keyboard.press('Escape');
  await expect(palette).toBeHidden();
  await select(page);
  await expect.poll(() => highlighted.evaluate(selectedBackground)).toBe(normal);

  await page.locator('#json summary').click();
  await expect(page.locator('#output')).toContainText('#1558bc');
  await expect(page.locator('#output')).toContainText('#f8e988');
});

test('a heading conversion only affects the current block', async ({ page }) => {
  const headings = page.locator('#editor h2.ce-header');
  const count = await headings.count();
  const next = await paragraph(page, 1).textContent();

  await select(page);
  await control(page, 'textStyle').click();
  await page.locator('.ett-popup [data-value="header2"]').click();
  await expect(headings).toHaveCount(count + 1);
  await expect(headings.filter({ hasText: phrase })).toHaveCount(1);
  await expect(paragraph(page)).toHaveText(next);
});

test('inserting a delimiter preserves the text and adds one block', async ({ page }) => {
  const blocks = page.locator('#editor .ce-block');
  const delimiters = page.locator('#editor .ce-delimiter');
  const count = await blocks.count();
  const existing = await delimiters.count();

  await paragraph(page).press('Home');
  await control(page, 'delimiter').click();
  await expect(delimiters).toHaveCount(existing + 1);
  await expect(blocks).toHaveCount(count + 1);
  await expect(paragraph(page)).toHaveText(phrase);
});

for (const url of ['https://example.com/guide', 'javascript:void(0)']) {
  test('link entry validates the protocol for ' + url, async ({ page }) => {
    const field = paragraph(page);
    const panel = page.locator('.ett-popup');
    await select(page);
    await control(page, 'link').click();
    await panel.locator('input').fill(url);
    await panel.locator('button[type="submit"]').click();

    if (url.startsWith('https:')) {
      await expect(field.locator('a')).toHaveText('star');
      await expect(field.locator('a')).toHaveAttribute('href', url);
    } else {
      await page.keyboard.press('Escape');
      await expect(field.locator('a')).toHaveCount(0);
    }

    await expect(field).toHaveText(phrase);
  });
}

test('toolbar controls and color popup fit a narrow viewport', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await select(page);
  await control(page, 'colorPalette').click();
  const popup = page.locator('.ett-popup');
  await expect(popup).toBeVisible();

  await expect
    .poll(() =>
      page.evaluate(() => {
        const elements = document.querySelectorAll('#toolbar [data-action], .ett-popup');
        return [...elements].every((element) => {
          const { left, right } = element.getBoundingClientRect();
          return left >= 0 && right <= window.innerWidth;
        });
      }),
    )
    .toBe(true);
});

test('SEL-10 mobile block controls stay clear of both editors', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  for (const id of ['editor', 'planner']) {
    const holder = page.locator('#' + id);
    const field = holder.locator('.ce-paragraph').first();
    await field.click();
    const actions = holder.locator('.ce-toolbar__actions--opened');
    await expect(actions).toBeVisible();
    const buttons = await actions.boundingBox();
    const content = await field.boundingBox();
    expect(buttons.x).toBeGreaterThanOrEqual(0);
    expect(buttons.x + buttons.width).toBeLessThanOrEqual(content.x);
  }
});

test('real mouse drag formats only selected characters across two blocks', async ({ page }) => {
  const first = paragraph(page);
  const second = paragraph(page, 1);
  await second.fill('Sun goes down');

  const point = (field, offset) =>
    field.evaluate((el, index) => {
      const range = document.createRange();
      range.setStart(el.firstChild, index);
      range.collapse(true);
      const rect = range.getBoundingClientRect();
      return { x: rect.x, y: rect.y + rect.height / 2 };
    }, offset);

  const start = await point(first, 6);
  const end = await point(second, 8);
  await page.mouse.move(start.x, start.y);
  await page.mouse.down();
  await page.mouse.move(end.x, end.y, { steps: 20 });
  await page.mouse.up();
  await expect(page.locator('.ce-block--selected')).toHaveCount(0);

  await control(page, 'bold').click();
  await expect(first.locator('b')).toHaveText('star rises');
  await expect(second.locator('b')).toHaveText('Sun goes');
});

test('markup and alignment survive heading and list conversions and save', async ({ page }) => {
  await select(page);
  const block = paragraph(page).locator('xpath=ancestor::div[contains(@class, "ce-block") and @data-id]');
  const id = await block.getAttribute('data-id');
  const current = page.locator('#editor [data-id="' + id + '"]');

  await control(page, 'bold').click();
  await control(page, 'colorPalette').click();
  await page.locator('.ett-popup [data-palette="textColor"] [data-color="#1558bc"]').click();
  await control(page, 'alignment').click();
  await page.locator('.ett-popup [data-value="center"]').click();
  await control(page, 'textStyle').click();
  await page.locator('.ett-popup [data-value="header2"]').click();
  await expect(current.locator('h2 b span')).toHaveText('star');
  await control(page, 'unorderedList').click();
  await expect(current.locator('ul b span')).toHaveText('star');
  await control(page, 'orderedList').click();
  await expect(current.locator('ol b span')).toHaveText('star');
  await control(page, 'orderedList').click();
  await expect(current.locator('.ce-paragraph b span')).toHaveText('star');
  await expect(current.locator('.ce-paragraph')).toHaveCSS('text-align', 'center');

  await page.locator('#json summary').click();
  await expect(page.locator('#output')).toContainText('star');
  const saved = JSON.parse(await page.locator('#output').textContent()).blocks.find((item) => item.id === id);
  expect(saved.tunes.alignment.alignment).toBe('center');
  expect(saved.data.text).toContain('#1558bc');
  expect(saved.data.text).toContain('<b>');
});

test('extra formatting and inserting a table work with keyboard undo and redo', async ({ page }) => {
  await select(page);
  await control(page, 'moreFormatting').click();
  await page.locator('.ett-popup [data-value="strikethrough"]').click();
  await expect(paragraph(page).locator('s')).toHaveText('star');
  await control(page, 'table').click();
  await expect(page.locator('#editor .tc-cell')).toHaveCount(4);
  await page.keyboard.press('Control+z');
  await expect(page.locator('#editor .tc-cell')).toHaveCount(0);
  await paragraph(page).press('Control+Shift+z');
  await expect(page.locator('#editor .tc-cell')).toHaveCount(4);
});

test('SEL-04 demo combines Editor.js tool icons with button and dropdown overrides', async ({ page }) => {
  await select(page);
  const italic = control(page, 'italic');
  await expect(italic).toHaveClass(/demo-command/);
  await expect(italic.locator('i')).toHaveText('I');
  await expect(italic.locator('.ett-caption')).toHaveText('Italic');

  for (let key of ['bold', 'underline', 'link', 'table', 'delimiter', 'orderedList', 'unorderedList', 'checklist']) {
    await expect(control(page, key).locator('svg')).toHaveAttribute('viewBox', '0 0 24 24');
  }

  const paths = await page
    .locator('[data-action$="List"] svg, [data-action="checklist"] svg')
    .evaluateAll((icons) => icons.map((icon) => icon.innerHTML));
  expect(new Set(paths).size).toBe(3);

  await control(page, 'textStyle').click();
  const menu = page.locator('section.demo-styles');
  await expect(menu.locator('strong')).toHaveText('Text style');
  await expect(menu.locator('[data-value="paragraph"]')).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(menu).toHaveCount(0);
  await expect(control(page, 'textStyle')).toBeFocused();

  await control(page, 'alignment').click();
  await expect(page.locator('.demo-panel[data-popup="alignment"]')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.locator('.ett-popup')).toHaveCount(0);
});

test('SEL-05 the demo command appends one empty paragraph and supports undo', async ({ page }) => {
  const blocks = page.locator('#editor .ce-block');
  const count = await blocks.count();
  const append = page.getByRole('button', { name: 'Add paragraph', exact: true });
  await append.click();
  await expect(blocks).toHaveCount(count + 1);
  await expect(blocks.last().locator('.ce-paragraph')).toHaveText('');
  await control(page, 'undo').click();
  await expect(blocks).toHaveCount(count);
  await expect(paragraph(page)).toHaveText(phrase);
});

test('SEL-06 caret shows active marks without enabling a range-only command', async ({ page }) => {
  const field = paragraph(page);
  const palette = control(page, 'colorPalette');
  const bold = control(page, 'bold');

  await field.evaluate((el) => {
    el.innerHTML =
      'North <span style="color: #1558bc;"><b><span style="background-color: #f8e988;">star</span></b></span> rises';
  });
  await field.locator('b').click();
  await expect(palette).toHaveAttribute('aria-pressed', 'true');
  await expect(palette).toBeDisabled();
  await expect(bold).toHaveAttribute('aria-pressed', 'true');
  await field.evaluate((el) => getSelection().collapse(el.lastChild, 3));
  await expect(palette).toHaveAttribute('aria-pressed', 'false');
  await expect(bold).toHaveAttribute('aria-pressed', 'false');

  await field.evaluate((el) =>
    getSelection().setBaseAndExtent(el.firstChild, 4, el.querySelector('b span').firstChild, 4),
  );
  await expect(palette).toHaveAttribute('aria-pressed', 'true');
  await expect(palette).toBeEnabled();
  await expect(bold).toHaveAttribute('aria-pressed', 'false');
  await field.evaluate((el) => getSelection().setBaseAndExtent(el.lastChild, 0, el.lastChild, 6));
  await expect(palette).toHaveAttribute('aria-pressed', 'false');
});
