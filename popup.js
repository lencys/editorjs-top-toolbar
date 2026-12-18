import { createPalette } from 'editorjs-color-palette';
import { navigate } from './renderer.js';
import { validLink } from './selection.js';

let nextId = 0;

/** One transient panel per toolbar, outside the editor's scrolling and sticky containers. */
export default class Popup {
  /**
   * Keep menu presentation separate from document edits.
   * @param {object} options Labels, editor root and selection callbacks.
   */
  constructor({ labels, onSelect, getRanges, root, paletteLabels, createDropdown }) {
    this.labels = labels;
    this.onSelect = onSelect;
    this.getRanges = getRanges;
    this.root = root;
    this.paletteLabels = paletteLabels;
    this.createDropdown = createDropdown;
    this.element = null;
  }

  /**
   * Toggle a panel anchored to the active toolbar button.
   * @param {string} key Control identifier.
   * @param {HTMLElement} button Anchor and focus return target.
   * @param {object} options Available choices, active marks or link state.
   * @returns {void}
   */
  show(key, button, { choices, pressed, link, item }) {
    let toggle = this.button === button;
    this.close();

    if (toggle) return;

    let doc = button.ownerDocument;
    let view = doc.defaultView;
    let label = item?.label ?? this.labels[key];
    let createDropdown = item?.createDropdown ?? this.createDropdown;
    let panel = createDropdown?.({ key, label, button, document: doc }) ?? doc.createElement('div');

    if (!(panel instanceof view.HTMLElement) || panel.isConnected) {
      throw new TypeError('createDropdown must return a detached HTML element.');
    }

    panel.classList.add('ett-popup');
    panel.id = 'ett-popup-' + ++nextId;
    panel.dataset.popup = key;
    panel.setAttribute('role', 'dialog');
    panel.setAttribute('aria-label', label);

    button.setAttribute('aria-haspopup', 'dialog');
    button.setAttribute('aria-controls', panel.id);
    button.setAttribute('aria-expanded', 'true');

    this.listeners = new view.AbortController();
    let { signal } = this.listeners;

    if (key === 'colorPalette') {
      this.buildPalette(panel);
    } else if (key === 'link') {
      this.buildLink(panel, link);
    } else {
      this.buildChoices(panel, key, choices, pressed);
    }

    let reposition = () => this.position();
    let dismiss = (event) => {
      let path = event.composedPath();
      if (!path.includes(panel) && !path.includes(button)) this.close();
    };

    let escape = (event) => {
      if (event.key === 'Escape' && !event.isComposing) {
        event.preventDefault();
        event.stopPropagation();
        this.close();
        button.focus({ preventScroll: true });
      }
    };

    panel.addEventListener(
      'keydown',
      (event) => {
        event.stopPropagation();
        if (event.key !== 'Tab') return;

        // Resume the document's tab order at the anchor when leaving the portal.
        let stops = panel.querySelectorAll('input, button:enabled:not([tabindex="-1"])');
        if (event.target === stops[event.shiftKey ? 0 : stops.length - 1]) {
          this.close();
          button.focus({ preventScroll: true });
        }
      },
      { signal },
    );
    doc.addEventListener('pointerdown', dismiss, { capture: true, signal });
    doc.addEventListener('keydown', escape, { capture: true, signal });
    view.addEventListener('resize', reposition, { signal });
    doc.addEventListener('scroll', reposition, { capture: true, signal });

    // APPEND
    doc.body.append(panel);

    this.element = panel;
    this.button = button;
    this.position();

    if (this.palette) {
      this.refreshPalette();
    } else {
      panel.querySelector('input, button')?.focus({ preventScroll: true });
    }
  }

  /**
   * Clamp the panel to the viewport and flip above the button if needed.
   * @returns {void}
   */
  position() {
    let panel = this.element;
    let anchor = this.button.getBoundingClientRect();
    let { clientWidth, clientHeight } = panel.ownerDocument.documentElement;
    let above = anchor.top - 14;
    let below = clientHeight - anchor.bottom - 14;
    let flip = below < panel.scrollHeight + 2 && above > below;

    panel.style.maxHeight = Math.max(0, flip ? above : below) + 'px';
    let left = Math.min(anchor.left, clientWidth - panel.offsetWidth - 8);
    panel.style.left = Math.max(8, left) + 'px';
    panel.style.top = (flip ? anchor.top - panel.offsetHeight - 6 : anchor.bottom + 6) + 'px';
  }

  /**
   * Keep the palette open for consecutive foreground and highlight changes.
   * @param {HTMLElement} panel Open dialog.
   * @returns {void}
   */
  buildPalette(panel) {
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

    // APPEND
    panel.append(this.palette.element);
  }

  /**
   * Capture fresh ranges because formatting can split text nodes.
   * @returns {void}
   */
  refreshPalette() {
    if (this.palette?.capture(this.getRanges())) {
      this.palette.focus(this.swatch);
      this.position();
    }
  }

  /**
   * Capture the selection before dismissing a single-use menu.
   * @param {string} key Command name.
   * @param {string|null} value Menu item or URL.
   * @returns {Promise<boolean>} Command status.
   */
  choose(key, value) {
    let ranges = this.getRanges();
    this.close();
    return this.onSelect(key, value, ranges);
  }

  /**
   * Build a keyboard-navigable list of command options.
   * @param {HTMLElement} panel Dialog container.
   * @param {string} key Menu command.
   * @param {string[]} choices Available options.
   * @param {object} pressed Current toggle states.
   * @returns {void}
   */
  buildChoices(panel, key, choices, pressed) {
    let buttons = choices.map((choice) => {
      let htmlButton = panel.ownerDocument.createElement('button');
      htmlButton.className = 'ett-menu-item';
      htmlButton.type = 'button';
      htmlButton.dataset.value = choice;
      htmlButton.textContent = this.labels[choice] || choice;
      htmlButton.addEventListener('mousedown', (event) => {
        event.preventDefault();
      });
      htmlButton.addEventListener('click', () => {
        this.choose(key, choice);
      });

      if (typeof pressed[choice] === 'boolean') {
        htmlButton.setAttribute('aria-pressed', String(pressed[choice]));
      }

      return htmlButton;
    });

    panel.addEventListener(
      'keydown',
      (event) => {
        navigate(event, buttons, 'ArrowUp', 'ArrowDown');
      },
      { signal: this.listeners.signal },
    );

    // APPEND
    panel.append(...buttons);
  }

  /**
   * Allow removing links from mixed selections even without a shared URL.
   * @param {HTMLElement} panel Dialog container.
   * @param {object} link Destination and removal availability.
   * @returns {void}
   */
  buildLink(panel, { href, canUnlink }) {
    let doc = panel.ownerDocument;

    let htmlLabel = doc.createElement('label');
    htmlLabel.textContent = this.labels.link;

    let htmlInput = doc.createElement('input');
    htmlInput.type = 'url';
    htmlInput.required = true;
    htmlInput.value = href;
    htmlInput.placeholder = 'https://';
    htmlInput.addEventListener('input', () => {
      htmlInput.setCustomValidity('');
    });

    let htmlSubmit = doc.createElement('button');
    htmlSubmit.type = 'submit';
    htmlSubmit.textContent = this.labels.apply;

    let htmlUnlink = doc.createElement('button');
    htmlUnlink.type = 'button';
    htmlUnlink.textContent = this.labels.unlink;
    htmlUnlink.disabled = !canUnlink;
    htmlUnlink.addEventListener('click', () => {
      this.choose('link', null);
    });

    let htmlForm = doc.createElement('form');
    htmlForm.className = 'ett-link-form';
    htmlForm.addEventListener('submit', (event) => {
      event.preventDefault();
      let value = htmlInput.value.trim();

      if (!validLink(value)) {
        htmlInput.setCustomValidity(this.labels.invalidLink);
        htmlInput.reportValidity();
        return;
      }

      this.choose('link', value);
    });

    // APPEND
    htmlLabel.append(htmlInput);
    htmlForm.append(htmlLabel, htmlSubmit, htmlUnlink);
    panel.append(htmlForm);
  }

  /**
   * Release the popup, its listeners and the palette's temporary preview.
   * @returns {void}
   */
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
    this.element.replaceChildren();
    this.element = null;
  }
}
