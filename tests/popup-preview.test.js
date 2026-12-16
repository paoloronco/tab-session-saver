const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

function loadPopupBindings() {
  const source = fs.readFileSync(
    path.join(__dirname, '..', 'Chrome-extension', 'popup.js'),
    'utf8'
  );
  const context = vm.createContext({
    URL,
    alert() {},
    chrome: {},
    console,
    document: {
      addEventListener() {},
      createElement,
      createElementNS(namespace, tagName) { return createElement(tagName); },
      getElementById() { return null; },
      querySelectorAll() { return []; }
    },
    localStorage: {
      getItem() { return null; },
      setItem() {}
    },
    window: {}
  });

  vm.runInContext(source, context);
  const start = source.indexOf('  function renderSessionList(');
  vm.runInContext(source.slice(start, source.indexOf('  function loadSessions()', start)), context);
  return context;
}

function createEventTarget() {
  const listeners = new Map();
  return {
    addEventListener(type, listener) {
      listeners.set(type, listener);
    },
    dispatch(type, event = {}) {
      listeners.get(type)?.(event);
    }
  };
}

function createElement(tagName) {
  const children = [];
  const attributes = new Map();
  const classNames = new Set();
  const element = {
    tagName: tagName.toUpperCase(),
    children,
    dataset: {},
    style: {},
    textContent: '',
    parentNode: null,
    isConnected: true,
    focus() { element.focused = true; },
    scrollIntoView() {},
    eventListeners: new Map(),
    appendChild(child) {
      child.parentNode = element;
      children.push(child);
      return child;
    },
    insertBefore(child, referenceChild) {
      child.parentNode = element;
      const index = children.indexOf(referenceChild);
      if (index === -1) {
        children.push(child);
      } else {
        children.splice(index, 0, child);
      }
      return child;
    },
    replaceChildren(...newChildren) {
      children.splice(0, children.length);
      newChildren.forEach((child) => element.appendChild(child));
    },
    setAttribute(name, value) {
      attributes.set(name, String(value));
    },
    getAttribute(name) {
      return attributes.get(name);
    },
    addEventListener(type, listener) {
      element.eventListeners.set(type, listener);
    },
    querySelector(selector) {
      return findElement(element, selector);
    },
    querySelectorAll(selector) {
      return findAllElements(element, child => child.classList.contains(selector.slice(1)));
    },
    get className() {
      return Array.from(classNames).join(' ');
    },
    set className(value) {
      classNames.clear();
      String(value).split(/\s+/).filter(Boolean).forEach((name) => classNames.add(name));
    },
    classList: {
      add(name) { classNames.add(name); },
      remove(name) { classNames.delete(name); },
      contains(name) { return classNames.has(name); },
      toggle(name, force) {
        const shouldAdd = typeof force === 'boolean' ? force : !classNames.has(name);
        if (shouldAdd) classNames.add(name);
        else classNames.delete(name);
        return shouldAdd;
      }
    }
  };
  return element;
}

function findElement(root, selector) {
  const matcher = selector.startsWith('.')
    ? (element) => element.classList?.contains(selector.slice(1))
    : (element) => element.tagName?.toLowerCase() === selector.toLowerCase();
  const stack = [...root.children];
  while (stack.length) {
    const current = stack.shift();
    if (matcher(current)) return current;
    stack.unshift(...current.children);
  }
  return null;
}

function findAllElements(root, predicate) {
  const matches = [];
  const stack = [...root.children];
  while (stack.length) {
    const current = stack.shift();
    if (predicate(current)) matches.push(current);
    stack.unshift(...current.children);
  }
  return matches;
}

test('session card and menu preview action share preview toggling', () => {
  const { bindSessionPreviewToggle } = loadPopupBindings();
  const entry = createEventTarget();
  const label = createEventTarget();
  const previewButton = createEventTarget();
  const calls = [];

  bindSessionPreviewToggle(entry, label, previewButton, () => calls.push('toggle'));

  entry.dispatch('click', { target: label });
  previewButton.dispatch('click', { stopPropagation() { calls.push('stop'); } });

  assert.deepEqual(calls, ['toggle', 'stop', 'toggle']);
});

test('session card toggles preview with Enter or Space only', () => {
  const { bindSessionPreviewToggle } = loadPopupBindings();
  const entry = createEventTarget();
  const label = createEventTarget();
  const previewButton = createEventTarget();
  const calls = [];
  const keyboardEvent = (key) => ({
    key,
    preventDefault() { calls.push(`prevent:${key}`); }
  });

  bindSessionPreviewToggle(entry, label, previewButton, () => calls.push('toggle'));

  label.dispatch('keydown', keyboardEvent('Enter'));
  label.dispatch('keydown', keyboardEvent(' '));
  label.dispatch('keydown', keyboardEvent('Escape'));

  assert.deepEqual(calls, [
    'prevent:Enter',
    'toggle',
    'prevent: ',
    'toggle'
  ]);
});

test('restore, menu, and expanded preview clicks do not toggle the card', () => {
  const { bindSessionPreviewToggle } = loadPopupBindings();
  const entry = createEventTarget();
  const label = createEventTarget();
  const previewButton = createEventTarget();
  let toggles = 0;

  bindSessionPreviewToggle(entry, label, previewButton, () => { toggles += 1; });

  for (const selector of ['.session-actions', '.preview-container']) {
    entry.dispatch('click', {
      target: {
        closest(candidate) {
          return candidate.includes(selector) ? {} : null;
        }
      }
    });
  }

  assert.equal(toggles, 0);
});

test('preview header omits redundant full-session restore and aligns count summary', () => {
  const { renderPreview } = loadPopupBindings();
  const previewContainer = createElement('div');
  const sessionPayload = {
    timestamp: '2026-06-30T10:00:00.000Z',
    windows: [
      {
        tabs: [
          { title: 'One', url: 'https://one.test', groupId: -1 },
          { title: 'Two', url: 'https://two.test', groupId: -1 }
        ],
        groups: []
      }
    ]
  };

  renderPreview(sessionPayload, previewContainer);

  const previewHeader = previewContainer.querySelector('.preview-header');
  const titleWrap = previewContainer.querySelector('.preview-header-title');
  const summary = previewContainer.querySelector('.preview-count-summary');
  const fullSessionRestoreButtons = findAllElements(
    previewContainer,
    (element) => element.classList?.contains('preview-session-restore-btn')
  );

  assert.equal(fullSessionRestoreButtons.length, 0);
  assert.equal(previewHeader.children.length, 1);
  assert.ok(titleWrap.children.includes(summary));
  assert.equal(summary.textContent, '2 tabs \u2022 1 window');
});

test('multi-window preview exposes a confirmed remove-window control', () => {
  const { renderPreview } = loadPopupBindings();
  const previewContainer = createElement('div');
  const sessionPayload = {
    timestamp: '2026-06-30T10:00:00.000Z',
    windows: [
      {
        tabs: [{ title: 'One', url: 'https://one.test', groupId: -1 }],
        groups: []
      },
      {
        tabs: [{ title: 'Two', url: 'https://two.test', groupId: -1 }],
        groups: []
      }
    ]
  };

  renderPreview(sessionPayload, previewContainer);

  const removeWindowButtons = findAllElements(
    previewContainer,
    (element) => element.classList?.contains('preview-window-remove-btn')
  );

  assert.equal(removeWindowButtons.length, 2);
  assert.equal(removeWindowButtons[0].getAttribute('aria-label'), 'Delete window');
});

test('delete dialog starts on Cancel, supports arrow selection and isolates clicks from the session list', async () => {
  const { setupDeleteDialog } = loadPopupBindings();
  const html = fs.readFileSync(path.join(__dirname, '../Chrome-extension/popup.html'), 'utf8');
  assert.match(html, /id="delete-cancel"[^>]*autofocus/);
  let focused;
  const dialog = createEventTarget();
  const controls = {};
  dialog.querySelector = id => controls[id] = { focus() { focused = this; } };
  dialog.showModal = () => controls['#delete-cancel'].focus();
  dialog.close = () => {};
  const ask = setupDeleteDialog(dialog);
  const key = key => dialog.dispatch('keydown', { key, preventDefault() {} });
  const submit = () => dialog.dispatch('submit', { submitter: focused, preventDefault() {} });
  let stopped = false;
  dialog.dispatch('click', { stopPropagation() { stopped = true; } });
  assert.ok(stopped);

  const first = ask('Delete?');
  assert.equal(focused, controls['#delete-cancel']);
  key('ArrowLeft');
  assert.equal(focused, controls['#delete-confirm']);
  key('ArrowRight');
  submit();
  const second = ask('Delete folder?', true);
  key('ArrowLeft');
  submit();
  assert.equal(await first, false);
  assert.equal((await second).deleteSessions, false);
  const third = ask('Delete?');
  dialog.dispatch('cancel');
  assert.equal(await third, false);
});

test('consecutive preview removals preserve the open card, focus, group membership and storage revision', async () => {
  const ctx = loadPopupBindings();
  const list = createElement('div');
  ctx.document.getElementById = id => id === 'sessions' ? list : createElement('div');
  const tab = (title, groupId = -1) => ({ title, url: `https://${title}.test/`, groupId });
  const original = { name: 'Work', windows: [
    { tabs: [tab('one', 5), tab('two'), tab('three', 5)], groups: [{ id: 5, title: 'Group' }] },
    { tabs: [tab('four')] }, { tabs: [tab('five')] }
  ] };
  let stored = [original];
  let revision = 7;
  let reloads = 0;
  let confirmed = false;
  const messages = [];
  Object.assign(ctx, {
    latestSessions: stored, sessionFolders: [], activeSessionCategory: 'manual',
    confirmDeletion: async () => confirmed,
    loadSessions() { reloads++; },
    async sendRuntimeMessage(message) {
      messages.push(message);
      stored = message.action === 'delete_session' ? [] : [message.session];
      revision++;
    },
    async loadSessionsFromStorageWithRetry() { return { sessions: stored, revision }; }
  });
  vm.runInContext('latestSessionsRevision = 7', ctx);
  ctx.renderSessionList(stored);
  const meta = list.querySelector('.session-meta');
  const timestamp = meta.children[0].textContent;
  assert.match(timestamp, /\d{4}.*\d+:\d{2}/);
  const counts = () => meta.children[1].children.map(item => item.textContent);
  assert.deepEqual(counts(), ['3 windows', '5 tabs', '1 group']);
  list.querySelector('.session-entry').eventListeners.get('click')({});
  const preview = list.querySelector('.preview-container');
  async function remove(selector, index) {
    const button = preview.querySelectorAll(selector)[index];
    ctx.document.activeElement = button;
    button.eventListeners.get('click')({ stopPropagation() {} });
    await new Promise(resolve => setImmediate(resolve));
  }

  await remove('.preview-remove-btn', 1);
  assert.equal(messages.length, 0);
  confirmed = true;
  await remove('.preview-remove-btn', 1);
  assert.equal(stored[0].windows[0].tabs.map(t => t.title).join(','), 'two,three');
  assert.equal(stored[0].windows[0].groups.length, 1);
  assert.ok(preview.querySelectorAll('.preview-remove-btn')[1].focused);
  await remove('.preview-remove-btn', 1);
  assert.equal(stored[0].windows[0].groups.length, 0);
  await remove('.preview-window-remove-btn', 1);
  assert.ok(preview.querySelectorAll('.preview-window-remove-btn')[1].focused);
  await remove('.preview-window-remove-btn', 1);
  assert.equal(reloads, 0);
  assert.ok(preview.classList.contains('is-open'));
  assert.equal(meta.children[0].textContent, timestamp);
  assert.deepEqual(counts(), ['1 window', '1 tab']);
  assert.equal(preview.querySelector('.preview-count-summary').textContent, '1 tab • 1 window');
  assert.equal(original.windows[0].tabs.length, 3);
  await remove('.preview-remove-btn', 0);
  assert.equal(reloads, 1);
  assert.equal(messages.at(-1).action, 'delete_session');
  assert.deepEqual(messages.map(message => message.revision), [7, 8, 9, 10, 11]);
});
