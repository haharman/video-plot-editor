# video-plot-editor

[English](README.md)

AIが書いた動画プロットのたたき台をタイムラインで直し、変えたところだけをAIに作り直させるためのエディタです。

> **開発中です。** プロットの形式、差分、統合、ローカルサーバー、`plot` コマンドは動作し、テストもあります。エディタ画面はまだありません。

## 作業の流れ

1. AIがプロットのたたき台をJSONで書く
2. 人間がタイムラインで、タイミング・字幕・指示を調整する
3. その版をAIに渡す。AIは差分と指示だけを読み、動画を作る
4. 動画とプロットを見比べて、2に戻る

版は、プロットとそこから作られた動画の組です。AIの作業中も編集を続けられ、その編集は次の版になります。同じ箇所を両方が変えた場合は、人間の編集を優先します。

## コマンドを試す

Node 22.18以降とGitが必要です。

```sh
git clone https://github.com/haharman/video-plot-editor
cd video-plot-editor
npm install
npm test
node src/cli.ts --help
```

## ライセンス

[MIT](LICENSE)
