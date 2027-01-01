# video-plot-editor

[English](README.md)

AIが書いた動画プロットのたたき台をタイムラインで直し、変えたところだけをAIに作り直させるためのエディタです。

![エディタ画面。プレビュー、タイムライン、入力欄。前回の動画から変えたところだけに色が付く](docs/editor.jpg)

> **開発中です。** エディタ画面と `plot` コマンドは動作します。作業の流れを自動で回すClaude Codeのスキル、オンラインのデモ、このツールで作った動画の実例はこれからです。

## 作業の流れ

1. AIがプロットのたたき台をJSONで書く
2. 人間がタイムラインで、タイミング・字幕・指示を調整する
3. その版をAIに渡す。AIは差分と指示だけを読み、動画を作る
4. 動画とプロットを見比べて、2に戻る

版は、プロットとそこから作られた動画の組です。AIの作業中も編集を続けられ、その編集は次の版になります。同じ箇所を両方が変えた場合は、人間の編集を優先します。

## 試す

Node 22.18以降とGitが必要です。

```sh
git clone https://github.com/haharman/video-plot-editor
cd video-plot-editor
npm install
npm run build
node src/cli.ts init my-video
node src/cli.ts open my-video
```

http://localhost:5177 を開きます。タイムラインの空いている場所をクリックするとバーを追加できます。ほかの操作は「ヘルプ」メニューに載っています。新しい版が届くと、変更点を前後の位置とともに一覧で表示します。画面は日本語と英語に対応しています。

プロジェクトは、`plot.json` と専用のGitリポジトリを持つ普通のフォルダです。版はGitのタグとして残り、動画ファイルはGitに入れません。

AIが使うコマンドの一覧は `node src/cli.ts --help` で表示できます。

## ライセンス

[MIT](LICENSE)
