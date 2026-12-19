import { icon, toolIcon } from './icons.js';

/**
 * Move focus among enabled buttons with wrapping arrows, Home and End.
 * @param {KeyboardEvent} event Key pressed on a toolbar or popup button.
 * @param {HTMLElement[]} buttons Controls in their visual order.
 * @param {string} previous Arrow key for the preceding button.
 * @param {string} next Arrow key for the following button.
 * @returns {void}
 */
export function navigate(event, buttons, previous, next) {
  if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;

  let enabled = buttons.filter((button) => !button.disabled);
  let index = enabled.indexOf(event.target);
  if (index < 0) return;

  let count = enabled.length;
  let positions = {
    [previous]: (index + count - 1) % count,
    [next]: (index + 1) % count,
    Home: 0,
    End: count - 1,
  };

  if (!Object.hasOwn(positions, event.key)) return;

  event.preventDefault();
  event.stopPropagation();

  let target = enabled[positions[event.key]];

  // Horizontal toolbars expose one Tab stop. Popup choices keep their own tab order.
  if (previous === 'ArrowLeft') {
    for (let button of enabled) button.tabIndex = button === target ? 0 : -1;
  }

  target.focus();
}

/**
 * Let the host supply the button while the toolbar owns command execution and focus.
 * @param {object} item Normalized options for this occurrence of a command.
 * @param {object} options Renderer hooks and editor tools.
 * @param {AbortSignal} signal Released on unmount.
 * @returns {object} Control and the elements used for in-place state updates.
 */
function createControl(item, options, signal) {
  let { key, label, showLabel } = item;
  let { onAction } = options;
  let doc = options.holder.ownerDocument;
  let props = { key, label, showLabel, document: doc };
  let glyph = item.icon?.(props) ?? options.createIcon?.(props) ?? toolIcon(doc, key, options.tools) ?? icon(doc, key);
  if (glyph && (!(glyph instanceof doc.defaultView.Element) || glyph.isConnected)) {
    throw new TypeError('An icon factory must return a detached SVG or HTML element.');
  }

  if (glyph) glyph.setAttribute('aria-hidden', 'true');

  let createButton = item.createButton ?? options.createButton;
  let button = createButton?.({ ...props, icon: glyph }) ?? doc.createElement('button');

  if (!(button instanceof doc.defaultView.HTMLElement) || button.isConnected) {
    throw new TypeError('createButton must return a detached HTML element.');
  }

  if (button.localName === 'button') {
    button.type = 'button';
  } else {
    button.setAttribute('role', 'button');
    button.addEventListener(
      'keydown',
      (event) => {
        if (event.defaultPrevented || event.composedPath()[0] !== button) return;
        if (event.key !== 'Enter' && event.key !== ' ') return;

        event.preventDefault();
        if (!event.repeat && !button.disabled) button.click();
      },
      { signal },
    );
  }

  button.classList.add('ett-button');
  button.dataset.action = key;
  button.title = label;
  button.tabIndex = -1;
  button.setAttribute('aria-label', label);
  button.addEventListener('mousedown', (event) => event.preventDefault(), { signal });
  button.addEventListener(
    'click',
    () => {
      if (!button.disabled) onAction(key, button, item);
    },
    { signal },
  );

  let hasMenu = options.menuKeys.includes(key);
  if (item.hasPopup) {
    button.setAttribute('aria-haspopup', 'dialog');
    button.setAttribute('aria-expanded', 'false');
  }

  let caption = null;

  // APPEND
  if (!button.hasChildNodes()) {
    if (glyph) button.append(glyph);
    if (showLabel || !glyph) {
      caption = doc.createElement('span');
      caption.className = 'ett-caption';
      caption.textContent = label;
      button.append(caption);
    }

    if (hasMenu) button.append(icon(doc, 'chevron'));
  }

  return { button, caption, item, updateButton: item.updateButton ?? options.updateButton };
}

/**
 * Render toolbar controls without owning editor or selection state.
 */
export default class DefaultRenderer {
  /**
   * Mount command groups alongside any existing content in the host.
   * @param {object} options Toolbar configuration.
   * @param {HTMLElement} options.holder Container outside the editable content.
   * @param {object[][]} options.items Resolved options for each control.
   * @param {Record<string, string>} options.labels Localized command and style names.
   * @param {string[]} options.menuKeys Commands that open a list of choices.
   * @param {boolean} options.sticky Pin the holder while its parent scrolls.
   * @param {Function} options.onAction Receives the command key and button.
   * @returns {void}
   */
  mount(options) {
    let { holder, labels, sticky } = options;
    let doc = holder.ownerDocument;
    let addSticky = sticky && !holder.classList.contains('ett-sticky');

    let htmlToolbar = doc.createElement('div');
    htmlToolbar.className = 'ett-toolbar';
    htmlToolbar.setAttribute('role', 'toolbar');
    htmlToolbar.setAttribute('aria-label', labels.toolbar);
    this.holder = holder;
    this.toolbar = htmlToolbar;
    this.labels = labels;
    this.sticky = addSticky;
    this.setItems(options);

    if (addSticky) holder.classList.add('ett-sticky');
    holder.append(htmlToolbar);
  }

  /**
   * Replace controls only when the newly selected editor supports different items.
   * @param {object} options Resolved groups and control factories for this editor.
   * @returns {void}
   */
  setItems(options) {
    let doc = this.holder.ownerDocument;
    let listeners = new doc.defaultView.AbortController();
    let { signal } = listeners;
    let controls = [];
    let htmlGroups = [];

    for (let group of options.items) {
      let htmlGroup = doc.createElement('div');
      htmlGroup.className = 'ett-group';

      let buttons = group.map((item) => createControl(item, options, signal));
      controls.push(...buttons);
      htmlGroups.push(htmlGroup);

      // APPEND
      htmlGroup.append(...buttons.map((item) => item.button));
    }

    if (controls.length) controls[0].button.tabIndex = 0;

    this.listeners?.abort();
    this.listeners = listeners;
    this.toolbar.addEventListener('keydown', (event) => this.navigate(event), { signal });
    this.toolbar.replaceChildren(...htmlGroups);
    this.controls = controls;
  }

  /**
   * Reflect editor state in place to preserve keyboard focus and open popup anchors.
   * @param {object} state Current editor state.
   * @param {boolean} state.hidden Whether to hide the toolbar.
   * @param {string} state.textStyle Active paragraph or heading key.
   * @param {Record<string, boolean>} state.enabled Commands available at the selection.
   * @param {Record<string, boolean>} state.pressed Active and inactive toggle commands.
   * @returns {void}
   */
  update({ hidden, textStyle, enabled, pressed }) {
    this.toolbar.hidden = hidden;
    let style = this.labels[textStyle] || textStyle;

    for (let { button, caption, item, updateButton } of this.controls) {
      let { key, label } = item;
      let disabled = !enabled[key];
      if (button.disabled !== disabled) button.disabled = disabled;
      button.setAttribute('aria-disabled', String(disabled));

      if (button.disabled) button.tabIndex = -1;

      if (typeof pressed[key] === 'boolean') button.setAttribute('aria-pressed', String(pressed[key]));
      else button.removeAttribute('aria-pressed');

      if (key === 'textStyle') {
        if (caption && caption.textContent !== style) caption.textContent = style;
        button.setAttribute('aria-label', label + ' · ' + style);
      }

      updateButton?.(button, { key, label, disabled, active: pressed[key], textStyle });
    }

    if (this.controls.some(({ button }) => button.tabIndex === 0)) return;

    let first = this.controls.find(({ button }) => !button.disabled);
    if (first) first.button.tabIndex = 0;
  }

  /**
   * Release the controls and only the sticky positioning added by this instance.
   * @returns {void}
   */
  destroy() {
    this.listeners.abort();
    this.toolbar.remove();
    this.controls = [];

    if (this.sticky) this.holder.classList.remove('ett-sticky');
  }

  /**
   * Navigate the horizontal toolbar as one Tab stop.
   * @param {KeyboardEvent} event Key pressed on a toolbar control.
   * @returns {void}
   */
  navigate(event) {
    let buttons = this.controls.map((item) => item.button);
    navigate(event, buttons, 'ArrowLeft', 'ArrowRight');
  }
}
