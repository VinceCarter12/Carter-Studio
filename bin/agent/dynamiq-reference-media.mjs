// DynamIQ Reference: the media side. Probes a reference video and cuts it into
// frames with ffmpeg: one per second, plus one at every scene change (cut or
// transition), so "per second", "per scene" and "all" views can be shown.
// Storage: DYNAMIQ_REFERENCE_DIR (dev-dynamiq.cmd points it at the
// "Ai generated image (storage)/Reference Board" folder), else <repo>/dynamiq-reference.
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdir, readFile, readdir, rename, writeFile } from "node:fs/promises";
import { basename, extname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const REPO = fileURLToPath(new URL("../../", import.meta.url));
export const REF_DIR = resolve(process.env.DYNAMIQ_REFERENCE_DIR || join(REPO, "dynamiq-reference"));
const SCENE_THRESHOLD = 0.28;
const THUMB_HEIGHT = 360;

function findTool(name) {
	const exe = process.platform === "win32" ? `${name}.exe` : name;
	const candidates = [
		process.env.DYNAMIQ_FFMPEG_DIR && join(process.env.DYNAMIQ_FFMPEG_DIR, exe),
		process.env.LOCALAPPDATA && join(process.env.LOCALAPPDATA, "Programs", "ffmpeg", "ffmpeg-9.1-essentials_build", "bin", exe),
	].filter(Boolean);
	return candidates.find((file) => existsSync(file)) || exe;
}
const FFMPEG = findTool("ffmpeg");
const FFPROBE = findTool("ffprobe");

function run(cmd, args) {
	return new Promise((done, fail) => {
		const child = spawn(cmd, args, { windowsHide: true });
		let out = "", err = "";
		child.stdout.on("data", (d) => { out += d; });
		child.stderr.on("data", (d) => { err += d; if (err.length > 4e6) err = err.slice(-2e6); });
		child.on("error", fail);
		child.on("close", (code) => (code === 0 ? done({ out, err }) : fail(new Error(`${basename(cmd)} exited ${code}: ${err.slice(-400)}`))));
	});
}

export async function probe(file) {
	const { out } = await run(FFPROBE, ["-v", "error", "-print_format", "json", "-show_streams", "-show_format", file]);
	const data = JSON.parse(out);
	const video = data.streams.find((s) => s.codec_type === "video") || {};
	const [n, d] = String(video.avg_frame_rate || video.r_frame_rate || "0/1").split("/").map(Number);
	return {
		duration: Number(data.format?.duration) || Number(video.duration) || 0,
		width: video.width || 0,
		height: video.height || 0,
		fps: d ? Math.round((n / d) * 100) / 100 : 0,
		codec: video.codec_name || "",
		hasAudio: data.streams.some((s) => s.codec_type === "audio"),
	};
}

const ratioName = (w, h) => {
	if (!w || !h) return "?";
	const r = w / h;
	const known = [["9:16", 9 / 16], ["4:5", 0.8], ["1:1", 1], ["4:3", 4 / 3], ["16:9", 16 / 9], ["21:9", 21 / 9], ["3:4", 0.75]];
	return known.reduce((best, k) => (Math.abs(k[1] - r) < Math.abs(best[1] - r) ? k : best))[0];
};

async function listJpgs(dir) {
	try { return (await readdir(dir)).filter((f) => f.endsWith(".jpg")).sort(); } catch { return []; }
}

/** Cuts frames: seconds/s0000.jpg at t = 0,1,2... and cuts/c0000.jpg at every scene change. */
export async function extractFrames(videoDir, sourceFile, info) {
	const secondsDir = join(videoDir, "seconds"), cutsDir = join(videoDir, "cuts");
	await mkdir(secondsDir, { recursive: true });
	await mkdir(cutsDir, { recursive: true });
	const scale = `scale=-2:${THUMB_HEIGHT}`;
	// One frame per second: the first frame at or after t = 0, 1, 2 ... so the
	// picture matches the video at that time.
	await run(FFMPEG, ["-v", "error", "-y", "-i", sourceFile, "-vf", `select='gte(t\\,selected_n)',${scale}`, "-fps_mode", "vfr", "-q:v", "4", "-start_number", "0", join(secondsDir, "s%04d.jpg")]);
	const secondFiles = await listJpgs(secondsDir);
	const seconds = secondFiles.map((file, index) => ({ key: `s${index}`, t: index, file: `seconds/${file}` }));
	// Scene changes: showinfo prints pts_time for every selected frame.
	const { err } = await run(FFMPEG, ["-hide_banner", "-y", "-i", sourceFile, "-vf", `select='gt(scene,${SCENE_THRESHOLD})',showinfo,${scale}`, "-fps_mode", "vfr", "-q:v", "4", "-start_number", "1", join(cutsDir, "c%04d.jpg")]);
	const times = [...err.matchAll(/showinfo[^\n]*pts_time:\s*([\d.]+)/g)].map((m) => Number(m[1]));
	const cutFiles = await listJpgs(cutsDir);
	// The opening shot counts as scene 1.
	await run(FFMPEG, ["-v", "error", "-y", "-i", sourceFile, "-vf", scale, "-frames:v", "1", "-q:v", "4", join(cutsDir, "c0000.jpg")]);
	const cuts = [{ key: "c0", t: 0, file: "cuts/c0000.jpg", score: 1 }];
	cutFiles.filter((f) => f !== "c0000.jpg").forEach((file, index) => {
		const t = times[index];
		// A flash or a fast whip fires several changes in a row: keep the first.
		if (Number.isFinite(t) && t - cuts[cuts.length - 1].t >= 0.25) cuts.push({ key: `c${index + 1}`, t: Math.round(t * 1000) / 1000, file: `cuts/${file}` });
	});
	return { seconds, cuts, sceneThreshold: SCENE_THRESHOLD, duration: info.duration };
}

export const metaFile = (id) => join(REF_DIR, id, "meta.json");

export async function readJson(file, fallback) {
	try { return JSON.parse(await readFile(file, "utf8")); } catch { return fallback; }
}

export async function writeJsonAtomic(file, value) {
	const temporary = `${file}.${process.pid}.tmp`;
	await writeFile(temporary, typeof value === "string" ? value : JSON.stringify(value, null, "\t"), "utf8");
	await rename(temporary, file);
}

const slug = (text) => String(text || "video").normalize("NFKD").replace(/[^\w\s-]+/g, " ").trim().replace(/\s+/g, "-").slice(0, 48).toLowerCase() || "video";

/** Makes a new reference entry from a video already on disk. `copyFrom` is moved or kept in place. */
export async function createReference({ sourcePath, keepInPlace = false, title, project = "", tags = [], originalName }) {
	await mkdir(REF_DIR, { recursive: true });
	const stamp = new Date().toISOString().slice(0, 10);
	const id = `${stamp}-${slug(title || basename(originalName || sourcePath, extname(originalName || sourcePath)))}-${Math.random().toString(36).slice(2, 6)}`;
	const videoDir = join(REF_DIR, id);
	await mkdir(videoDir, { recursive: true });
	let source;
	if (keepInPlace) {
		source = relative(videoDir, resolve(sourcePath)).split("\\").join("/");
	} else {
		const target = join(videoDir, `source${extname(originalName || sourcePath).toLowerCase() || ".mp4"}`);
		await rename(sourcePath, target);
		source = basename(target);
	}
	const absoluteSource = resolve(videoDir, source);
	const info = await probe(absoluteSource);
	const frames = await extractFrames(videoDir, absoluteSource, info);
	const meta = {
		id, title: String(title || basename(originalName || sourcePath, extname(originalName || sourcePath))).slice(0, 160),
		project: String(project || "").slice(0, 120), tags: (Array.isArray(tags) ? tags : []).map(String).slice(0, 20),
		source, originalName: originalName || basename(sourcePath), addedAt: new Date().toISOString(),
		...info, ratio: ratioName(info.width, info.height), poster: frames.seconds[0]?.file || frames.cuts[0]?.file || "",
		frames,
	};
	await writeJsonAtomic(join(videoDir, "meta.json"), meta);
	return meta;
}

export async function listReferences() {
	await mkdir(REF_DIR, { recursive: true });
	const entries = await readdir(REF_DIR, { withFileTypes: true });
	const metas = [];
	for (const entry of entries) {
		if (!entry.isDirectory() || entry.name.startsWith("_")) continue;
		const meta = await readJson(metaFile(entry.name), null);
		if (!meta) continue;
		const notes = await readJson(join(REF_DIR, entry.name, "notes.json"), { notes: [] });
		const list = Array.isArray(notes.notes) ? notes.notes : [];
		const { frames, ...rest } = meta;
		metas.push({ ...rest, secondsCount: frames?.seconds?.length || 0, cutsCount: frames?.cuts?.length || 0, noteCount: list.length, claudeNotes: list.filter((n) => n.from === "claude").length });
	}
	return metas.sort((a, b) => String(b.addedAt).localeCompare(String(a.addedAt)));
}
