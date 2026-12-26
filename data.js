/**
 * 「貴方の確率」診断データ定義ファイル
 *
 * 【実データ（LINEリサーチ・公的統計等）への差し替え手順】
 * 1. 各質問の options 配列内にある rate（割合：%）を実データの数値に書き換えてください。
 *    - 小数（例：62.5）もそのまま指定できます。
 *    - 確率計算の整合性を保つため、各質問の rate の合計が 100 になるように調整することを推奨します。
 * 2. 各質問の sourceNote に、調査元・調査年・サンプル数などの出典メモを記載してください。
 * 3. すべての質問を実データに差し替えたら、isProvisionalData を false に変更し、
 *    必要に応じて provisionalNotice の文言を更新または空文字にしてください。
 *
 * ※ GitHub Pages だけでなくローカルファイル直開き（file://）でも動作するよう、
 *    ES Modules（export）ではなくグローバル定数として定義しています。
 */
const DIAGNOSIS_DATA = {
  // 仮データ（暫定値）を使用しているかどうか
  isProvisionalData: true,

  // 画面上に表示する仮データの注記
  provisionalNotice: '※現在の数値は仮データ（暫定値）をもとに計算しています。',

  // 全8問の質問データ
  questions: [
    {
      id: 'smartphone_os',
      category: 'スマホのOS',
      question: 'ふだん使っている\nスマホのOSは？',
      sourceNote: '仮データ（暫定値）：国内のスマホ利用傾向を参考にした仮の割合です。実データ（総務省・各種リサーチ等）へ差し替えてご利用ください。',
      options: [
        { id: 'iphone', label: 'iPhone（iOS）', rate: 62 },
        { id: 'android', label: 'Android', rate: 37 },
        { id: 'other', label: 'その他・持っていない', rate: 1 }
      ]
    },
    {
      id: 'dominant_hand',
      category: '利き手',
      question: 'あなたの利き手は\nどれ？',
      sourceNote: '仮データ（暫定値）：一般的な利き手の分布をイメージした仮の割合です。実データへ差し替えてご利用ください。',
      options: [
        { id: 'right', label: '右利き', rate: 89 },
        { id: 'left', label: '左利き', rate: 9 },
        { id: 'both', label: '両利き', rate: 2 }
      ]
    },
    {
      id: 'eating_order',
      category: '定食の食べ順',
      question: '定食を食べるときの\n食べ順は？',
      sourceNote: '仮データ（暫定値）：日常の食習慣をイメージした仮の割合です。実データ（LINEリサーチ等）へ差し替えてご利用ください。',
      options: [
        { id: 'triangle', label: '三角食べ（バランスよく）', rate: 52 },
        { id: 'favorite_last', label: '好きなものを最後に残す', rate: 24 },
        { id: 'favorite_first', label: '好きなものを先に食べる', rate: 16 },
        { id: 'one_by_one', label: 'ばっかり食べ（1品ずつ完食）', rate: 8 }
      ]
    },
    {
      id: 'bathing_style',
      category: '入浴スタイル',
      question: 'ふだんのお風呂は\nどっち派？',
      sourceNote: '仮データ（暫定値）：普段の入浴スタイルを想定した仮の割合です。実データへ差し替えてご利用ください。',
      options: [
        { id: 'bath', label: '湯船に浸かる派', rate: 58 },
        { id: 'shower', label: 'シャワーのみ派', rate: 42 }
      ]
    },
    {
      id: 'curry_style',
      category: 'カレーの食べ方',
      question: 'カレーライスは\nどう食べる？',
      sourceNote: '仮データ（暫定値）：カレーの食べ方の好みを想定した仮の割合です。実データへ差し替えてご利用ください。',
      options: [
        { id: 'no_mix', label: '混ぜずに食べる', rate: 65 },
        { id: 'little_mix', label: '端から少しずつ混ぜる', rate: 21 },
        { id: 'full_mix', label: '最初にしっかり混ぜる', rate: 14 }
      ]
    },
    {
      id: 'umbrella_style',
      category: '傘の選び方',
      question: '雨の日によく使う\n傘はどれ？',
      sourceNote: '仮データ（暫定値）：雨の日の傘選びを想定した仮の割合です。実データへ差し替えてご利用ください。',
      options: [
        { id: 'proper', label: 'ちゃんとした長傘派', rate: 54 },
        { id: 'vinyl', label: 'ビニール傘派', rate: 29 },
        { id: 'folding', label: '折りたたみ傘派', rate: 17 }
      ]
    },
    {
      id: 'favorite_season',
      category: '好きな季節',
      question: 'いちばん好きな\n季節は？',
      sourceNote: '仮データ（暫定値）：季節の好みを想定した仮の割合です。実データへ差し替えてご利用ください。',
      options: [
        { id: 'spring', label: '春', rate: 34 },
        { id: 'autumn', label: '秋', rate: 33 },
        { id: 'summer', label: '夏', rate: 18 },
        { id: 'winter', label: '冬', rate: 15 }
      ]
    },
    {
      id: 'sleep_light',
      category: '寝るときの明るさ',
      question: '寝るときのお部屋の\n明るさは？',
      sourceNote: '仮データ（暫定値）：就寝時の照明習慣を想定した仮の割合です。実データへ差し替えてご利用ください。',
      options: [
        { id: 'dark', label: '真っ暗', rate: 64 },
        { id: 'dim', label: '豆電球・間接照明', rate: 29 },
        { id: 'bright', label: '明るいまま', rate: 7 }
      ]
    }
  ]
};
