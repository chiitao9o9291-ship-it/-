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
    moveLimit: 20,
    movesUsed: 0,
    initialTubes: [],
    tubes: [],
    history: []
  };

  let selectedIndex = null;
  let isAnimating = false;
  let completedSet = new Set();
  let activeHint = null;
  let hintMessage = null;
  let hasScaredThisStage = false;
  let scareTimer = null;

  // DOM要素
  const boardEl = document.getElementById('board');
  const stageNumberEl = document.getElementById('stage-number');
  const clearCountEl = document.getElementById('clear-count');
  const guideTextEl = document.getElementById('guide-text');
  const movesPillEl = document.getElementById('moves-pill');
  const movesLeftEl = document.getElementById('moves-left');
  const pourStreamEl = document.getElementById('pour-stream');
  const btnUndo = document.getElementById('btn-undo');
  const btnHint = document.getElementById('btn-hint');
  const btnRestart = document.getElementById('btn-restart');
  const btnNew = document.getElementById('btn-new');
  const clearModalEl = document.getElementById('clear-modal');
  const modalStageEl = document.getElementById('modal-stage');
  const modalMessageEl = document.getElementById('modal-message');
  const modalClearCountEl = document.getElementById('modal-clear-count');
  const btnNextStage = document.getElementById('btn-next-stage');
  const failModalEl = document.getElementById('fail-modal');
  const btnFailUndo = document.getElementById('btn-fail-undo');
  const btnFailRestart = document.getElementById('btn-fail-restart');
  const btnFailNew = document.getElementById('btn-fail-new');
  const jumpscareOverlayEl = document.getElementById('jumpscare-overlay');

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

  // 程よく手応えのある難易度カーブ（ステージ1から4色、ステージ14で最大10色）
  function getColorCountForStage(stage) {
    if (stage <= 1) return 4;
    if (stage === 2) return 5;
    if (stage <= 4) return 6;
    if (stage <= 6) return 7;
    if (stage <= 9) return 8;
    if (stage <= 13) return 9;
    return 10;
  }

  function calculateMoveLimit(solutionMoves, stage) {
    const buffer = stage <= 3 ? 6 : stage <= 9 ? 5 : 4;
    return Math.max(solutionMoves + buffer, 6);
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

  // --- クリア保証パズル生成（完成状態からの逆算シャッフル＋ソルバー検証＆手数算出） ---

  /**
   * 完成状態から逆算してシャッフルする。
   * 逆手（from -> to に 1層移す）は、順方向に to -> from で戻せる条件を厳密に満たす手のみ使用。
   */
  function generateByReverseShuffle(colorCount) {
    const colorPool = Array.from({ length: colorCount }, (_, idx) => idx);
    const tubes = colorPool.map((c) => [c, c, c, c]);
    for (let i = 0; i < EMPTY_TUBES; i++) {
      tubes.push([]);
    }

    const emptyA = colorCount;
    const cycles = colorCount * 10;

    for (let step = 0; step < cycles; step++) {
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
      tubes[d2].push(tubes[emptyA].pop());
    }

    const hasCompleted = tubes.slice(0, colorCount).some((t) => isTubeComplete(t));
    if (!hasCompleted) {
      const filled = shuffleArray(tubes.slice(0, colorCount));
      return [...filled, [], []];
    }
    return null;
  }

  /**
   * 順方向ルールでの高速ソルバー。
   * クリア可能な場合は { moves, firstMove } を返し、探索上限を超えた場合は null を返す。
   */
  function solveWithFirstMove(initialTubes, maxNodes = 8000) {
    const start = cloneTubes(initialTubes);
    const visited = new Set();
    let nodes = 0;

    function canonicalKey(tubes) {
      return tubes
        .map((t) => t.join(','))
        .sort()
        .join('|');
    }

    function dfs(tubes, depth) {
      if (isSolved(tubes)) return { moves: depth, firstMove: null };
      if (++nodes > maxNodes) return null;

      const key = canonicalKey(tubes);
      if (visited.has(key)) return null;
      visited.add(key);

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

          if (to.length === 0) {
            if (fromMono || usedEmptyTarget) continue;
            usedEmptyTarget = true;
          }

          const amount = getPourAmount(from, to);
          const run = getTopRunLength(from);
          let score = 0;
          if (to.length > 0 && to.length + amount === CAPACITY && isTubeMonochrome(to)) {
            score += 100;
          } else if (to.length > 0 && amount === run) {
            score += 40;
          } else if (to.length === 0 && from.length > run) {
            score += 15;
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
        const res = dfs(next, depth + 1);
        if (res) {
          return {
            moves: res.moves,
            firstMove: depth === 0 ? { from: i, to: j } : res.firstMove
          };
        }
      }

      return null;
    }

    return dfs(start, 0);
  }

  function solvePuzzle(initialTubes, maxNodes = 8000) {
    const res = solveWithFirstMove(initialTubes, maxNodes);
    return res ? res.moves : -1;
  }

  /**
   * しっかり混ざった高難度盤面かチェック（同色連続を減らし、色の種類を分散）
   */
  function isMixedEnough(tubes, colorCount, strict = true) {
    let distinctSum = 0;
    let adjacentSamePairs = 0;

    for (let i = 0; i < colorCount; i++) {
      const tube = tubes[i];
      if (isTubeComplete(tube)) return false;
      distinctSum += new Set(tube).size;
      for (let k = 1; k < tube.length; k++) {
        if (tube[k] === tube[k - 1]) adjacentSamePairs++;
      }
    }

    const avgDistinct = distinctSum / colorCount;
    if (strict) {
      const minDistinct = colorCount >= 6 ? 2.85 : 2.55;
      const maxPairs = Math.ceil(colorCount * 0.75);
      return avgDistinct >= minDistinct && adjacentSamePairs <= maxPairs;
    }
    return avgDistinct >= 2.3;
  }

  /**
   * しっかり混ざったランダム配置からソルバーでクリア保証＆手数算出するジェネレータ
   */
  function generateVerifiedRandom(colorCount, minSolutionMoves) {
    const colorPool = Array.from({ length: colorCount }, (_, idx) => idx);
    let bestFallback = null;

    for (let attempt = 0; attempt < 55; attempt++) {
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

      const strict = attempt < 35;
      if (!isMixedEnough(tubes, colorCount, strict)) continue;

      for (let e = 0; e < EMPTY_TUBES; e++) {
        tubes.push([]);
      }

      const solutionMoves = solvePuzzle(tubes, 6500);
      if (solutionMoves !== -1) {
        if (solutionMoves >= minSolutionMoves) {
          return { tubes, solutionMoves };
        }
        if (!bestFallback || solutionMoves > bestFallback.solutionMoves) {
          bestFallback = { tubes, solutionMoves };
        }
      }
    }

    if (bestFallback) return bestFallback;

    // 最終フォールバック：確実な逆算スワップ盤面
    const fallback = colorPool.map((c) => [c, c, c, c]);
    for (let i = 0; i < colorCount; i++) {
      const nextIdx = (i + 1) % colorCount;
      const tmp = fallback[i][3];
      fallback[i][3] = fallback[nextIdx][3];
      fallback[nextIdx][3] = tmp;
    }
    const finalTubes = [...fallback, [], []];
    const solutionMoves = Math.max(solvePuzzle(finalTubes, 4000), colorCount * 2);
    return { tubes: finalTubes, solutionMoves };
  }

  function createStagePuzzle(stage) {
    const colorCount = getColorCountForStage(stage);
    const minSolutionMoves = Math.round(colorCount * 2.5);

    // 1) 完成状態からの逆算シャッフルで十分に混ざった高難度盤面を試す
    for (let tries = 0; tries < 10; tries++) {
      const candidate = generateByReverseShuffle(colorCount);
      if (candidate && isMixedEnough(candidate, colorCount, true)) {
        const solutionMoves = solvePuzzle(candidate, 6000);
        if (solutionMoves >= minSolutionMoves) {
          return {
            tubes: candidate,
            moveLimit: calculateMoveLimit(solutionMoves, stage)
          };
        }
      }
    }

    // 2) より深く混ざったソルバー検証済み盤面を生成
    const generated = generateVerifiedRandom(colorCount, minSolutionMoves);
    return {
      tubes: generated.tubes,
      moveLimit: calculateMoveLimit(generated.solutionMoves, stage)
    };
  }

  // --- 保存・復元 (localStorage) ---

  function saveState() {
    try {
      const payload = {
        stage: state.stage,
        clearedCount: state.clearedCount,
        moveLimit: state.moveLimit,
        movesUsed: state.movesUsed,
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

      const history = Array.isArray(parsed.history) ? parsed.history : [];
      const hasMoveLimit = Number.isInteger(parsed.moveLimit) && parsed.moveLimit >= 1;
      const movesUsed =
        Number.isInteger(parsed.movesUsed) && parsed.movesUsed >= 0
          ? parsed.movesUsed
          : history.length;

      let moveLimit = hasMoveLimit ? parsed.moveLimit : null;
      if (moveLimit === null) {
        const solved = solvePuzzle(parsed.initialTubes, 5000);
        const estimated = solved > 0 ? solved : parsed.initialTubes.length * 3;
        moveLimit = calculateMoveLimit(estimated, parsed.stage);
      }

      state = {
        stage: parsed.stage,
        clearedCount: parsed.clearedCount,
        moveLimit,
        movesUsed,
        initialTubes: parsed.initialTubes,
        tubes: parsed.tubes,
        history
      };

      if (isSolved(state.tubes)) {
        startStage(state.stage, false);
      }
      return true;
    } catch (_) {
      return false;
    }
  }

  // --- ステージ制御 ---

  function clearHint() {
    activeHint = null;
    hintMessage = null;
  }

  function showHint() {
    if (isAnimating || isSolved(state.tubes)) return;
    if (getMovesLeft() <= 0) {
      showFailModal();
      return;
    }

    selectedIndex = null;
    const result = solveWithFirstMove(state.tubes, 14000);
    if (result && result.firstMove) {
      activeHint = result.firstMove;
      hintMessage = 'ヒント：「ここ」→「ここへ」移してみましょう';
    } else {
      activeHint = null;
      hintMessage =
        state.history.length > 0
          ? 'ここは難しそうです。「1手戻す」を試してみてください'
          : '「やり直す」か「新しい問題」を試してみてください';
    }

    renderBoard();
    updateUI();
  }

  function startStage(stageNum, save = true) {
    const { tubes, moveLimit } = createStagePuzzle(stageNum);
    state.stage = stageNum;
    state.moveLimit = moveLimit;
    state.movesUsed = 0;
    state.initialTubes = cloneTubes(tubes);
    state.tubes = cloneTubes(tubes);
    state.history = [];
    selectedIndex = null;
    isAnimating = false;
    completedSet = new Set();
    hasScaredThisStage = false;
    clearHint();
    hideModals();
    if (save) saveState();
    renderBoard();
    updateUI();
  }

  function restartStage() {
    if (isAnimating) return;
    state.tubes = cloneTubes(state.initialTubes);
    state.history = [];
    state.movesUsed = 0;
    selectedIndex = null;
    completedSet = new Set();
    hasScaredThisStage = false;
    clearHint();
    hideModals();
    saveState();
    renderBoard();
    updateUI();
  }

  function undoMove() {
    if (isAnimating || state.history.length === 0) return;
    state.tubes = state.history.pop();
    state.movesUsed = Math.max(0, state.movesUsed - 1);
    selectedIndex = null;
    clearHint();
    hideFailModal();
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

        if (activeHint && idx === activeHint.from) {
          const tagEl = document.createElement('span');
          tagEl.className = 'hint-tag hint-tag-from';
          tagEl.textContent = 'ここ';
          tagEl.setAttribute('aria-hidden', 'true');
          slotEl.appendChild(tagEl);
        } else if (activeHint && idx === activeHint.to) {
          const tagEl = document.createElement('span');
          tagEl.className = 'hint-tag hint-tag-to';
          tagEl.textContent = 'ここへ';
          tagEl.setAttribute('aria-hidden', 'true');
          slotEl.appendChild(tagEl);
        }

        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'tube';
        btn.dataset.index = String(idx);
        if (idx === selectedIndex) btn.classList.add('is-selected');
        if (complete) btn.classList.add('is-complete');
        if (activeHint && idx === activeHint.from) btn.classList.add('is-hint-from');
        if (activeHint && idx === activeHint.to) btn.classList.add('is-hint-to');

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

  function getMovesLeft() {
    return Math.max(0, state.moveLimit - state.movesUsed);
  }

  function updateUI() {
    const movesLeft = getMovesLeft();
    stageNumberEl.textContent = String(state.stage);
    clearCountEl.textContent = String(state.clearedCount);
    movesLeftEl.textContent = String(movesLeft);
    movesPillEl.classList.toggle('is-low', movesLeft <= 5);
    btnUndo.disabled = state.history.length === 0;

    if (hintMessage) {
      guideTextEl.textContent = hintMessage;
      guideTextEl.classList.add('is-active');
    } else if (selectedIndex !== null) {
      guideTextEl.textContent = '移したい試験管をタップ';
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
    void tubeEl.offsetWidth;
    tubeEl.classList.add('is-invalid');
    setTimeout(() => tubeEl.classList.remove('is-invalid'), 340);
  }

  function handleTubeTap(index) {
    if (isAnimating) return;
    if (getMovesLeft() <= 0 && !isSolved(state.tubes)) {
      showFailModal();
      return;
    }

    const tappedTube = state.tubes[index];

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
      state.movesUsed += 1;
      selectedIndex = null;
      clearHint();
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

      // クリア判定（ちょうど最後の1手で揃った場合もクリア扱い）
      if (isSolved(state.tubes)) {
        handleStageClear();
      } else if (getMovesLeft() <= 0) {
        triggerJumpscare(() => showFailModal());
      } else if (!hasScaredThisStage && state.movesUsed >= 5 && Math.random() < 0.15) {
        hasScaredThisStage = true;
        triggerJumpscare();
      }
    }, 340);
  }

  let scareDoneCallback = null;

  function dismissJumpscare() {
    if (!jumpscareOverlayEl || jumpscareOverlayEl.hidden) return;
    if (scareTimer) {
      clearTimeout(scareTimer);
      scareTimer = null;
    }
    jumpscareOverlayEl.hidden = true;
    jumpscareOverlayEl.classList.remove('is-active');
    const cb = scareDoneCallback;
    scareDoneCallback = null;
    if (cb) cb();
  }

  function triggerJumpscare(onDone) {
    if (!jumpscareOverlayEl) {
      if (onDone) onDone();
      return;
    }
    if (scareTimer) clearTimeout(scareTimer);
    scareDoneCallback = onDone || null;
    jumpscareOverlayEl.hidden = false;
    jumpscareOverlayEl.classList.remove('is-active');
    void jumpscareOverlayEl.offsetWidth;
    jumpscareOverlayEl.classList.add('is-active');
    scareTimer = setTimeout(dismissJumpscare, 950);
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

  function showFailModal() {
    btnFailUndo.disabled = state.history.length === 0;
    failModalEl.hidden = false;
    btnFailUndo.focus();
  }

  function hideFailModal() {
    failModalEl.hidden = true;
  }

  function hideModals() {
    clearModalEl.hidden = true;
    failModalEl.hidden = true;
  }

  // --- イベント登録 ---

  btnUndo.addEventListener('click', undoMove);
  btnHint.addEventListener('click', showHint);
  btnRestart.addEventListener('click', restartStage);
  if (jumpscareOverlayEl) {
    jumpscareOverlayEl.addEventListener('click', dismissJumpscare);
  }
  btnNew.addEventListener('click', () => {
    if (isAnimating) return;
    startStage(state.stage);
  });
  btnNextStage.addEventListener('click', () => {
    startStage(state.stage + 1);
  });

  btnFailUndo.addEventListener('click', undoMove);
  btnFailRestart.addEventListener('click', restartStage);
  btnFailNew.addEventListener('click', () => {
    if (isAnimating) return;
    startStage(state.stage);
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
    if (getMovesLeft() <= 0 && !isSolved(state.tubes)) {
      showFailModal();
    }
  } else {
    startStage(1);
  }
})();
