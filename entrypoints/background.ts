import { loadSettings, MIN_WIDTH } from "@/lib/settings";

type Bounds = chrome.system.display.Bounds;

type Pair = {
  leftId: number;
  rightId: number;
  tabId: number;
  index: number;
  state: chrome.windows.Window["state"];
  bounds: Bounds;
};

const windows = chrome.windows;
const tabs = chrome.tabs;
const session = chrome.storage.session;

async function pairs(): Promise<Pair[]> {
  return ((await session.get("pairs")).pairs as Pair[]) ?? [];
}

async function forget(pair: Pair) {
  await session.set({
    pairs: (await pairs()).filter((p) => p.tabId !== pair.tabId),
  });
}

async function reset(pair: Pair) {
  const { leftId, state, bounds } = pair;
  const current = await windows.get(leftId);
  if (current.state !== "normal")
    await windows.update(leftId, { state: "normal" });
  await windows.update(leftId, { ...bounds, focused: true });
  if (state === "maximized" || state === "fullscreen")
    await windows.update(leftId, { state });
}

async function restore(pair: Pair) {
  const tab = await tabs.get(pair.tabId).catch(() => undefined);
  // Respect a manual move to a third window.
  if (tab?.windowId === pair.rightId) {
    await tabs.move(pair.tabId, { windowId: pair.leftId, index: pair.index });
    await tabs.update(pair.tabId, { active: true });
  }
  await reset(pair);
  await forget(pair);
}

function overlap(a: Bounds, b: Bounds) {
  const width =
    Math.min(a.left + a.width, b.left + b.width) - Math.max(a.left, b.left);
  const height =
    Math.min(a.top + a.height, b.top + b.height) - Math.max(a.top, b.top);
  return Math.max(0, width) * Math.max(0, height);
}

async function workArea(bounds: Bounds): Promise<Bounds> {
  const displays = await chrome.system?.display?.getInfo().catch(() => []);
  let area: Bounds | undefined;
  let largest = 0;
  for (const display of displays ?? []) {
    if (!display.isEnabled) continue;
    const size = overlap(bounds, display.bounds);
    if (size > largest) {
      largest = size;
      area = display.workArea;
    }
  }
  if (!area) throw new Error(chrome.i18n.getMessage("displayUnavailable"));
  return area;
}

async function toggle(tab: chrome.tabs.Tab) {
  const list = await pairs();
  const leftId = tab.windowId;
  const existing = list.find(
    (p) => p.leftId === leftId || p.rightId === leftId,
  );
  if (existing) return restore(existing);
  const { left, top, width, height, state, type } = await windows.get(leftId);
  if (
    tab.id == null ||
    type !== "normal" ||
    left == null ||
    top == null ||
    !width ||
    !height
  )
    return;
  const bounds = { left, top, width, height };
  const settings = await loadSettings();
  const area = settings.mode === "screen" ? await workArea(bounds) : bounds;
  if (area.width < MIN_WIDTH * 2)
    throw new Error(
      chrome.i18n.getMessage(
        settings.mode === "screen" ? "screenTooNarrow" : "windowTooNarrow",
      ),
    );
  const side =
    settings.mode === "fixed"
      ? Math.min(settings.width, area.width - MIN_WIDTH)
      : Math.floor(area.width / 2);
  const pair: Pair = {
    leftId,
    rightId: -1,
    tabId: tab.id,
    index: tab.index,
    bounds,
    state,
  };
  let placeholderId: number | undefined;
  if (state !== "normal") await windows.update(leftId, { state: "normal" });
  try {
    // Chrome may enforce a larger minimum width than requested on either side.
    const main = await windows.update(leftId, {
      ...area,
      width: area.width - side,
    });
    const mainWidth = main?.width ?? area.width - side;
    const available = area.width - mainWidth;
    if (available < MIN_WIDTH)
      throw new Error(chrome.i18n.getMessage("insufficientSpace"));

    // Keep the source window alive even when moving its only tab.
    if ((await tabs.query({ windowId: leftId })).length === 1) {
      const placeholder = await tabs.create({
        windowId: leftId,
        active: false,
      });
      placeholderId = placeholder.id;
    }
    const right = await windows.create({
      type: "normal",
      tabId: tab.id,
      left: area.left + mainWidth,
      top: area.top,
      width: available,
      height: area.height,
    });
    if (right?.id == null)
      throw new Error(chrome.i18n.getMessage("splitFailed"));
    pair.rightId = right.id;
    if (right.width && right.width > available) {
      const remaining = area.width - right.width;
      if (remaining < MIN_WIDTH)
        throw new Error(chrome.i18n.getMessage("insufficientSpace"));
      const resized = await windows.update(leftId, { width: remaining });
      if (resized?.width && resized.width > remaining)
        throw new Error(chrome.i18n.getMessage("insufficientSpace"));
      await windows.update(right.id, { left: area.left + remaining });
    }
    await session.set({ pairs: [...list, pair] });
  } catch (err) {
    await restore(pair);
    if (placeholderId != null) {
      const remaining = await tabs.query({ windowId: leftId });
      if (
        remaining.some((t) => t.id === pair.tabId) &&
        remaining.some((t) => t.id === placeholderId && !t.active)
      ) {
        await tabs.remove(placeholderId);
      }
    }
    throw err;
  }
}

export default defineBackground(() => {
  // Moving the last tab can fire onRemoved during restore.
  let queue = Promise.resolve();
  function run(job: () => Promise<void>) {
    queue = queue
      .then(job)
      .catch((err) => console.error(chrome.i18n.getMessage("extName"), err));
  }
  chrome.action.onClicked.addListener((tab) =>
    run(async () => {
      if (tab.id == null) return;
      const tabId = tab.id;
      await chrome.action.setBadgeText({ tabId, text: "" });
      await chrome.action.setTitle({
        tabId,
        title: chrome.i18n.getMessage("actionTitle"),
      });
      try {
        await toggle(tab);
      } catch (err) {
        await chrome.action.setTitle({
          tabId,
          title: err instanceof Error ? err.message : String(err),
        });
        await chrome.action.setBadgeText({ tabId, text: "!" });
        throw err;
      }
    }),
  );
  windows.onRemoved.addListener((id) =>
    run(async () => {
      for (const p of await pairs()) {
        if (id === p.leftId) await forget(p);
        if (id === p.rightId) {
          try {
            await reset(p);
          } finally {
            await forget(p);
          }
        }
      }
    }),
  );
});
