# split-it

![Split-it – Browse side by side with one click.](design/cover.png)

A Chrome extension that moves the current tab to a window on the right. Click the icon again in either window to put it back.

## Get the Extension

1. Unzip the extension or build it with `npm i` and `npm run build`.
2. Open `chrome://extensions` and turn on **Developer mode**.
3. Click **Load unpacked** and select the folder containing `manifest.json` (`.output/chrome-mv3` for local builds).
4. Pin Split-it to the toolbar and click the icon to split the window.

## Window layout

Right-click the Split-it icon, choose **Options** and save a layout for the next split.

- **Set the right window width** in pixels (400 by default). Split-it leaves at least 350 px on each side.
- **Split the current window in half** to keep both windows within its original bounds.
- **Split the screen in half** to fill the available desktop on the monitor containing most of the window. Only this option requests access to display information.

<details>
<summary>How it works</summary>

- The window or screen you split must be at least 700 px wide. Chrome or your OS may adjust the final size.
- If you have only one tab, Split-it leaves a new tab on the left. Extra tabs you open on the right stay there.
- Closing the right window restores the original window’s size and position. Closed tabs stay closed.
- The windows move independently. Neither stays on top. Resizing may change the page layout or scroll position.
- Split-it remembers the original layout in `storage.session`. Restarting Chrome or reloading the extension clears it.

</details>

## Development

Use Node.js 22.x (22.13 or newer) or 24 and up.

```zsh
npm i
npm start
```

`npm run check` checks types. `npm test` builds and tests the extension. `npm run zip` creates a ZIP in `.output/`.
