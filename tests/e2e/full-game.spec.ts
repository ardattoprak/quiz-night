import { expect, test, type Browser, type Page } from "@playwright/test";
import HOST from "../../demo/host.json";

// A whole game in real browsers: one host, three players, two questions, then the
// podium. Runs against `npm run demo`, so it needs no Supabase project.

async function newPage(browser: Browser, locale = "en-GB"): Promise<Page> {
  const ctx = await browser.newContext({ locale });
  return ctx.newPage();
}

async function joinAs(browser: Browser, pin: string, nickname: string) {
  const page = await newPage(browser);
  // Everyone is given the same avatar at first; joining has to sort that out by itself.
  await page.addInitScript(() => {
    // Always small, so the first free avatar, but never the same: React names things with it.
    let n = 0;
    Math.random = () => (++n % 50_000) / 1e6;
  });
  await page.goto(`/play/${pin}`);
  await page.getByLabel("Your name").fill(nickname);
  await page.getByRole("button", { name: "Join" }).click();
  await expect(page.getByText("You are in!")).toBeVisible();
  return page;
}

const option = (page: Page, label: string) => page.getByRole("button", { name: new RegExp(`^${label}: `) });
const score = async (page: Page) => Number((await page.locator("header span.tabular-nums").textContent())!.replace(/\D/g, ""));

test("a full game, from adding a quiz to the podium", async ({ browser }) => {
  // The host signs in and imports a quiz: the sample, cut to two questions.
  const host = await newPage(browser);
  await host.goto("/admin/login");
  await host.getByLabel("E-mail").fill(HOST.email);
  await host.getByLabel("Password").fill(HOST.password);
  await host.getByRole("button", { name: "Sign in" }).click();
  await host.route("**/samples/quiz.en.json", async (route) => {
    const quiz = await (await route.fetch()).json();
    await route.fulfill({ json: { ...quiz, questions: quiz.questions.slice(0, 2) } });
  });
  await host.getByRole("button", { name: /Add the sample quiz/ }).first().click();
  await host.waitForURL(/\/admin\/quiz\//);
  await host.goto("/admin");
  // Next.js keeps visited pages in the DOM, hidden: always pick visible ones.
  await host.locator("li", { hasText: "Sample quiz" }).filter({ visible: true }).first().getByRole("button", { name: /Open a game/ }).click();
  await host.waitForURL(/\/admin\/game\//);
  const pin = (await host.locator("p.text-7xl").filter({ visible: true }).textContent())!.trim();
  expect(pin).toMatch(/^\d{6}$/);

  const [fast, slow, wrong] = await Promise.all(["Mia", "Noah", "Leo"].map((name) => joinAs(browser, pin, name)));
  await expect(host.getByText("Players · 3")).toBeVisible();

  // Question 1 (Saturn, B): everyone answers, so it closes early.
  await host.getByRole("button", { name: "Start the game ▶" }).click();
  await expect(option(fast, "B")).toBeEnabled({ timeout: 15_000 });
  await option(fast, "B").click();
  await expect(fast.getByText(/^Got it!/)).toBeVisible();
  await slow.waitForTimeout(3000);
  await option(slow, "B").click();
  await option(wrong, "A").click();
  await expect(host.getByText("Answered 3 / 3")).toBeVisible();

  await host.getByRole("button", { name: "Show the correct answer" }).first().click();
  await expect(fast.getByText("Correct!")).toBeVisible();
  await expect(slow.getByText("Correct!")).toBeVisible();
  await expect(wrong.getByText("Wrong", { exact: true })).toBeVisible();
  expect(await score(fast)).toBeGreaterThan(await score(slow));
  expect(await score(slow)).toBeGreaterThanOrEqual(500);
  expect(await score(wrong)).toBe(0);

  await host.getByRole("button", { name: "Show the scores" }).click();
  await expect(fast.getByLabel("Scores").first()).toBeVisible();

  // A refreshed player comes back as the same player.
  await slow.reload();
  await slow.getByRole("button", { name: "Back to the game" }).click();
  await expect(slow.getByLabel("Scores").first()).toBeVisible();

  // Question 2 has a picture. Only one answer, the host ends the time.
  await host.getByRole("button", { name: "Next question →" }).click();
  await expect(fast.getByAltText("Picture for the question")).toBeVisible({ timeout: 15_000 });
  await expect(option(fast, "B")).toBeEnabled({ timeout: 15_000 });
  await option(fast, "B").click();
  await host.getByRole("button", { name: "End the time ⏹" }).click();
  await host.getByRole("button", { name: "Show the correct answer" }).first().click();
  await expect(slow.getByText("No answer")).toBeVisible();

  await host.getByRole("button", { name: "Go to the podium 🏆" }).click();
  await expect(fast.getByText("You finished at number 1!")).toBeVisible();
  await host.getByRole("button", { name: "End the game" }).click();
  await expect(wrong.getByText("Thanks for playing 💜")).toBeVisible();
});
