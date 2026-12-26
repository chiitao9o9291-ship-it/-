/* ==========================================================================
   スライド脱出パズル メインスクリプト（完全オフライン動作）
   機能：
   - BFS検証済みの全30ステージ（初級・中級・上級）
   - Pointer Events による滑らかな指ドラッグ＆当たり判定＆マス吸着
   - 現在盤面からの幅優先探索（BFS）ヒント表示
   - 回数無制限の「1手戻す」と「最初からやり直す」
   - localStorage による進捗・ベスト記録の自動保存
   - Service Worker 登録（PWA・機内モード対応）
   ※ 外出先でも安心して使えるよう、効果音は一切鳴らしません。
   ========================================================================== */

'use strict';

/* --------------------------------------------------------------------------
   基本定数と設定
   -------------------------------------------------------------------------- */

// 盤面のサイズ（6×6）と、赤いメインブロックが通る行（3行目 = 0始まりで2）
const BOARD_SIZE = 6;
const TARGET_ROW = 2;
const EXIT_COL = 4; // 長さ2の横ブロックが右端（4,5列目）に到達したらクリア

// 進捗保存用の localStorage キー
const STORAGE_KEY = 'slide_escape_puzzle_save_v1';

// 難易度の日本語表示ラベル
const LEVEL_INFO = {
  beginner: { label: '初級', badgeClass: 'level-beginner' },
  intermediate: { label: '中級', badgeClass: 'level-intermediate' },
  advanced: { label: '上級', badgeClass: 'level-advanced' }
};

// 邪魔ブロック用のカラーバリエーション数（style.css の theme-0〜5 に対応）
const OBSTACLE_THEME_COUNT = 6;

/* --------------------------------------------------------------------------
   全30ステージデータ（初級10問・中級10問・上級10問）
   ※ すべて幅優先探索（BFS）により「重なりなし」「はみ出しなし」「クリア可能」を検証済み。
   ※ 各ステージの blocks[0] が必ず3行目の赤いメインブロック（dir:"h", len:2, r:2）です。
   -------------------------------------------------------------------------- */
const STAGES = [
  // ステージ 1（初級・最短 3 手）
  { id: 1, level: 'beginner', minMoves: 3, blocks: [{ dir: 'h', len: 2, r: 2, c: 2 }, { dir: 'v', len: 2, r: 2, c: 5 }, { dir: 'v', len: 2, r: 1, c: 4 }] },
  // ステージ 2（初級・最短 3 手）
  { id: 2, level: 'beginner', minMoves: 3, blocks: [{ dir: 'h', len: 2, r: 2, c: 1 }, { dir: 'h', len: 3, r: 0, c: 3 }, { dir: 'h', len: 2, r: 4, c: 3 }, { dir: 'v', len: 2, r: 2, c: 3 }] },
  // ステージ 3（初級・最短 4 手）
  { id: 3, level: 'beginner', minMoves: 4, blocks: [{ dir: 'h', len: 2, r: 2, c: 0 }, { dir: 'v', len: 3, r: 1, c: 5 }, { dir: 'h', len: 2, r: 4, c: 4 }, { dir: 'v', len: 2, r: 2, c: 2 }] },
  // ステージ 4（初級・最短 5 手）
  { id: 4, level: 'beginner', minMoves: 5, blocks: [{ dir: 'h', len: 2, r: 2, c: 0 }, { dir: 'h', len: 3, r: 5, c: 2 }, { dir: 'v', len: 3, r: 0, c: 2 }, { dir: 'h', len: 3, r: 3, c: 2 }, { dir: 'h', len: 3, r: 4, c: 2 }] },
  // ステージ 5（初級・最短 5 手）
  { id: 5, level: 'beginner', minMoves: 5, blocks: [{ dir: 'h', len: 2, r: 2, c: 0 }, { dir: 'v', len: 2, r: 2, c: 3 }, { dir: 'v', len: 2, r: 2, c: 2 }, { dir: 'v', len: 2, r: 4, c: 2 }, { dir: 'h', len: 2, r: 1, c: 1 }, { dir: 'v', len: 2, r: 2, c: 4 }] },
  // ステージ 6（初級・最短 6 手）
  { id: 6, level: 'beginner', minMoves: 6, blocks: [{ dir: 'h', len: 2, r: 2, c: 0 }, { dir: 'h', len: 2, r: 4, c: 3 }, { dir: 'h', len: 2, r: 3, c: 3 }, { dir: 'h', len: 2, r: 5, c: 3 }, { dir: 'v', len: 3, r: 0, c: 3 }, { dir: 'v', len: 2, r: 2, c: 2 }] },
  // ステージ 7（初級・最短 6 手）
  { id: 7, level: 'beginner', minMoves: 6, blocks: [{ dir: 'h', len: 2, r: 2, c: 1 }, { dir: 'v', len: 2, r: 2, c: 5 }, { dir: 'h', len: 3, r: 4, c: 3 }, { dir: 'v', len: 2, r: 4, c: 0 }, { dir: 'v', len: 2, r: 2, c: 3 }, { dir: 'h', len: 2, r: 0, c: 2 }, { dir: 'h', len: 3, r: 3, c: 0 }, { dir: 'h', len: 2, r: 1, c: 3 }, { dir: 'h', len: 2, r: 1, c: 1 }] },
  // ステージ 8（初級・最短 7 手）
  { id: 8, level: 'beginner', minMoves: 7, blocks: [{ dir: 'h', len: 2, r: 2, c: 0 }, { dir: 'h', len: 2, r: 1, c: 2 }, { dir: 'v', len: 2, r: 4, c: 2 }, { dir: 'v', len: 2, r: 2, c: 2 }, { dir: 'h', len: 2, r: 4, c: 4 }, { dir: 'v', len: 2, r: 1, c: 5 }, { dir: 'h', len: 2, r: 3, c: 4 }, { dir: 'h', len: 3, r: 0, c: 2 }] },
  // ステージ 9（初級・最短 8 手）
  { id: 9, level: 'beginner', minMoves: 8, blocks: [{ dir: 'h', len: 2, r: 2, c: 0 }, { dir: 'v', len: 2, r: 3, c: 5 }, { dir: 'v', len: 2, r: 2, c: 2 }, { dir: 'h', len: 3, r: 1, c: 3 }, { dir: 'h', len: 3, r: 4, c: 2 }, { dir: 'v', len: 2, r: 0, c: 2 }] },
  // ステージ 10（初級・最短 8 手）
  { id: 10, level: 'beginner', minMoves: 8, blocks: [{ dir: 'h', len: 2, r: 2, c: 1 }, { dir: 'h', len: 3, r: 1, c: 3 }, { dir: 'v', len: 2, r: 2, c: 5 }, { dir: 'h', len: 2, r: 0, c: 4 }, { dir: 'v', len: 2, r: 0, c: 1 }, { dir: 'v', len: 2, r: 4, c: 5 }, { dir: 'h', len: 2, r: 0, c: 2 }, { dir: 'v', len: 3, r: 2, c: 3 }] },

  // ステージ 11（中級・最短 9 手）
  { id: 11, level: 'intermediate', minMoves: 9, blocks: [{ dir: 'h', len: 2, r: 2, c: 1 }, { dir: 'v', len: 2, r: 2, c: 4 }, { dir: 'h', len: 3, r: 1, c: 3 }, { dir: 'v', len: 2, r: 4, c: 2 }, { dir: 'v', len: 2, r: 3, c: 3 }, { dir: 'h', len: 3, r: 1, c: 0 }, { dir: 'h', len: 2, r: 4, c: 4 }, { dir: 'h', len: 2, r: 3, c: 1 }] },
  // ステージ 12（中級・最短 10 手）
  { id: 12, level: 'intermediate', minMoves: 10, blocks: [{ dir: 'h', len: 2, r: 2, c: 1 }, { dir: 'v', len: 3, r: 1, c: 5 }, { dir: 'h', len: 3, r: 5, c: 1 }, { dir: 'v', len: 3, r: 2, c: 3 }, { dir: 'v', len: 2, r: 3, c: 2 }, { dir: 'v', len: 2, r: 1, c: 0 }, { dir: 'h', len: 2, r: 4, c: 4 }, { dir: 'h', len: 2, r: 0, c: 1 }] },
  // ステージ 13（中級・最短 10 手）
  { id: 13, level: 'intermediate', minMoves: 10, blocks: [{ dir: 'h', len: 2, r: 2, c: 1 }, { dir: 'h', len: 2, r: 1, c: 1 }, { dir: 'h', len: 2, r: 3, c: 0 }, { dir: 'v', len: 2, r: 2, c: 4 }, { dir: 'h', len: 2, r: 0, c: 2 }, { dir: 'v', len: 2, r: 3, c: 2 }, { dir: 'v', len: 2, r: 2, c: 3 }, { dir: 'h', len: 3, r: 5, c: 2 }, { dir: 'h', len: 2, r: 1, c: 4 }, { dir: 'h', len: 2, r: 0, c: 0 }, { dir: 'v', len: 2, r: 1, c: 0 }, { dir: 'h', len: 2, r: 4, c: 3 }] },
  // ステージ 14（中級・最短 11 手）
  { id: 14, level: 'intermediate', minMoves: 11, blocks: [{ dir: 'h', len: 2, r: 2, c: 0 }, { dir: 'v', len: 2, r: 2, c: 2 }, { dir: 'v', len: 3, r: 3, c: 3 }, { dir: 'v', len: 2, r: 4, c: 2 }, { dir: 'h', len: 3, r: 1, c: 2 }, { dir: 'h', len: 2, r: 0, c: 2 }, { dir: 'h', len: 2, r: 5, c: 4 }, { dir: 'v', len: 3, r: 2, c: 4 }, { dir: 'v', len: 3, r: 1, c: 5 }] },
  // ステージ 15（中級・最短 12 手）
  { id: 15, level: 'intermediate', minMoves: 12, blocks: [{ dir: 'h', len: 2, r: 2, c: 0 }, { dir: 'v', len: 2, r: 3, c: 0 }, { dir: 'v', len: 2, r: 4, c: 5 }, { dir: 'h', len: 2, r: 0, c: 3 }, { dir: 'v', len: 3, r: 1, c: 3 }, { dir: 'h', len: 2, r: 3, c: 4 }, { dir: 'h', len: 2, r: 4, c: 3 }, { dir: 'v', len: 2, r: 1, c: 2 }, { dir: 'h', len: 2, r: 0, c: 1 }, { dir: 'v', len: 2, r: 3, c: 2 }] },
  // ステージ 16（中級・最短 13 手）
  { id: 16, level: 'intermediate', minMoves: 13, blocks: [{ dir: 'h', len: 2, r: 2, c: 0 }, { dir: 'v', len: 2, r: 1, c: 2 }, { dir: 'v', len: 3, r: 3, c: 0 }, { dir: 'h', len: 2, r: 3, c: 4 }, { dir: 'h', len: 2, r: 5, c: 1 }, { dir: 'v', len: 2, r: 3, c: 2 }, { dir: 'h', len: 2, r: 1, c: 3 }, { dir: 'v', len: 3, r: 2, c: 3 }, { dir: 'v', len: 2, r: 4, c: 5 }, { dir: 'h', len: 2, r: 5, c: 3 }, { dir: 'h', len: 2, r: 0, c: 3 }] },
  // ステージ 17（中級・最短 14 手）
  { id: 17, level: 'intermediate', minMoves: 14, blocks: [{ dir: 'h', len: 2, r: 2, c: 2 }, { dir: 'v', len: 3, r: 2, c: 5 }, { dir: 'h', len: 2, r: 0, c: 0 }, { dir: 'v', len: 3, r: 3, c: 3 }, { dir: 'v', len: 2, r: 4, c: 2 }, { dir: 'v', len: 2, r: 1, c: 1 }, { dir: 'h', len: 2, r: 3, c: 1 }, { dir: 'v', len: 2, r: 2, c: 4 }, { dir: 'v', len: 2, r: 0, c: 2 }, { dir: 'h', len: 2, r: 5, c: 4 }] },
  // ステージ 18（中級・最短 15 手）
  { id: 18, level: 'intermediate', minMoves: 15, blocks: [{ dir: 'h', len: 2, r: 2, c: 1 }, { dir: 'v', len: 2, r: 1, c: 3 }, { dir: 'h', len: 2, r: 3, c: 2 }, { dir: 'v', len: 3, r: 2, c: 0 }, { dir: 'v', len: 2, r: 3, c: 1 }, { dir: 'v', len: 2, r: 4, c: 2 }, { dir: 'h', len: 3, r: 4, c: 3 }, { dir: 'h', len: 2, r: 5, c: 0 }, { dir: 'v', len: 3, r: 1, c: 4 }, { dir: 'v', len: 2, r: 2, c: 5 }] },
  // ステージ 19（中級・最短 15 手）
  { id: 19, level: 'intermediate', minMoves: 15, blocks: [{ dir: 'h', len: 2, r: 2, c: 2 }, { dir: 'v', len: 3, r: 2, c: 1 }, { dir: 'h', len: 3, r: 1, c: 0 }, { dir: 'v', len: 2, r: 4, c: 2 }, { dir: 'h', len: 2, r: 5, c: 3 }, { dir: 'v', len: 2, r: 1, c: 4 }, { dir: 'v', len: 2, r: 4, c: 5 }, { dir: 'h', len: 2, r: 5, c: 0 }, { dir: 'h', len: 2, r: 3, c: 4 }, { dir: 'h', len: 2, r: 0, c: 4 }, { dir: 'h', len: 2, r: 4, c: 3 }, { dir: 'v', len: 2, r: 0, c: 3 }, { dir: 'h', len: 2, r: 0, c: 1 }] },
  // ステージ 20（中級・最短 16 手）
  { id: 20, level: 'intermediate', minMoves: 16, blocks: [{ dir: 'h', len: 2, r: 2, c: 1 }, { dir: 'h', len: 2, r: 4, c: 3 }, { dir: 'h', len: 2, r: 3, c: 3 }, { dir: 'v', len: 2, r: 3, c: 5 }, { dir: 'h', len: 2, r: 1, c: 4 }, { dir: 'h', len: 3, r: 5, c: 0 }, { dir: 'h', len: 2, r: 0, c: 1 }, { dir: 'v', len: 2, r: 2, c: 0 }, { dir: 'v', len: 2, r: 3, c: 2 }, { dir: 'v', len: 2, r: 0, c: 0 }, { dir: 'h', len: 3, r: 0, c: 3 }, { dir: 'v', len: 2, r: 1, c: 3 }, { dir: 'h', len: 2, r: 5, c: 4 }] },

  // ステージ 21（上級・最短 17 手）
  { id: 21, level: 'advanced', minMoves: 17, blocks: [{ dir: 'h', len: 2, r: 2, c: 0 }, { dir: 'v', len: 2, r: 0, c: 1 }, { dir: 'h', len: 2, r: 5, c: 2 }, { dir: 'v', len: 3, r: 1, c: 2 }, { dir: 'h', len: 3, r: 0, c: 2 }, { dir: 'v', len: 2, r: 4, c: 4 }, { dir: 'v', len: 3, r: 3, c: 0 }, { dir: 'h', len: 2, r: 3, c: 4 }, { dir: 'v', len: 2, r: 0, c: 5 }, { dir: 'h', len: 2, r: 4, c: 2 }, { dir: 'v', len: 2, r: 2, c: 3 }] },
  // ステージ 22（上級・最短 17 手）
  { id: 22, level: 'advanced', minMoves: 17, blocks: [{ dir: 'h', len: 2, r: 2, c: 2 }, { dir: 'v', len: 2, r: 3, c: 2 }, { dir: 'h', len: 2, r: 0, c: 3 }, { dir: 'h', len: 2, r: 5, c: 1 }, { dir: 'v', len: 2, r: 0, c: 2 }, { dir: 'h', len: 2, r: 4, c: 4 }, { dir: 'h', len: 3, r: 5, c: 3 }, { dir: 'v', len: 2, r: 3, c: 3 }, { dir: 'v', len: 2, r: 2, c: 4 }, { dir: 'h', len: 2, r: 3, c: 0 }, { dir: 'v', len: 2, r: 1, c: 5 }, { dir: 'v', len: 3, r: 0, c: 0 }] },
  // ステージ 23（上級・最短 17 手）
  { id: 23, level: 'advanced', minMoves: 17, blocks: [{ dir: 'h', len: 2, r: 2, c: 2 }, { dir: 'h', len: 3, r: 4, c: 1 }, { dir: 'v', len: 2, r: 2, c: 1 }, { dir: 'v', len: 3, r: 2, c: 4 }, { dir: 'h', len: 2, r: 0, c: 4 }, { dir: 'v', len: 2, r: 0, c: 3 }, { dir: 'v', len: 3, r: 3, c: 5 }, { dir: 'h', len: 2, r: 1, c: 0 }, { dir: 'h', len: 3, r: 5, c: 2 }, { dir: 'v', len: 2, r: 2, c: 0 }, { dir: 'v', len: 2, r: 1, c: 5 }, { dir: 'v', len: 2, r: 0, c: 2 }] },
  // ステージ 24（上級・最短 19 手）
  { id: 24, level: 'advanced', minMoves: 19, blocks: [{ dir: 'h', len: 2, r: 2, c: 1 }, { dir: 'v', len: 2, r: 2, c: 3 }, { dir: 'h', len: 2, r: 5, c: 4 }, { dir: 'v', len: 3, r: 2, c: 4 }, { dir: 'v', len: 2, r: 4, c: 1 }, { dir: 'h', len: 3, r: 0, c: 0 }, { dir: 'v', len: 2, r: 2, c: 5 }, { dir: 'h', len: 2, r: 1, c: 3 }, { dir: 'v', len: 2, r: 4, c: 0 }, { dir: 'v', len: 3, r: 3, c: 2 }, { dir: 'v', len: 2, r: 1, c: 0 }, { dir: 'v', len: 2, r: 4, c: 3 }, { dir: 'h', len: 2, r: 0, c: 3 }] },
  // ステージ 25（上級・最短 20 手）
  { id: 25, level: 'advanced', minMoves: 20, blocks: [{ dir: 'h', len: 2, r: 2, c: 1 }, { dir: 'h', len: 2, r: 0, c: 2 }, { dir: 'v', len: 2, r: 3, c: 2 }, { dir: 'h', len: 3, r: 5, c: 3 }, { dir: 'v', len: 2, r: 2, c: 4 }, { dir: 'v', len: 2, r: 0, c: 1 }, { dir: 'v', len: 2, r: 2, c: 3 }, { dir: 'h', len: 3, r: 1, c: 2 }, { dir: 'v', len: 2, r: 0, c: 5 }, { dir: 'v', len: 2, r: 2, c: 5 }, { dir: 'v', len: 3, r: 2, c: 0 }, { dir: 'h', len: 3, r: 4, c: 3 }] },
  // ステージ 26（上級・最短 20 手）
  { id: 26, level: 'advanced', minMoves: 20, blocks: [{ dir: 'h', len: 2, r: 2, c: 2 }, { dir: 'h', len: 3, r: 0, c: 1 }, { dir: 'h', len: 3, r: 1, c: 1 }, { dir: 'v', len: 2, r: 1, c: 4 }, { dir: 'v', len: 2, r: 0, c: 0 }, { dir: 'v', len: 2, r: 4, c: 5 }, { dir: 'v', len: 3, r: 3, c: 3 }, { dir: 'h', len: 2, r: 4, c: 0 }, { dir: 'h', len: 2, r: 3, c: 4 }, { dir: 'h', len: 2, r: 0, c: 4 }, { dir: 'h', len: 3, r: 5, c: 0 }, { dir: 'v', len: 2, r: 1, c: 5 }, { dir: 'v', len: 2, r: 2, c: 0 }] },
  // ステージ 27（上級・最短 21 手）
  { id: 27, level: 'advanced', minMoves: 21, blocks: [{ dir: 'h', len: 2, r: 2, c: 1 }, { dir: 'v', len: 2, r: 0, c: 2 }, { dir: 'h', len: 2, r: 4, c: 2 }, { dir: 'v', len: 2, r: 3, c: 1 }, { dir: 'h', len: 2, r: 1, c: 4 }, { dir: 'h', len: 2, r: 0, c: 3 }, { dir: 'v', len: 2, r: 4, c: 4 }, { dir: 'h', len: 2, r: 3, c: 4 }, { dir: 'v', len: 3, r: 1, c: 3 }, { dir: 'h', len: 3, r: 5, c: 1 }] },
  // ステージ 28（上級・最短 22 手）
  { id: 28, level: 'advanced', minMoves: 22, blocks: [{ dir: 'h', len: 2, r: 2, c: 2 }, { dir: 'v', len: 2, r: 3, c: 3 }, { dir: 'v', len: 3, r: 0, c: 5 }, { dir: 'v', len: 2, r: 0, c: 2 }, { dir: 'h', len: 2, r: 0, c: 0 }, { dir: 'v', len: 2, r: 4, c: 1 }, { dir: 'h', len: 2, r: 5, c: 3 }, { dir: 'v', len: 2, r: 2, c: 0 }, { dir: 'h', len: 2, r: 3, c: 4 }, { dir: 'v', len: 2, r: 4, c: 2 }, { dir: 'h', len: 2, r: 3, c: 1 }, { dir: 'v', len: 2, r: 1, c: 1 }, { dir: 'v', len: 2, r: 1, c: 4 }] },
  // ステージ 29（上級・最短 22 手）
  { id: 29, level: 'advanced', minMoves: 22, blocks: [{ dir: 'h', len: 2, r: 2, c: 1 }, { dir: 'v', len: 3, r: 3, c: 2 }, { dir: 'v', len: 2, r: 1, c: 3 }, { dir: 'h', len: 3, r: 5, c: 3 }, { dir: 'v', len: 2, r: 3, c: 5 }, { dir: 'h', len: 2, r: 0, c: 4 }, { dir: 'h', len: 2, r: 0, c: 2 }, { dir: 'h', len: 2, r: 3, c: 3 }, { dir: 'h', len: 2, r: 1, c: 4 }, { dir: 'v', len: 2, r: 4, c: 1 }, { dir: 'h', len: 2, r: 0, c: 0 }, { dir: 'v', len: 2, r: 2, c: 0 }] },
  // ステージ 30（上級・最短 31 手）
  { id: 30, level: 'advanced', minMoves: 31, blocks: [{ dir: 'h', len: 2, r: 2, c: 0 }, { dir: 'h', len: 3, r: 3, c: 1 }, { dir: 'v', len: 2, r: 0, c: 4 }, { dir: 'v', len: 3, r: 0, c: 3 }, { dir: 'h', len: 2, r: 5, c: 2 }, { dir: 'h', len: 2, r: 3, c: 4 }, { dir: 'v', len: 2, r: 1, c: 2 }, { dir: 'h', len: 2, r: 4, c: 3 }, { dir: 'h', len: 3, r: 4, c: 0 }, { dir: 'v', len: 2, r: 4, c: 5 }, { dir: 'v', len: 2, r: 0, c: 0 }, { dir: 'h', len: 2, r: 0, c: 1 }] }
];

/* --------------------------------------------------------------------------
   アプリ全体の状態管理
   -------------------------------------------------------------------------- */
const state = {
  currentStageIndex: 0,      // 現在プレイ中のステージ番号（0〜29）
  positions: [],             // 各ブロックの現在位置（横向きは列c、縦向きは行r）
  moves: 0,                  // 現在の手数
  undoStack: [],             // 1手戻す用の履歴スタック（回数無制限）
  records: {},               // ステージIDごとの { cleared, bestMoves }
  activeHint: null,          // 現在表示中のヒント情報
  isClearing: false,         // クリアアニメーション中フラグ
  activeDrag: null,          // 指ドラッグ中の状態
  cellSize: 56,              // 盤面1マスあたりのピクセルサイズ
  selectedLevelTab: 'beginner', // ステージ一覧モーダルで開いているタブ
  blockElements: []          // 盤面上のブロックDOM要素一覧
};

/* --------------------------------------------------------------------------
   DOM要素の参照
   -------------------------------------------------------------------------- */
const dom = {
  boardInner: document.getElementById('board-inner'),
  blocksLayer: document.getElementById('blocks-layer'),
  hintLayer: document.getElementById('hint-layer'),
  stageLevelBadge: document.getElementById('stage-level-badge'),
  stageNumberText: document.getElementById('stage-number-text'),
  moveCount: document.getElementById('move-count'),
  bestCount: document.getElementById('best-count'),
  messageBar: document.getElementById('message-bar'),
  prevStageBtn: document.getElementById('prev-stage-btn'),
  nextStageBtn: document.getElementById('next-stage-btn'),
  stagePillBtn: document.getElementById('stage-pill-btn'),
  undoBtn: document.getElementById('undo-btn'),
  hintBtn: document.getElementById('hint-btn'),
  resetBtn: document.getElementById('reset-btn'),
  stagesBtn: document.getElementById('stages-btn'),
  helpBtn: document.getElementById('help-btn'),
  clearModal: document.getElementById('clear-modal'),
  clearTitle: document.getElementById('clear-title'),
  clearBadgeText: document.getElementById('clear-badge-text'),
  clearMoves: document.getElementById('clear-moves'),
  clearBest: document.getElementById('clear-best'),
  clearPar: document.getElementById('clear-par'),
  clearNextBtn: document.getElementById('clear-next-btn'),
  clearReplayBtn: document.getElementById('clear-replay-btn'),
  clearStagesBtn: document.getElementById('clear-stages-btn'),
  stagesModal: document.getElementById('stages-modal'),
  clearProgressText: document.getElementById('clear-progress-text'),
  closeStagesBtn: document.getElementById('close-stages-btn'),
  levelTabs: Array.from(document.querySelectorAll('.level-tab')),
  stagesGrid: document.getElementById('stages-grid'),
  helpModal: document.getElementById('help-modal'),
  closeHelpBtn: document.getElementById('close-help-btn'),
  helpOkBtn: document.getElementById('help-ok-btn')
};

/* --------------------------------------------------------------------------
   localStorage への保存・読み込み処理
   -------------------------------------------------------------------------- */

// 現在のステージ・手数・盤面・クリア記録を localStorage へ自動保存する
function saveProgress() {
  try {
    const stage = getCurrentStage();
    const payload = {
      currentStageIndex: state.currentStageIndex,
      records: state.records,
      session: state.isClearing
        ? null
        : {
            stageId: stage.id,
            moves: state.moves,
            positions: state.positions.slice(),
            undoStack: state.undoStack.map((item) => ({
              moves: item.moves,
              positions: item.positions.slice()
            }))
          }
    };
    localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
  } catch (_) {
    // プライベートブラウズ等で保存できない場合もエラーで止めない
  }
}

// localStorage から前回の保存データを安全に読み込む
function loadProgress() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return null;
    return parsed;
  } catch (_) {
    return null;
  }
}

/* --------------------------------------------------------------------------
   盤面計算・バリデーション・配色ヘルパー
   -------------------------------------------------------------------------- */

// 現在選択中のステージ定義を取得する
function getCurrentStage() {
  return STAGES[state.currentStageIndex];
}

// ステージ初期配置から各ブロックの位置配列（横は列c、縦は行r）を作る
function getInitialPositions(stage) {
  return stage.blocks.map((b) => (b.dir === 'h' ? b.c : b.r));
}

// 指定した位置配列で 6×6 の占有マップ（空きマスは -1、占有マスはブロック番号）を作成する
function buildOccupancyGrid(blocks, positions, excludeIndex = -1) {
  const grid = new Int8Array(BOARD_SIZE * BOARD_SIZE);
  grid.fill(-1);
  for (let i = 0; i < blocks.length; i++) {
    if (i === excludeIndex) continue;
    const b = blocks[i];
    const p = positions[i];
    if (b.dir === 'h') {
      const base = b.r * BOARD_SIZE;
      for (let k = 0; k < b.len; k++) {
        grid[base + p + k] = i;
      }
    } else {
      for (let k = 0; k < b.len; k++) {
        grid[(p + k) * BOARD_SIZE + b.c] = i;
      }
    }
  }
  return grid;
}

// 復元した盤面位置が重なりやはみ出しのない正常な状態かを検証する
function isValidPositions(stage, positions) {
  if (!Array.isArray(positions) || positions.length !== stage.blocks.length) {
    return false;
  }
  const seen = new Int8Array(BOARD_SIZE * BOARD_SIZE);
  for (let i = 0; i < stage.blocks.length; i++) {
    const b = stage.blocks[i];
    const p = positions[i];
    if (!Number.isInteger(p) || p < 0 || p + b.len > BOARD_SIZE) {
      return false;
    }
    for (let k = 0; k < b.len; k++) {
      const r = b.dir === 'h' ? b.r : p + k;
      const c = b.dir === 'h' ? p + k : b.c;
      const idx = r * BOARD_SIZE + c;
      if (seen[idx]) return false;
      seen[idx] = 1;
    }
  }
  return true;
}

// 指定ブロックが現在スライドできる最小位置・最大位置を計算する（すり抜け防止）
function getBlockMoveRange(blocks, positions, blockIndex) {
  const grid = buildOccupancyGrid(blocks, positions, blockIndex);
  const b = blocks[blockIndex];
  const cur = positions[blockIndex];
  const isH = b.dir === 'h';

  let minPos = cur;
  while (minPos > 0) {
    const next = minPos - 1;
    const cellIdx = isH ? b.r * BOARD_SIZE + next : next * BOARD_SIZE + b.c;
    if (grid[cellIdx] !== -1) break;
    minPos = next;
  }

  let maxPos = cur;
  while (maxPos + b.len < BOARD_SIZE) {
    const nextEdge = maxPos + b.len;
    const cellIdx = isH ? b.r * BOARD_SIZE + nextEdge : nextEdge * BOARD_SIZE + b.c;
    if (grid[cellIdx] !== -1) break;
    maxPos++;
  }

  return { minPos, maxPos };
}

// 隣り合う邪魔ブロック同士がなるべく違う木目色になるように配色を決める
function assignBlockThemes(blocks) {
  const n = blocks.length;
  const grid = buildOccupancyGrid(
    blocks,
    blocks.map((b) => (b.dir === 'h' ? b.c : b.r))
  );
  const neighbors = Array.from({ length: n }, () => new Set());
  const dirs = [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1]
  ];

  for (let r = 0; r < BOARD_SIZE; r++) {
    for (let c = 0; c < BOARD_SIZE; c++) {
      const a = grid[r * BOARD_SIZE + c];
      if (a <= 0) continue;
      for (const [dr, dc] of dirs) {
        const nr = r + dr;
        const nc = c + dc;
        if (nr < 0 || nr >= BOARD_SIZE || nc < 0 || nc >= BOARD_SIZE) continue;
        const b = grid[nr * BOARD_SIZE + nc];
        if (b > 0 && b !== a) neighbors[a].add(b);
      }
    }
  }

  const themes = new Array(n).fill(0);
  for (let i = 1; i < n; i++) {
    const used = new Set();
    neighbors[i].forEach((nb) => {
      if (nb < i) used.add(themes[nb]);
    });
    let chosen = (i - 1) % OBSTACLE_THEME_COUNT;
    for (let offset = 0; offset < OBSTACLE_THEME_COUNT; offset++) {
      const cand = (chosen + offset) % OBSTACLE_THEME_COUNT;
      if (!used.has(cand)) {
        chosen = cand;
        break;
      }
    }
    themes[i] = chosen;
  }
  return themes;
}

/* --------------------------------------------------------------------------
   幅優先探索（BFS）による最短ヒント計算
   現在の盤面状態からクリアまでの最短手順を探索し、次の1手を返します。
   -------------------------------------------------------------------------- */
function solveNextMoveBFS(blocks, startPositions, maxStates = 50000) {
  const n = blocks.length;
  if (startPositions[0] >= EXIT_COL) {
    return null;
  }

  const isHorizontal = blocks.map((b) => b.dir === 'h');
  const lens = blocks.map((b) => b.len);
  const fixedCoord = blocks.map((b) => (b.dir === 'h' ? b.r : b.c));

  const encode = (pos) => {
    let key = '';
    for (let i = 0; i < n; i++) key += pos[i];
    return key;
  };

  const startKey = encode(startPositions);
  const visited = new Map();
  visited.set(startKey, { parent: null, move: null });

  const queue = [startPositions.slice()];
  const depths = [0];
  let head = 0;
  const grid = new Int8Array(BOARD_SIZE * BOARD_SIZE);

  while (head < queue.length && visited.size < maxStates) {
    const pos = queue[head];
    const depth = depths[head];
    const curKey = encode(pos);
    head++;

    // 現在局面の占有マップを構築
    grid.fill(-1);
    for (let i = 0; i < n; i++) {
      const p = pos[i];
      const f = fixedCoord[i];
      const len = lens[i];
      if (isHorizontal[i]) {
        const base = f * BOARD_SIZE;
        for (let k = 0; k < len; k++) grid[base + p + k] = i;
      } else {
        for (let k = 0; k < len; k++) grid[(p + k) * BOARD_SIZE + f] = i;
      }
    }

    // すべてのブロックについて動かせる全パターンを展開
    for (let i = 0; i < n; i++) {
      const p = pos[i];
      const f = fixedCoord[i];
      const len = lens[i];
      const isH = isHorizontal[i];

      // マイナス方向（左または上）へ1マス以上スライド
      for (let np = p - 1; np >= 0; np--) {
        const idx = isH ? f * BOARD_SIZE + np : np * BOARD_SIZE + f;
        if (grid[idx] !== -1) break;
        const nextPos = pos.slice();
        nextPos[i] = np;
        const nextKey = encode(nextPos);
        if (!visited.has(nextKey)) {
          visited.set(nextKey, {
            parent: curKey,
            move: { blockIndex: i, from: p, to: np }
          });
          if (i === 0 && np === EXIT_COL) {
            return extractFirstMove(visited, nextKey, depth + 1);
          }
          queue.push(nextPos);
          depths.push(depth + 1);
        }
      }

      // プラス方向（右または下）へ1マス以上スライド
      for (let np = p + 1; np + len <= BOARD_SIZE; np++) {
        const checkPos = np + len - 1;
        const idx = isH ? f * BOARD_SIZE + checkPos : checkPos * BOARD_SIZE + f;
        if (grid[idx] !== -1) break;
        const nextPos = pos.slice();
        nextPos[i] = np;
        const nextKey = encode(nextPos);
        if (!visited.has(nextKey)) {
          visited.set(nextKey, {
            parent: curKey,
            move: { blockIndex: i, from: p, to: np }
          });
          if (i === 0 && np === EXIT_COL) {
            return extractFirstMove(visited, nextKey, depth + 1);
          }
          queue.push(nextPos);
          depths.push(depth + 1);
        }
      }
    }
  }

  return null;
}

// BFS探索結果から最初の1手を復元する
function extractFirstMove(visited, goalKey, totalMoves) {
  let key = goalKey;
  let firstMove = null;
  while (key !== null) {
    const node = visited.get(key);
    if (node.move) {
      firstMove = node.move;
    }
    key = node.parent;
  }
  if (!firstMove) return null;
  return {
    blockIndex: firstMove.blockIndex,
    from: firstMove.from,
    to: firstMove.to,
    remainingMoves: totalMoves
  };
}

/* --------------------------------------------------------------------------
   盤面・ブロックの描画とレイアウト更新
   -------------------------------------------------------------------------- */

// 盤面サイズを計測し、全ブロックとヒントガイドの位置・大きさを最新化する
function syncBoardLayout() {
  const innerWidth = dom.boardInner.clientWidth;
  if (!innerWidth) return;
  state.cellSize = innerWidth / BOARD_SIZE;

  const stage = getCurrentStage();
  stage.blocks.forEach((b, index) => {
    const el = state.blockElements[index];
    if (!el) return;
    const widthPx = (b.dir === 'h' ? b.len : 1) * state.cellSize;
    const heightPx = (b.dir === 'v' ? b.len : 1) * state.cellSize;
    el.style.width = `${widthPx}px`;
    el.style.height = `${heightPx}px`;
    applyBlockTransform(index, state.positions[index]);
  });

  if (state.activeHint) {
    renderHintVisuals(state.activeHint);
  }
}

// 指定したブロック要素をグリッド座標（小数可）の位置へ移動する
function applyBlockTransform(blockIndex, cellPos) {
  const el = state.blockElements[blockIndex];
  const b = getCurrentStage().blocks[blockIndex];
  if (!el || !b) return;
  const x = (b.dir === 'h' ? cellPos : b.c) * state.cellSize;
  const y = (b.dir === 'v' ? cellPos : b.r) * state.cellSize;
  el.style.transform = `translate3d(${x}px, ${y}px, 0)`;
}

// 現在ステージの全ブロックDOMを生成して盤面へ配置する
function renderBlocks() {
  const stage = getCurrentStage();
  const themes = assignBlockThemes(stage.blocks);

  dom.blocksLayer.innerHTML = '';
  state.blockElements = [];

  stage.blocks.forEach((b, index) => {
    const el = document.createElement('div');
    const isMain = index === 0;
    el.className = `puzzle-block dir-${b.dir} ${isMain ? 'block--main' : `theme-${themes[index]}`}`;
    el.dataset.index = String(index);
    el.setAttribute(
      'aria-label',
      isMain
        ? '赤いメインブロック（左右にスライド）'
        : `${b.dir === 'h' ? '横向き' : '縦向き'}の木箱（長さ${b.len}）`
    );

    const body = document.createElement('div');
    body.className = 'block-body';

    if (isMain) {
      // 赤いメインブロックには出口方向を示す右向き矢印を配置
      body.innerHTML =
        '<svg class="main-arrow-icon" viewBox="0 0 40 24" aria-hidden="true">' +
        '<path d="M6 12h25M23 5l8 7-8 7" fill="none" stroke="currentColor" stroke-width="3.4" stroke-linecap="round" stroke-linejoin="round" />' +
        '</svg>';
    } else {
      // 邪魔ブロックにはスライド方向が伝わる木製グリップ溝を配置
      const grip = document.createElement('div');
      grip.className = 'block-grip';
      body.appendChild(grip);
    }

    el.appendChild(body);
    el.addEventListener('pointerdown', handleBlockPointerDown);

    dom.blocksLayer.appendChild(el);
    state.blockElements.push(el);
  });

  syncBoardLayout();
}

// 画面上部のステータス表示・ボタン有効/無効状態を更新する
function updateUI() {
  const stage = getCurrentStage();
  const info = LEVEL_INFO[stage.level];
  const rec = state.records[stage.id];

  dom.stageLevelBadge.textContent = info.label;
  dom.stageLevelBadge.className = `level-badge ${info.badgeClass}`;
  dom.stageNumberText.textContent = `ステージ ${stage.id}`;

  dom.moveCount.textContent = String(state.moves);
  dom.bestCount.textContent = rec && rec.bestMoves ? `${rec.bestMoves}` : '--';

  dom.prevStageBtn.disabled = state.currentStageIndex <= 0 || state.isClearing;
  dom.nextStageBtn.disabled =
    state.currentStageIndex >= STAGES.length - 1 || state.isClearing;

  dom.undoBtn.disabled = state.undoStack.length === 0 || state.isClearing;
  dom.hintBtn.disabled = state.isClearing;

  // 初期盤面から1手も動いていないときは「最初からやり直す」を無効化
  const initialPos = getInitialPositions(stage);
  const isAtInitial =
    state.moves === 0 &&
    state.positions.every((pos, idx) => pos === initialPos[idx]);
  dom.resetBtn.disabled = isAtInitial || state.isClearing;
}

// メッセージバーのテキストと強調スタイルを更新する
function setMessage(text, mode = 'default') {
  dom.messageBar.textContent = text;
  dom.messageBar.classList.remove('is-hint', 'is-clear');
  if (mode === 'hint') dom.messageBar.classList.add('is-hint');
  if (mode === 'clear') dom.messageBar.classList.add('is-clear');
}

/* --------------------------------------------------------------------------
   ヒントの視覚表示（強調・移動先ゴースト・方向矢印）
   -------------------------------------------------------------------------- */

// 表示中のヒント演出をすべて消去する
function clearHintVisuals() {
  state.activeHint = null;
  dom.hintLayer.innerHTML = '';
  state.blockElements.forEach((el) => {
    el.classList.remove('is-hint-source');
    const badge = el.querySelector('.hint-dir-badge');
    if (badge) badge.remove();
  });
}

// 移動方向に対応する矢印SVGを返す
function getDirectionArrowSVG(direction) {
  const paths = {
    right: 'M5 12h14M13 6l6 6-6 6',
    left: 'M19 12H5M11 6l-6 6 6 6',
    down: 'M12 5v14M6 13l6 6 6-6',
    up: 'M12 19V5M6 11l6-6 6 6'
  };
  return (
    '<svg viewBox="0 0 24 24" aria-hidden="true">' +
    `<path d="${paths[direction]}" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round" />` +
    '</svg>'
  );
}

// 計算したヒント（次の1手）を盤面とメッセージバーへわかりやすく表示する
function renderHintVisuals(hint) {
  const stage = getCurrentStage();
  const block = stage.blocks[hint.blockIndex];
  const blockEl = state.blockElements[hint.blockIndex];
  if (!block || !blockEl) return;

  // 既存のヒントDOMを一旦クリア（state.activeHintは維持）
  dom.hintLayer.innerHTML = '';
  state.blockElements.forEach((el) => {
    el.classList.remove('is-hint-source');
    const oldBadge = el.querySelector('.hint-dir-badge');
    if (oldBadge) oldBadge.remove();
  });

  const delta = hint.to - hint.from;
  const steps = Math.abs(delta);
  const direction =
    block.dir === 'h' ? (delta > 0 ? 'right' : 'left') : delta > 0 ? 'down' : 'up';
  const dirJapanese = { right: '右', left: '左', down: '下', up: '上' }[direction];

  // 動かすべきブロックを光らせ、方向矢印バッジを重ねる
  blockEl.classList.add('is-hint-source');
  const badge = document.createElement('div');
  badge.className = 'hint-dir-badge';
  badge.innerHTML = getDirectionArrowSVG(direction);
  blockEl.querySelector('.block-body').appendChild(badge);

  // 移動先の位置に点線ゴースト枠を描画する
  const ghost = document.createElement('div');
  ghost.className = 'hint-ghost';
  const gx = (block.dir === 'h' ? hint.to : block.c) * state.cellSize;
  const gy = (block.dir === 'v' ? hint.to : block.r) * state.cellSize;
  const gw = (block.dir === 'h' ? block.len : 1) * state.cellSize;
  const gh = (block.dir === 'v' ? block.len : 1) * state.cellSize;
  ghost.style.width = `${gw}px`;
  ghost.style.height = `${gh}px`;
  ghost.style.transform = `translate3d(${gx}px, ${gy}px, 0)`;

  const ghostInner = document.createElement('div');
  ghostInner.className = 'hint-ghost-inner';
  ghost.appendChild(ghostInner);
  dom.hintLayer.appendChild(ghost);

  // 案内メッセージをわかりやすく表示
  if (hint.blockIndex === 0 && hint.to === EXIT_COL) {
    setMessage('ヒント：赤いブロックを右の「出口」へ出しましょう！', 'hint');
  } else {
    setMessage(
      `ヒント：光るブロックを${dirJapanese}へ ${steps}マス 動かしましょう（あと${hint.remainingMoves}手）`,
      'hint'
    );
  }
}

/* --------------------------------------------------------------------------
   Pointer Events による滑らかな指ドラッグ操作
   -------------------------------------------------------------------------- */

// ブロックを押し始めたとき：可動範囲を計算し、ポインターを捕捉する
function handleBlockPointerDown(event) {
  if (state.isClearing || state.activeDrag) return;
  if (event.pointerType === 'mouse' && event.button !== 0) return;

  event.preventDefault();

  const el = event.currentTarget;
  const blockIndex = Number(el.dataset.index);
  const stage = getCurrentStage();
  const block = stage.blocks[blockIndex];
  const startPos = state.positions[blockIndex];
  const { minPos, maxPos } = getBlockMoveRange(stage.blocks, state.positions, blockIndex);

  // 赤いメインブロックが出口まで遮るものがない場合は、出口側へ少し引き出せるようにする
  const canExitDirectly = blockIndex === 0 && maxPos === EXIT_COL;
  const visualMaxPos = canExitDirectly ? EXIT_COL + 0.65 : maxPos;

  state.activeDrag = {
    blockIndex,
    pointerId: event.pointerId,
    startClientX: event.clientX,
    startClientY: event.clientY,
    startPos,
    currentPos: startPos,
    minPos,
    maxPos,
    visualMaxPos,
    isHorizontal: block.dir === 'h',
    el
  };

  el.classList.add('is-dragging');
  try {
    el.setPointerCapture(event.pointerId);
  } catch (_) {
    // 一部環境で setPointerCapture が使えない場合は window リスナーで継続
  }
}

// 指を動かしている間：他ブロックをすり抜けない範囲で滑らかに追従させる
function handlePointerMove(event) {
  const drag = state.activeDrag;
  if (!drag || event.pointerId !== drag.pointerId) return;

  event.preventDefault();

  const deltaPx = drag.isHorizontal
    ? event.clientX - drag.startClientX
    : event.clientY - drag.startClientY;

  const rawPos = drag.startPos + deltaPx / state.cellSize;
  const clampedPos = Math.max(drag.minPos, Math.min(drag.visualMaxPos, rawPos));

  drag.currentPos = clampedPos;
  applyBlockTransform(drag.blockIndex, clampedPos);
}

// 指を離したとき：一番近いマス目へピタッと吸着し、移動が確定したら記録する
function handlePointerUpOrCancel(event) {
  const drag = state.activeDrag;
  if (!drag || event.pointerId !== drag.pointerId) return;

  state.activeDrag = null;
  drag.el.classList.remove('is-dragging');
  try {
    drag.el.releasePointerCapture(event.pointerId);
  } catch (_) {
    // すでに解放済みの場合は無視
  }

  // 一番近い整数マスへ丸める（赤いブロックが出口付近まで引き出されたらクリア位置へ吸着）
  let snappedPos = Math.round(drag.currentPos);
  if (drag.blockIndex === 0 && drag.maxPos === EXIT_COL && drag.currentPos >= EXIT_COL - 0.45) {
    snappedPos = EXIT_COL;
  }
  snappedPos = Math.max(drag.minPos, Math.min(drag.maxPos, snappedPos));

  // 元のマスから動いていなければ元の位置へ戻して手数は増やさない
  if (snappedPos === drag.startPos) {
    applyBlockTransform(drag.blockIndex, drag.startPos);
    return;
  }

  // 1手戻す履歴へ移動前の盤面を保存する
  state.undoStack.push({
    moves: state.moves,
    positions: state.positions.slice()
  });

  // 盤面と手数を更新
  state.positions[drag.blockIndex] = snappedPos;
  state.moves += 1;

  // 表示中のヒントは1手動いたら消す
  if (state.activeHint) {
    clearHintVisuals();
  }

  applyBlockTransform(drag.blockIndex, snappedPos);
  setMessage('赤いブロックを右の「出口」へ出しましょう');
  updateUI();
  saveProgress();

  // 赤いブロックが出口（4列目）に到達したらクリア処理へ
  if (drag.blockIndex === 0 && snappedPos === EXIT_COL) {
    handleStageClear();
  }
}

/* --------------------------------------------------------------------------
   ステージの読み込み・クリア演出・各種ボタン操作
   -------------------------------------------------------------------------- */

// 指定番号（0始まり）のステージを読み込んで盤面を初期化する
function loadStage(stageIndex, restoredSession = null) {
  const safeIndex = Math.max(0, Math.min(STAGES.length - 1, stageIndex));
  state.currentStageIndex = safeIndex;
  state.isClearing = false;
  state.activeDrag = null;
  clearHintVisuals();

  const stage = getCurrentStage();
  if (
    restoredSession &&
    restoredSession.stageId === stage.id &&
    isValidPositions(stage, restoredSession.positions) &&
    restoredSession.positions[0] < EXIT_COL
  ) {
    state.positions = restoredSession.positions.slice();
    state.moves = Number.isInteger(restoredSession.moves) ? restoredSession.moves : 0;
    state.undoStack = Array.isArray(restoredSession.undoStack)
      ? restoredSession.undoStack.filter(
          (item) =>
            item &&
            Number.isInteger(item.moves) &&
            isValidPositions(stage, item.positions)
        )
      : [];
  } else {
    state.positions = getInitialPositions(stage);
    state.moves = 0;
    state.undoStack = [];
  }

  renderBlocks();
  setMessage('赤いブロックを右の「出口」へ出しましょう');
  updateUI();
  saveProgress();
}

// ステージクリア時：赤いブロックが出口から抜けていくアニメーションと結果表示
function handleStageClear() {
  state.isClearing = true;
  clearHintVisuals();
  setMessage('クリア！おめでとうございます！', 'clear');

  const stage = getCurrentStage();
  const prevRec = state.records[stage.id];
  const prevBest = prevRec ? prevRec.bestMoves : null;
  const isNewBest = prevBest !== null && state.moves < prevBest;
  const bestMoves = prevBest === null ? state.moves : Math.min(prevBest, state.moves);

  state.records[stage.id] = {
    cleared: true,
    bestMoves
  };
  updateUI();
  saveProgress();

  // マスへの吸着後に赤いブロックが出口からスッと外へ抜けるアニメーションを実行
  const mainEl = state.blockElements[0];
  window.setTimeout(() => {
    if (!mainEl) return;
    mainEl.classList.add('is-exiting');
    const exitX = (BOARD_SIZE + 0.6) * state.cellSize;
    const exitY = TARGET_ROW * state.cellSize;
    mainEl.style.transform = `translate3d(${exitX}px, ${exitY}px, 0)`;
  }, 110);

  // アニメーション完了後にクリアモーダルを表示
  window.setTimeout(() => {
    dom.clearTitle.textContent = `ステージ ${stage.id} クリア！`;
    dom.clearMoves.textContent = `${state.moves}手`;
    dom.clearBest.textContent = `${bestMoves}手`;
    dom.clearPar.textContent = `${stage.minMoves}手`;

    if (state.moves <= stage.minMoves) {
      dom.clearBadgeText.textContent = '最短手数での完璧なクリアです！';
    } else if (isNewBest) {
      dom.clearBadgeText.textContent = 'ベスト記録を更新しました！';
    } else if (stage.id === STAGES.length) {
      dom.clearBadgeText.textContent = '全30ステージ制覇おめでとうございます！';
    } else {
      dom.clearBadgeText.textContent = '見事に脱出しました！';
    }

    dom.clearNextBtn.textContent =
      state.currentStageIndex < STAGES.length - 1
        ? `次のステージ（${stage.id + 1}）へ`
        : 'ステージ 1 からもう一度遊ぶ';

    openModal(dom.clearModal);
  }, 620);
}

// 「1手戻す」ボタン処理（回数無制限）
function handleUndo() {
  if (state.isClearing || state.undoStack.length === 0) return;

  const prev = state.undoStack.pop();
  state.positions = prev.positions.slice();
  state.moves = prev.moves;

  clearHintVisuals();
  for (let i = 0; i < state.positions.length; i++) {
    applyBlockTransform(i, state.positions[i]);
  }
  setMessage('1手戻しました');
  updateUI();
  saveProgress();
}

// 「ヒント」ボタン処理（現在盤面からBFSで最短の1手を案内）
function handleHint() {
  if (state.isClearing) return;

  const stage = getCurrentStage();
  const hint = solveNextMoveBFS(stage.blocks, state.positions);
  if (!hint) {
    setMessage('現在の盤面からはヒントを見つけられませんでした。「1手戻す」をお試しください', 'hint');
    return;
  }

  state.activeHint = hint;
  renderHintVisuals(hint);
}

// 「最初からやり直す」ボタン処理（誤タップしても1手戻すで復元可能）
function handleReset() {
  if (state.isClearing) return;
  const stage = getCurrentStage();
  const initialPos = getInitialPositions(stage);
  const isAtInitial =
    state.moves === 0 &&
    state.positions.every((pos, idx) => pos === initialPos[idx]);
  if (isAtInitial) return;

  // 誤って押したときに戻せるよう、やり直す前の盤面を履歴に残す
  state.undoStack.push({
    moves: state.moves,
    positions: state.positions.slice()
  });

  state.positions = initialPos;
  state.moves = 0;
  clearHintVisuals();

  for (let i = 0; i < state.positions.length; i++) {
    applyBlockTransform(i, state.positions[i]);
  }
  setMessage('最初に戻しました（「1手戻す」で元に戻せます）');
  updateUI();
  saveProgress();
}

/* --------------------------------------------------------------------------
   モーダル表示（ステージ一覧・クリア画面・遊び方）
   -------------------------------------------------------------------------- */

function openModal(modalEl) {
  modalEl.hidden = false;
}

function closeModal(modalEl) {
  modalEl.hidden = true;
}

// ステージ一覧モーダル内の全ステージボタンを描画する
function renderStageList(levelKey) {
  state.selectedLevelTab = levelKey;

  // 全体のクリア済み数を表示
  const clearedCount = STAGES.filter((s) => state.records[s.id]?.cleared).length;
  dom.clearProgressText.textContent = `クリア済み：${clearedCount} / ${STAGES.length}`;

  // タブの選択状態を更新
  dom.levelTabs.forEach((tab) => {
    const isActive = tab.dataset.level === levelKey;
    tab.classList.toggle('is-active', isActive);
    tab.setAttribute('aria-selected', String(isActive));
  });

  // 該当難易度のステージ一覧を描画
  const filtered = STAGES.filter((s) => s.level === levelKey);
  dom.stagesGrid.innerHTML = '';

  filtered.forEach((stage) => {
    const stageIdx = stage.id - 1;
    const rec = state.records[stage.id];
    const isCleared = Boolean(rec && rec.cleared);
    const isCurrent = stageIdx === state.currentStageIndex;

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `stage-tile${isCleared ? ' is-cleared' : ''}${isCurrent ? ' is-current' : ''}`;

    const metaText = isCleared
      ? `ベスト ${rec.bestMoves}手（最短 ${stage.minMoves}手）`
      : `最短目安 ${stage.minMoves}手`;

    btn.innerHTML =
      '<div class="stage-tile-top">' +
      `<span class="stage-tile-num">ステージ ${stage.id}</span>` +
      (isCleared ? '<span class="stage-tile-check">クリア</span>' : '') +
      '</div>' +
      `<div class="stage-tile-meta">${metaText}</div>`;

    btn.addEventListener('click', () => {
      closeModal(dom.stagesModal);
      closeModal(dom.clearModal);
      loadStage(stageIdx);
    });

    dom.stagesGrid.appendChild(btn);
  });
}

// ステージ一覧モーダルを開く（現在ステージの難易度タブを初期表示）
function openStagesModal() {
  const currentLevel = getCurrentStage().level;
  renderStageList(currentLevel);
  openModal(dom.stagesModal);
}

/* --------------------------------------------------------------------------
   イベントリスナー登録と初期化処理
   -------------------------------------------------------------------------- */

function bindEvents() {
  // ドラッグ操作は盤面外へ指が出ても追従できるよう window で受け取る
  window.addEventListener('pointermove', handlePointerMove, { passive: false });
  window.addEventListener('pointerup', handlePointerUpOrCancel);
  window.addEventListener('pointercancel', handlePointerUpOrCancel);

  // 画面リサイズ・向き変更時にブロック座標を滑らかに再計算
  if (typeof ResizeObserver !== 'undefined') {
    const observer = new ResizeObserver(() => syncBoardLayout());
    observer.observe(dom.boardInner);
  }
  window.addEventListener('resize', syncBoardLayout);

  // ステージ前後移動・一覧ボタン
  dom.prevStageBtn.addEventListener('click', () => {
    if (state.currentStageIndex > 0 && !state.isClearing) {
      loadStage(state.currentStageIndex - 1);
    }
  });
  dom.nextStageBtn.addEventListener('click', () => {
    if (state.currentStageIndex < STAGES.length - 1 && !state.isClearing) {
      loadStage(state.currentStageIndex + 1);
    }
  });
  dom.stagePillBtn.addEventListener('click', openStagesModal);

  // 下部4大アクションボタン
  dom.undoBtn.addEventListener('click', handleUndo);
  dom.hintBtn.addEventListener('click', handleHint);
  dom.resetBtn.addEventListener('click', handleReset);
  dom.stagesBtn.addEventListener('click', openStagesModal);

  // クリアモーダルの操作
  dom.clearNextBtn.addEventListener('click', () => {
    closeModal(dom.clearModal);
    const nextIdx =
      state.currentStageIndex < STAGES.length - 1 ? state.currentStageIndex + 1 : 0;
    loadStage(nextIdx);
  });
  dom.clearReplayBtn.addEventListener('click', () => {
    closeModal(dom.clearModal);
    loadStage(state.currentStageIndex);
  });
  dom.clearStagesBtn.addEventListener('click', () => {
    closeModal(dom.clearModal);
    openStagesModal();
  });

  // ステージ一覧モーダルのタブ・閉じる操作
  dom.levelTabs.forEach((tab) => {
    tab.addEventListener('click', () => renderStageList(tab.dataset.level));
  });
  dom.closeStagesBtn.addEventListener('click', () => closeModal(dom.stagesModal));
  dom.stagesModal.addEventListener('click', (e) => {
    if (e.target === dom.stagesModal) closeModal(dom.stagesModal);
  });

  // 遊び方モーダルの開閉
  dom.helpBtn.addEventListener('click', () => openModal(dom.helpModal));
  dom.closeHelpBtn.addEventListener('click', () => closeModal(dom.helpModal));
  dom.helpOkBtn.addEventListener('click', () => closeModal(dom.helpModal));
  dom.helpModal.addEventListener('click', (e) => {
    if (e.target === dom.helpModal) closeModal(dom.helpModal);
  });

  // Escapeキーで開いているモーダルを閉じる（PC確認用）
  window.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    if (!dom.stagesModal.hidden) closeModal(dom.stagesModal);
    if (!dom.helpModal.hidden) closeModal(dom.helpModal);
  });
}

// Service Worker を登録して完全オフライン（PWA）動作を有効化する
function registerServiceWorker() {
  if (!('serviceWorker' in navigator)) return;
  window.addEventListener('load', () => {
    navigator.serviceWorker
      .register('./sw.js', { updateViaCache: 'none' })
      .catch(() => {
        // ローカルファイル直開き等、SWが使えない環境でもゲーム自体は通常動作させる
      });
  });
}

// アプリ起動時のメイン初期化処理
function initApp() {
  bindEvents();
  registerServiceWorker();

  const saved = loadProgress();
  if (saved && saved.records && typeof saved.records === 'object') {
    state.records = saved.records;
  }

  const startIdx =
    saved &&
    Number.isInteger(saved.currentStageIndex) &&
    saved.currentStageIndex >= 0 &&
    saved.currentStageIndex < STAGES.length
      ? saved.currentStageIndex
      : 0;

  loadStage(startIdx, saved ? saved.session : null);
}

// DOM構築完了後にアプリを起動する
initApp();
