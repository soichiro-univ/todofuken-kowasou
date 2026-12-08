// ===== 都道府県を壊そう！ 設定ファイル =====
// ここの数字を書き換えて保存 → ブラウザを再読み込み(F5)すると反映されます。

window.CONFIG = {
  // 県を壊すのに必要なクリック（タップ）回数。面積が大きい県ほど多くなります
  //   HP_MIN   … いちばん小さい県（香川県）の回数。どの県もこれより少なくはならない
  //   HP_MAX   … いちばん多くてもこの回数まで（北海道がだいたいここ）
  //   HP_CURVE … 面積の差をどれだけ効かせるか。0=全県同じ、0.35=標準、0.5=差が大きい
  //   今の設定の例：香川・大阪・東京 30回前後 / 静岡 51回 / 長野 62回 / 岩手 64回 / 北海道 116回
  HP_MIN: 30,
  HP_MAX: 120,
  HP_CURVE: 0.35,

  // 動画を探すフォルダ（このシステムのフォルダから見た場所）。上から順に探します。
  //   'videos/' … このシステムの中の videos フォルダ（ふつうはここ）
  //   '../'     … ひとつ上のフォルダ
  VIDEO_FOLDERS: ['videos/', '../'],

  // 動画のファイル名の候補。上から順に探して、最初に見つかったものを流します。
  // {r} はローマ字（shizuoka など）、{nn} は都道府県コード2桁（22 など）に置き換わります。
  // 「v2」がある県は v2 を優先します（例: aichi_final_v2.mp4, kanagawa_v2_final.mp4）。
  VIDEO_NAMES: ['{r}_final_v2.mp4', '{r}_v2_final.mp4', '{r}_final.mp4', '{nn}.mp4'],

  // 都道府県コード → ローマ字（ファイル名に使っている表記）
  ROMAJI: {
    1: 'hokkaido', 2: 'aomori', 3: 'iwate', 4: 'miyagi', 5: 'akita', 6: 'yamagata', 7: 'fukushima',
    8: 'ibaraki', 9: 'tochigi', 10: 'gunma', 11: 'saitama', 12: 'chiba', 13: 'tokyo', 14: 'kanagawa',
    15: 'niigata', 16: 'toyama', 17: 'ishikawa', 18: 'fukui', 19: 'yamanashi', 20: 'nagano', 21: 'gifu',
    22: 'shizuoka', 23: 'aichi', 24: 'mie', 25: 'shiga', 26: 'kyoto', 27: 'osaka', 28: 'hyogo',
    29: 'nara', 30: 'wakayama', 31: 'tottori', 32: 'shimane', 33: 'okayama', 34: 'hiroshima', 35: 'yamaguchi',
    36: 'tokushima', 37: 'kagawa', 38: 'ehime', 39: 'kochi', 40: 'fukuoka', 41: 'saga', 42: 'nagasaki',
    43: 'kumamoto', 44: 'oita', 45: 'miyazaki', 46: 'kagoshima', 47: 'okinawa'
  },

  // 動画が見つからない県で「準備中」を表示する秒数
  NO_VIDEO_SECONDS: 5,

  // 叩くのをやめて何秒たつと、県のダメージが回復し始めるか
  RECOVER_AFTER_SECONDS: 10,

  // 何秒さわられないと「待機画面（連打して壊そう！）」を出すか
  IDLE_SECONDS: 40,

  // 叩くのをやめて何秒たつと、カメラが日本全体に戻るか
  RELEASE_SECONDS: 4,

  // ひびの線の最大本数（多いほど派手だが重くなる。iPadなら80前後が目安）
  MAX_CRACKS: 80,

  // 画面の揺れの強さ（1=標準、0=揺れなし、1.5=もっと激しく）
  SHAKE: 1.0,

  // 効果音（ブラウザで合成。音声ファイル不要） true=鳴らす / false=鳴らさない
  SOUND: true,
  SOUND_VOLUME: 0.8,

  // BGM（緊張感のある重低音と心臓の鼓動。叩くほど速くなる）
  BGM: true,
  BGM_VOLUME: 0.6,

  // 動画の音量 (0〜1)
  VIDEO_VOLUME: 1.0
};

// 候補の動画パスを並べる（ここは触らなくてOK）
window.CONFIG.videoCandidates = function (code) {
  var c = window.CONFIG, r = c.ROMAJI[code], nn = String(code).padStart(2, '0'), out = [];
  if (window.VIDEO_FILES && window.VIDEO_FILES[code]) out.push('videos/' + window.VIDEO_FILES[code]);
  c.VIDEO_NAMES.forEach(function (n) {
    c.VIDEO_FOLDERS.forEach(function (dir) { out.push(dir + n.replace('{r}', r).replace('{nn}', nn)); });
  });
  return out.filter(function (v, i) { return out.indexOf(v) === i; });
};
