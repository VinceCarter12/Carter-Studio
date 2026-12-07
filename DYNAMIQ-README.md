# Carter Studio (internal fork of Carter Studio)

The app is named **Carter Studio** (designer's name, 2026-12-07). Logo: option C, the orange stage block with the white gizmo ring (`_brand/`, old frog icons kept in `_brand/old Carter Studio icons`). About reads "Made by Carter. Open source licence: AGPL-3.0." with the "Source code (AGPL)" link under it; keep the licence line, the link and the LICENSE files (the AGPL needs them). The name "Carter Studio DynamIQ" is retired (designer, 2026-12-07: "it should be under my name").

Our copy of Carter Studio 3.3.7 (AGPL, internal use only, not published). Built 2026-12-07 for previs of DynamIQ reels.
The stock install stays separate and keeps port 5180.

## Run it

Double click `dev-dynamiq.cmd` in this folder, then open http://127.0.0.1:5190/app/
(telemetry off, live hub 5194, sign-in helper 5195). In Claude Code it is the `cozyclay-dynamiq` preview.

## What we added

| Feature | Where in the app | Files |
|---|---|---|
| Timeline notes for Claude | Animation tab, top lane "Notes": click the lane to drop a note at that frame, type, then Send to Claude (Ctrl+Enter) or Put in chat. Right click a marker deletes it. Undo / Redo arrows beside the label. Orange = yours, purple = from Claude, grey = done. | `src/dynamiq/NotesLane.jsx`, `notes-store.js`, `bin/agent/dynamiq-notes-route.mjs` |
| Prompt library | Bottom dock tab "Prompts": Build it (Claude builds it in 3D and on the timeline), Put in chat, Add as note. New prompt saves to My prompts. | `src/dynamiq/PromptLibrary.jsx`, `src/dynamiq/prompt-library.json` |
| Dark mode default | Whole app (Preferences can still switch to light) | `src/theme.js` |
| Wall | Add menu and Assets > Basic: "Wall", 4 m wide, 2.5 m tall, 0.15 m thick. Scale X / Y / Z = width / height / thickness in metres. | `src/scene-objects.js`, `src/asset-pane.jsx` |
| Free move | Bottom left of the 3D view: "Free move on/off" and "Shortcuts". On: left drag on empty space looks around, W A S D move and Q / E go down / up while the mouse is over the 3D view, Shift is faster. Right drag still works. | `src/dynamiq/free-move.js`, `FreeMoveHelp.jsx`, `src/controls.jsx` |
| One gizmo for everything | Move tool on any object, camera, light or character: arrows, the three rotate rings and a white circle in the centre (drag it to move freely in the view). | `src/object-gizmo.jsx`, `src/object-gizmo-parts.js` |
| Reset path | Camera rail row: "Reset path" removes the shot's camera path. Ctrl+Z brings it back, Ctrl+Shift+Z redoes. | `src/motion/timeline.jsx` |
| No telemetry | Analytics never start | `src/analytics.js` |
| Reference page (2026-12-07) | "Reference" tab after Sculpt in the mode bar, or key 6. Home > Reference: upload many videos (button or drop), filter by project, frame, tag, search. Inside a video: Frames (video, frame strip Per second / Per scene / All, notes at the side by kind: Action, Camera, Light, Transition, Topic, Take for ours, Note; each note can be tied to one of our beats), Board (every frame and note on a free canvas: drag, pan, wheel zoom, double click for a note) and All notes (table). "Make this scene" sends Claude the frame picture, its notes and the beat's time span to build in 3D and on the timeline; the request also stays as an open note on the frame and goes to the clipboard. | `src/dynamiq/ReferencePage.jsx`, `ReferenceVideo.jsx`, `ReferenceBoard.jsx`, `reference-api.js`, `reference.css`, `bin/agent/dynamiq-reference-route.mjs`, `dynamiq-reference-media.mjs` |

## For Claude Code: reading and writing notes

- Notes live in `dynamiq-notes/<project name>.json` (the source) and `.md` (readable copy, rewritten on every save).
- Each note: `{ id, frame, text, done, from: "designer" | "claude", updatedAt }`, grouped by scene id.
- Claude can add or edit notes in the JSON (set `from: "claude"`); the open app picks the change up within 4 s.
- My prompts live in `dynamiq-notes/my-prompts.json` (`{ prompts: [{ id, title, text, frames?: [from, to], from }] }`).
  Claude can add prompts there; the Prompts tab shows them after Reload.
- Frames are at the scene's fps (24 by default).

## For Claude Code: the Reference page

- Storage: `DYNAMIQ_REFERENCE_DIR`, set by `dev-dynamiq.cmd` to `Ai generated image (storage)/Reference Board/`
  (beside this folder). One folder per video: `meta.json` (size, fps, frame lists), `seconds/` (one frame per second,
  the first frame at or after each second), `cuts/` (one frame at every scene change, ffmpeg scene score 0.28; a
  flash within 0.25 s counts once), `notes.json` (source) and `notes.md` (readable copy, rewritten on save).
  Uploads are moved in as `source.<ext>`; imported videos point at their file where it is.
- Note: `{ id, t (seconds, null = board only), kind: action|camera|light|transition|topic|take|note, text, beat, from: "designer"|"claude", done }`.
  Claude can write notes in `notes.json` (`from: "claude"`); the open page picks them up within 5 s.
- Our beats per project: `beats.json` (`{ projects: { "<project>": [{ id, from, to, name, product }] } }`).
- Open notes starting "MAKE THIS SCENE" are requests from the designer: build that scene, then tick the note done.
- Add a video already on disk: `node tools/dynamiq-ref-import.mjs "<video>" --title "..." --project "..." --tags "a,b"`.
  Re-cut frames (notes kept): `node tools/dynamiq-ref-recut.mjs [id]`. Both need `DYNAMIQ_REFERENCE_DIR` set as above.
- ffmpeg: `%LOCALAPPDATA%\Programs\ffmpeg\ffmpeg-9.1-essentials_build\bin` (or `DYNAMIQ_FFMPEG_DIR`).
- A second copy for testing runs beside the main one: `dev-dynamiq-test.cmd` (5191, live 5196, sign-in 5197).
