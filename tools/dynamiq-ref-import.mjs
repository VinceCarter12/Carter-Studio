#!/usr/bin/env node
// Add a video that is already on disk to the DynamIQ Reference page without
// copying it (the entry points at the file where it is).
//   node tools/dynamiq-ref-import.mjs "<video>" --title "Reel 1" --project "IQ Products Reel" --tags "context,9:16"
// Set DYNAMIQ_REFERENCE_DIR the same way dev-dynamiq.cmd does.
import { createReference, REF_DIR } from "../bin/agent/dynamiq-reference-media.mjs";

const args = process.argv.slice(2);
const file = args.find((a) => !a.startsWith("--") && !args[args.indexOf(a) - 1]?.startsWith("--"));
const flag = (name) => { const i = args.indexOf(`--${name}`); return i >= 0 ? args[i + 1] : undefined; };
if (!file) { console.error("usage: dynamiq-ref-import.mjs <video> [--title t] [--project p] [--tags a,b]"); process.exit(1); }
const meta = await createReference({
	sourcePath: file, keepInPlace: !args.includes("--move"),
	title: flag("title"), project: flag("project"), tags: (flag("tags") || "").split(",").map((t) => t.trim()).filter(Boolean),
});
console.log(JSON.stringify({ dir: REF_DIR, id: meta.id, duration: meta.duration, ratio: meta.ratio, seconds: meta.frames.seconds.length, cuts: meta.frames.cuts.map((c) => c.t) }, null, 1));
