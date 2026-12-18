import { icon } from './icons.js';

/**
 * Move focus among enabled buttons with wrapping arrows, Home and End.
 * @param {KeyboardEvent} event Key pressed on a toolbar or popup button.
 * @param {HTMLButtonElement[]} buttons Controls in their visual order.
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
 * Create a toolbar control that preserves the editor selection on mouse activation.
 * @param {Document} doc Document hosting the toolbar.
 * @param {string} key Command identifier.
 * @param {string} label Localized button name.
 * @param {boolean} hasMenu Whether to display a dropdown indicator.
 * @param {Function} onAction Receives the command key and the popup anchor.
 * @returns {{button: HTMLButtonElement, caption: HTMLSpanElement|null}} Control and its optional text style caption.
 */
function createControl(doc, key, label, hasMenu, onAction) {
  let htmlButton = doc.createElement('button');
  htmlButton.type = 'button';
  htmlButton.className = 'ett-button';
  htmlButton.dataset.action = key;
  htmlButton.title = label;
  htmlButton.tabIndex = -1;
  htmlButton.setAttribute('aria-label', label);
  htmlButton.addEventListener('mousedown', (event) => {
    event.preventDefault();
  });
  htmlButton.addEventListener('click', () => {
    onAction(key, htmlButton);
  });

  let htmlCaption = key === 'textStyle' ? doc.createElement('span') : null;

  let content = [icon(doc, key) ?? label];
  if (htmlCaption) content.push(htmlCaption);

  if (hasMenu) content.push(icon(doc, 'chevron'));

  // APPEND
  htmlButton.append(...content);

  return { button: htmlButton, caption: htmlCaption };
}

/**
 * Render toolbar controls without owning editor or selection state.
 */
export default class DefaultRenderer {
  /**
   * Mount command groups alongside any existing content in the host.
   * @param {object} options Toolbar configuration.
   * @param {HTMLElement} options.holder Container outside the editable content.
   * @param {string[][]} options.groups Ordered command keys grouped by purpose.
   * @param {Record<string, string>} options.labels Localized command and style names.
   * @param {string[]} options.menuKeys Commands that open a list of choices.
   * @param {boolean} options.sticky Pin the holder while its parent scrolls.
   * @param {Function} options.onAction Receives the command key and button.
   * @returns {void}
   */
  mount({ holder, groups, labels, sticky, menuKeys = [], onAction }) {
    let doc = holder.ownerDocument;
    let controls = [];
    let htmlGroups = [];
    let addSticky = sticky && !holder.classList.contains('ett-sticky');

    let htmlToolbar = doc.createElement('div');
    htmlToolbar.className = 'ett-toolbar';
    htmlToolbar.setAttribute('role', 'toolbar');
    htmlToolbar.setAttribute('aria-label', labels.toolbar);
    htmlToolbar.addEventListener('keydown', (event) => {
      this.navigate(event);
    });

    for (let keys of groups) {
      let htmlGroup = doc.createElement('div');
      htmlGroup.className = 'ett-group';

      let items = keys.map((key) => createControl(doc, key, labels[key] || key, menuKeys.includes(key), onAction));
      controls.push(...items);
      htmlGroups.push(htmlGroup);

      // APPEND
      htmlGroup.append(...items.map((item) => item.button));
    }

    if (controls.length) controls[0].button.tabIndex = 0;

    if (addSticky) holder.classList.add('ett-sticky');

    // APPEND
    htmlToolbar.append(...htmlGroups);
    holder.append(htmlToolbar);

    this.holder = holder;
    this.toolbar = htmlToolbar;
    this.labels = labels;
    this.controls = controls;
    this.sticky = addSticky;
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

    for (let { button, caption } of this.controls) {
      let key = button.dataset.action;
      button.disabled = !enabled[key];

      if (button.disabled) button.tabIndex = -1;

      if (typeof pressed[key] === 'boolean') button.setAttribute('aria-pressed', String(pressed[key]));
      else button.removeAttribute('aria-pressed');

      if (caption && caption.textContent !== style) {
        caption.textContent = style;
        button.setAttribute('aria-label', this.labels.textStyle + ' · ' + style);
      }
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
