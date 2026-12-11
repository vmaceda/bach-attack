# BACH ATTACK! — Parked Items & Unresolved Environment Limits

## 1. Angry Kiwi Commentator Voice MP3s via `audio-studio` MCP (`sfx/*.mp3`)
- **Requested:** Use `audio-studio` MCP to generate loud, angry Kiwi-accent commentator voice clips replacing the optional `sfx/*.mp3` files (`double-kill.mp3`, `multi-kill.mp3`, `unstoppable.mp3`, `dominating.mp3`, `you-have-won-the-match.mp3`).
- **Observed Tool Behavior:**
  - `audio-studio:generate_song` returned `status: "error"`, `Missing audiocpp_cli.exe. Install or repair YuE2 with: uvx --python 3.11 --torch-backend cu126 audio-studio-mcp song-setup --profile fast`.
  - `audio-studio:generate_audio` runs Stable Audio 3 for non-vocal instrumental BGM and SFX only (explicitly disallows spoken vocals).
  - `ffmpeg` is not installed on `PATH` to transcode WAV/OGG outputs to MP3.
- **Resolution & Fallback:** Kept existing optional `sfx/*.mp3` compatible while replacing all commentator text in `source/src/commentator.js` with Kiwi callouts (`PAIR OF 'EM!`, `TRIPLE SORT!`, `ABSOLUTE SCENES!`, `TOO GOOD, BRO!`, `TAKEN THE CUP!`) and wiring a high-energy `en-NZ` `speechSynthesis` shouted fallback whenever MP3 playback fails or `sfx/` is absent. If YuE2 (`song-setup`) + `ffmpeg` are installed later, the 5 clips can be generated cleanly without any code changes.

## 2. Rejected Recommendations (Honouring `DECISIONS.md`)
- **R12 (Shaggy Shaman):** Explicitly kept unchanged (flax cloak, jade aura, `KAWHAKI SPIRITS!`, `POUNAMU SHIELD!`).
- **Bazza rename/re-theme:** Explicitly kept Bazza's name and outfit unchanged.
- **Process branch:** Committed & pushed directly to `main` with `iter-1`, `iter-2`, `iter-3` tags.
