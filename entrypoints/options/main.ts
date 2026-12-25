import {
  DEFAULT_WIDTH,
  loadSettings,
  MIN_WIDTH,
  type Settings,
} from "@/lib/settings";
import "./style.css";

function element<T extends HTMLElement>(selector: string) {
  const el = document.querySelector<T>(selector);
  if (!el) throw new Error(`Missing ${selector}`);
  return el;
}

const form = element<HTMLFormElement>("form");
const fields = element<HTMLFieldSetElement>("fieldset");
const width = element<HTMLInputElement>("#width");
const status = element('[role="status"]');
const modes = form.elements.namedItem("mode") as RadioNodeList;
const message = (key: string) => chrome.i18n.getMessage(key);

document.documentElement.lang = chrome.i18n.getUILanguage();
document.title = `${message("layout")} – Split-it`;
for (const element of document.querySelectorAll<HTMLElement>(
  "[data-message]",
)) {
  if (element.dataset.message)
    element.textContent = message(element.dataset.message);
}
width.min = String(MIN_WIDTH);
width.max = String(Number.MAX_SAFE_INTEGER);

function update() {
  if (modes.value !== "fixed" && !width.validity.valid) {
    width.valueAsNumber = DEFAULT_WIDTH;
  }
  width.disabled = modes.value !== "fixed";
  status.textContent = "";
}

function show(settings: Settings) {
  modes.value = settings.mode;
  width.valueAsNumber = settings.width;
  update();
}

function report(key: string) {
  status.classList.toggle("error", key !== "saved");
  status.textContent = message(key);
}

form.addEventListener("input", update);
element("#reset").addEventListener("click", () => {
  show({ mode: "fixed", width: DEFAULT_WIDTH });
});

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  const split: Settings = {
    mode: modes.value as Settings["mode"],
    width: width.valueAsNumber,
  };
  fields.disabled = true;
  try {
    if (split.mode === "screen") {
      const granted = await chrome.permissions.request({
        permissions: ["system.display"],
      });
      if (!granted) return report("displayUnavailable");
    }
    await chrome.storage.local.set({ split });
    report("saved");
  } catch {
    report("saveFailed");
  } finally {
    fields.disabled = false;
  }
});

loadSettings()
  .then((settings) => {
    show(settings);
    fields.disabled = false;
  })
  .catch(() => report("loadFailed"));
