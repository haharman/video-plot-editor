const ja = {
  untitled: '無題のプロット', draft: '下書き', older: '以前の版', mock: '仮画面', videoOf: (v: number) => `v${v}の動画`, noVideo: '動画はまだありません',
  send: 'AIに渡す', working: (v: number) => `AIがv${v}を作業中`, recall: '取り戻す', restore: 'この版を下書きに戻す', readOnly: '過去の版は閲覧のみです',
  play: '再生', pause: '停止', speed: '再生速度', slower: '遅く', faster: '速く', undo: '元に戻す', redo: 'やり直す', menu: 'メニュー',
  add: { video: '映像を追加', subtitle: '字幕を追加', instruction: '指示を追加' },
  newName: { video: '新しい映像', subtitle: '新しい字幕', instruction: '' }, instructionBar: '指示',
  tabBar: '数値と指示', tabAll: '全体への指示', lock: 'ロックする', unlock: 'ロックを外す', lockedNote: 'ロック中です。編集できず、AIも変更しません',
  nothing: 'タイムラインのバーを選ぶと、ここで編集できます', many: (n: number) => `${n}本を選択中`, remove: '削除',
  name: '名前', memo: '映像の内容', subtitle: '字幕', start: '開始', duration: '長さ', end: '終了', in: 'イン', out: 'アウト',
  inHint: '入り方の指示', outHint: '消え方の指示', dragHint: '左右にドラッグして調整（Shiftで細かく）',
  toBar: 'このバーへの指示', toRange: 'この区間への指示', write: '指示を書いてEnter', writeAll: '動画全体への指示を書いてEnter', allNote: '動画全体に関わる指示です',
  done: '対応済み', proposal: '採用しなかったAIの案', blocked: (v: number) => `v${v}では対応できませんでした`, inProgress: (v: number) => `v${v}で対応中`,
  overlap: '他の字幕と重なっています', empty: 'ダブルクリックでバーを追加', splitRow: '上下の割合', splitColumn: '左右の割合', timeline: 'タイムライン',
  changeColor: '変更の色', lockColor: 'ロックの色', otherColor: '他の色', language: '言語', importJson: 'JSONを読み込む', exportJson: 'JSONを書き出す',
  badFile: 'このJSONは読み込めません', dismiss: '閉じる', shortcuts: '操作',
  keys: [
    ['Space', '再生・停止'], ['Tab', '仮画面と動画の切り替え'], ['← →', '選んだバーを0.1秒動かす'], [', .', '1コマ移動'], ['[ ]', '再生速度'],
    ['Shift+ドラッグ', '後ろのバーも一緒に動かす'], ['Alt+ドラッグ', '吸着しない'], ['Ctrl+クリック', '複数選択'], ['Shift+スクロール、ピンチ', '縮尺を変える'], ['Ctrl+Z / Ctrl+Y', '元に戻す・やり直す'], ['Delete', '削除'],
  ],
};
export type Words = typeof ja;

const en: Words = {
  untitled: 'Untitled plot', draft: 'draft', older: 'Older', mock: 'Preview', videoOf: (v) => `v${v} video`, noVideo: 'No video yet',
  send: 'Hand to AI', working: (v) => `AI is working on v${v}`, recall: 'Take back', restore: 'Restore as draft', readOnly: 'Past versions are read-only',
  play: 'Play', pause: 'Pause', speed: 'Speed', slower: 'Slower', faster: 'Faster', undo: 'Undo', redo: 'Redo', menu: 'Menu',
  add: { video: 'Add video', subtitle: 'Add subtitle', instruction: 'Add instruction' },
  newName: { video: 'New video', subtitle: 'New subtitle', instruction: '' }, instructionBar: 'Instruction',
  tabBar: 'Values and instructions', tabAll: 'Whole video', lock: 'Lock', unlock: 'Unlock', lockedNote: 'Locked. Neither you nor the AI can change it',
  nothing: 'Select a bar on the timeline to edit it here', many: (n) => `${n} bars selected`, remove: 'Delete',
  name: 'Name', memo: 'What the video shows', subtitle: 'Subtitle', start: 'Start', duration: 'Length', end: 'End', in: 'In', out: 'Out',
  inHint: 'How it enters', outHint: 'How it leaves', dragHint: 'Drag sideways to adjust (Shift for fine steps)',
  toBar: 'Instructions for this bar', toRange: 'Instructions for this range', write: 'Write an instruction, then Enter', writeAll: 'Write an instruction for the whole video, then Enter', allNote: 'These apply to the whole video',
  done: 'Done', proposal: 'AI proposal not used', blocked: (v) => `Could not be done in v${v}`, inProgress: (v) => `Being handled in v${v}`,
  overlap: 'Overlaps another subtitle', empty: 'Double-click to add a bar', splitRow: 'Height split', splitColumn: 'Width split', timeline: 'Timeline',
  changeColor: 'Colour of changes', lockColor: 'Colour of locks', otherColor: 'Other colour', language: 'Language', importJson: 'Import JSON', exportJson: 'Export JSON',
  badFile: 'This JSON cannot be imported', dismiss: 'Dismiss', shortcuts: 'Controls',
  keys: [
    ['Space', 'Play or pause'], ['Tab', 'Switch between preview and video'], ['← →', 'Nudge selected bars by 0.1 s'], [', .', 'Step one frame'], ['[ ]', 'Playback speed'],
    ['Shift+drag', 'Move everything after it too'], ['Alt+drag', 'Do not snap'], ['Ctrl+click', 'Select several'], ['Shift+scroll, pinch', 'Zoom the timeline'], ['Ctrl+Z / Ctrl+Y', 'Undo and redo'], ['Delete', 'Delete'],
  ],
};

export const WORDS = { ja, en };
