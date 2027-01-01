# video-plot-editor

[日本語](README.ja.md)

Let an AI draft a video plot, adjust it yourself on a timeline, and have the AI rework only what you changed.

> **Work in progress.** The plot format, diff, merge, local server and `plot` command work and are tested. The editor screen is not built yet.

## The loop

1. The AI writes a draft plot as JSON.
2. You adjust timing, subtitles and instructions on a timeline.
3. You hand the version over. The AI reads only the diff and your instructions, then renders a video.
4. You compare the video with your plot, and go again.

A version is a plot and the video made from it. You can keep editing while the AI works: your edits become the next version, and where both of you changed the same thing, yours wins.

## Try the command line

Needs Node 22.18 or later, and Git.

```sh
git clone https://github.com/haharman/video-plot-editor
cd video-plot-editor
npm install
npm test
node src/cli.ts --help
```

`plot diff` is what the AI works from:

```
v2 -> v3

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
