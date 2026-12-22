// Deterministic per-robot face variation (`kid-view.tsx`): safe on empty input, stable for the same seed, distinct
// across labs, and bounded within the original round-face proportions.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { robotLook } from "../robot-look.ts";

describe("robotLook", () => {
	it("handles empty or missing seeds and stays deterministic", () => {
		const a = robotLook("");
		const b = robotLook(undefined);
		assert.deepEqual(a, b);
		assert.deepEqual(robotLook("lab-1"), robotLook("lab-1"));
	});

	it("varies accents and proportions across labs within bounds", () => {
		const looks = ["lab-alpha", "lab-beta", "lab-gamma", "lab-delta", "lab-epsilon", "lab-zeta"].map((s) => robotLook(s));
		const accents = new Set(looks.map((l) => l.accent));
		assert.ok(accents.size >= 3, "multiple accents produced across distinct labs");
		for (const look of looks) {
			const st = look.style as Record<string, string>;
			const r = parseFloat(st["--face-r"]!);
			const w = parseFloat(st["--eye-w"]!);
			const h = parseFloat(st["--eye-h"]!);
			assert.ok(r >= 42 && r <= 50, `face radius in range: ${r}`);
			assert.ok(w >= 0.155 && w <= 0.211, `eye width in range: ${w}`);
			assert.ok(h >= 0.215 && h <= 0.306, `eye height in range: ${h}`);
		}
	});
});
