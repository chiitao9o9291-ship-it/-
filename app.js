'use strict';

(() => {
  const CAPACITY = 4;
  const EMPTY_TUBES = 2;
  const STORAGE_KEY = 'water_sort_offline_save_v1';

  // 見分けやすく目に優しい和モダン配色（最大10色）
  const COLORS = [
    { name: 'あかね', hex: '#D94E4E', top: '#EB7878' }, // 0: 茜（赤）
    { name: 'あいいろ', hex: '#2F5D9F', top: '#5884C4' }, // 1: 藍（青）
    { name: 'まっちゃ', hex: '#4C9A59', top: '#74BC80' }, // 2: 抹茶（緑）
    { name: 'やまぶき', hex: '#E8A825', top: '#F5C65D' }, // 3: 山吹（黄）
    { name: 'ききょう', hex: '#8452A6', top: '#A87BC7' }, // 4: 桔梗（紫）
    { name: 'あさぎ', hex: '#2AA6A6', top: '#59C7C7' }, // 5: 浅葱（水色）
    { name: 'かきいろ', hex: '#E86F2C', top: '#F5955D' }, // 6: 柿色（橙）
    { name: 'なでしこ', hex: '#D96B98', top: '#ED95B9' }, // 7: 撫子（桃）
    { name: 'くりかわ', hex: '#8C5A3C', top: '#B07E5F' }, // 8: 栗皮（茶）
    { name: 'すずいろ', hex: '#52606D', top: '#788896' }  // 9: 錫色（灰藍）
  ];

  const CLEAR_MESSAGES = [
    'きれいに揃いましたね',
    'お見事です！',
    'すっきり揃いました',
    'すてきな手さばきですね',
    'おつかれさまでした'
  ];

  // ゲーム状態
  let state = {
    stage: 1,
    clearedCount: 0,
    initialTubes: [],
    tubes: [],
    history: []
  };

  let selectedIndex = null;
  let isAnimating = false;
  let completedSet = new Set();

  // DOM要素
  const boardEl = document.getElementById('board');
  const stageNumberEl = document.getElementById('stage-number');
  const clearCountEl = document.getElementById('clear-count');
  const guideTextEl = document.getElementById('guide-text');
  const pourStreamEl = document.getElementById('pour-stream');
  const btnUndo = document.getElementById('btn-undo');
  const btnRestart = document.getElementById('btn-restart');
  const btnNew = document.getElementById('btn-new');
  const clearModalEl = document.getElementById('clear-modal');
  const modalStageEl = document.getElementById('modal-stage');
  const modalMessageEl = document.getElementById('modal-message');
  const modalClearCountEl = document.getElementById('modal-clear-count');
  const btnNextStage = document.getElementById('btn-next-stage');

  // --- ユーティリティ ---

  function cloneTubes(tubes) {
    return tubes.map((tube) => tube.slice());
  }

  function randomInt(max) {
    return Math.floor(Math.random() * max);
  }

  function shuffleArray(arr) {
    for (let i = arr.length - 1; i > 0; i--) {
      const j = randomInt(i + 1);
      const tmp = arr[i];
      arr[i] = arr[j];
      arr[j] = tmp;
    }
    return arr;
  }

  function getColorCountForStage(stage) {
    if (stage <= 1) return 3;
    if (stage === 2) return 4;
    if (stage <= 4) return 5;
    if (stage <= 7) return 6;
    if (stage <= 11) return 7;
    if (stage <= 16) return 8;
    if (stage <= 22) return 9;
    return 10;
  }

  function isTubeComplete(tube) {
    if (tube.length !== CAPACITY) return false;
    const first = tube[0];
    for (let i = 1; i < CAPACITY; i++) {
      if (tube[i] !== first) return false;
    }
    return true;
  }

  function isTubeMonochrome(tube) {
    if (tube.length === 0) return true;
    const first = tube[0];
    for (let i = 1; i < tube.length; i++) {
      if (tube[i] !== first) return false;
    }
    return true;
  }

  function getTopRunLength(tube) {
    if (tube.length === 0) return 0;
    const top = tube[tube.length - 1];
    let count = 1;
    for (let i = tube.length - 2; i >= 0; i--) {
      if (tube[i] === top) count++;
      else break;
    }
    return count;
  }

  function canPour(fromTube, toTube) {
    if (fromTube.length === 0) return false;
    if (toTube.length >= CAPACITY) return false;
    if (toTube.length === 0) return true;
    return fromTube[fromTube.length - 1] === toTube[toTube.length - 1];
  }

  function getPourAmount(fromTube, toTube) {
    if (!canPour(fromTube, toTube)) return 0;
    const run = getTopRunLength(fromTube);
    const space = CAPACITY - toTube.length;
    return Math.min(run, space);
  }

  function isSolved(tubes) {
    return tubes.every((tube) => tube.length === 0 || isTubeComplete(tube));
  }

  // --- クリア保証パズル生成（完成状態からの逆算シャッフル＋ソルバー検証） ---

  /**
   * 完成状態から逆算してシャッフルする。
   * 逆手（from -> to に k 層移す）は、順方向に to -> from で戻せる条件
   * （from が単色、または k < from の連続層数）を厳密に満たす手のみを使う。
   * 最後に空き試験管2本を空に戻した状態で N 本満杯＋2本空の盤面を作る。
   */
  function generateByReverseShuffle(colorCount) {
    // 使用する色をランダムに選ぶ（ステージごとに彩りが変わるように）
    const colorPool = shuffleArray(COLORS.map((_, idx) => idx)).slice(0, colorCount);

    // 各色4層をランダムなチャンク（1〜2層）に分割しながら、
    // 逆算手順に沿って満杯の試験管へ積み上げる
    const tubes = colorPool.map((c) => [c, c, c, c]);
    for (let i = 0; i < EMPTY_TUBES; i++) {
      tubes.push([]);
    }

    const totalTubes = colorCount + EMPTY_TUBES;
    const emptyA = colorCount;
    const emptyB = colorCount + 1;

    // ステップ1: 単色の試験管から空き試験管へ仮置きしつつ、他試験管と入れ替える逆算サイクルを実行
    const cycles = colorCount * 7;
    for (let step = 0; step < cycles; step++) {
      // 1) 単色または先頭連続2層以上の試験管から、空き試験管 emptyA へ 1層だけ退避
      const donors = [];
      for (let i = 0; i < colorCount; i++) {
        const t = tubes[i];
        if (t.length === 0) continue;
        const run = getTopRunLength(t);
        if (run === t.length || run >= 2) {
          donors.push(i);
        }
      }
      if (donors.length < 2) break;

      const d1 = donors[randomInt(donors.length)];
      const c1 = tubes[d1].pop();
      tubes[emptyA].push(c1);

      // 2) 別のドナー d2 から d1 へ 1層移す（d1 と色が違うものを優先）
      const secondDonors = donors.filter((idx) => {
        if (idx === d1) return false;
        const t = tubes[idx];
        const run = getTopRunLength(t);
        return run === t.length || run >= 2;
      });

      if (secondDonors.length === 0) {
        tubes[d1].push(tubes[emptyA].pop());
        break;
      }

      const diffColorDonors = secondDonors.filter((idx) => {
        const top2 = tubes[idx][tubes[idx].length - 1];
        const top1 = tubes[d1].length > 0 ? tubes[d1][tubes[d1].length - 1] : -1;
        return top2 !== top1;
      });
      const pool2 = diffColorDonors.length > 0 ? diffColorDonors : secondDonors;
      const d2 = pool2[randomInt(pool2.length)];

      tubes[d1].push(tubes[d2].pop());

      // 3) emptyA（単色1層）を d2 へ戻すことで emptyA を再び空にする
      tubes[d2].push(tubes[emptyA].pop());

      // ついでに emptyB は常に空のまま保たれる
      void emptyB;
      void totalTubes;
    }

    // 混ぜ具合が十分かチェック（1本も完成状態のまま残っていないか）
    const hasCompleted = tubes.slice(0, colorCount).some((t) => isTubeComplete(t));
    if (!hasCompleted) {
      shuffleArray(tubes.slice(0, colorCount));
      // 色入り試験管の並びだけシャッフルし、空き2本は末尾に配置
      const filled = shuffleArray(tubes.slice(0, colorCount));
      return [...filled, [], []];
    }
    return null;
  }

  /**
   * 順方向ルールでの高速ソルバー（クリア可能性の最終検証用）。
   * ヒューリスティック優先DFS＋状態ハッシュ記憶で数ミリ秒以内に判定。
   */
  function isSolvable(initialTubes, maxNodes = 6000) {
    const start = cloneTubes(initialTubes);
    const visited = new Set();
    let nodes = 0;

    function canonicalKey(tubes) {
      // 試験管の並び順に依存しない正規化キー
      return tubes
        .map((t) => t.join(','))
        .sort()
        .join('|');
    }

    function dfs(tubes) {
      if (isSolved(tubes)) return true;
      if (++nodes > maxNodes) return false;

      const key = canonicalKey(tubes);
      if (visited.has(key)) return false;
      visited.add(key);

      // 有効な手を列挙して有望度でソート
      const moves = [];
      let usedEmptyTarget = false;

      for (let i = 0; i < tubes.length; i++) {
        const from = tubes[i];
        if (from.length === 0 || isTubeComplete(from)) continue;
        const fromMono = isTubeMonochrome(from);

        for (let j = 0; j < tubes.length; j++) {
          if (i === j) continue;
          const to = tubes[j];
          if (!canPour(from, to)) continue;

          // 単色試験管を丸ごと空き試験管へ移すだけの無意味な手は枝刈り
          if (to.length === 0) {
            if (fromMono || usedEmptyTarget) continue;
            usedEmptyTarget = true;
          }

          const amount = getPourAmount(from, to);
          // 同じ色の途中だけ残してしまう手は優先度を下げる
          const run = getTopRunLength(from);
          let score = 0;
          if (to.length > 0 && to.length + amount === CAPACITY && isTubeMonochrome(to)) {
            score += 100; // 1色完成する手は最優先
          } else if (to.length > 0 && amount === run) {
            score += 40; // 同色を全部まとめられる手
          } else if (to.length === 0 && from.length > run) {
            score += 15; // 下の色を掘り出せる手
          } else {
            score += 5;
          }
          moves.push({ i, j, amount, score });
        }
      }

      moves.sort((a, b) => b.score - a.score);

      for (let m = 0; m < moves.length; m++) {
        const { i, j, amount } = moves[m];
        const next = cloneTubes(tubes);
        for (let k = 0; k < amount; k++) {
          next[j].push(next[i].pop());
        }
        if (dfs(next)) return true;
      }

      return false;
    }

    return dfs(start);
  }

  /**
   * ランダム配置を生成してソルバーでクリア保証する補助ジェネレータ
   * （逆算シャッフルで十分に混ざりきらなかった場合のフォールバック）
   */
  function generateVerifiedRandom(colorCount) {
    const colorPool = shuffleArray(COLORS.map((_, idx) => idx)).slice(0, colorCount);

    for (let attempt = 0; attempt < 40; attempt++) {
      const cells = [];
      for (const c of colorPool) {
        for (let k = 0; k < CAPACITY; k++) {
          cells.push(c);
        }
      }
      shuffleArray(cells);

      const tubes = [];
      let validMix = true;
      for (let i = 0; i < colorCount; i++) {
        const tube = cells.slice(i * CAPACITY, (i + 1) * CAPACITY);
        if (isTubeComplete(tube)) {
          validMix = false;
          break;
        }
        tubes.push(tube);
      }
      if (!validMix) continue;

      for (let e = 0; e < EMPTY_TUBES; e++) {
        tubes.push([]);
      }

      // 少なくとも1手以上動かせる配置で、ソルバーでクリア証明できたものを採用
      if (isSolvable(tubes, 5000)) {
        return tubes;
      }
    }

    // 万が一の最終フォールバック：確実な逆算1回スワップ盤面
    const fallback = colorPool.map((c) => [c, c, c, c]);
    for (let i = 0; i < colorCount; i++) {
      const nextIdx = (i + 1) % colorCount;
      const tmp = fallback[i][3];
      fallback[i][3] = fallback[nextIdx][3];
      fallback[nextIdx][3] = tmp;
    }
    return [...fallback, [], []];
  }

  function createStagePuzzle(stage) {
    const colorCount = getColorCountForStage(stage);

    // まず完成状態からの逆算シャッフルでしっかり混ざった盤面を生成
    for (let tries = 0; tries < 12; tries++) {
      const candidate = generateByReverseShuffle(colorCount);
      if (candidate && isMixedEnough(candidate, colorCount) && isSolvable(candidate, 5000)) {
        return candidate;
      }
    }

    // 色数が多くて逆算だけでは浅い場合は、ソルバーでクリア証明した盤面を生成
    return generateVerifiedRandom(colorCount);
  }

  function isMixedEnough(tubes, colorCount) {
    // どの色入り試験管も未完成で、平均2色以上混ざっていることを確認
    let distinctSum = 0;
    for (let i = 0; i < colorCount; i++) {
      if (isTubeComplete(tubes[i])) return false;
      distinctSum += new Set(tubes[i]).size;
    }
    return distinctSum / colorCount >= 2.2;
  }

  // --- 保存・復元 (localStorage) ---

  function saveState() {
    try {
      const payload = {
        stage: state.stage,
        clearedCount: state.clearedCount,
        initialTubes: state.initialTubes,
        tubes: state.tubes,
        history: state.history
      };
      localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
    } catch (_) {
      // プライベートブラウズ等で保存不可でも動作継続
    }
  }

  function isValidTubesArray(tubes) {
    if (!Array.isArray(tubes) || tubes.length < 3 || tubes.length > 14) return false;
    return tubes.every(
      (t) =>
        Array.isArray(t) &&
        t.length <= CAPACITY &&
        t.every((c) => Number.isInteger(c) && c >= 0 && c < COLORS.length)
    );
  }

  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return false;
      const parsed = JSON.parse(raw);
      if (
        !parsed ||
        !Number.isInteger(parsed.stage) ||
        parsed.stage < 1 ||
        !Number.isInteger(parsed.clearedCount) ||
        parsed.clearedCount < 0 ||
        !isValidTubesArray(parsed.initialTubes) ||
        !isValidTubesArray(parsed.tubes)
      ) {
        return false;
      }
      state = {
        stage: parsed.stage,
        clearedCount: parsed.clearedCount,
        initialTubes: parsed.initialTubes,
        tubes: parsed.tubes,
        history: Array.isArray(parsed.history) ? parsed.history : []
      };
      // すでにクリア済みの状態で閉じられていた場合は新しいステージを開始
      if (isSolved(state.tubes)) {
        startStage(state.stage, false);
      }
      return true;
    } catch (_) {
      return false;
    }
  }

  // --- ステージ制御 ---

  function startStage(stageNum, save = true) {
    const puzzle = createStagePuzzle(stageNum);
    state.stage = stageNum;
    state.initialTubes = cloneTubes(puzzle);
    state.tubes = cloneTubes(puzzle);
    state.history = [];
    selectedIndex = null;
    isAnimating = false;
    completedSet = new Set();
    hideClearModal();
    if (save) saveState();
    renderBoard();
    updateUI();
  }

  function restartStage() {
    if (isAnimating) return;
    state.tubes = cloneTubes(state.initialTubes);
    state.history = [];
    selectedIndex = null;
    completedSet = new Set();
    saveState();
    renderBoard();
    updateUI();
  }

  function undoMove() {
    if (isAnimating || state.history.length === 0) return;
    state.tubes = state.history.pop();
    selectedIndex = null;
    syncCompletedSet();
    saveState();
    renderBoard();
    updateUI();
  }

  function syncCompletedSet() {
    completedSet = new Set();
    state.tubes.forEach((tube, idx) => {
      if (isTubeComplete(tube)) completedSet.add(idx);
    });
  }

  // --- 描画 ---

  function getRowSplit(totalCount) {
    if (totalCount <= 5) return [totalCount];
    const topRow = Math.ceil(totalCount / 2);
    const bottomRow = totalCount - topRow;
    return [topRow, bottomRow];
  }

  function createCheckSvg() {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('viewBox', '0 0 16 16');
    svg.setAttribute('width', '13');
    svg.setAttribute('height', '13');
    svg.setAttribute('aria-hidden', 'true');
    const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    path.setAttribute('d', 'M3.2 8.4L6.5 11.6L12.8 4.8');
    path.setAttribute('fill', 'none');
    path.setAttribute('stroke', 'currentColor');
    path.setAttribute('stroke-width', '2.3');
    path.setAttribute('stroke-linecap', 'round');
    path.setAttribute('stroke-linejoin', 'round');
    svg.appendChild(path);
    return svg;
  }

  function renderBoard(enteringTargetIdx = -1, enteringCount = 0) {
    const total = state.tubes.length;
    const rows = getRowSplit(total);
    const maxCols = Math.max(...rows);

    boardEl.dataset.rows = String(rows.length);
    boardEl.dataset.cols = String(maxCols);
    boardEl.innerHTML = '';

    let tubeIdx = 0;
    for (const rowCount of rows) {
      const rowEl = document.createElement('div');
      rowEl.className = 'tube-row';

      for (let r = 0; r < rowCount; r++) {
        const idx = tubeIdx++;
        const tube = state.tubes[idx];
        const complete = isTubeComplete(tube);

        const slotEl = document.createElement('div');
        slotEl.className = 'tube-slot';
        if (complete) slotEl.classList.add('is-complete');
        slotEl.dataset.index = String(idx);

        const badgeEl = document.createElement('span');
        badgeEl.className = 'complete-badge';
        badgeEl.setAttribute('aria-hidden', 'true');
        badgeEl.appendChild(createCheckSvg());
        slotEl.appendChild(badgeEl);

        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'tube';
        btn.dataset.index = String(idx);
        if (idx === selectedIndex) btn.classList.add('is-selected');
        if (complete) btn.classList.add('is-complete');

        const colorNames = tube.map((c) => COLORS[c].name).join('、');
        btn.setAttribute(
          'aria-label',
          tube.length === 0
            ? `試験管 ${idx + 1}（空）`
            : `試験管 ${idx + 1}（下から ${colorNames}${complete ? '・完成' : ''}）`
        );

        const rimEl = document.createElement('span');
        rimEl.className = 'tube-rim';
        rimEl.setAttribute('aria-hidden', 'true');

        const glassEl = document.createElement('span');
        glassEl.className = 'tube-glass';
        glassEl.setAttribute('aria-hidden', 'true');

        const stackEl = document.createElement('span');
        stackEl.className = 'water-stack';

        for (let layerIdx = 0; layerIdx < tube.length; layerIdx++) {
          const colorId = tube[layerIdx];
          const colorInfo = COLORS[colorId];
          const layerEl = document.createElement('span');
          layerEl.className = 'water-layer';
          layerEl.style.setProperty('--water-color', colorInfo.hex);
          layerEl.style.setProperty('--water-top', colorInfo.top);

          if (layerIdx === tube.length - 1) {
            layerEl.classList.add('is-top');
          }
          if (layerIdx > 0 && tube[layerIdx - 1] !== colorId) {
            layerEl.classList.add('has-border-bottom');
          }
          if (
            idx === enteringTargetIdx &&
            layerIdx >= tube.length - enteringCount
          ) {
            layerEl.classList.add('is-entering');
          }
          stackEl.appendChild(layerEl);
        }

        glassEl.appendChild(stackEl);
        btn.appendChild(rimEl);
        btn.appendChild(glassEl);

        btn.addEventListener('click', () => handleTubeTap(idx));

        slotEl.appendChild(btn);
        rowEl.appendChild(slotEl);
      }

      boardEl.appendChild(rowEl);
    }
  }

  function updateUI() {
    stageNumberEl.textContent = String(state.stage);
    clearCountEl.textContent = String(state.clearedCount);
    btnUndo.disabled = state.history.length === 0;

    if (selectedIndex !== null) {
      guideTextEl.textContent = '移したい試験管をタップしてください';
      guideTextEl.classList.add('is-active');
    } else {
      guideTextEl.textContent = '試験管をタップして水を移します';
      guideTextEl.classList.remove('is-active');
    }
  }

  function spawnSparkles(slotEl) {
    const offsets = [
      { sx: '-18px', sy: '-24px' },
      { sx: '18px', sy: '-24px' },
      { sx: '-10px', sy: '-34px' },
      { sx: '10px', sy: '-32px' }
    ];
    offsets.forEach((pos, idx) => {
      const dot = document.createElement('span');
      dot.className = 'sparkle';
      dot.style.setProperty('--sx', pos.sx);
      dot.style.setProperty('--sy', pos.sy);
      dot.style.animationDelay = `${idx * 45}ms`;
      slotEl.appendChild(dot);
      setTimeout(() => dot.remove(), 900);
    });
  }

  // --- タップ操作と注ぐアニメーション ---

  function triggerInvalidFeedback(index) {
    const tubeEl = boardEl.querySelector(`.tube[data-index="${index}"]`);
    if (!tubeEl) return;
    tubeEl.classList.remove('is-invalid');
    // リフローで再トリガー
    void tubeEl.offsetWidth;
    tubeEl.classList.add('is-invalid');
    setTimeout(() => tubeEl.classList.remove('is-invalid'), 340);
  }

  function handleTubeTap(index) {
    if (isAnimating) return;

    const tappedTube = state.tubes[index];

    // まだ何も選択していないとき
    if (selectedIndex === null) {
      if (tappedTube.length === 0) {
        triggerInvalidFeedback(index);
        return;
      }
      selectedIndex = index;
      updateSelectionVisual();
      updateUI();
      return;
    }

    // 同じ試験管をタップしたら選択解除
    if (selectedIndex === index) {
      selectedIndex = null;
      updateSelectionVisual();
      updateUI();
      return;
    }

    const fromIdx = selectedIndex;
    const toIdx = index;
    const fromTube = state.tubes[fromIdx];
    const toTube = state.tubes[toIdx];

    if (!canPour(fromTube, toTube)) {
      selectedIndex = null;
      updateSelectionVisual();
      triggerInvalidFeedback(toIdx);
      updateUI();
      return;
    }

    performPour(fromIdx, toIdx);
  }

  function updateSelectionVisual() {
    const tubeEls = boardEl.querySelectorAll('.tube');
    tubeEls.forEach((el) => {
      const idx = Number(el.dataset.index);
      el.classList.toggle('is-selected', idx === selectedIndex);
    });
  }

  function performPour(fromIdx, toIdx) {
    isAnimating = true;
    const fromTube = state.tubes[fromIdx];
    const toTube = state.tubes[toIdx];
    const amount = getPourAmount(fromTube, toTube);
    const pourColorId = fromTube[fromTube.length - 1];
    const pourColorHex = COLORS[pourColorId].hex;

    const fromEl = boardEl.querySelector(`.tube[data-index="${fromIdx}"]`);
    const toEl = boardEl.querySelector(`.tube[data-index="${toIdx}"]`);

    // 履歴を保存（1手戻す用）
    state.history.push(cloneTubes(state.tubes));

    // 注ぐアニメーション計算
    if (fromEl && toEl) {
      const fromRect = fromEl.getBoundingClientRect();
      const toRect = toEl.getBoundingClientRect();
      const pourToRight = toRect.left >= fromRect.left;

      const offsetX = pourToRight
        ? toRect.left - fromRect.left - fromRect.width * 0.45
        : toRect.left - fromRect.left + fromRect.width * 0.45;
      const offsetY = toRect.top - fromRect.top - 42;
      const rot = pourToRight ? '48deg' : '-48deg';

      fromEl.classList.remove('is-selected');
      fromEl.style.setProperty('--pour-x', `${Math.round(offsetX)}px`);
      fromEl.style.setProperty('--pour-y', `${Math.round(offsetY)}px`);
      fromEl.style.setProperty('--pour-rot', rot);
      fromEl.classList.add('is-pouring');

      // 水流の表示位置を注ぎ先の上部へ合わせる
      const streamLeft = toRect.left + toRect.width / 2 - 4;
      const streamTop = toRect.top - 16;
      const filledRatio = (toTube.length + amount * 0.5) / CAPACITY;
      const streamHeight = Math.max(36, toRect.height * (0.9 - filledRatio * 0.65));

      setTimeout(() => {
        pourStreamEl.style.left = `${Math.round(streamLeft)}px`;
        pourStreamEl.style.top = `${Math.round(streamTop)}px`;
        pourStreamEl.style.height = `${Math.round(streamHeight)}px`;
        pourStreamEl.style.background = pourColorHex;
        pourStreamEl.classList.remove('is-active');
        void pourStreamEl.offsetWidth;
        pourStreamEl.classList.add('is-active');
      }, 110);
    }

    // 実際のデータ更新と再描画
    setTimeout(() => {
      for (let k = 0; k < amount; k++) {
        state.tubes[toIdx].push(state.tubes[fromIdx].pop());
      }
      selectedIndex = null;
      const newlyCompleted = isTubeComplete(state.tubes[toIdx]) && !completedSet.has(toIdx);
      syncCompletedSet();
      saveState();

      renderBoard(toIdx, amount);
      updateUI();

      if (newlyCompleted) {
        const slotEl = boardEl.querySelector(`.tube-slot[data-index="${toIdx}"]`);
        if (slotEl) spawnSparkles(slotEl);
      }

      isAnimating = false;
      pourStreamEl.classList.remove('is-active');

      // クリア判定
      if (isSolved(state.tubes)) {
        handleStageClear();
      }
    }, 340);
  }

  function handleStageClear() {
    state.clearedCount += 1;
    saveState();
    updateUI();

    const message = CLEAR_MESSAGES[(state.clearedCount - 1) % CLEAR_MESSAGES.length];
    modalStageEl.textContent = String(state.stage);
    modalMessageEl.textContent = message;
    modalClearCountEl.textContent = String(state.clearedCount);

    setTimeout(() => {
      clearModalEl.hidden = false;
      btnNextStage.focus();
    }, 360);
  }

  function hideClearModal() {
    clearModalEl.hidden = true;
  }

  // --- イベント登録 ---

  btnUndo.addEventListener('click', undoMove);
  btnRestart.addEventListener('click', restartStage);
  btnNew.addEventListener('click', () => {
    if (isAnimating) return;
    startStage(state.stage);
  });
  btnNextStage.addEventListener('click', () => {
    startStage(state.stage + 1);
  });

  // --- PWA Service Worker 登録 ---

  if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('./sw.js').catch(() => {
        // オフライン環境や非対応環境では静かにスキップ
      });
    });
  }

  // --- 初期化 ---

  if (loadState()) {
    syncCompletedSet();
    renderBoard();
    updateUI();
  } else {
    startStage(1);
  }
})();
