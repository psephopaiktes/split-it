import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import vm from "node:vm";

const code = readFileSync(".output/chrome-mv3/background.js", "utf8");
const messages = JSON.parse(
  readFileSync(".output/chrome-mv3/_locales/ja/messages.json", "utf8"),
);
const flush = () => new Promise((resolve) => setImmediate(resolve));

const desktop = { left: -1590, top: -70, width: 1589, height: 980 };
const displays = [
  {
    isEnabled: true,
    bounds: { left: 0, top: 0, width: 1920, height: 1080 },
    workArea: { left: 0, top: 24, width: 1920, height: 1056 },
  },
  {
    isEnabled: true,
    bounds: { left: -1600, top: -100, width: 1600, height: 1100 },
    workArea: desktop,
  },
];

for (const {
  mode,
  split,
  windowWidth = 1300,
  expected = 400,
  minimum = 350,
} of [
  { mode: "left" },
  { mode: "right" },
  { mode: "single" },
  { mode: "extra" },
  { mode: "close" },
  { mode: "maximized" },
  { mode: "narrow" },
  { mode: "custom width", split: { mode: "fixed", width: 760 }, expected: 760 },
  { mode: "Chrome widens right", minimum: 500, expected: 500 },
  {
    mode: "Chrome widens left",
    minimum: 500,
    split: { mode: "fixed", width: 900 },
    expected: 800,
  },
  { mode: "cannot fit both windows", minimum: 500, windowWidth: 900 },
  {
    mode: "leave room on the left",
    split: { mode: "fixed", width: 1200 },
    expected: 950,
  },
  { mode: "invalid width", split: { mode: "fixed", width: 349 } },
  {
    mode: "odd window width",
    split: { mode: "window" },
    windowWidth: 1301,
    expected: 650,
  },
  {
    mode: "second display",
    split: { mode: "screen" },
    windowWidth: 1550,
    expected: 794,
  },
  {
    mode: "small window on wide screen",
    split: { mode: "screen" },
    windowWidth: 500,
    expected: 794,
  },
  { mode: "permission revoked", split: { mode: "screen" } },
  { mode: "small screen", split: { mode: "screen" } },
]) {
  test(mode, async () => {
    const original = {
      left: -1400,
      top: 25,
      width: windowWidth,
      height: 900,
      type: "normal",
      state: mode === "maximized" ? mode : "normal",
    };
    const main = { ...original };
    const single = mode === "single" || mode === "cannot fit both windows";
    const tab = { id: 42, index: single ? 0 : 1, windowId: 1 };
    const placeholder = { id: 99, active: false };
    let click, close, side, moved, title, badge;
    let blank = false;
    const data = {};
    const chrome = {
      runtime: { id: "test" },
      i18n: { getMessage: (key) => messages[key].message },
      storage: {
        local: { get: async () => ({ split }) },
        session: {
          get: async () => structuredClone(data),
          set: async (o) => Object.assign(data, structuredClone(o)),
        },
      },
      system:
        mode === "permission revoked"
          ? undefined
          : {
              display: {
                getInfo: async () =>
                  mode === "small screen"
                    ? [{ ...displays[1], workArea: { ...desktop, width: 699 } }]
                    : displays,
              },
            },
      action: {
        onClicked: { addListener: (f) => (click = f) },
        setTitle: (options) => {
          title = options.title;
        },
        setBadgeText: (options) => {
          badge = options.text;
        },
      },
      windows: {
        get: async () => ({ ...main }),
        update: async (id, o) => {
          const target = id === 1 ? main : side;
          Object.assign(target, o);
          target.width = Math.max(minimum, target.width);
          return { ...target };
        },
        create: async (o) => {
          side = { ...o, width: Math.max(minimum, o.width) };
          tab.windowId = 2;
          return { id: 2, ...side };
        },
        onRemoved: { addListener: (f) => (close = f) },
      },
      tabs: {
        get: async () => tab,
        query: async () =>
          single ? (blank ? [tab, placeholder] : [tab]) : [{}, tab],
        create: async () => {
          blank = true;
          return placeholder;
        },
        remove: async (id) => {
          assert.equal(id, placeholder.id);
          blank = false;
        },
        move: async (id, o) => {
          moved = { id, ...o };
          tab.windowId = o.windowId;
          if (mode !== "extra") close(2);
        },
        update: async () => {},
      },
    };
    const errors = [];
    vm.runInNewContext(code, {
      chrome,
      console: { error: (...args) => errors.push(args) },
    });
    if (mode === "narrow") {
      main.width = 699;
      click({ ...tab });
      await flush();
      assert.equal(side, undefined);
      assert.equal(title, messages.windowTooNarrow.message);
      assert.equal(badge, "!");
      assert.equal(errors.shift()[0], messages.extName.message);
      main.width = original.width;
    }
    click({ ...tab });
    await flush();
    if (mode === "cannot fit both windows") {
      assert.equal(blank, false);
      assert.equal(tab.windowId, 1);
      assert.equal(main.width, original.width);
      assert.equal(data.pairs.length, 0);
      assert.equal(title, messages.insufficientSpace.message);
      assert.equal(badge, "!");
      return;
    }
    if (mode === "permission revoked" || mode === "small screen") {
      assert.equal(side, undefined);
      assert.deepEqual(main, original);
      assert.deepEqual(data, {});
      assert.equal(badge, "!");
      const key =
        mode === "small screen" ? "screenTooNarrow" : "displayUnavailable";
      assert.equal(title, messages[key].message);
      return;
    }
    assert.equal(title, messages.actionTitle.message);
    assert.equal(badge, "");
    assert.equal(blank, mode === "single");
    const area = split?.mode === "screen" ? desktop : original;
    assert.equal(main.left, area.left);
    assert.equal(main.top, area.top);
    assert.equal(main.height, area.height);
    assert.equal(main.width, area.width - expected);
    assert.equal(side.left, main.left + main.width);
    assert.equal(side.top, area.top);
    assert.equal(side.height, area.height);
    assert.equal(side.width, expected);
    assert.equal(side.tabId, 42);
    // Restoring must not depend on the current layout or display permission.
    chrome.system = undefined;
    chrome.storage.local.get = async () => {
      throw new Error("read during restore");
    };
    if (mode === "close") close(2);
    else click({ id: 53, windowId: mode === "left" ? 1 : 2 });
    await flush();
    assert.deepEqual(data.pairs.length, 0);
    if (mode !== "close")
      assert.deepEqual(moved, { id: 42, windowId: 1, index: tab.index });
    for (const k in original) assert.equal(main[k], original[k]);
    assert.deepEqual(errors, []);
  });
}
