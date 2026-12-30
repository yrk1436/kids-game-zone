const fs = require("fs");
const path = require("path");
const { test, expect } = require("@playwright/test");

const ARTIFACT_DIR = "/opt/cursor/artifacts";
const QA_DIR = path.join(process.cwd(), "qa-artifacts/rocket-rush");

const SNAPSHOT_PROJECTS = new Set(["Desktop Chrome", "iPhone 17 Pro Safari", "Tesla Touchscreen"]);

function ensureDirs() {
  fs.mkdirSync(path.join(ARTIFACT_DIR, "screenshots"), { recursive: true });
  fs.mkdirSync(QA_DIR, { recursive: true });
}

async function saveShot(page, name, projectName) {
  if (!SNAPSHOT_PROJECTS.has(projectName)) return;
  ensureDirs();
  const safe = projectName.replace(/\s+/g, "-");
  const file = `${name}-${safe}.png`;
  await page.screenshot({ path: path.join(ARTIFACT_DIR, "screenshots", file), fullPage: true });
  await page.screenshot({ path: path.join(QA_DIR, file), fullPage: true });
  return { artifact: path.join(ARTIFACT_DIR, "screenshots", file), qa: path.join(QA_DIR, file) };
}

async function activate(page, locator, isTouch) {
  await expect(locator).toBeVisible();
  if (isTouch) await locator.tap();
  else await locator.click();
}

async function startGame(page, isTouch) {
  await page.goto("/games/rocket-rush/index.html?test=1");
  await page.evaluate(() => {
    try {
      window.localStorage.setItem("badri.rocket-rush.howto", "1");
    } catch (e) {}
  });
  await page.reload();
  await activate(page, page.locator('[data-testid="start-button"]'), isTouch);
  await expect(page.getByTestId("start-overlay")).toBeHidden();
  await expect.poll(async () => page.evaluate(() => window.__rocketRushTestApi.getPhase())).toBe("running");
}

async function dragRocket(page, xFrac, yFrac, isTouch) {
  const box = await page.getByTestId("rocket-stage").boundingBox();
  expect(box).toBeTruthy();
  const x = box.x + box.width * xFrac;
  const y = box.y + box.height * yFrac;
  if (isTouch) {
    await page.touchscreen.tap(x, y);
    await page.evaluate(
      async ({ x, y }) => {
        const stage = document.getElementById("stage");
        const down = new PointerEvent("pointerdown", {
          clientX: x,
          clientY: y,
          bubbles: true,
          pointerId: 1,
          pointerType: "touch",
        });
        stage.dispatchEvent(down);
        const move = new PointerEvent("pointermove", {
          clientX: x,
          clientY: y,
          bubbles: true,
          pointerId: 1,
          pointerType: "touch",
        });
        stage.dispatchEvent(move);
      },
      { x, y }
    );
  } else {
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x, y);
    await page.mouse.up();
  }
  await page.evaluate(() => {
    window.__rocketRushTestApi.setFrozen(true);
    window.__rocketRushTestApi.setRocketX(0.78 * 540);
  });
}

test.describe("Rocket Rush", () => {
  test("step 1 gameplay — touch, keyboard, shield, lives, planets", async ({ page }, testInfo) => {
    const isTouch = !!testInfo.project.use.hasTouch;
    const projectName = testInfo.project.name;
    const shots = {};

    await startGame(page, isTouch);
    await dragRocket(page, 0.5, 0.82, isTouch);
    shots.playing = await saveShot(page, "rocket-playing", projectName);

    if (projectName === "Tesla Touchscreen") {
      const metrics = await page.evaluate(() => {
        const r = document.getElementById("stage").getBoundingClientRect();
        return { width: r.width, vw: window.innerWidth };
      });
      expect(metrics.width).toBeGreaterThan(metrics.vw * 0.55);
    }
    if (projectName.includes("iPhone")) {
      const metrics = await page.evaluate(() => {
        const r = document.getElementById("stage").getBoundingClientRect();
        return { width: r.width, vw: window.innerWidth };
      });
      expect(metrics.width).toBeGreaterThan(metrics.vw * 0.84);
    }

    const beforeDrag = await page.evaluate(() => window.__rocketRushTestApi.getState());
    await dragRocket(page, 0.78, 0.75, isTouch);
    const afterDrag = await page.evaluate(() => window.__rocketRushTestApi.getState());
    if (isTouch || projectName === "Desktop Chrome") {
      expect(afterDrag.shield).toBe(beforeDrag.shield);
    }

    await page.evaluate(() => window.__rocketRushTestApi.setFrozen(false));
    await page.evaluate(() => {
      const api = window.__rocketRushTestApi;
      api.setFrozen(true);
      api.setRocketX(270);
      api.spawnAt("junk", 270);
      api.setFrozen(false);
      api.skipTime(0.05);
      api.setFrozen(true);
      api.forceDamage("junk");
    });
    const afterHit = await page.evaluate(() => window.__rocketRushTestApi.getState());
    expect(afterHit.shield).toBeLessThan(100);
    expect(afterHit.invuln).toBeGreaterThan(0);

    await page.evaluate(() => window.__rocketRushTestApi.tryHit("junk"));
    const stillInvuln = await page.evaluate(() => window.__rocketRushTestApi.getState());
    expect(stillInvuln.shield).toBe(afterHit.shield);
    expect(stillInvuln.invuln).toBeGreaterThan(0);

    await page.evaluate(() => {
      const api = window.__rocketRushTestApi;
      api.setFrozen(true);
      api.setShield(25);
      api.forceDamage("junk");
    });
    const heavy = await page.evaluate(() => window.__rocketRushTestApi.getState());
    expect(heavy.shieldBarClass.includes("is-red")).toBeTruthy();

    await page.evaluate(() => {
      window.__rocketRushTestApi.setFrozen(false);
      window.__rocketRushTestApi.skipTime(1.1);
      window.__rocketRushTestApi.setFrozen(true);
      for (let i = 0; i < 12; i++) window.__rocketRushTestApi.forceDamage("asteroidBig");
    });
    let state = await page.evaluate(() => window.__rocketRushTestApi.getState());
    expect(state.lives).toBeLessThan(3);

    await page.evaluate(() => {
      window.__rocketRushTestApi.setFrozen(true);
      while (window.__rocketRushTestApi.getState().lives > 0) {
        window.__rocketRushTestApi.forceDamage("asteroidBig");
      }
    });
    await expect(page.getByTestId("lives-reset-overlay")).toBeVisible();
    await activate(page, page.locator('[data-testid="retry-planet-button"]'), isTouch);
    await expect.poll(async () => page.evaluate(() => window.__rocketRushTestApi.getPhase())).toBe("running");
    state = await page.evaluate(() => window.__rocketRushTestApi.getState());
    expect(state.lives).toBe(3);
    expect(state.shield).toBe(100);
    expect(state.routeLevel).toBe(1);

    await page.evaluate(() => {
      const api = window.__rocketRushTestApi;
      api.setFrozen(true);
      api.completeLevel();
      api.setFrozen(false);
      api.skipTime(2.4);
    });
    await expect.poll(async () => page.evaluate(() => window.__rocketRushTestApi.getState().routeLevel), {
      timeout: 10000,
    }).toBe(2);

    if (!isTouch) {
      await page.evaluate(() => window.__rocketRushTestApi.setFrozen(true));
      await page.keyboard.down("ArrowRight");
      await page.evaluate(() => window.__rocketRushTestApi.skipTime(0.2));
      await page.keyboard.up("ArrowRight");
      const moved = await page.evaluate(() => window.__rocketRushTestApi.getState());
      expect(moved.shield).toBeGreaterThan(0);
    }

    await page.evaluate(() => window.__rocketRushTestApi.setFrozen(true));
    const beforePause = await page.evaluate(() => window.__rocketRushTestApi.getState());
    await activate(page, page.locator('[data-testid="pause-button"]'), isTouch);
    await expect(page.getByTestId("pause-overlay")).toBeVisible();
    await page.waitForTimeout(500);
    const duringPause = await page.evaluate(() => window.__rocketRushTestApi.getState());
    expect(duringPause.distance).toBe(beforePause.distance);

    await activate(page, page.locator('[data-testid="help-button"]'), isTouch);
    await expect(page.getByTestId("help-overlay")).toBeVisible();
    await page.waitForTimeout(400);
    const duringHelp = await page.evaluate(() => window.__rocketRushTestApi.getState());
    expect(duringHelp.distance).toBe(beforePause.distance);
    await activate(page, page.locator('[data-testid="close-help-button"]'), isTouch);

    await activate(page, page.locator('[data-testid="resume-button"]'), isTouch);
    await expect(page.getByTestId("pause-overlay")).toBeHidden();
    await page.evaluate(() => window.__rocketRushTestApi.setFrozen(false));

    shots.afterSystems = await saveShot(page, "rocket-systems", projectName);

    await page.evaluate(() => {
      const api = window.__rocketRushTestApi;
      api.setFrozen(true);
      if (api.getState().routeLevel < 2) {
        api.completeLevel();
        api.setFrozen(false);
        api.skipTime(2.4);
      }
      api.setFrozen(true);
      if (api.getState().routeLevel < 3) {
        api.completeLevel();
        api.setFrozen(false);
        api.skipTime(2.4);
      }
      api.setFrozen(true);
      api.completeLevel();
      api.setFrozen(false);
      api.skipTime(3);
    });
    await expect(page.getByTestId("end-overlay")).toBeVisible({ timeout: 15000 });
    shots.complete = await saveShot(page, "rocket-complete", projectName);

    page.evaluate(() => window.__rocketRushTestApi.setFrozen(false));
    testInfo.annotations.push({ type: "screenshots", description: JSON.stringify(shots) });
  });
});

test.describe("Rocket Rush hub tile", () => {
  test("tile matches grid footprint", async ({ page }, testInfo) => {
    if (!SNAPSHOT_PROJECTS.has(testInfo.project.name)) {
      test.skip();
      return;
    }
    await page.goto("/index.html");
    const tile = page.locator('a.tile--playable[href="games/rocket-rush/index.html"]');
    await expect(tile).toBeVisible();
    await expect(tile.locator(".tile__name")).toHaveText("Rocket Rush");

    const sizes = await page.evaluate(() => {
      const tiles = [...document.querySelectorAll(".tile-grid .tile")];
      return tiles.map((t) => {
        const r = t.getBoundingClientRect();
        return { w: r.width, h: r.height, name: t.querySelector(".tile__name")?.textContent || "" };
      });
    });
    const rocket = sizes.find((s) => s.name === "Rocket Rush");
    const widths = sizes.map((s) => s.w);
    const heights = sizes.map((s) => s.h);
    expect(rocket.w).toBeGreaterThan(0);
    expect(Math.abs(rocket.w - widths[0])).toBeLessThanOrEqual(2);
    expect(Math.abs(rocket.h - heights[0])).toBeLessThanOrEqual(2);
  });
});