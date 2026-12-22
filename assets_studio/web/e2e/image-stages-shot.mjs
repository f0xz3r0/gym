// Screenshots of the Picture stage's Views and Parts steps (2026-12-21). Usage:
//   node e2e/image-stages-shot.mjs <studio url> <asset id> <step id: views|imgparts> <out.png> [clicks JSON]
// actions JSON (optional), done before the shot: [x, y, "left"|"right"|"shift"] clicks the big picture at fractions
// of its size; ["row", i, "name"|"choice"|"of"|"prompt", value] sets part row i; ["button", text] presses a button; ["view", label] shows a view in the Parts step; ["redo", view label] presses that tile's Redo this view; ["gone", text] waits until text leaves the card; ["wait", ms].
import { chromium } from "playwright-core";

const [base, asset, step, out, clicks] = process.argv.slice(2);
const browser = await chromium.launch({
  executablePath: process.env.CHROME ?? "C:/Program Files/Google/Chrome/Application/chrome.exe",
});
const page = await browser.newPage({ viewport: { width: 1440, height: 1100 }, deviceScaleFactor: 1, colorScheme: "light" });
await page.goto(`${base}/#/a/${asset}`);
await page.click(`[data-step="${step}"]`);
await page.waitForTimeout(1500);
if (clicks) {
  for (const action of JSON.parse(clicks)) {
    if (action[0] === "button") {
      await page.getByRole("button", { name: action[1], exact: false }).first().click();
      await page.waitForTimeout(800);
      continue;
    }
    if (action[0] === "view") {   // ["view", label]: that view's tab in the Parts step
      await page.getByRole("tab", { name: action[1], exact: false }).first().click();
      await page.waitForTimeout(800);
      continue;
    }
    if (action[0] === "row") {   // ["row", index, "name"|"choice"|"of"|"prompt", value]
      const row = page.locator(".part-row").nth(action[1]);
      if (action[2] === "name") await row.locator(".part-name").fill(action[3]);
      if (action[2] === "name") await row.locator(".part-name").press("Enter");
      if (action[2] === "choice") await row.getByRole("radio", { name: action[3] }).click();
      if (action[2] === "of") await row.locator("select").selectOption({ label: action[3] });
      if (action[2] === "prompt") {
        await row.locator("textarea").fill(action[3]);
        await row.locator("textarea").blur();
      }
      await page.waitForTimeout(900);
      continue;
    }
    if (action[0] === "redo") {
      await page.locator(".stage-tile", { hasText: action[1] }).getByRole("button", { name: "Redo this view" }).click();
      await page.waitForTimeout(1500);
      continue;
    }
    if (action[0] === "gone") {
      await page.waitForFunction((t) => !document.body.innerText.includes(t), action[1], { timeout: 1800000, polling: 2000 });
      continue;
    }
    if (action[0] === "idle") {   // until the card shows no progress bar
      await page.waitForTimeout(3000);
      await page.waitForFunction((id) => !document.querySelector(`#step-${id} .progress-text`), step, { timeout: 1800000, polling: 2000 });
      await page.waitForTimeout(2500);
      continue;
    }
    if (action[0] === "wait") {
      await page.waitForTimeout(action[1]);
      continue;
    }
    const [fx, fy, how] = action;
    const pic = page.locator(".marker-pic");
    await pic.scrollIntoViewIfNeeded();
    const box = await pic.boundingBox();
    const at = { x: box.x + fx * box.width, y: box.y + fy * box.height };
    if (how === "right") await page.mouse.click(at.x, at.y, { button: "right" });
    else if (how === "shift") {
      await page.keyboard.down("Shift");
      await page.mouse.click(at.x, at.y);
      await page.keyboard.up("Shift");
    } else await page.mouse.click(at.x, at.y);
    await page.waitForFunction(() => !/Drawing the outline|Starting the outline/.test(document.querySelector(".marker-status")?.textContent ?? ""), null, { timeout: 120000 });
    await page.waitForTimeout(400);
  }
}
await page.addStyleTag({ content: ".next-bar, .toaster, [class*=next-step] { display: none !important; }" });
const card = page.locator(`#step-${step}`);
await card.screenshot({ path: out });
await browser.close();
