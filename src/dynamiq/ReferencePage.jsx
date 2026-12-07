// DynamIQ Reference page: Home > Reference > video. A full page over the
// studio: a library of reference videos (upload many, filter), and inside a
// video every frame (per second, per scene, or all) with notes at the side,
// a free board to drag frames and notes around, and a list of all notes.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { FiChevronRight, FiFilm, FiRefreshCw, FiSearch, FiUploadCloud, FiX } from "react-icons/fi";
import { fileUrl, listVideos, setReference, uploadVideo, useReferenceState } from "./reference-api.js";
import ReferenceVideo from "./ReferenceVideo.jsx";
import "./reference.css";

function Uploads({ jobs }) {
	if (!jobs.length) return null;
	return (
		<div className="rf-uploads">
			{jobs.map((job) => (
				<div key={job.key} className={"rf-upload " + job.state}>
					<span className="rf-upload-name">{job.name}</span>
					<span className="rf-upload-state">{job.state === "sending" ? `Uploading ${Math.round(job.progress * 100)}%` : job.state === "cutting" ? "Cutting frames…" : job.state === "done" ? "Added" : job.error}</span>
					<span className="rf-upload-bar" style={{ width: `${(job.state === "sending" ? job.progress : 1) * 100}%` }} />
				</div>
			))}
		</div>
	);
}

function Library({ data, reload, onOpen }) {
	const [query, setQuery] = useState("");
	const [project, setProject] = useState("all");
	const [ratio, setRatio] = useState("all");
	const [tag, setTag] = useState("");
	const [jobs, setJobs] = useState([]);
	const [drag, setDrag] = useState(false);
	const inputRef = useRef(null);
	const videos = useMemo(() => data?.videos ?? [], [data]);
	const projects = useMemo(() => [...new Set(videos.map((v) => v.project).filter(Boolean))].sort(), [videos]);
	const ratios = useMemo(() => [...new Set(videos.map((v) => v.ratio))].sort(), [videos]);
	const tags = useMemo(() => [...new Set(videos.flatMap((v) => v.tags))].sort(), [videos]);
	const needle = query.trim().toLowerCase();
	const shown = videos.filter((v) => (project === "all" || v.project === project) && (ratio === "all" || v.ratio === ratio)
		&& (!tag || v.tags.includes(tag)) && (!needle || `${v.title} ${v.project} ${v.tags.join(" ")} ${v.originalName}`.toLowerCase().includes(needle)));

	const send = useCallback(async (files) => {
		const list = [...files].filter((f) => f.type.startsWith("video/") || /\.(mp4|mov|webm|m4v|mkv)$/i.test(f.name));
		const target = project === "all" ? "" : project;
		for (const file of list) {
			const key = `${file.name}-${Date.now()}-${Math.random()}`;
			setJobs((all) => [...all, { key, name: file.name, state: "sending", progress: 0 }]);
			const patch = (next) => setJobs((all) => all.map((j) => (j.key === key ? { ...j, ...next } : j)));
			try {
				await uploadVideo(file, { project: target }, (p) => patch({ progress: p, state: p >= 1 ? "cutting" : "sending" }));
				patch({ state: "done" });
				reload();
			} catch (error) { patch({ state: "error", error: error.message }); }
		}
	}, [project, reload]);

	return (
		<div className={"rf-library" + (drag ? " drag" : "")}
			onDragOver={(e) => { if (e.dataTransfer.types.includes("Files")) { e.preventDefault(); setDrag(true); } }}
			onDragLeave={(e) => { if (e.currentTarget === e.target) setDrag(false); }}
			onDrop={(e) => { e.preventDefault(); setDrag(false); send(e.dataTransfer.files); }}>
			<aside className="rf-filters">
				<button type="button" className="rf-btn primary wide" onClick={() => inputRef.current?.click()}><FiUploadCloud /> Upload videos</button>
				<input ref={inputRef} type="file" accept="video/*,.mp4,.mov,.webm,.m4v,.mkv" multiple hidden onChange={(e) => { send(e.target.files); e.target.value = ""; }} />
				<p className="rf-hint">Or drop videos anywhere on this page. Many at once is fine. New videos go to the project picked below.</p>
				<label className="rf-search"><FiSearch /><input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search title, tag, project" /></label>
				<h4>Project</h4>
				<div className="rf-chips">
					{["all", ...projects].map((p) => <button key={p} type="button" className={"rf-chip" + (project === p ? " on" : "")} onClick={() => setProject(p)}>{p === "all" ? "All projects" : p}</button>)}
				</div>
				<h4>Frame</h4>
				<div className="rf-chips">
					{["all", ...ratios].map((r) => <button key={r} type="button" className={"rf-chip" + (ratio === r ? " on" : "")} onClick={() => setRatio(r)}>{r === "all" ? "Any" : r}</button>)}
				</div>
				<h4>Tags</h4>
				<div className="rf-chips">
					{tags.map((t) => <button key={t} type="button" className={"rf-chip" + (tag === t ? " on" : "")} onClick={() => setTag(tag === t ? "" : t)}>{t}</button>)}
					{!tags.length && <span className="rf-hint">No tags yet</span>}
				</div>
				<p className="rf-hint rf-dir" title={data?.dir}>Saved in Ai generated image (storage) / Reference Board</p>
			</aside>
			<section className="rf-grid-wrap">
				<div className="rf-grid-head">
					<strong>{shown.length} of {videos.length} videos</strong>
					<button type="button" className="rf-icon" title="Reload" onClick={reload}><FiRefreshCw /></button>
				</div>
				<Uploads jobs={jobs} />
				<div className="rf-grid">
					{shown.map((v) => (
						<button key={v.id} type="button" className="rf-card" onClick={() => onOpen(v.id)}>
							<span className={"rf-card-thumb r" + v.ratio.replace(":", "x")}><img src={fileUrl(v.id, v.poster)} alt="" loading="lazy" /><span className="rf-card-time">{v.duration.toFixed(1)} s</span></span>
							<span className="rf-card-title">{v.title}</span>
							<span className="rf-card-meta">{v.ratio} · {v.secondsCount} frames · {v.cutsCount} scenes · {v.noteCount} notes{v.claudeNotes ? ` (${v.claudeNotes} Claude)` : ""}</span>
							<span className="rf-card-tags">{v.project && <em>{v.project}</em>}{v.tags.map((t) => <i key={t}>{t}</i>)}</span>
						</button>
					))}
					{!shown.length && <div className="rf-empty"><FiFilm size={28} /><p>No videos here. Upload or drop reference videos to start.</p></div>}
				</div>
			</section>
		</div>
	);
}

export default function ReferencePage() {
	const { open, videoId } = useReferenceState();
	const [data, setData] = useState(null);
	const [error, setError] = useState("");
	const reload = useCallback(() => { listVideos().then((d) => { setData(d); setError(""); }).catch((e) => setError(e.message)); }, []);
	useEffect(() => { if (open) reload(); }, [open, reload]);
	useEffect(() => {
		if (!open) return undefined;
		const onKey = (e) => { if (e.key === "Escape" && !e.target.matches?.("input, textarea, select")) { if (videoId) setReference({ videoId: null }); else setReference({ open: false }); } };
		window.addEventListener("keydown", onKey);
		return () => window.removeEventListener("keydown", onKey);
	}, [open, videoId]);
	if (!open) return null;
	const current = data?.videos?.find((v) => v.id === videoId);
	return createPortal(
		// Keys typed here never reach the studio's shortcuts.
		<div className="rf-page" data-testid="dynamiq-reference" onKeyDown={(e) => e.stopPropagation()} onKeyUp={(e) => e.stopPropagation()}>
			<header className="rf-top">
				<nav className="rf-crumbs" aria-label="Breadcrumb">
					<button type="button" onClick={() => setReference({ open: false })}>Home</button><FiChevronRight />
					<button type="button" className={videoId ? "" : "here"} onClick={() => setReference({ videoId: null })}>Reference</button>
					{videoId && <><FiChevronRight /><span className="here">{current?.title || "Video"}</span></>}
				</nav>
				<button type="button" className="rf-icon" title="Back to the studio (Esc)" onClick={() => setReference({ open: false })}><FiX /></button>
			</header>
			{error && <div className="rf-error">Could not reach the Reference server: {error}. Restart dev-dynamiq.cmd.</div>}
			{videoId ? <ReferenceVideo id={videoId} onChanged={reload} /> : <Library data={data} reload={reload} onOpen={(id) => setReference({ videoId: id })} />}
		</div>,
		document.body,
	);
}
