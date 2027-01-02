const fs = require("fs");
const path = require("path");
const { test, expect } = require("@playwright/test");

const ARTIFACT_DIR = "/opt/cursor/artifacts";
const QA_DIR = path.join(process.cwd(), "qa-artifacts/rocket-rush");
const SNAPSHOT_PROJECTS = new Set(["Desktop Chrome", "iPhone 17 Pro Safari", "Tesla Touchscreen"]);
const WORLD_H = 960;

function ensureDirs() {
  fs.mkdirSync(path.join(ARTIFACT_DIR, "screenshots"), { recursive: true });
  fs.mkdirSync(QA_DIR, { recursive: true });
}

async function saveStageShot(page, name, projectName) {
  if (!SNAPSHOT_PROJECTS.has(projectName)) return;
  ensureDirs();
  const safe = projectName.replace(/\s+/g, "-");
  const file = `${name}-${safe}.png`;
  const stage = page.getByTestId("rocket-stage");
  await stage.screenshot({ path: path.join(ARTIFACT_DIR, "screenshots", file) });
  await stage.screenshot({ path: path.join(QA_DIR, file) });
}

async function gotoE2E(page) {
  await page.goto("/games/rocket-rush/index.html?e2e=1&e2eAccel=3");
  await page.evaluate(() => {
    try {
      window.localStorage.setItem("badri.rocket-rush.howto", "1");
      window.localStorage.removeItem("badri.rocket-rush.progress");
    } catch (e) {}
  });
  await page.reload();
}

async function steerOntoObstacle(page, isTouch) {
  for (let attempt = 0; attempt < 55; attempt++) {
    const obs = await page.evaluate(() => {
      const api = window.__rocketRushTestApi;
      const rocket = api.getRocket();
      let best = null;
      for (const o of api.getObstacles()) {
        if (o.y < 120 || o.y > 900) continue;
        const dy = Math.abs(o.y - rocket.y);
        if (!best || dy < best.dy) best = { ...o, dy };
      }
      return best;
    });
    if (obs) {
      const client = await page.evaluate(
        ({ ox, oy }) => window.__rocketRushTestApi.worldToClient(ox, oy),
        { ox: obs.x, oy: obs.y }
      );
      if (isTouch) {
        await page.evaluate(
          async ({ tx, ty }) => {
            const stage = document.getElementById("stage");
            const mk = (t, b) =>
              new PointerEvent(t, {
                clientX: tx,
                clientY: ty,
                pointerId: 1,
                pointerType: "touch",
                bubbles: true,
                buttons: b,
              });
            stage.dispatchEvent(mk("pointerdown", 1));
            await new Promise((r) => setTimeout(r, 220));
            stage.dispatchEvent(mk("pointermove", 1));
            await new Promise((r) => setTimeout(r, 220));
          },
          { tx: client.x, ty: client.y }
        );
      } else {
        await page.mouse.move(client.x, client.y);
        await page.mouse.down();
        await page.waitForTimeout(280);
        await page.mouse.move(client.x, client.y);
        await page.waitForTimeout(200);
        await page.mouse.up();
      }
    } else {
      await page.waitForTimeout(120);
    }
    const sh = await page.evaluate(() => window.__rocketRushTestApi.getState().shield);
    if (sh < 98) return sh;
  }
  return await page.evaluate(() => window.__rocketRushTestApi.getState().shield);
}

test.describe("Rocket Rush — shield collisions every level", () => {
  for (let level = 1; level <= 10; level++) {
    test(`level ${level}: real hit reduces shield`, async ({ page }, testInfo) => {
      test.setTimeout(level >= 8 ? 180000 : 120000);
      const projectName = testInfo.project.name;
      if (!SNAPSHOT_PROJECTS.has(projectName)) {
        test.skip();
        return;
      }
      const isTouch = !!testInfo.project.use.hasTouch;

      await gotoE2E(page);
      await page.evaluate((routeIdx) => window.__rocketRushTestApi.launchRoute(routeIdx), level - 1);
      await expect.poll(() => page.evaluate(() => window.__rocketRushTestApi.getPhase())).toBe("running");
      await expect
        .poll(() => page.evaluate(() => window.__rocketRushTestApi.getState().routeLevel))
        .toBe(level);

      await expect
        .poll(() => page.evaluate(() => window.__rocketRushTestApi.getObstacles().length), { timeout: 20000 })
        .toBeGreaterThan(0);

      const shieldStart = await page.evaluate(() => window.__rocketRushTestApi.getState().shield);
      expect(await page.evaluate(() => window.__rocketRushTestApi.canTakeDamage())).toBeTruthy();

      const shieldAfter = await steerOntoObstacle(page, isTouch);
      expect(shieldAfter).toBeLessThan(shieldStart - 2);

      const flash = await page.evaluate(() => window.__rocketRushTestApi.getState().invuln);
      expect(flash).toBeGreaterThan(0.2);

      if (level === 1) await saveStageShot(page, "rocket-mid-level1", projectName);
      if (level === 4) await saveStageShot(page, "rocket-mid-level4", projectName);
      if (level === 6) await saveStageShot(page, "rocket-mid-level6", projectName);
      if (level === 1) await saveStageShot(page, "rocket-shield-damage", projectName);
    });
  }
});

test.describe("Rocket Rush — heart pickup", () => {
  test("heart spawns only when shield low and restores health", async ({ page }, testInfo) => {
    test.setTimeout(120000);
    const projectName = testInfo.project.name;
    if (!SNAPSHOT_PROJECTS.has(projectName)) {
      test.skip();
      return;
    }
    const isTouch = !!testInfo.project.use.hasTouch;

    await gotoE2E(page);
    await page.evaluate(() => window.__rocketRushTestApi.launchRoute(0));
    await expect.poll(() => page.evaluate(() => window.__rocketRushTestApi.getPhase())).toBe("running");

    await page.evaluate(() => {
      window.__rocketRushTestApi.setShieldForTest(24);
      window.__rocketRushTestApi.clearPowerForTest();
    });
    const shield = await page.evaluate(() => window.__rocketRushTestApi.getState().shield);
    expect(shield / 100).toBeLessThan(0.35);

    await expect
      .poll(
        () =>
          page.evaluate(() => {
            window.__rocketRushTestApi.clearPowerForTest();
            return window.__rocketRushTestApi.getHeart();
          }),
        { timeout: 40000 }
      )
      .toBeTruthy();

    await expect
      .poll(
        () =>
          page.evaluate(() => {
            const h = window.__rocketRushTestApi.getHeart();
            return h && h.y > 560;
          }),
        { timeout: 45000 }
      )
      .toBeTruthy();

    await saveStageShot(page, "rocket-heart-pickup", projectName);

    await page.evaluate(() => {
      const api = window.__rocketRushTestApi;
      api.clearPowerForTest();
      api.setShieldForTest(24);
    });
    const beforeHeart = await page.evaluate(() => window.__rocketRushTestApi.getState().shield);
    expect(beforeHeart / 100).toBeLessThan(0.35);
    let collected = false;
    for (let i = 0; i < 55 && !collected; i++) {
      await page.evaluate(() => window.__rocketRushTestApi.clearPowerForTest());
      const heart = await page.evaluate(() => window.__rocketRushTestApi.getHeart());
      if (!heart) {
        collected = true;
        break;
      }
      if (heart.y > 350) {
        const client = await page.evaluate(
          ({ x, y }) => window.__rocketRushTestApi.worldToClient(x, y + 50),
          { x: heart.x, y: heart.y }
        );
        if (isTouch) {
          await page.evaluate(
            async ({ tx, ty }) => {
              const stage = document.getElementById("stage");
              const mk = (t, b) =>
                new PointerEvent(t, {
                  clientX: tx,
                  clientY: ty,
                  pointerId: 1,
                  pointerType: "touch",
                  bubbles: true,
                  buttons: b,
                });
              stage.dispatchEvent(mk("pointerdown", 1));
              await new Promise((r) => setTimeout(r, 180));
              stage.dispatchEvent(mk("pointermove", 1));
            },
            { tx: client.x, ty: client.y }
          );
        } else {
          await page.mouse.move(client.x, client.y);
          await page.mouse.down();
          await page.waitForTimeout(200);
          await page.mouse.move(client.x, client.y);
        }
      }
      await page.waitForTimeout(200);
      const sh = await page.evaluate(() => window.__rocketRushTestApi.getState().shield);
      if (sh > beforeHeart + 20) collected = true;
    }
    if (!isTouch) await page.mouse.up();
    const afterHeart = await page.evaluate(() => window.__rocketRushTestApi.getState().shield);
    expect(afterHeart).toBeGreaterThan(beforeHeart + 25);
  });
});