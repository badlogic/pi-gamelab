// A lab made when each had a speech service of its own (`retired.ts`): the next start of the Pi deletes its token from
// Secrets and its row. The old store is opened with the row that
// version wrote.
import assert from "node:assert/strict";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { it } from "node:test";
import { BACKGROUND_CONTEXT as context, type KindName, type ThingId } from "@earendil-works/pi-roam/v1";
import { makeWorkspace, OneThing, Things } from "@earendil-works/pi-roam/v1/server";
import { Secrets } from "@earendil-works/pi-roam/v1/server/secrets";
import { owner, type TestServer, testServer } from "@earendil-works/pi-roam/v1/testing";
import { Lab } from "../contract.ts";
import { LabStore } from "../store.ts";
import { LAB, VOICE } from "./plugin-copy.ts";

/** Polls `read` until `done` holds (10 s at most). */
async function eventually<T>(read: () => Promise<T>, done: (value: T) => boolean): Promise<T> {
	const deadline = Date.now() + 10_000;
	for (;;) {
		const value = await read();
		if (done(value)) return value;
		if (Date.now() > deadline) throw new Error("eventually: never");
		await new Promise((resolve) => setTimeout(resolve, 50));
	}
}

const rowsOf = (t: TestServer) =>
	t.host.root(async (ctx) => (await (await ctx.get(LabStore, {})).speeches.all.page({}, 10, ctx)).items, context);

it("drops an old lab's address and token at the next start, nobody doing anything", async () => {
	let t = await testServer({ plugins: [LAB, VOICE] }, context);
	try {
		await eventually(
			() => t.host.root(async (ctx) => (await ctx.get(OneThing, { kind: "pi.secrets.file" as KindName })).thing.value, context),
			(vault) => vault !== "",
		);
		const me = await owner(t, context);
		const { lab, robot, token } = await t.host.root(async (ctx) => {
			const things = await ctx.get(Things, {});
			const pi = await things.pi({}, ctx);
			const made = await makeWorkspace(
				things,
				Lab,
				{ workspace: pi, name: "Old lab", input: { child: "Leo" }, by: { kind: "person", person: me.person } },
				ctx,
			);
			const store = await ctx.get(LabStore, {});
			const row = (await store.robots.inWorkspace.page({ workspace: made.workspace }, 1, ctx)).items[0]!;
			// The token is kept under a live thing: the robot stands for the old speech service.
			const handle = await (await ctx.get(Secrets, {})).put(
				{ thing: row.robot as ThingId, value: new TextEncoder().encode("old-token") },
				ctx,
			);
			return { lab: made.workspace, robot: row.robot, token: handle };
		}, context);
		const dataDir = t.dataDir;
		await t.stop(context);
		const store = new DatabaseSync(join(dataDir, "server", "store.sqlite"));
		const table = '"demo.gamelab.store:demo.gamelab.speeches"';
		const columns = (store.prepare(`PRAGMA table_info(${table})`).all() as { name: string }[]).map(({ name }) => name);
		assert.deepEqual(columns.slice(0, 4), ["speech", "workspace", "url", "token"]);
		store
			.prepare(`INSERT INTO ${table} VALUES (${columns.map(() => "?").join(", ")})`)
			.run(robot, lab, "https://voice.example.com", token, ...columns.slice(4).map(() => 1));
		store.close();
		t = await testServer({ plugins: [LAB, VOICE], dataDir }, context);
		await eventually(() => rowsOf(t), (rows) => rows.length === 0);
		await assert.rejects(
			t.host.root(
				async (ctx) => (await ctx.get(Secrets, {})).get({ thing: robot as ThingId, token: token as never }, ctx),
				context,
			),
		);
	} finally {
		await t.close(context);
	}
});
