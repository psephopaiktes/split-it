export const MIN_WIDTH = 350;
export const DEFAULT_WIDTH = 400;

export type Settings = {
  mode: "fixed" | "window" | "screen";
  width: number;
};

export async function loadSettings(): Promise<Settings> {
  const { split } = await chrome.storage.local.get<{ split?: Settings }>(
    "split",
  );
  return {
    mode:
      split?.mode === "window" || split?.mode === "screen"
        ? split.mode
        : "fixed",
    width:
      split && Number.isSafeInteger(split.width) && split.width >= MIN_WIDTH
        ? split.width
        : DEFAULT_WIDTH,
  };
}
