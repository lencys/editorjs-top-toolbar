import { createPalette } from 'editorjs-color-palette';

let nextId = 0;

/** One transient panel per toolbar, outside the editor's scrolling and sticky containers. */
export default class Popup {
  constructor({ labels, onSelect, getRanges, root, paletteLabels }) {
    this.labels = labels;
    this.onSelect = onSelect;
    this.getRanges = getRanges;
    this.root = root;
    this.paletteLabels = paletteLabels;
    this.element = null;
  }

  /** Open the requested panel, or dismiss it when its trigger is activated again. */
  show(key, button, { choices, pressed = {}, href } = {}) {
    const toggle = this.button === button;
    this.close();
    if (toggle) return;

    const doc = button.ownerDocument;
    const view = doc.defaultView;
    const panel = doc.createElement('div');
    panel.className = 'ett-popup';
    panel.id = 'ett-popup-' + ++nextId;
    panel.dataset.popup = key;
    panel.setAttribute('role', 'dialog');
    panel.setAttribute('aria-label', this.labels[key]);

    this.element = panel;
    this.button = button;
    this.listeners = new view.AbortController();
    const { signal } = this.listeners;

    button.setAttribute('aria-haspopup', 'dialog');
    button.setAttribute('aria-controls', panel.id);
    button.setAttribute('aria-expanded', 'true');

    if (key === 'colorPalette') this.buildPalette();
    else if (key === 'link') this.buildLink(href);
    else this.buildChoices(key, choices, pressed);

    doc.body.append(panel);
    this.position();

    doc.addEventListener('pointerdown', (event) => {
      const path = event.composedPath();
      if (!path.includes(panel) && !path.includes(button)) this.close();
    }, { capture: true, signal });
    doc.addEventListener('keydown', (event) => {
      if (event.key === 'Escape' && !event.isComposing) {
        event.preventDefault();
        event.stopPropagation();
        this.close();
        button.focus({ preventScroll: true });
      }
    }, { capture: true, signal });
    panel.addEventListener('keydown', (event) => {
      event.stopPropagation();
      if (event.key !== 'Tab') return;

      // Resume the document's tab order at the anchor when leaving the portal.
      const stops = panel.querySelectorAll('input, button:enabled:not([tabindex="-1"])');
      if (event.target === stops[event.shiftKey ? 0 : stops.length - 1]) {
        this.close();
        button.focus({ preventScroll: true });
      }
    });
    view.addEventListener('resize', () => this.position(), { signal });
    doc.addEventListener('scroll', () => this.position(), { capture: true, signal });

    if (this.palette) this.refreshPalette();
    else panel.querySelector('input, button')?.focus({ preventScroll: true });
  }

  /** Clamp both edges to the viewport, flipping above the trigger when there is more space. */
  position() {
    const panel = this.element;
    const anchor = this.button.getBoundingClientRect();
    const { clientWidth, clientHeight } = panel.ownerDocument.documentElement;
    const above = anchor.top - 14;
    const below = clientHeight - anchor.bottom - 14;
    const flip = below < panel.scrollHeight + 2 && above > below;

    panel.style.maxHeight = Math.max(0, flip ? above : below) + 'px';
    const left = Math.min(anchor.left, clientWidth - panel.offsetWidth - 8);
    panel.style.left = Math.max(8, left) + 'px';
    panel.style.top = (flip ? anchor.top - panel.offsetHeight - 6 : anchor.bottom + 6) + 'px';
  }

  /** Keep selection-sensitive editing in the host, including the ranges after each edit. */
  buildPalette() {
    const panel = this.element;
    this.palette = createPalette({
      root: this.root,
      labels: this.paletteLabels,
      getRanges: this.getRanges,
      onSelect: async (action, hex, ranges) => {
        this.swatch = { action, hex };
        await this.onSelect(action, hex, ranges);
        if (this.element === panel) this.refreshPalette();
      },
    });
    panel.append(this.palette.element);
  }

  refreshPalette() {
    if (this.palette?.capture(this.getRanges())) {
      this.palette.focus(this.swatch);
      this.position();
    }
  }

  /** A non-palette choice completes the interaction before editing the document. */
  choose(key, value) {
    const ranges = this.getRanges();
    this.close();
    return this.onSelect(key, value, ranges);
  }

  buildChoices(key, choices, pressed) {
    const panel = this.element;
    for (const choice of choices) {
      const item = panel.ownerDocument.createElement('button');
      item.className = 'ett-menu-item';
      item.type = 'button';
      item.dataset.value = choice;
      item.textContent = this.labels[choice] || choice;
      if (typeof pressed[choice] === 'boolean') {
        item.setAttribute('aria-pressed', String(pressed[choice]));
      }
      item.addEventListener('mousedown', (event) => event.preventDefault());
      item.addEventListener('click', () => this.choose(key, choice));
      panel.append(item);
    }

    panel.addEventListener('keydown', (event) => {
      const items = [...panel.children];
      const index = items.indexOf(event.target);
      const positions = {
        ArrowUp: (index + items.length - 1) % items.length,
        ArrowDown: (index + 1) % items.length,
        Home: 0,
        End: items.length - 1,
      };
      if (!Object.hasOwn(positions, event.key)) return;
      event.preventDefault();
      items[positions[event.key]].focus();
    });
  }

  buildLink(href) {
    const doc = this.element.ownerDocument;
    const form = doc.createElement('form');
    form.className = 'ett-link-form';
    const label = doc.createElement('label');
    label.textContent = this.labels.link;
    const input = doc.createElement('input');
    input.type = 'url';
    input.required = true;
    input.value = href || '';
    input.placeholder = 'https://';
    label.append(input);

    const submit = doc.createElement('button');
    submit.type = 'submit';
    submit.textContent = this.labels.apply;
    const unlink = doc.createElement('button');
    unlink.type = 'button';
    unlink.textContent = this.labels.unlink;
    unlink.disabled = !href;
    unlink.addEventListener('click', () => this.choose('link', null));

    input.addEventListener('input', () => input.setCustomValidity(''));
    form.addEventListener('submit', (event) => {
      event.preventDefault();
      const value = input.value.trim();
      if (!/^(https?:\/\/|mailto:)\S+$/i.test(value) || !URL.canParse(value)) {
        input.setCustomValidity(this.labels.invalidLink);
        input.reportValidity();
        return;
      }
      this.choose('link', value);
    });
    form.append(label, submit, unlink);
    this.element.append(form);
  }

  close() {
    if (!this.element) return;
    this.listeners.abort();
    this.palette?.clear();
    this.palette = null;
    this.swatch = null;
    this.button.setAttribute('aria-expanded', 'false');
    this.button.removeAttribute('aria-controls');
    this.button = null;
    this.element.remove();
    this.element = null;
  }

  destroy() {
    this.close();
  }
}
