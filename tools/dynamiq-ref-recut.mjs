#!/usr/bin/env node
// Re-cut the frames of reference videos already on the Reference page (notes are kept).
//   node tools/dynamiq-ref-recut.mjs [<id> ...]     (no id: every video)
import { join, resolve } from "node:path";
import { REF_DIR, extractFrames, listReferences, metaFile, probe, readJson, writeJsonAtomic } from "../bin/agent/dynamiq-reference-media.mjs";

const ids = process.argv.slice(2).length ? process.argv.slice(2) : (await listReferences()).map((v) => v.id);
for (const id of ids) {
	const meta = await readJson(metaFile(id), null);
	if (!meta) { console.log(id, "not found"); continue; }
	const videoDir = join(REF_DIR, id), source = resolve(videoDir, meta.source);
	const frames = await extractFrames(videoDir, source, await probe(source));
	await writeJsonAtomic(metaFile(id), { ...meta, frames, poster: frames.seconds[0]?.file || meta.poster });
	console.log(id, frames.seconds.length, "seconds,", frames.cuts.length, "scenes");
}
