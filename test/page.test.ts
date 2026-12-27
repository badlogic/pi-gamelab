// The lab's app in a browser, at a phone's and a desktop's width: the child (a Participant of the lab) gets the robot
// alone, the whole page and no chrome, the games as buttons; the parent (Editor, the lab's maker) gets the chrome and
// the parent view (the session's chat beside the Games and Robot tabs, on a phone three tabs, each a step), what the
// child's screen shows, each game's card and sheet, and "View as child" hides the chrome; at home the labs in Pi.
// Skipped without `PI_ROAM_BROWSER_TESTS=1` and `CHROMIUM_BIN`; screenshots in `SHOTS`.
import assert from "node:assert/strict";
import { join } from "node:path";
import { describe, it } from "node:test";
import { BACKGROUND_CONTEXT as context, type Ctx, type Reference, type WorkspaceId } from "@earendil-works/pi-roam/v1";
import { makeWorkspace, Things } from "@earendil-works/pi-roam/v1/server";
import {
	BROWSER_SKIP,
	DESKTOP,
	openPage,
	type PagePerson,
	PHONE,
	owner,
	person,
	SHOTS,
	type TestServer,
	type Viewport,
} from "@earendil-works/pi-roam/v1/testing";
import { Lab, RobotKind } from "../contract.ts";
import { LabStore } from "../store.ts";
import { LAB, VOICE } from "./plugin-copy.ts";


/** Where the lab is, made on the page's server before it signs in. */
let at: { pi: WorkspaceId; lab: WorkspaceId } | undefined;

/** A lab made by Mario (Editor in Pi), its session waited for; signs the page in as Mario or as Leo (the lab's child). */
function signedIn(who: "parent" | "child" | "admin") {
	return async (server: TestServer): Promise<PagePerson> => {
		const pi = await server.host.root(async (ctx) => (await ctx.get(Things, {})).pi({}, ctx), context);
		const mario = await person(server, { name: "Mario", in: [pi], role: "editor" }, context);
		const lab = await server.host.root(
			async (ctx) =>
				(
					await makeWorkspace(
						await ctx.get(Things, {}),
						Lab,
						{ workspace: pi, name: "Leo's lab", input: { child: "Leo", language: "de" }, by: { kind: "person", person: mario.person } },
						ctx,
					)
				).workspace,
			context,
		);
		const deadline = Date.now() + 10_000;
		for (;;) {
			const robot = await server.host.root(
				async (ctx) => (await (await ctx.get(LabStore, {})).robots.inWorkspace.page({ workspace: lab }, 1, ctx)).items[0],
				context,
			);
			if (robot !== undefined && robot.session !== "") break;
			if (Date.now() > deadline) throw new Error("the lab's session never came");
			await new Promise((resolve) => setTimeout(resolve, 50));
		}
		at = { pi, lab };
		if (who === "admin") return owner(server, context);
		return who === "parent" ? mario : await person(server, { name: "Leo", in: [lab], role: "participant" }, context);
	};
}

const CHROME = `document.querySelector("[data-top-bar], [data-corner-button]") !== null`;

describe("the lab's app", { skip: BROWSER_SKIP }, () => {
	for (const [width, viewport] of [
		["phone", PHONE],
		["desktop", DESKTOP],
	] as [string, Viewport][]) {
		it(`shows the child the robot alone, no chrome (${width})`, async () => {
			const page = await openPage({ plugins: [LAB, VOICE], as: signedIn("child"), viewport }, context);
			try {
				await page.open(`/w/${at!.pi}/${at!.lab}`);
				await page.browser.wait(`document.querySelector("[data-kid] [data-face]") !== null`);
				assert.equal(await page.browser.evaluate(CHROME), false);
				assert.equal(await page.browser.evaluate(`document.querySelector("[data-parent], [data-lab-settings]") === null`), true);
				await page.browser.screenshot(join(SHOTS, `gamelab-child-${width}.png`));
			} finally {
				await page.close(context);
			}
		});

		it(`shows the parent the chrome, the transcript and the games; View as child hides the chrome (${width})`, async () => {
			const page = await openPage({ plugins: [LAB, VOICE], as: signedIn("parent"), viewport }, context);
			try {
				await page.open(`/w/${at!.pi}/${at!.lab}`);
				await page.browser.wait(`document.querySelector("[data-parent]") !== null && (${CHROME})`);
				await page.browser.wait(`document.querySelector("[data-composer-field]") !== null || document.querySelector("[data-games-tab]") !== null`);
				await page.browser.screenshot(join(SHOTS, `gamelab-parent-${width}.png`));
				await page.browser.click("[data-view-as-child]");
				await page.browser.wait(`document.querySelector("[data-kid] [data-parent-back]") !== null && !(${CHROME})`);
				await page.browser.click("[data-parent-back]");
				await page.browser.wait(`document.querySelector("[data-parent]") !== null && (${CHROME})`);
			} finally {
				await page.close(context);
			}
		});
	}

	it("loads an open game again when the robot changes it, on the child's screen (phone)", async () => {
		const page = await openPage({ plugins: [LAB, VOICE], as: signedIn("parent"), viewport: PHONE }, context);
		try {
			const mario = page.as;
			const robot = await page.server.host.root(
				async (ctx) => (await (await ctx.get(LabStore, {})).robots.inWorkspace.page({ workspace: at!.lab }, 1, ctx)).items[0]!.robot,
				context,
			);
			const asMario = async <T,>(fn: (ref: Reference<typeof RobotKind.contract>, ctx: Ctx) => Promise<T>) =>
				(await page.server.client(mario, context)).root(
					async (ctx) => fn(await ctx.get(RobotKind.contract, { workspace: at!.lab, thing: robot }), ctx),
					context,
				);
			const html = "<!doctype html><html><head></head><body><p>speed 1</p></body></html>";
			const game = await asMario(async (ref, ctx) => {
				const { game: made } = await ref.saveGame!({ title: "Ball", emoji: "⚽", html }, ctx);
				await ref.show!({ game: made }, ctx);
				return made;
			});
			await page.open(`/w/${at!.pi}/${at!.lab}`);
			await page.browser.wait(`document.querySelector("[data-view-as-child]") !== null`);
			await page.browser.click("[data-view-as-child]");
			await page.browser.wait(`document.querySelector("[data-player] iframe[data-game]") !== null`);
			const before = await page.browser.evaluate<string>(`document.querySelector("[data-player] iframe").src`);
			// The robot's edit while the game is open: the frame loads the new page at a fresh address.
			await asMario((ref, ctx) => ref.editGame!({ game, oldText: "speed 1", newText: "speed 2" }, ctx));
			await page.browser.wait(
				`(() => { const f = document.querySelector("[data-player] iframe"); return f !== null && f.src !== ${JSON.stringify(before)}; })()`,
			);
			assert.equal(await page.browser.evaluate(`document.querySelector("[data-player]") !== null`), true, "still full screen");
		} finally {
			await page.close(context);
		}
	});

	// The lab's back stack (D1002): each visible step one history entry, Back undoing exactly the last one.
	for (const [width, viewport] of [
		["phone", PHONE],
		["desktop", DESKTOP],
	] as [string, Viewport][]) {
		it(`steps through Settings, View as child, the tabs and a game, Back undoing each (${width})`, async () => {
			const page = await openPage({ plugins: [LAB, VOICE], as: signedIn("parent"), viewport }, context);
			try {
				const { browser } = page;
				const lab = `/w/${at!.pi}/${at!.lab}`;
				const index = () => browser.evaluate<number>("navigation.currentEntry.index");
				const back = async (expected: number) => {
					await browser.evaluate("history.back()");
					await browser.wait(`navigation.currentEntry.index === ${expected}`);
				};
				const parentView = `document.querySelector("[data-parent]") !== null && !location.pathname.includes("/-/")`;
				const robot = await page.server.host.root(
					async (ctx) => (await (await ctx.get(LabStore, {})).robots.inWorkspace.page({ workspace: at!.lab }, 1, ctx)).items[0]!.robot,
					context,
				);
				const game = await (await page.server.client(page.as, context)).root(
					async (ctx) =>
						(
							await (await ctx.get(RobotKind.contract, { workspace: at!.lab, thing: robot })).saveGame!(
								{ title: "Ball", emoji: "⚽", html: "<!doctype html><p>ball</p>" },
								ctx,
							)
						).game,
					context,
				);
				await page.open(lab);
				await browser.wait(parentView);
				const start = await index();
				// ⚙: the lab's Settings face in the lab's app; Back: the lab.
				await browser.click("[data-lab-settings]");
				await browser.wait(`location.pathname.endsWith("/-/~settings") && location.search === "?app=demo.gamelab.app"`);
				await browser.wait(`document.querySelector("[data-focused]") !== null`);
				assert.equal(await index(), start + 1);
				// The face names the lab in its own head (the window's title bar names no screen), under the way back.
				await browser.wait(`document.querySelector("[data-focused] [data-things-head] [data-things-name]")?.textContent === "Leo's lab"`);
				assert.equal(await browser.evaluate<boolean>(`document.querySelector("[data-title-bar] [data-account]") !== null`), true);
				await browser.screenshot(join(SHOTS, `gamelab-settings-${width}.png`));
				await back(start);
				await browser.wait(parentView);
				// ⚙ again, then its ←: up to the lab in place, the entry below, so no Back returns to Settings.
				await browser.click("[data-lab-settings]");
				await browser.wait(`location.pathname.endsWith("/-/~settings") && document.querySelector("[data-focused-back]") !== null`);
				await browser.click("[data-focused-back]");
				await browser.wait(`navigation.currentEntry.index === ${start}`);
				await browser.wait(parentView);
				// View as child: a step; Back: the parent view.
				await browser.click("[data-view-as-child]");
				await browser.wait(`location.pathname.endsWith("/-/~child") && document.querySelector("[data-kid]") !== null`);
				assert.equal(await index(), start + 1);
				await back(start);
				await browser.wait(parentView);
				// On a phone a tab is a step: Games, then Back to Chat; the game's steps start from Games.
				let base = start;
				if (viewport === PHONE) {
					await browser.click("[data-games-tab]");
					await browser.wait(`location.pathname.endsWith("/-/~games")`);
					assert.equal(await index(), start + 1);
					await back(start);
					await browser.wait(parentView);
					await browser.click("[data-games-tab]");
					await browser.wait(`location.pathname.endsWith("/-/~games")`);
					base = start + 1;
				}
				// A game played from its card: a step; Back closes it.
				await browser.click(`[data-game-row="${game}"]`);
				await browser.wait(`location.pathname.endsWith("/-/~game/${game}") && document.querySelector("[data-parent-player]") !== null`);
				assert.equal(await index(), base + 1);
				await back(base);
				await browser.wait(`document.querySelector("[data-parent-player]") === null`);
				// Its sheet is a step; Play here takes the sheet's entry, and the player's ← goes back.
				await browser.click(`[data-game-more="${game}"]`);
				await browser.wait(`document.querySelector("[data-game-sheet]") !== null`);
				assert.equal(await index(), base + 1);
				await browser.click(`[data-game-play="${game}"]`);
				await browser.wait(`document.querySelector("[data-parent-player]") !== null && document.querySelector("[data-game-sheet]") === null`);
				assert.equal(await index(), base + 1);
				await browser.click("[data-close-player]");
				await browser.wait(`navigation.currentEntry.index === ${base} && document.querySelector("[data-parent-player]") === null`);
				// Delete asks first; confirmed, the game and its sheet are gone, the history where it was.
				await browser.click(`[data-game-more="${game}"]`);
				await browser.click(`[data-game-delete="${game}"]`);
				await browser.click("[data-things-confirm-go]");
				await browser.wait(
					`document.querySelector('[data-game-card="${game}"]') === null && document.querySelector("[data-game-sheet], [data-game-confirm]") === null`,
				);
				await browser.wait(`navigation.currentEntry.index === ${base}`);
				// A cold /settings of the lab is the generic Settings face, never re-picked into the app.
				await page.open(`${lab}/settings`);
				const cold = await index();
				await browser.wait(`document.querySelector("[data-things-settings]") !== null`);
				assert.equal(await browser.evaluate<string>("location.pathname + location.search"), `${lab}/settings`);
				assert.equal(await index(), cold);
				// A link's arrival naming the app it was made in reaches the app's Settings piece, replaced in place.
				await page.open(`/at/w/${at!.lab}/settings?from=demo.gamelab.app`);
				const arrival = await index();
				await browser.wait(`location.pathname === "${lab}/-/~settings" && location.search === "?app=demo.gamelab.app"`);
				assert.equal(await index(), arrival);
			} finally {
				await page.close(context);
			}
		});
	}

	it("says what the child's screen shows, and Show the robot and the sheet's Hidden change it (desktop)", async () => {
		const page = await openPage({ plugins: [LAB, VOICE], as: signedIn("parent"), viewport: DESKTOP }, context);
		try {
			const { browser } = page;
			const robot = await page.server.host.root(
				async (ctx) => (await (await ctx.get(LabStore, {})).robots.inWorkspace.page({ workspace: at!.lab }, 1, ctx)).items[0]!.robot,
				context,
			);
			const game = await (await page.server.client(page.as, context)).root(async (ctx) => {
				const ref = await ctx.get(RobotKind.contract, { workspace: at!.lab, thing: robot });
				const { game: made } = await ref.saveGame!({ title: "Ball", emoji: "⚽", html: "<!doctype html><p>ball</p>" }, ctx);
				await ref.show!({ game: made }, ctx);
				return made;
			}, context);
			await page.open(`/w/${at!.pi}/${at!.lab}`);
			await browser.wait(`document.querySelector('[data-on-screen="${game}"]') !== null`);
			await browser.screenshot(join(SHOTS, "gamelab-parent-on-screen.png"));
			await browser.click("[data-show-robot]");
			await browser.wait(`document.querySelector('[data-on-screen=""]') !== null`);
			await browser.click(`[data-game-more="${game}"]`);
			await browser.click(`[data-game-hide="${game}"]`);
			await browser.wait(`document.querySelector('[data-game-card="${game}"][data-hidden]') !== null`);
		} finally {
			await page.close(context);
		}
	});

	it("tells the child and a parent who is no admin that voice isn't set up, and gives the way to it to an admin (phone)", async () => {
		const child = await openPage({ plugins: [LAB, VOICE], as: signedIn("child"), viewport: PHONE }, context);
		try {
			await child.open(`/w/${at!.pi}/${at!.lab}`);
			// Voice was never set up on this Pi: the robot says so in the lab's language, once it was tapped awake.
			await child.browser.wait(`document.querySelector("[data-kid] [data-face]") !== null`);
			await child.browser.screenshot(join(SHOTS, "gamelab-child-no-voice.png"));
		} finally {
			await child.close(context);
		}
		const parent = await openPage({ plugins: [LAB, VOICE], as: signedIn("parent"), viewport: PHONE }, context);
		try {
			await parent.open(`/w/${at!.pi}/${at!.lab}/-/~robot`);
			await parent.browser.wait(`document.querySelector('[data-lab-speech]') !== null`);
			await parent.browser.screenshot(join(SHOTS, "gamelab-robot-no-voice.png"));
			assert.match(
				await parent.browser.evaluate<string>(`document.querySelector("[data-robot-panel]").innerText`),
				/An admin of this Pi can set voice up/,
			);
			assert.equal(await parent.browser.evaluate(`document.querySelector("[data-lab-speech-set-up]") === null`), true);
		} finally {
			await parent.close(context);
		}
		const admin = await openPage({ plugins: [LAB, VOICE], as: signedIn("admin"), viewport: PHONE }, context);
		try {
			await admin.open(`/w/${at!.pi}/${at!.lab}/-/~robot`);
			await admin.browser.wait(`document.querySelector("[data-lab-speech-set-up] a, a[data-lab-speech-set-up]") !== null`);
			await admin.browser.click("[data-lab-speech-set-up] a, a[data-lab-speech-set-up]");
			await admin.browser.wait(`document.querySelector("[data-speech-settings]") !== null`);
		} finally {
			await admin.close(context);
		}
	});

	it("lists the labs in Pi at home, each a link to its lab, with New game lab (phone)", async () => {
		const page = await openPage({ plugins: [LAB, VOICE], as: signedIn("parent"), viewport: PHONE }, context);
		try {
			const { browser } = page;
			await page.open("/?app=demo.gamelab.app");
			await browser.wait(`document.querySelector('[data-lab-card="${at!.lab}"]') !== null && document.querySelector("[data-new-lab]") !== null`);
			await browser.screenshot(join(SHOTS, "gamelab-labs-phone.png"));
			await browser.click(`[data-lab-card="${at!.lab}"]`);
			await browser.wait(`location.pathname === "/w/${at!.pi}/${at!.lab}" && document.querySelector("[data-parent]") !== null`);
		} finally {
			await page.close(context);
		}
	});
});
