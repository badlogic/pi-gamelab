// The speech service's Settings part (`speech-parts.tsx`) on page stand-ins: an address autosave still out when the
// person leaves keeps its object held (the row's action names it), so the page's eviction past its linger cap never
// cancels the save. Run with `node --conditions=source --import @earendil-works/p4/v1/testing/page --test
// test/speech-settings.test.tsx`.
import assert from "node:assert/strict";
import { afterEach, it } from "node:test";
import { allow, constant, BACKGROUND_CONTEXT as context, type ThingId } from "@earendil-works/p4/v1";
import { ids } from "@earendil-works/p4/v1/testing";
import { type PageStandIns, pageStandIns, standIn } from "@earendil-works/p4/v1/testing/page";
import { useThing } from "@earendil-works/p4/v1/web";
import { waitFor } from "@testing-library/dom";
import { useEffect } from "react";
import { SpeechAttempts, SpeechKind } from "../contract.ts";
import { SETTINGS_READ, SpeechSettings } from "../speech-parts.tsx";

const pi = ids.workspace("pi");
const speech = ids.thing("speech", SpeechKind);

/** More speech things than the page lets linger (its cap, 32): holding and leaving them evicts the oldest left. */
const OTHERS = Array.from({ length: 34 }, (_, n) => ids.thing(`other-${n}`, SpeechKind));

/** The part, held as its host holds it. */
function Part() {
	const hold = useThing(SpeechKind, pi, speech, SETTINGS_READ);
	return hold.kind === "ready" ? (
		<SpeechSettings
			held={hold.held}
			readOnly={false}
			route={{ value: undefined, inner: [], go: () => {}, replace: () => {} }}
			thing={speech}
			workspace={pi}
		/>
	) : null;
}

/** One other speech thing, held. */
function Other({ thing }: { readonly thing: ThingId }) {
	const hold = useThing(SpeechKind, pi, thing as typeof speech, NO_READ);
	return <p data-other={hold.kind} />;
}

const NO_READ = [] as const;

/** Whether the others' effects were cleaned up: set by `Witness`'s cleanup, which runs in their pass. */
let cleanedUp = false;

/** Rendered with the others and unmounted with them. */
function Witness() {
	useEffect(() => {
		cleanedUp = false;
		return () => {
			cleanedUp = true;
		};
	}, []);
	return null;
}

/** What shows once the person left. */
function Gone() {
	return <p>away</p>;
}

let page: PageStandIns | undefined;
afterEach(() => page?.close(context));

// Astra, ERNDL-1793 round 1: the row's action named no object, so leaving with a save out let the page evict it.
it("keeps the object of an address save still out when the person leaves, past the page's eviction", async () => {
	const first = Promise.withResolvers<null>();
	const saves: string[] = [];
	let signal: AbortSignal | undefined;
	page = await pageStandIns(
		{
			builtIns: ["things"],
			tree: {
				workspace: pi,
				kind: ids.kind("pi.things.pi"),
				name: "Pi",
				things: [speech, ...OTHERS].map((thing) => ({
					thing,
					kind: SpeechKind.name,
					name: "Speech",
					ticks: ["manage", "read"],
				})),
			},
			serve: [
				{
					serve: (host) =>
						host.serve(SpeechAttempts, () => ({ stage: async () => ({ attempt: "test" }) }), {
							admit: () => constant(allow({})),
						}),
				},
				standIn(SpeechKind, () => ({
					url: () => constant("https://example.test"),
					tokenSet: () => constant(false),
					listVoices: async () => null,
					setToken: async () => null,
					setUrl: (args, ctx) => {
						saves.push(args.url);
						signal = ctx.abortSignal;
						return first.promise;
					},
				})),
			],
		},
		context,
	);
	page.render(<Part />);
	await page.user.type(await page.screen.findByDisplayValue("https://example.test"), "/abc{Enter}");
	await waitFor(() => assert.equal(saves.length, 1));
	// Leave, then hold and leave more objects than the page lets linger: the oldest left would be evicted.
	page.render(
		<>
			{OTHERS.map((thing) => (
				<Other key={thing} thing={thing} />
			))}
			<Witness />
		</>,
	);
	await waitFor(() => assert.equal(document.querySelectorAll('[data-other="ready"]').length, OTHERS.length));
	page.render(<Gone />);
	// The others' effects cleaned up (one pass with this witness's), so the page's eviction ran at that turn's end.
	await waitFor(() => assert.ok(cleanedUp));
	// A round trip on the same link after the eviction: the server has seen any cancel the eviction sent before it.
	const attempts = page.host.hold(SpeechAttempts, {}, context);
	await attempts.stage({ token: "probe" }, context);
	attempts.release();
	assert.equal(signal?.aborted, false, "the save's object was kept: its call was never cancelled");
	first.resolve(null);
	assert.deepEqual(page.errors, []);
});
