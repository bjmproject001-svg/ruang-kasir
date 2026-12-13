import { chromium } from "playwright";
import { mkdir } from "node:fs/promises";

const baseURL = process.env.RK_BASE_URL || "http://127.0.0.1:3000";
const email = process.env.RK_EMAIL;
const password = process.env.RK_PASSWORD;

if (!email || !password) {
  throw new Error("Set RK_EMAIL and RK_PASSWORD in your local environment. Never commit credentials.");
}

await mkdir("artifacts/recordings", { recursive: true });
const browser = await chromium.launch({ headless: true });
const context = await browser.newContext({
  viewport: { width: 1440, height: 900 },
  deviceScaleFactor: 1,
  recordVideo: {
    dir: "artifacts/recordings",
    size: { width: 1440, height: 900 },
  },
});
const page = await context.newPage();

try {
  await page.goto(baseURL, { waitUntil: "domcontentloaded" });
  await page.locator('input[type="email"]').fill(email);
  await page.locator('input[type="password"]').fill(password);
  await page.getByRole("button", { name: /^Masuk$/ }).click();
  await page.locator(".pos-app").waitFor({ state: "visible", timeout: 60_000 });
  await page.waitForTimeout(1800);

  const screens = ["Kasir / POS", "Absensi", "Shift kasir", "Laporan keuangan"];
  for (const screen of screens) {
    const target = page.getByRole("button", { name: screen, exact: true });
    if (await target.count()) {
      await target.first().click();
      await page.waitForTimeout(1400);
    }
  }

  await page.getByRole("button", { name: "Ringkasan", exact: true }).click().catch(() => {});
  await page.waitForTimeout(1000);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(1200);
  await page.getByRole("button", { name: "Buka menu" }).click().catch(() => {});
  await page.waitForTimeout(700);
  await page.getByRole("button", { name: "Kasir / POS", exact: true }).click().catch(() => {});
  await page.waitForTimeout(1500);

  console.log("Recording selesai. Video disimpan di artifacts/recordings setelah browser ditutup.");
} finally {
  await context.close();
  await browser.close();
}
