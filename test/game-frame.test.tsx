// A game's frame on page stand-ins (`game-frame.tsx`): a refused address shows its words in the frame's place, never a
// blank player. Run with `node --conditions=source --import @earendil-works/p4/v1/testing/page --test
// test/game-frame.test.tsx`.
import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import { BACKGROUND_CONTEXT as context } from "@earendil-works/p4/v1";
import { type PageStandIns, pageStandIns } from "@earendil-works/p4/v1/testing/page";
import { waitFor } from "@testing-library/dom";
import type { GameId } from "../contract.ts";
import { GameFrame } from "../game-frame.tsx";

let page: PageStandIns | undefined;
afterEach(() => page?.close(context));

/** A robot whose game addresses are refused. */
const refusing = {
	gameUrl: async () => {
		throw new Error("game refused");
	},
	reportErrors: async () => null,
};

describe("a game's frame", () => {
	// Astra, milestone 4: a refused address left the player blank, its words only in the console.
	it("shows a refused address's words in its place", async () => {
		page = await pageStandIns({ builtIns: ["things"] }, context);
		page.render(<GameFrame game={"g" as GameId} player={refusing} revision={1} title="Game" />);
		await waitFor(() =>
			assert.match(
				document.querySelector("[data-error-line]")?.textContent ?? "",
				/game refused/,
				"a refused game's words in the frame",
			),
		);
		assert.ok(document.querySelector("iframe") === null);
		assert.deepEqual(page.errors, []);
	});
});
