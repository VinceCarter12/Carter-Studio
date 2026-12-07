// DynamIQ Reference page, inside one video: Frames (viewer, frame strip,
// notes at the side, Make this scene), Board (free drag) and All notes.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { FiCheck, FiPlus, FiSend, FiTrash2 } from "react-icons/fi";
import { useStudioShell } from "../shell/studio-shell-context.js";
import { KINDS, clock, fileUrl, frameDataUrl, loadVideo, saveMeta, saveNotes, setReference, sourceUrl } from "./reference-api.js";
import ReferenceBoard from "./ReferenceBoard.jsx";

const STEPS = [{ id: "seconds", label: "Per second" }, { id: "cuts", label: "Per scene" }, { id: "all", label: "All" }];
const newId = () => `rn-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;

/** Frames for a step, each with its time span [t, end). */
export function framesFor(meta, step) {
	const seconds = (meta?.frames?.seconds ?? []).map((f) => ({ ...f, type: "second" }));
	const cuts = (meta?.frames?.cuts ?? []).map((f, i) => ({ ...f, type: "cut", scene: i + 1 }));
	let list = step === "seconds" ? seconds : step === "cuts" ? cuts : [...seconds, ...cuts].sort((a, b) => a.t - b.t || (a.type === "cut" ? -1 : 1));
	if (step === "all") list = list.filter((f, i) => i === 0 || f.t - list[i - 1].t > 0.05 || f.type === "cut");
	const end = meta?.duration ?? 0;
	return list.map((f, i) => ({ ...f, end: i + 1 < list.length ? list[i + 1].t : end }));
}
const sceneAt = (meta, t) => { const cuts = meta?.frames?.cuts ?? []; let n = 1; cuts.forEach((c, i) => { if (c.t <= t + 0.01) n = i + 1; }); return n; };

function NoteCard({ note, beats, onChange, onDelete }) {
	return (
		<div className={`rf-note k-${note.kind}` + (note.from === "claude" ? " claude" : "") + (note.done ? " done" : "")}>
			<div className="rf-note-head">
				<select value={note.kind} onChange={(e) => onChange({ kind: e.target.value })} aria-label="Kind">
					{KINDS.map((k) => <option key={k.id} value={k.id}>{k.label}</option>)}
				</select>
				<span className="rf-from">{note.from === "claude" ? "Claude" : "You"} · {clock(note.t)}</span>
				<button type="button" className={"rf-icon sm" + (note.done ? " on" : "")} title="Done" onClick={() => onChange({ done: !note.done })}><FiCheck /></button>
				<button type="button" className="rf-icon sm danger" title="Delete note" onClick={onDelete}><FiTrash2 /></button>
			</div>
			<textarea value={note.text} placeholder={KINDS.find((k) => k.id === note.kind)?.hint} rows={Math.min(6, Math.max(2, Math.ceil(note.text.length / 44)))}
				onChange={(e) => onChange({ text: e.target.value })} />
			<select className="rf-beat" value={note.beat} onChange={(e) => onChange({ beat: e.target.value })} aria-label="For which beat">
				<option value="">Not for a beat</option>
				{beats.map((b) => <option key={b.id} value={b.id}>For {b.from} to {b.to} s · {b.name}</option>)}
			</select>
		</div>
	);
}

function buildScene({ meta, frame, notes, beat, fps }) {
	const lines = [
		`[DynamIQ Reference: "${meta.title}" at ${clock(frame.t)}, scene ${sceneAt(meta, frame.t)}]`,
		`Project "${meta.project || "none"}".` + (beat ? ` Make this scene for our beat "${beat.name}" (${beat.from} to ${beat.to} s${beat.product ? `, ${beat.product}` : ""}).` : " Make this scene."),
		beat ? `Build it in the 3D scene now and put it on the timeline from frame ${Math.round(beat.from * fps)} to ${Math.round(beat.to * fps)} at ${fps} fps (lengthen the timeline if it is shorter): set, cast, motion, camera and the shot.`
			: "Build it in the 3D scene now at the playhead: set, cast, motion, camera and the shot.",
		"Follow the reference notes below; the attached picture is the reference frame (block it, do not copy its look). Then tell me in two lines what you made.",
		"", "Reference notes at this frame:",
		...(notes.length ? notes.map((n) => `- ${n.kind}: ${n.text.replace(/\s*\n\s*/g, " ")}`) : ["- (none yet)"]),
	];
	return lines.join("\n");
}

function useVideoDoc(id, onChanged) {
	const [doc, setDoc] = useState(null);
	const [status, setStatus] = useState("");
	const dirty = useRef(false), timer = useRef(null), latest = useRef(null);
	useEffect(() => {
		let alive = true;
		const pull = () => loadVideo(id).then((d) => {
			if (!alive || dirty.current) return;
			const same = latest.current && JSON.stringify(latest.current.notes) === JSON.stringify(d.notes);
			if (!same) { latest.current = d; setDoc(d); }
		}).catch((e) => setStatus(e.message));
		pull();
		const poll = setInterval(pull, 5000); // picks up notes Claude writes on disk
		return () => { alive = false; clearInterval(poll); };
	}, [id]);
	const update = useCallback((fn) => {
		setDoc((d) => {
			const next = fn(d);
			latest.current = next; dirty.current = true;
			clearTimeout(timer.current);
			setStatus("Saving…");
			timer.current = setTimeout(() => {
				saveNotes(id, latest.current.notes, latest.current.board).then(() => { dirty.current = false; setStatus("Saved"); onChanged?.(); })
					.catch((e) => setStatus(`Save failed: ${e.message}`));
			}, 600);
			return next;
		});
	}, [id, onChanged]);
	return { doc, setDoc, update, status };
}

export default function ReferenceVideo({ id, onChanged }) {
	const shell = useStudioShell();
	const fps = shell?.tlFps || 24;
	const { doc, update, status } = useVideoDoc(id, onChanged);
	const [tab, setTab] = useState("frames");
	const [step, setStep] = useState("seconds");
	const [index, setIndex] = useState(0);
	const [kindFilter, setKindFilter] = useState("all");
	const [beatPick, setBeatPick] = useState("");
	const [sent, setSent] = useState("");
	const videoRef = useRef(null), stripRef = useRef(null);
	const meta = doc?.meta;
	const frames = useMemo(() => framesFor(meta, step), [meta, step]);
	const frame = frames[Math.min(index, frames.length - 1)];
	const notes = useMemo(() => doc?.notes ?? [], [doc]);
	const beats = doc?.beats ?? [];
	const here = frame ? notes.filter((n) => n.t != null && n.t >= frame.t - 0.001 && n.t < frame.end - 0.001) : [];
	const hereBeat = beats.find((b) => b.id === (beatPick || here.find((n) => n.beat)?.beat));

	const seek = (i, list = frames) => {
		const f = list[i]; if (!f) return;
		setIndex(i); setBeatPick("");
		if (videoRef.current) { videoRef.current.pause(); videoRef.current.currentTime = Math.min(f.t + 0.04, (meta?.duration ?? 0) - 0.05); }
		stripRef.current?.querySelector(`[data-i="${i}"]`)?.scrollIntoView({ block: "nearest", inline: "center", behavior: "smooth" });
	};
	const goToTime = (t) => { setTab("frames"); const i = frames.findLastIndex((f) => f.t <= t + 0.001); seek(Math.max(0, i)); };
	const onTime = () => {
		const v = videoRef.current; if (!v || v.paused) return;
		const i = frames.findLastIndex((f) => f.t <= v.currentTime + 0.001);
		if (i >= 0 && i !== index) setIndex(i);
	};
	const patchNote = (noteId, patch) => update((d) => ({ ...d, notes: d.notes.map((n) => (n.id === noteId ? { ...n, ...patch, updatedAt: new Date().toISOString() } : n)) }));
	const deleteNote = (noteId) => update((d) => ({ ...d, notes: d.notes.filter((n) => n.id !== noteId) }));
	const addNote = (kind, t = frame?.t ?? 0, extra = {}) => {
		const note = { id: newId(), t, kind, text: "", beat: beatPick || here.find((n) => n.beat)?.beat || "", from: "designer", done: false, updatedAt: new Date().toISOString(), ...extra };
		update((d) => ({ ...d, notes: [...d.notes, note] }));
		return note;
	};
	const make = async (send) => {
		const message = buildScene({ meta, frame, notes: here, beat: hereBeat, fps });
		let images = [];
		try { images = [{ dataUrl: await frameDataUrl(fileUrl(id, frame.file)), name: `${meta.title} ${clock(frame.t)}.jpg` }]; } catch { /* text only */ }
		window.dispatchEvent(new CustomEvent("cozyclay:agent-panel-open"));
		window.dispatchEvent(new CustomEvent("cozyclay:agent-draft", { detail: { text: message, send, images } }));
		// The request also stays as an open note on this frame (notes.md), so Claude
		// Code can build it even when the studio's agent panel is not signed in.
		addNote("note", frame.t, { from: "designer", beat: hereBeat?.id || "", text: `MAKE THIS SCENE (request for Claude)\n${message}`, done: false });
		try { await navigator.clipboard?.writeText(message); } catch { /* clipboard is optional */ }
		setSent(send ? "Sent to Claude, saved as a note, copied. Opening the studio…" : "Put in the chat box, saved as a note, copied. Opening the studio…");
		setTimeout(() => { setSent(""); setReference({ open: false }); }, 900);
	};

	if (!doc) return <div className="rf-loading">{status || "Loading frames…"}</div>;
	const editMeta = (patch) => saveMeta(id, { ...meta, ...patch }).then(onChanged);
	const allNotes = [...notes].sort((a, b) => (a.t ?? 1e9) - (b.t ?? 1e9)).filter((n) => kindFilter === "all" || n.kind === kindFilter || (kindFilter === "claude" && n.from === "claude"));

	return (
		<div className="rf-video">
			<div className="rf-video-bar">
				<input className="rf-title" defaultValue={meta.title} onBlur={(e) => e.target.value !== meta.title && editMeta({ title: e.target.value })} aria-label="Title" />
				<input className="rf-small" defaultValue={meta.project} placeholder="Project" onBlur={(e) => e.target.value !== meta.project && editMeta({ project: e.target.value })} aria-label="Project" />
				<input className="rf-small wide" defaultValue={meta.tags.join(", ")} placeholder="Tags, comma separated" onBlur={(e) => editMeta({ tags: e.target.value.split(",").map((t) => t.trim()).filter(Boolean) })} aria-label="Tags" />
				<span className="rf-facts">{meta.ratio} · {meta.width} x {meta.height} · {meta.duration.toFixed(1)} s · {meta.fps} fps</span>
				<span className="rf-status">{status}</span>
				<div className="rf-tabs" role="tablist">
					{[["frames", "Frames"], ["board", "Board"], ["list", `All notes (${notes.length})`]].map(([k, label]) => (
						<button key={k} type="button" role="tab" aria-selected={tab === k} className={"rf-tab" + (tab === k ? " on" : "")} onClick={() => setTab(k)}>{label}</button>
					))}
				</div>
			</div>
			<div className="rf-steps">
				{STEPS.map((s) => <button key={s.id} type="button" className={"rf-chip" + (step === s.id ? " on" : "")} onClick={() => { setStep(s.id); setIndex(0); }}>{s.label}</button>)}
				<span className="rf-hint">{frames.length} frames · {meta.frames.cuts.length} scenes found (cuts and transitions)</span>
			</div>

			{tab === "frames" && frame && (
				<div className="rf-frames">
					<div className="rf-viewer">
						<video ref={videoRef} src={sourceUrl(id)} controls preload="auto" onTimeUpdate={onTime} onLoadedData={() => seek(index)} />
						<div ref={stripRef} className="rf-strip">
							{frames.map((f, i) => {
								const count = notes.filter((n) => n.t != null && n.t >= f.t - 0.001 && n.t < f.end - 0.001).length;
								return (
									<button key={f.key + f.type} type="button" data-i={i} className={"rf-thumb" + (i === index ? " on" : "") + (f.type === "cut" ? " cut" : "")} onClick={() => seek(i)}>
										<img src={fileUrl(id, f.file)} alt="" loading="lazy" />
										<span className="rf-thumb-time">{f.type === "cut" ? `Scene ${f.scene} · ` : ""}{clock(f.t)}</span>
										{count > 0 && <span className="rf-thumb-count">{count}</span>}
									</button>
								);
							})}
						</div>
					</div>
					<aside className="rf-side">
						<div className="rf-side-head">
							<strong>{clock(frame.t)} to {clock(frame.end)}</strong>
							<span>Scene {sceneAt(meta, frame.t)}{frame.type === "cut" ? " starts here (cut or transition)" : ""}</span>
						</div>
						<div className="rf-add">
							{KINDS.map((k) => <button key={k.id} type="button" className={`rf-chip k-${k.id}`} title={k.hint} onClick={() => addNote(k.id)}><FiPlus /> {k.label}</button>)}
						</div>
						<div className="rf-notes">
							{!here.length && <p className="rf-hint">No notes at this frame yet. Add what happens here: action, camera, light, transition.</p>}
							{here.map((n) => <NoteCard key={n.id} note={n} beats={beats} onChange={(p) => patchNote(n.id, p)} onDelete={() => deleteNote(n.id)} />)}
						</div>
						<div className="rf-make">
							<label>Make this scene for
								<select value={beatPick || hereBeat?.id || ""} onChange={(e) => setBeatPick(e.target.value)}>
									<option value="">Playhead (no beat)</option>
									{beats.map((b) => <option key={b.id} value={b.id}>{b.from} to {b.to} s · {b.name}</option>)}
								</select>
							</label>
							<div className="rf-make-row">
								<button type="button" className="rf-btn primary" onClick={() => make(true)} title="Claude builds this scene in the 3D space and on the timeline, with the frame and these notes"><FiSend /> Make this scene</button>
								<button type="button" className="rf-btn" onClick={() => make(false)}>Put in chat</button>
							</div>
							{sent && <p className="rf-hint">{sent}</p>}
						</div>
					</aside>
				</div>
			)}

			{tab === "board" && <ReferenceBoard id={id} frames={frames} notes={notes} board={doc.board} beats={beats} update={update} addNote={addNote} openFrame={(t) => goToTime(t)} />}

			{tab === "list" && (
				<div className="rf-list">
					<div className="rf-chips">
						{["all", "claude", ...KINDS.map((k) => k.id)].map((k) => <button key={k} type="button" className={"rf-chip" + (kindFilter === k ? " on" : "")} onClick={() => setKindFilter(k)}>{k === "all" ? "All" : k === "claude" ? "From Claude" : KINDS.find((x) => x.id === k).label}</button>)}
					</div>
					<table>
						<thead><tr><th>Time</th><th>Frame</th><th>Kind</th><th>Note</th><th>For beat</th><th>By</th></tr></thead>
						<tbody>
							{allNotes.map((n) => {
								const f = n.t == null ? null : framesFor(meta, "seconds").findLast((x) => x.t <= n.t + 0.001);
								const b = beats.find((x) => x.id === n.beat);
								return (
									<tr key={n.id} className={n.done ? "done" : ""}>
										<td><button type="button" className="rf-link" onClick={() => n.t != null && goToTime(n.t)}>{clock(n.t)}</button></td>
										<td>{f && <img src={fileUrl(id, f.file)} alt="" />}</td>
										<td><span className={`rf-kind k-${n.kind}`}>{KINDS.find((k) => k.id === n.kind)?.label}</span></td>
										<td><textarea value={n.text} rows={2} onChange={(e) => patchNote(n.id, { text: e.target.value })} /></td>
										<td>{b ? `${b.from} to ${b.to} s ${b.name}` : ""}</td>
										<td>{n.from === "claude" ? "Claude" : "You"}</td>
									</tr>
								);
							})}
						</tbody>
					</table>
				</div>
			)}
		</div>
	);
}
