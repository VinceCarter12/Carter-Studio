// DynamIQ Reference page: reference videos cut frame by frame, with notes.
//   GET  /agent/dynamiq-ref/list                  -> { dir, videos, beats }
//   POST /agent/dynamiq-ref/upload?name=&title=&project=&tags=   (raw video body)
//   GET  /agent/dynamiq-ref/video/<id>            -> { meta, notes, board }
//   POST /agent/dynamiq-ref/video/<id>/notes      { notes, board }
//   POST /agent/dynamiq-ref/video/<id>/meta       { title, project, tags }
//   GET  /agent/dynamiq-ref/file/<id>/source | seconds/<f> | cuts/<f>   (Range aware)
//   GET/POST /agent/dynamiq-ref/beats             { projects: { <name>: [{ id, from, to, name, product }] } }
// Notes live beside the frames as notes.json (source) and notes.md (readable copy).
import { createReadStream, createWriteStream } from "node:fs";
import { mkdir, stat } from "node:fs/promises";
import { pipeline } from "node:stream/promises";
import { extname, join, resolve, sep } from "node:path";
import { REF_DIR, createReference, listReferences, metaFile, readJson, writeJsonAtomic } from "./dynamiq-reference-media.mjs";

const BASE = "/agent/dynamiq-ref";
const MAX_UPLOAD = 2 * 1024 * 1024 * 1024;
const KINDS = new Set(["action", "camera", "light", "transition", "topic", "take", "note"]);
const TYPES = { ".mp4": "video/mp4", ".mov": "video/quicktime", ".webm": "video/webm", ".m4v": "video/mp4", ".mkv": "video/x-matroska", ".jpg": "image/jpeg", ".png": "image/png" };
const BEATS_FILE = () => join(REF_DIR, "beats.json");

const send = (res, status, value) => {
	res.writeHead(status, { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" });
	res.end(JSON.stringify(value));
};
const safeId = (id) => /^[\w.-]{1,120}$/.test(id) ? id : null;

const clock = (t) => (t == null ? "board" : `${Math.floor(t / 60)}:${(t % 60).toFixed(1).padStart(4, "0")}`);

export function cleanNote(raw) {
	const t = raw?.t == null || raw.t === "" ? null : Math.max(0, Math.round(Number(raw.t) * 1000) / 1000);
	return {
		id: String(raw?.id || `rn-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`).slice(0, 64),
		t: Number.isFinite(t) ? t : null,
		kind: KINDS.has(raw?.kind) ? raw.kind : "note",
		text: String(raw?.text ?? "").slice(0, 4000),
		beat: String(raw?.beat ?? "").slice(0, 40),
		from: raw?.from === "claude" ? "claude" : "designer",
		done: raw?.done === true,
		color: typeof raw?.color === "string" ? raw.color.slice(0, 20) : undefined,
		updatedAt: typeof raw?.updatedAt === "string" ? raw.updatedAt : new Date().toISOString(),
	};
}

function cleanBoard(raw) {
	const items = {};
	for (const [key, pos] of Object.entries(raw?.items ?? {}).slice(0, 2000)) {
		const x = Number(pos?.x), y = Number(pos?.y);
		if (Number.isFinite(x) && Number.isFinite(y)) items[String(key).slice(0, 80)] = { x: Math.round(x), y: Math.round(y) };
	}
	const view = raw?.view && Number.isFinite(Number(raw.view.x)) ? { x: Number(raw.view.x), y: Number(raw.view.y) || 0, z: Math.min(4, Math.max(0.1, Number(raw.view.z) || 1)) } : undefined;
	return { items, ...(view ? { view } : {}) };
}

function notesMarkdown(meta, doc, beats) {
	const beatName = (id) => beats.find((b) => b.id === id);
	const lines = [`# Reference notes: ${meta.title}`, "", `${meta.ratio}, ${meta.duration.toFixed(1)} s, ${meta.width} x ${meta.height}. Project: ${meta.project || "none"}. Tags: ${meta.tags.join(", ") || "none"}.`,
		`Written by Carter Studio (Reference page); edit notes.json beside this file, not this one. Updated ${doc.updatedAt}.`, ""];
	const sorted = [...doc.notes].sort((a, b) => (a.t ?? 1e9) - (b.t ?? 1e9));
	if (!sorted.length) lines.push("No notes yet.");
	for (const note of sorted) {
		const beat = beatName(note.beat);
		lines.push(`- [${note.done ? "x" : " "}] ${clock(note.t)} · ${note.kind}${note.from === "claude" ? " · Claude" : " · designer"}${beat ? ` · for ${beat.from} to ${beat.to} s ${beat.name}` : ""}: ${note.text.replace(/\s*\n\s*/g, " / ") || "(empty)"}`);
	}
	return lines.join("\n") + "\n";
}

async function readBeats() {
	return readJson(BEATS_FILE(), { projects: {} });
}

export async function saveNotes(id, body) {
	const meta = await readJson(metaFile(id), null);
	if (!meta) throw Object.assign(new Error("video not found"), { status: 404 });
	const old = await readJson(join(REF_DIR, id, "notes.json"), { notes: [], board: { items: {} } });
	const doc = {
		video: id, updatedAt: new Date().toISOString(),
		notes: Array.isArray(body.notes) ? body.notes.slice(0, 2000).map(cleanNote) : old.notes,
		board: body.board ? cleanBoard(body.board) : old.board ?? { items: {} },
	};
	await writeJsonAtomic(join(REF_DIR, id, "notes.json"), doc);
	const beats = (await readBeats()).projects?.[meta.project] ?? [];
	await writeJsonAtomic(join(REF_DIR, id, "notes.md"), notesMarkdown(meta, doc, beats));
	return doc;
}

async function serveFile(req, res, file) {
	let info;
	try { info = await stat(file); } catch { send(res, 404, { error: "not found" }); return; }
	const type = TYPES[extname(file).toLowerCase()] || "application/octet-stream";
	const range = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range || "");
	if (range && type.startsWith("video")) {
		const start = range[1] ? Number(range[1]) : Math.max(0, info.size - Number(range[2]));
		const end = range[1] && range[2] ? Math.min(Number(range[2]), info.size - 1) : info.size - 1;
		res.writeHead(206, { "content-type": type, "content-range": `bytes ${start}-${end}/${info.size}`, "accept-ranges": "bytes", "content-length": end - start + 1, "cache-control": "no-cache" });
		createReadStream(file, { start, end }).pipe(res);
		return;
	}
	res.writeHead(200, { "content-type": type, "content-length": info.size, "accept-ranges": "bytes", "cache-control": type.startsWith("image") ? "max-age=3600" : "no-cache" });
	createReadStream(file).pipe(res);
}

async function upload(req, res, url) {
	const name = String(url.searchParams.get("name") || "video.mp4").replace(/[\\/:*?"<>|]+/g, " ").slice(0, 160);
	if (!TYPES[extname(name).toLowerCase()]?.startsWith("video")) { send(res, 415, { error: "Send a video file (mp4, mov, webm, m4v, mkv)." }); return; }
	const length = Number(req.headers["content-length"] || 0);
	if (length > MAX_UPLOAD) { send(res, 413, { error: "Video is over 2 GB." }); return; }
	const incoming = join(REF_DIR, "_incoming");
	await mkdir(incoming, { recursive: true });
	const temporary = join(incoming, `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}${extname(name).toLowerCase()}`);
	await pipeline(req, createWriteStream(temporary));
	const meta = await createReference({
		sourcePath: temporary, originalName: name, title: url.searchParams.get("title") || undefined,
		project: url.searchParams.get("project") || "", tags: String(url.searchParams.get("tags") || "").split(",").map((t) => t.trim()).filter(Boolean),
	});
	await saveNotes(meta.id, { notes: [] });
	send(res, 200, { ok: true, video: meta });
}

async function route(req, res, path, readBody) {
	const url = new URL(req.url, "http://127.0.0.1");
	const rest = path.slice(BASE.length).split("/").filter(Boolean).map(decodeURIComponent);
	if (rest[0] === "list" && req.method === "GET") { send(res, 200, { dir: REF_DIR, videos: await listReferences(), beats: (await readBeats()).projects ?? {} }); return; }
	if (rest[0] === "upload" && req.method === "POST") { await upload(req, res, url); return; }
	if (rest[0] === "beats") {
		if (req.method === "GET") { send(res, 200, await readBeats()); return; }
		if (req.method === "POST") {
			const body = await readBody(req, 512 * 1024);
			await mkdir(REF_DIR, { recursive: true });
			await writeJsonAtomic(BEATS_FILE(), { note: "Our reel beats per project, for the Reference page's 'for which beat' picker.", projects: body.projects ?? {} });
			send(res, 200, { ok: true }); return;
		}
	}
	const id = safeId(rest[1] || "");
	if (!id) { send(res, 404, { error: "not found" }); return; }
	const meta = await readJson(metaFile(id), null);
	if (!meta) { send(res, 404, { error: "video not found" }); return; }
	if (rest[0] === "file" && req.method === "GET") {
		const videoDir = join(REF_DIR, id);
		if (rest[2] === "source") { await serveFile(req, res, resolve(videoDir, meta.source)); return; }
		if ((rest[2] === "seconds" || rest[2] === "cuts") && /^[\w.-]+\.jpg$/.test(rest[3] || "")) {
			const file = resolve(videoDir, rest[2], rest[3]);
			if (!file.startsWith(videoDir + sep)) { send(res, 403, { error: "outside" }); return; }
			await serveFile(req, res, file); return;
		}
		send(res, 404, { error: "not found" }); return;
	}
	if (rest[0] === "video") {
		if (!rest[2] && req.method === "GET") {
			const notes = await readJson(join(REF_DIR, id, "notes.json"), { notes: [], board: { items: {} } });
			send(res, 200, { meta, notes: (notes.notes ?? []).map(cleanNote), board: notes.board ?? { items: {} }, beats: (await readBeats()).projects?.[meta.project] ?? [] }); return;
		}
		if (rest[2] === "notes" && req.method === "POST") {
			const doc = await saveNotes(id, await readBody(req, 4 * 1024 * 1024));
			send(res, 200, { ok: true, count: doc.notes.length, updatedAt: doc.updatedAt }); return;
		}
		if (rest[2] === "meta" && req.method === "POST") {
			const body = await readBody(req, 64 * 1024);
			const next = { ...meta, title: String(body.title ?? meta.title).slice(0, 160), project: String(body.project ?? meta.project).slice(0, 120), tags: Array.isArray(body.tags) ? body.tags.map(String).slice(0, 20) : meta.tags };
			await writeJsonAtomic(metaFile(id), next);
			send(res, 200, { ok: true }); return;
		}
	}
	send(res, 404, { error: "not found" });
}

/** Returns true when it answered the request. */
export async function handleDynamiqReference(req, res, path, readBody) {
	if (path !== BASE && !path.startsWith(`${BASE}/`)) return false;
	try { await route(req, res, path, readBody); } catch (error) {
		if (!res.headersSent) send(res, error.status || 500, { error: String(error?.message || error) });
	}
	return true;
}
