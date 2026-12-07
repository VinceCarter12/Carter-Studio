// DynamIQ: timeline notes on disk, so Claude Code can read (and write) them.
// GET  /agent/dynamiq-notes?project=<name>  -> { project, scenes: { <sceneId>: { name, notes: [...] } } }
// POST /agent/dynamiq-notes  { project, sceneId, sceneName, fps, frameCount, notes: [{ id, frame, text, done }] }
// Files: <repo>/dynamiq-notes/<project>.json and a readable <project>.md beside it.
import { mkdir, readFile, writeFile, rename } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { join } from "node:path";

const DIR = fileURLToPath(new URL("../../dynamiq-notes/", import.meta.url));
const NOTE_MAX = 400;
const TEXT_MAX = 4000;

const send = (res, status, value) => {
	res.writeHead(status, { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" });
	res.end(JSON.stringify(value));
};

/** A project name becomes a safe file name: letters, digits, space, dot, dash, underscore. */
export function notesFileBase(project) {
	const base = String(project || "Untitled Project").replace(/[^\p{L}\p{N} ._-]+/gu, " ").replace(/\s+/g, " ").trim().slice(0, 80);
	return base || "Untitled Project";
}

function cleanNote(raw) {
	const frame = Math.max(0, Math.round(Number(raw?.frame) || 0));
	return {
		id: String(raw?.id || `note-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`).slice(0, 64),
		frame,
		text: String(raw?.text ?? "").slice(0, TEXT_MAX),
		done: raw?.done === true,
		from: raw?.from === "claude" ? "claude" : "designer",
		updatedAt: typeof raw?.updatedAt === "string" ? raw.updatedAt : new Date().toISOString(),
	};
}

async function readProject(project) {
	try {
		const parsed = JSON.parse(await readFile(join(DIR, `${notesFileBase(project)}.json`), "utf8"));
		return parsed && typeof parsed === "object" && parsed.scenes ? parsed : { project, scenes: {} };
	} catch {
		return { project, scenes: {} };
	}
}

const clock = (frame, fps) => {
	const s = frame / (fps || 24);
	return `${Math.floor(s / 60)}:${(s % 60).toFixed(2).padStart(5, "0")}`;
};

function markdown(doc) {
	const lines = [`# Timeline notes: ${doc.project}`, "", `Updated ${doc.updatedAt}. Written by Carter Studio; edit the JSON beside this file, not this one.`, ""];
	for (const [sceneId, scene] of Object.entries(doc.scenes)) {
		lines.push(`## ${scene.name || sceneId} (${scene.fps || 24} fps, ${scene.frameCount || "?"} frames)`, "");
		if (!scene.notes.length) lines.push("No notes.", "");
		for (const note of [...scene.notes].sort((a, b) => a.frame - b.frame)) {
			lines.push(`- [${note.done ? "x" : " "}] frame ${note.frame} (${clock(note.frame, scene.fps)})${note.from === "claude" ? " · Claude" : ""}: ${note.text.replace(/\s*\n\s*/g, " / ") || "(empty)"}`);
		}
		lines.push("");
	}
	return lines.join("\n");
}

async function writeProject(doc) {
	await mkdir(DIR, { recursive: true });
	const base = join(DIR, notesFileBase(doc.project));
	for (const [ext, body] of [[".json", JSON.stringify(doc, null, "\t")], [".md", markdown(doc)]]) {
		const temporary = `${base}${ext}.${process.pid}.tmp`;
		await writeFile(temporary, body, "utf8");
		await rename(temporary, `${base}${ext}`);
	}
}

// Prompt library: the shipped list (src/dynamiq/prompt-library.json) plus
// "My prompts" in dynamiq-notes/my-prompts.json, which the designer saves from
// the Prompts tab and Claude Code can add to by editing the file.
const LIBRARY_FILE = fileURLToPath(new URL("../../src/dynamiq/prompt-library.json", import.meta.url));
const MINE_FILE = join(DIR, "my-prompts.json");

function cleanPrompt(raw) {
	return {
		id: String(raw?.id || `my-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`).slice(0, 64),
		title: String(raw?.title ?? "Untitled prompt").slice(0, 160),
		text: String(raw?.text ?? "").slice(0, TEXT_MAX),
		frames: Array.isArray(raw?.frames) && raw.frames.length === 2 ? raw.frames.map((n) => Math.max(0, Math.round(Number(n) || 0))) : undefined,
		from: raw?.from === "claude" ? "claude" : "designer",
		updatedAt: typeof raw?.updatedAt === "string" ? raw.updatedAt : new Date().toISOString(),
	};
}

async function readJson(file, fallback) {
	try { return JSON.parse(await readFile(file, "utf8")); } catch { return fallback; }
}

async function handlePrompts(req, res, readBody) {
	if (req.method === "GET") {
		const library = await readJson(LIBRARY_FILE, { groups: [], prompts: [] });
		const mine = await readJson(MINE_FILE, { prompts: [] });
		send(res, 200, { library, mine: (Array.isArray(mine.prompts) ? mine.prompts : []).map(cleanPrompt) });
		return;
	}
	if (req.method === "POST") {
		const body = await readBody(req, 1024 * 1024);
		const prompts = (Array.isArray(body.prompts) ? body.prompts : []).slice(0, NOTE_MAX).map(cleanPrompt);
		await mkdir(DIR, { recursive: true });
		const temporary = `${MINE_FILE}.${process.pid}.tmp`;
		await writeFile(temporary, JSON.stringify({ note: "My prompts from the Carter Studio Prompts tab. Claude can add here too (from: \"claude\").", updatedAt: new Date().toISOString(), prompts }, null, "\t"), "utf8");
		await rename(temporary, MINE_FILE);
		send(res, 200, { ok: true, count: prompts.length });
		return;
	}
	send(res, 405, { error: "method not allowed" });
}

/** Returns true when it answered the request. */
export async function handleDynamiqNotes(req, res, path, readBody) {
	if (path === "/agent/dynamiq-prompts") {
		try { await handlePrompts(req, res, readBody); } catch (error) { send(res, 500, { error: String(error?.message || error) }); }
		return true;
	}
	if (path !== "/agent/dynamiq-notes") return false;
	try {
		if (req.method === "GET") {
			const project = new URL(req.url, "http://127.0.0.1").searchParams.get("project") || "Untitled Project";
			send(res, 200, await readProject(project));
			return true;
		}
		if (req.method === "POST") {
			const body = await readBody(req, 1024 * 1024);
			const project = String(body.project || "Untitled Project").slice(0, 120);
			const sceneId = String(body.sceneId || "scene").slice(0, 80);
			const notes = (Array.isArray(body.notes) ? body.notes : []).slice(0, NOTE_MAX).map(cleanNote);
			const doc = await readProject(project);
			doc.project = project;
			doc.updatedAt = new Date().toISOString();
			doc.scenes[sceneId] = { name: String(body.sceneName || sceneId).slice(0, 120), fps: Number(body.fps) || 24, frameCount: Number(body.frameCount) || null, notes };
			await writeProject(doc);
			send(res, 200, { ok: true, file: `dynamiq-notes/${notesFileBase(project)}.json`, count: notes.length });
			return true;
		}
		send(res, 405, { error: "method not allowed" });
	} catch (error) {
		send(res, 500, { error: String(error?.message || error) });
	}
	return true;
}
