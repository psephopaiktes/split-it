import { defineConfig, type UserManifest } from "wxt";

const manifest: UserManifest = {
  name: "__MSG_extName__",
  description: "__MSG_extDescription__",
  default_locale: "en",
  homepage_url: "https://github.com/psephopaiktes/split-it",
  permissions: ["storage"],
  optional_permissions: ["system.display"],
  action: { default_title: "__MSG_actionTitle__" },
};

// See https://wxt.dev/api/config.html
export default defineConfig({
  modules: ["@wxt-dev/auto-icons"],
  autoIcons: {
    baseIconPath: "assets/icon.svg",
  },
  webExt: {
    startUrls: ["https://example.com/", "https://example.org/"],
  },
  manifest,
});
