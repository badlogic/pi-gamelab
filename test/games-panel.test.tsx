// The Games tab's controls (`games-panel.tsx`) on page stand-ins: Show the robot and More are acts of their own, as are
// a game sheet's Show, Undo and its hide switch: one pressed while another's call is out still goes, either way round,
// and each says its own refusal.
// Run with `node --conditions=source --import @earendil-works/pi-roam/v1/testing/page --test test/games-panel.test.tsx`.
import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it } from "node:test";
import { BACKGROUND_CONTEXT as context } from "@earendil-works/pi-roam/v1";
import { type PageStandIns, pageStandIns } from "@earendil-works/pi-roam/v1/testing/page";
import { waitFor } from "@testing-library/dom";
import type { GameId, GameRow } from "../contract.ts";
import { GameSheet, GamesPanel } from "../games-panel.tsx";
import type { Configure, RobotHeld } from "../robot-held.ts";

/** A game the robot made. */
const GAME = { game: "g1" as GameId, title: "Snake", emoji: "🐍", hidden: false, undo: true, updatedAt: 0 } as GameRow;

/** The robot as the tab reads it, one game shown and more to load. */
const HELD = {
	data: { settings: { child: "Alex", robot: "Robo" }, showing: GAME.game, games: { rows: [GAME], moreAfter: true } },
} as unknown as RobotHeld;

/**
 * The calls the tab's controls made, in order, and the robot's Configure: each call recorded, the first one of each
 * test held until `first` resolves, the others answered at once.
 */
function configured(first: Promise<void>): { readonly calls: string[]; readonly configure: Configure } {
	const calls: string[] = [];
	const answer = async (name: string) => {
		calls.push(name);
		if (calls.length === 1) await first;
		return null;
	};
	const configure = {
		show: ({ game }: { game: GameId | null }) => answer(game === null ? "show robot" : "show game"),
		more: () => answer("more"),
		undoGame: () => answer("undo"),
		hideGame: () => answer("hide"),
		renameGame: () => answer("rename"),
		removeGame: () => answer("remove"),
	} as unknown as Configure;
	return { calls, configure };
}

let page: PageStandIns;
beforeEach(async () => {
	page = await pageStandIns({ builtIns: ["things"] }, context);
	// jsdom has no animations; the sheet's parts ask for them.
	Element.prototype.getAnimations = () => [];
});
afterEach(() => page.close(context));

// Astra, ERNDL-1793 round 1: More pressed while Show the robot was out was busy and never went.
describe("the Games tab", () => {
	for (const [one, two] of [
		["[data-show-robot]", "[data-games-more]"],
		["[data-games-more]", "[data-show-robot]"],
	] as const) {
		it(`takes ${two} while ${one}'s call is out`, async () => {
			const first = Promise.withResolvers<void>();
			const { calls, configure } = configured(first.promise);
			page.render(<GamesPanel configure={configure} gameHref={() => "#"} held={HELD} onMore={() => {}} />);
			await waitFor(() => assert.ok(document.querySelector(one) !== null));
			await page.user.click(document.querySelector<HTMLElement>(one)!);
			try {
				await waitFor(() => assert.equal(calls.length, 1));
				await page.user.click(document.querySelector<HTMLElement>(two)!);
				await waitFor(() => assert.equal(calls.length, 2, "the second control went with the first still out"));
			} finally {
				first.resolve();
			}
			assert.deepEqual(page.errors, []);
		});
	}
});

describe("a game's sheet", () => {
	for (const [one, two] of [
		["[data-game-hide]", "[data-game-undo]"],
		["[data-game-undo]", "[data-game-hide]"],
	] as const) {
		it(`takes ${two} while ${one}'s call is out`, async () => {
			const first = Promise.withResolvers<void>();
			const { calls, configure } = configured(first.promise);
			page.render(
				<GameSheet child="Alex" configure={configure} game={GAME} onClose={() => {}} onPlay={() => {}} />,
			);
			await waitFor(() => assert.ok(document.querySelector(one) !== null));
			await page.user.click(document.querySelector<HTMLElement>(one)!);
			try {
				await waitFor(() => assert.equal(calls.length, 1));
				await page.user.click(document.querySelector<HTMLElement>(two)!);
				await waitFor(() => assert.equal(calls.length, 2, "the second control went with the first still out"));
			} finally {
				first.resolve();
			}
			assert.deepEqual(page.errors, []);
		});
	}
});

// Astra, ERNDL-1793 round 2: Show the robot's refusal stayed on screen over More's, since one line showed the first.
describe("the Games tab's refusals", () => {
	it("says each control's own refusal: Show the robot's and More's both", async () => {
		const configure = {
			show: async () => {
				throw new Error("Show failed");
			},
			more: async () => {
				throw new Error("More failed");
			},
		} as unknown as Configure;
		page.render(<GamesPanel configure={configure} gameHref={() => "#"} held={HELD} onMore={() => {}} />);
		await waitFor(() => assert.ok(document.querySelector("[data-show-robot]") !== null));
		await page.user.click(document.querySelector<HTMLElement>("[data-show-robot]")!);
		await page.screen.findByText("Show failed");
		await page.user.click(document.querySelector<HTMLElement>("[data-games-more]")!);
		await page.screen.findByText("More failed");
		assert.ok(document.body.textContent?.includes("Show failed"), "Show the robot's refusal stays under it");
		assert.deepEqual(page.errors, []);
	});
});
