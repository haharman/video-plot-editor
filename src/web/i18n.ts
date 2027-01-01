const ja = {
  untitled: '無題.json', fileName: 'ファイル名', menus: { file: 'ファイル', edit: '編集', view: '表示', help: 'ヘルプ' }, selectAll: 'すべて選択', tidy: 'タイムラインを整理', chooseVersion: '版を選ぶ',
  quality: { draft: '下書き', final: '本番' }, draftHint: '下書きとして渡すときの解像度。本番は上の幅と高さになります',
  send: 'AIに渡す', working: (v: number) => `AIがV${v}を作業中`, recall: '取り戻す', restore: '巻き戻す', restoreHint: (to: number, now: number) => `編集中のV${now}の内容を、V${to}のときの状態に戻します。途中の版は残ります`, readOnly: '過去の版は閲覧のみです',
  play: '再生', pause: '停止', speed: '再生速度', speedHint: '左右にドラッグして再生速度を変更（ダブルクリックで1×）', undo: '元に戻す', redo: 'やり直す',
  add: { video: '映像を追加', subtitle: '字幕を追加', audio: '音を追加', instruction: '指示を追加' },
  type: { video: '映像', subtitle: '字幕', audio: '音', instruction: '指示' },
  newName: { video: '新しい映像', subtitle: '新しい字幕', audio: '新しい音', instruction: '' }, instructionBar: '指示',
  tabBar: '要素', tabAll: 'プロジェクト', lock: 'ロックする', unlock: 'ロックを外す', holdToUnlock: '長押しで解除',
  nothing: 'タイムラインのバーを選ぶと、ここで編集できます', many: (n: number) => `${n}本を選択中`, remove: '削除',
  content: '内容', memo: '映像の内容', audioMemo: '曲や効果音の内容、音量など', subtitle: '字幕', start: '開始', duration: '長さ', end: '終了', in: 'イン', out: 'アウト',
  inHint: '入り方の指示', outHint: '消え方の指示', dragHint: '左右にドラッグして調整（Shiftで細かく）',
  toBar: 'このバーへの指示', toRange: 'この区間への指示', write: '指示を書いてEnter',
  done: '対応済み', proposal: '採用しなかったAIの案', blocked: (v: number) => `V${v}では対応できませんでした`, inProgress: (v: number) => `V${v}で対応中`,
  overlap: '他の字幕と重なっています', empty: 'クリックした場所にバーを追加できます', splitRow: 'プレビューの高さ', splitTimeline: 'タイムラインの高さ', splitColumn: '左右の割合', timeline: 'タイムライン',
  created: (v: number) => `バージョン${v}を作成しました`, showChanges: '最新の版の変更一覧', noChanges: '前の版から変わったところはありません',
  movedTogether: (n: number) => `${n}本をまとめて移動`, added: '追加', removed: '削除', nothingThere: 'なし',
  fields: {
    text: '内容', start: '開始', duration: '長さ', 'in.duration': 'イン', 'out.duration': 'アウト', 'in.instruction': '入り方', 'out.instruction': '消え方',
    title: 'タイトル', width: '幅', height: '高さ', fps: 'fps', minLength: '最短', maxLength: '最長',
  } as Record<string, string>,
  ratio: '比率', freeRatio: '自由', noLimit: '指定なし',
  offLength: (min: number, max: number) => `指定の長さ（${min || ''}〜${max || ''}秒）から外れています`,
  colors: { accent: 'アクセントの色', video: '映像の色', subtitle: '字幕の色', audio: '音の色', instruction: '指示の色' }, otherColor: '他の色', language: '言語', importJson: '読み込み…', exportJson: '書き出し',
  badFile: 'このJSONは読み込めません', dismiss: '閉じる', shortcuts: '操作',
  keys: [
    ['Space', '再生・停止'], ['Tab', '仮画面と動画の切り替え'], ['← →', '選んだバーを0.1秒動かす'], [', .', '1コマ移動'], ['[ ]', '再生速度'],
    ['Shift+ドラッグ', '後ろのバーも一緒に動かす'], ['Alt+ドラッグ', '吸着しない'], ['Ctrl+クリック', '複数選択'], ['端をドラッグ', '選んだバーをその場で伸縮'], ['Ctrl+端をドラッグ', '選んだバー全体の縮尺を変える'], ['ダブルクリック', 'バーの始まりへ再生位置を移動'], ['長押し', 'ロックを解除'], ['Ctrl+スクロール、ピンチ', '縮尺を変える'], ['Shift+スクロール、横スワイプ', '横に動かす'], ['Ctrl+Z / Ctrl+Y', '元に戻す・やり直す'], ['Backspace', '削除'],
  ],
};
export type Words = typeof ja;

const en: Words = {
  untitled: 'untitled.json', fileName: 'File name', menus: { file: 'File', edit: 'Edit', view: 'View', help: 'Help' }, selectAll: 'Select all', tidy: 'Tidy the timeline', chooseVersion: 'Choose a version',
  quality: { draft: 'Draft', final: 'Final' }, draftHint: 'Size of a draft handed to the AI. The final one uses the width and height above',
  send: 'Hand to AI', working: (v) => `AI is working on V${v}`, recall: 'Take back', restore: 'Rewind', restoreHint: (to, now) => `Gives V${now}, the one being edited, the content of V${to}. The versions in between stay`, readOnly: 'Past versions are read-only',
  play: 'Play', pause: 'Pause', speed: 'Speed', speedHint: 'Drag sideways to change the speed (double-click for 1×)', undo: 'Undo', redo: 'Redo',
  add: { video: 'Add video', subtitle: 'Add subtitle', audio: 'Add sound', instruction: 'Add instruction' },
  type: { video: 'Video', subtitle: 'Subtitle', audio: 'Sound', instruction: 'Instruction' },
  newName: { video: 'New video', subtitle: 'New subtitle', audio: 'New sound', instruction: '' }, instructionBar: 'Instruction',
  tabBar: 'Element', tabAll: 'Project', lock: 'Lock', unlock: 'Unlock', holdToUnlock: 'Hold to unlock',
  nothing: 'Select a bar on the timeline to edit it here', many: (n) => `${n} bars selected`, remove: 'Delete',
  content: 'Content', memo: 'What the video shows', audioMemo: 'Music or effect, volume and so on', subtitle: 'Subtitle', start: 'Start', duration: 'Length', end: 'End', in: 'In', out: 'Out',
  inHint: 'How it enters', outHint: 'How it leaves', dragHint: 'Drag sideways to adjust (Shift for fine steps)',
  toBar: 'Instructions for this bar', toRange: 'Instructions for this range', write: 'Write an instruction, then Enter',
  done: 'Done', proposal: 'AI proposal not used', blocked: (v) => `Could not be done in V${v}`, inProgress: (v) => `Being handled in V${v}`,
  overlap: 'Overlaps another subtitle', empty: 'Click anywhere to add a bar', splitRow: 'Preview height', splitTimeline: 'Timeline height', splitColumn: 'Width split', timeline: 'Timeline',
  created: (v) => `Version ${v} is ready`, showChanges: 'Changes in the newest version', noChanges: 'Nothing changed since the version before',
  movedTogether: (n) => `${n} bars moved together`, added: 'Added', removed: 'Removed', nothingThere: 'none',
  fields: {
    text: 'Content', start: 'Start', duration: 'Length', 'in.duration': 'In', 'out.duration': 'Out', 'in.instruction': 'Entrance', 'out.instruction': 'Exit',
    title: 'Title', width: 'Width', height: 'Height', fps: 'fps', minLength: 'Shortest', maxLength: 'Longest',
  },
  ratio: 'Shape', freeRatio: 'Free', noLimit: 'Any',
  offLength: (min, max) => `Outside the required length (${min || 0} to ${max || 'any'} s)`,
  colors: { accent: 'Accent colour', video: 'Video colour', subtitle: 'Subtitle colour', audio: 'Sound colour', instruction: 'Instruction colour' }, otherColor: 'Other colour', language: 'Language', importJson: 'Import…', exportJson: 'Export',
  badFile: 'This JSON cannot be imported', dismiss: 'Dismiss', shortcuts: 'Controls',
  keys: [
    ['Space', 'Play or pause'], ['Tab', 'Switch between preview and video'], ['← →', 'Nudge selected bars by 0.1 s'], [', .', 'Step one frame'], ['[ ]', 'Playback speed'],
    ['Shift+drag', 'Move everything after it too'], ['Alt+drag', 'Do not snap'], ['Ctrl+click', 'Select several'], ['Drag an edge', 'Resize the selected bars in place'], ['Ctrl+drag an edge', 'Scale the selection as a whole'], ['Double click', 'Go to the start of a bar'], ['Long press', 'Unlock a bar'], ['Ctrl+scroll, pinch', 'Zoom the timeline'], ['Shift+scroll, sideways swipe', 'Scroll sideways'], ['Ctrl+Z / Ctrl+Y', 'Undo and redo'], ['Backspace', 'Delete'],
  ],
};

export const WORDS = { ja, en };
