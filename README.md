# video-plot-editor

[日本語](README.ja.md)

Let an AI draft a video plot, adjust it yourself on a timeline, and have the AI rework only what you changed.

![The editor: preview, timeline and input panel. Each kind of bar has its colour: lighter where it changed since the last video, darker where it is locked.](docs/editor.jpg)

> **Work in progress.** The editor and the `plot` command work. Still to come: a Claude Code skill that runs the loop for you, an online demo, and a sample video made with this tool.

## The loop

1. The AI writes a draft plot as JSON.
2. You adjust timing, subtitles, sound and instructions on a timeline.
3. You hand the version over, as a small, quick draft or as the final video. The AI reads only the diff and your instructions, then renders it. You can also ask for a revised plot only, without a video.
4. The video comes back with what changed and with the AI's questions. It did not wait for answers: it says what it assumed, and you only answer where you want something else.
5. You compare the video with your plot, and go again.

A version is a plot and the video made from it. You can keep editing while the AI works: your edits become the next version, and where both of you changed the same thing, yours wins. Only while the AI rewrites the plot itself, the editor holds editing back until you choose to go on.

## Try it

Needs Node 22.18 or later, and Git.

```sh
git clone https://github.com/haharman/video-plot-editor
cd video-plot-editor
npm install
npm run build
node src/cli.ts init my-video
node src/cli.ts open my-video
```

Then open http://localhost:5177. Click an empty spot on the timeline to add a bar; the Help menu lists the other controls. When a new version arrives, a panel lists every change as before and after on one time scale. The editor is in English and Japanese.

Your project is a plain folder with `plot.json` and its own Git repository. Each version is a Git tag, and video files are left out of Git.

## What the AI reads

**Hand to AI** fixes the version and copies a prompt. Paste it into Claude Code, which then reads the diff and how to deliver. After delivering it waits for the next version, so as long as you leave it open, the next one starts without pasting. The top right of the editor shows whether your version has been read. `node src/cli.ts --help` lists the commands for the AI.

`plot diff` is what the AI works from:

```
v2 -> v3
Render: draft 960x540

Changes
- all 2 bars from 6.0s on moved together: +2.0s
- b video "Gameplay": duration 4.0s -> 6.0s

Instructions
- i1 (whole video): Faster overall
- i2 (b video "Gameplay"): Closer

Unchanged: 1 bar(s)
```

## License

[MIT](LICENSE)
