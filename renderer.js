import { icon } from './icons.js';

const menus = new Set(['textStyle', 'alignment', 'moreFormatting', 'insert']);

/** DOM controls for an EditorToolbar instance. No editor or selection state is stored here. */
export default class DefaultRenderer {
  /** Mount the configured groups without replacing any host content. */
  mount({ holder, groups, labels, sticky, onAction }) {
    const doc = holder.ownerDocument;
    const toolbar = doc.createElement('div');
    toolbar.className = 'ett-toolbar';
    toolbar.setAttribute('role', 'toolbar');
    toolbar.setAttribute('aria-label', labels.toolbar);

    this.holder = holder;
    this.toolbar = toolbar;
    this.labels = labels;
    this.buttons = [];
    this.styleLabels = [];
    this.sticky = sticky && !holder.classList.contains('ett-sticky');
    if (this.sticky) holder.classList.add('ett-sticky');

    for (const keys of groups) {
      if (!keys.length) continue;
      const group = doc.createElement('div');
      group.className = 'ett-group';

      for (const key of keys) {
        const button = doc.createElement('button');
        const label = labels[key] || key;
        button.type = 'button';
        button.className = 'ett-button';
        button.dataset.action = key;
        button.title = label;
        button.tabIndex = this.buttons.length ? -1 : 0;
        button.setAttribute('aria-label', label);

        const glyph = icon(doc, key);
        if (glyph) button.append(glyph);
        else button.append(label);

        if (key === 'textStyle') {
          const caption = doc.createElement('span');
          this.styleLabels.push(caption);
          button.append(caption);
        }
        if (menus.has(key)) button.append(icon(doc, 'chevron'));

        button.addEventListener('mousedown', (event) => event.preventDefault());
        button.addEventListener('click', () => onAction(key, button));
        group.append(button);
        this.buttons.push(button);
      }

      toolbar.append(group);
    }

    toolbar.addEventListener('keydown', (event) => this.navigate(event));
    holder.append(toolbar);
  }

  /** Keep one Tab stop and move within the toolbar using arrow keys, Home and End. */
  navigate(event) {
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    const enabled = this.buttons.filter((button) => !button.disabled);
    const index = enabled.indexOf(event.target);
    if (index < 0) return;

    const count = enabled.length;
    const positions = {
      ArrowLeft: (index + count - 1) % count,
      ArrowRight: (index + 1) % count,
      Home: 0,
      End: count - 1,
    };
    if (!Object.hasOwn(positions, event.key)) return;

    event.preventDefault();
    event.stopPropagation();
    const next = enabled[positions[event.key]];
    for (const button of enabled) button.tabIndex = button === next ? 0 : -1;
    next.focus();
  }

  /** Reflect host state in place to preserve keyboard focus and open popup anchors. */
  update({ hidden, textStyle, enabled, pressed }) {
    this.toolbar.hidden = hidden;
    const style = this.labels[textStyle] || textStyle;
    for (const caption of this.styleLabels) {
      if (caption.textContent !== style) {
        caption.textContent = style;
        caption.parentElement.setAttribute('aria-label', this.labels.textStyle + ' · ' + style);
      }
    }

    for (const button of this.buttons) {
      const key = button.dataset.action;
      button.disabled = !enabled[key];
      if (button.disabled) button.tabIndex = -1;
      if (typeof pressed[key] === 'boolean') button.setAttribute('aria-pressed', String(pressed[key]));
      else button.removeAttribute('aria-pressed');
    }
    if (!this.buttons.some((button) => button.tabIndex === 0)) {
      const first = this.buttons.find((button) => !button.disabled);
      if (first) first.tabIndex = 0;
    }
  }

  /** Release the controls and any sticky positioning owned by this instance. */
  destroy() {
    this.toolbar.remove();
    if (this.sticky) this.holder.classList.remove('ett-sticky');
    this.buttons = [];
    this.styleLabels = [];
  }
}
