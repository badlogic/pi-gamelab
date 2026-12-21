// The speech service's Settings part (`speech-parts.tsx`) on page stand-ins: an address autosave still out when the
// person leaves keeps its object held (the row's action names it), and a token's save its staging object too, so the
// page's eviction past its linger cap never cancels the save. Run with `node --conditions=source --import
// @earendil-works/pi-roam/v1/testing/page --test test/speech-settings.test.tsx`.
import assert from "node:assert/strict";
import { afterEach, it } from "node:test";
import { allow, constant, BACKGROUND_CONTEXT as context, type Context, type ThingId } from "@earendil-works/pi-roam/v1";
import { ids } from "@earendil-works/pi-roam/v1/testing";
import { type PageStandIns, pageStandIns, standIn } from "@earendil-works/pi-roam/v1/testing/page";
import { useThing } from "@earendil-works/pi-roam/v1/web";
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
			kept={null}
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

/**
 * The part on a page whose speech service's `setUrl` and staging object's `stage` answer as given; with the other speech
 * things (`OTHERS`) to push it out of the linger.
 */
async function opened(serve: {
	readonly setUrl?: (url: string, ctx: Context) => Promise<null>;
	readonly stage?: (ctx: Context) => Promise<{ readonly attempt: string }>;
}): Promise<PageStandIns> {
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
						host.serve(
							SpeechAttempts,
							() => ({ stage: (_args, ctx) => serve.stage?.(ctx) ?? Promise.resolve({ attempt: "test" }) }),
							{ admit: () => constant(allow({})) },
						),
				},
				standIn(SpeechKind, () => ({
					url: () => constant("https://example.test"),
					tokenSet: () => constant(false),
					listVoices: async () => null,
					setToken: async () => null,
					setUrl: (args, ctx) => serve.setUrl?.(args.url, ctx) ?? Promise.resolve(null),
				})),
			],
		},
		context,
	);
	page.render(<Part />);
	return page;
}

/**
 * Leaves the part, then holds and leaves more objects than the page lets linger, so the oldest left would be evicted;
 * answers once any cancel that eviction sent has reached the server.
 */
async function leaveAndEvict(on: PageStandIns): Promise<void> {
	on.render(
		<>
			{OTHERS.map((thing) => (
				<Other key={thing} thing={thing} />
			))}
			<Witness />
		</>,
	);
	await waitFor(() => assert.equal(document.querySelectorAll('[data-other="ready"]').length, OTHERS.length));
	on.render(<Gone />);
	// The others' effects cleaned up (one pass with this witness's), so the page's eviction ran at that turn's end.
	await waitFor(() => assert.ok(cleanedUp));
	// A round trip on the same link after the eviction: the server has seen any cancel the eviction sent before it.
	const attempts = on.host.hold(SpeechAttempts, {}, context);
	await attempts.stage({ token: "probe" }, context);
	attempts.release();
}

// Astra, ERNDL-1793 round 1: the row's action named no object, so leaving with a save out let the page evict it.
it("keeps the object of an address save still out when the person leaves, past the page's eviction", async () => {
	const first = Promise.withResolvers<null>();
	let signal: AbortSignal | undefined;
	const on = await opened({
		setUrl: (_url, ctx) => {
			signal ??= ctx.abortSignal;
			return first.promise;
		},
	});
	try {
		await on.user.type(await on.screen.findByDisplayValue("https://example.test"), "/abc{Enter}");
		await waitFor(() => assert.ok(signal !== undefined));
		await leaveAndEvict(on);
		assert.equal(signal?.aborted, false, "the save's object was kept: its call was never cancelled");
	} finally {
		first.resolve(null);
	}
	assert.deepEqual(on.errors, []);
});

// Astra, ERNDL-1793 round 2: a token's save stages it on another object first; only the speech service was kept.
it("keeps the staging object of a token save still out when the person leaves, past the page's eviction", async () => {
	const first = Promise.withResolvers<{ readonly attempt: string }>();
	let signal: AbortSignal | undefined;
	const on = await opened({
		stage: (ctx) => {
			if (signal !== undefined) return Promise.resolve({ attempt: "probe" });
			signal = ctx.abortSignal;
			return first.promise;
		},
	});
	try {
		await on.user.type(await on.screen.findByLabelText("New token"), "sk-1{Enter}");
		await waitFor(() => assert.ok(signal !== undefined));
		await leaveAndEvict(on);
		assert.equal(signal?.aborted, false, "the staging object was kept: its call was never cancelled");
	} finally {
		first.resolve({ attempt: "test" });
	}
	assert.deepEqual(on.errors, []);
});
