/**
 * 「貴方の確率」アプリ本体ロジック
 * 画面遷移・独立事象による確率計算・最レア項目抽出・シェアテキストコピーを担当する。
 */
(function () {
  'use strict';

  // 質問データ
  const questions = DIAGNOSIS_DATA.questions;
  const totalQuestions = questions.length;

  // 診断状態
  let currentIndex = 0;
  let answers = new Array(totalQuestions).fill(null);
  let isTransitioning = false;
  let currentResult = null;
  let toastTimerId = null;
  let copyButtonTimerId = null;

  // DOM 要素の参照
  const screens = {
    title: document.getElementById('screen-title'),
    quiz: document.getElementById('screen-quiz'),
    result: document.getElementById('screen-result')
  };

  const titleProvisionalNote = document.getElementById('title-provisional-note');
  const resultProvisionalNote = document.getElementById('result-provisional-note');
  const btnStart = document.getElementById('btn-start');
  const btnBack = document.getElementById('btn-back');
  const btnCopy = document.getElementById('btn-copy');
  const btnShareX = document.getElementById('btn-share-x');
  const btnRetry = document.getElementById('btn-retry');

  const quizProgressText = document.getElementById('quiz-progress-text');
  const quizProgressBar = document.getElementById('quiz-progress-bar');
  const quizBody = document.querySelector('.quiz-body');
  const quizCategory = document.getElementById('quiz-category');
  const quizQuestion = document.getElementById('quiz-question');
  const quizOptions = document.getElementById('quiz-options');

  const resultRank = document.getElementById('result-rank');
  const resultPercent = document.getElementById('result-percent');
  const resultOneIn = document.getElementById('result-one-in');
  const resultRarestList = document.getElementById('result-rarest-list');
  const resultBreakdownList = document.getElementById('result-breakdown-list');
  const resultSources = document.getElementById('result-sources');
  const resultSourcesList = document.getElementById('result-sources-list');
  const toast = document.getElementById('toast');

  /**
   * 割合（%）を指数表記にならず読みやすい文字列へ整形する。
   * 極小確率でも「0.00%」に潰れないよう、0.01%未満は有効数字2桁まで表示する。
   *
   * @param {number} probability 0〜1 の確率
   * @returns {string} 例: "1.27%" / "0.00000017%"
   */
  function formatPercentage(probability) {
    if (!Number.isFinite(probability) || probability < 0) {
      return '0.00%';
    }
    const percent = probability * 100;
    if (percent === 0) {
      return '0.00%';
    }
    if (percent >= 0.01) {
      return `${percent.toFixed(2)}%`;
    }
    // 最初の非ゼロ桁から有効数字2桁が表示される小数桁数を計算
    const firstNonZeroPos = Math.floor(-Math.log10(percent)) + 1;
    const decimals = Math.min(Math.max(firstNonZeroPos + 1, 3), 20);
    return `${percent.toFixed(decimals)}%`;
  }

  /**
   * 単一項目の割合（%）を簡潔な表記へ整形する。
   *
   * @param {number} rate 0〜100 の割合
   * @returns {string} 例: "62%" / "12.5%"
   */
  function formatRate(rate) {
    if (Number.isInteger(rate)) {
      return `${rate}%`;
    }
    return `${Number(rate.toFixed(2))}%`;
  }

  /**
   * 確率を「約◯人に1人」という直感的な日本語表記へ変換する。
   *
   * @param {number} probability 0〜1 の確率
   * @returns {string}
   */
  function formatOneInN(probability) {
    if (!Number.isFinite(probability) || probability <= 0) {
      return '算出不能';
    }
    const oneIn = Math.max(1, Math.round(1 / probability));

    if (oneIn < 100000) {
      return `約${oneIn.toLocaleString('ja-JP')}人に1人`;
    }

    if (oneIn < 100000000) {
      // 100万人以上は万単位で丸めてテンポよく読める表記にする
      if (oneIn >= 1000000) {
        const manRounded = Math.round(oneIn / 10000);
        return `約${manRounded.toLocaleString('ja-JP')}万人に1人`;
      }
      // 10万人〜99万9,999人は100人単位で丸めて読みやすくする
      let man = Math.floor(oneIn / 10000);
      let rem = Math.round((oneIn % 10000) / 100) * 100;
      if (rem === 10000) {
        man += 1;
        rem = 0;
      }
      if (rem === 0) {
        return `約${man.toLocaleString('ja-JP')}万人に1人`;
      }
      return `約${man.toLocaleString('ja-JP')}万${rem.toLocaleString('ja-JP')}人に1人`;
    }

    // 1億人以上は億・万単位で表記
    let oku = Math.floor(oneIn / 100000000);
    let man = Math.round((oneIn % 100000000) / 10000);
    if (man === 10000) {
      oku += 1;
      man = 0;
    }
    if (man === 0) {
      return `約${oku.toLocaleString('ja-JP')}億人に1人`;
    }
    return `約${oku.toLocaleString('ja-JP')}億${man.toLocaleString('ja-JP')}万人に1人`;
  }

  /**
   * 確率に応じた親しみやすいレア度称号を返す。
   *
   * @param {number} probability 0〜1 の確率
   * @returns {string}
   */
  function getRankLabel(probability) {
    const percent = probability * 100;
    if (percent >= 1) return '親しみやすい王道タイプ';
    if (percent >= 0.2) return 'ほどよく個性派タイプ';
    if (percent >= 0.05) return 'クラスに1人レベル';
    if (percent >= 0.005) return '街で見かけたらレア';
    if (percent >= 0.0001) return 'かなりの希少キャラ';
    return '伝説級の激レア存在';
  }

  /**
   * 全問の回答から独立事象の確率・最レア項目・表示用テキストを算出する。
   *
   * @param {Array} questionList 質問配列
   * @param {Array} answerList 選択済み option 配列
   * @returns {Object} 診断結果オブジェクト
   */
  function calculateDiagnosisResult(questionList, answerList) {
    let probability = 1;
    let minRate = Infinity;

    const items = questionList.map((question, index) => {
      const option = answerList[index];
      probability *= option.rate / 100;
      if (option.rate < minRate) {
        minRate = option.rate;
      }
      return {
        index,
        questionId: question.id,
        category: question.category,
        optionId: option.id,
        label: option.label,
        rate: option.rate,
        sourceNote: question.sourceNote
      };
    });

    // 同率最小の項目がある場合もすべて抽出する
    const rarestItems = items.filter((item) => item.rate === minRate);

    return {
      probability,
      percentText: formatPercentage(probability),
      oneInText: formatOneInN(probability),
      rankLabel: getRankLabel(probability),
      minRate,
      rarestItems,
      items
    };
  }

  /**
   * 画面を切り替え、遷移アニメーションを再生して先頭へスクロールする。
   *
   * @param {'title' | 'quiz' | 'result'} screenName
   */
  function showScreen(screenName) {
    Object.keys(screens).forEach((key) => {
      const el = screens[key];
      const isTarget = key === screenName;
      el.hidden = !isTarget;
      el.classList.remove('is-active');
      if (isTarget) {
        // アニメーションを再発火させるためのリフロー
        void el.offsetWidth;
        el.classList.add('is-active');
      }
    });
    window.scrollTo({ top: 0, behavior: 'auto' });
  }

  /**
   * 現在の質問画面（進捗・質問文・選択肢）を描画する。
   */
  function renderQuestion() {
    const question = questions[currentIndex];
    const stepNumber = currentIndex + 1;
    const progressRatio = (stepNumber / totalQuestions) * 100;
    const selectedOption = answers[currentIndex];

    quizProgressText.textContent = `Q${stepNumber} / ${totalQuestions}`;
    quizProgressBar.style.width = `${progressRatio}%`;

    // Q1では「もどる」を隠しつつ、ヘッダーの高さを維持する
    btnBack.classList.toggle('is-hidden', currentIndex === 0);
    btnBack.disabled = currentIndex === 0;

    quizCategory.textContent = question.category;
    quizQuestion.textContent = question.question;

    // 質問切替時の軽いアニメーションを再発火
    quizBody.classList.remove('is-updating');
    quizOptions.classList.remove('is-updating');
    void quizBody.offsetWidth;
    quizBody.classList.add('is-updating');
    quizOptions.classList.add('is-updating');

    // 選択肢ボタンを再生成
    quizOptions.innerHTML = '';
    question.options.forEach((option) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'option-btn';
      button.dataset.optionId = option.id;

      if (selectedOption && selectedOption.id === option.id) {
        button.classList.add('is-selected');
      }

      const labelSpan = document.createElement('span');
      labelSpan.className = 'option-label';
      labelSpan.textContent = option.label;

      const arrowSpan = document.createElement('span');
      arrowSpan.className = 'option-arrow';
      arrowSpan.setAttribute('aria-hidden', 'true');
      arrowSpan.textContent = '→';

      button.appendChild(labelSpan);
      button.appendChild(arrowSpan);

      button.addEventListener('click', () => handleSelectOption(option, button));
      quizOptions.appendChild(button);
    });
  }

  /**
   * 選択肢タップ時の処理。短い選択フィードバック後に次へ進む。
   *
   * @param {Object} option 選択された選択肢
   * @param {HTMLButtonElement} buttonEl タップされたボタン
   */
  function handleSelectOption(option, buttonEl) {
    if (isTransitioning) return;
    isTransitioning = true;

    answers[currentIndex] = option;

    // 他ボタンの選択状態を解除し、押したボタンを強調
    const allButtons = quizOptions.querySelectorAll('.option-btn');
    allButtons.forEach((btn) => {
      btn.classList.remove('is-selected', 'is-chosen');
    });
    buttonEl.classList.add('is-chosen');

    window.setTimeout(() => {
      isTransitioning = false;
      if (currentIndex < totalQuestions - 1) {
        currentIndex += 1;
        renderQuestion();
      } else {
        showResult();
      }
    }, 180);
  }

  /**
   * X（旧Twitter）等に貼り付けやすいシェアテキストを生成する。
   *
   * @param {Object} result calculateDiagnosisResult の戻り値
   * @returns {string}
   */
  function buildShareText(result) {
    const rarestSummary = result.rarestItems
      .map((item) => `「${item.label}（${formatRate(item.rate)}）」`)
      .join('・');

    const lines = [
      '【貴方の確率】',
      `私は全体の ${result.percentText}（${result.oneInText}）でした！`,
      `いちばんレアだった項目：${rarestSummary}`,
      '#貴方の確率'
    ];

    // 公開URL（https/http かつ localhost 以外）で開かれている場合のみURLを付与
    const { protocol, hostname, href } = window.location;
    const isHttp = protocol === 'https:' || protocol === 'http:';
    const isLocalHost = hostname === 'localhost' || hostname === '127.0.0.1' || hostname === '[::1]';
    if (isHttp && !isLocalHost) {
      lines.push(href);
    }

    return lines.join('\n');
  }

  /**
   * トースト通知を一時表示する。
   *
   * @param {string} message 表示メッセージ
   */
  function showToast(message) {
    if (toastTimerId !== null) {
      window.clearTimeout(toastTimerId);
    }
    toast.textContent = message;
    toast.hidden = false;

    toastTimerId = window.setTimeout(() => {
      toast.hidden = true;
      toastTimerId = null;
    }, 2400);
  }

  /**
   * 結果テキストをクリップボードにコピーする（フォールバック付き）。
   *
   * @param {string} text コピーする文字列
   */
  async function copyShareText(text) {
    let copied = false;

    // 1. モダンな Clipboard API を優先利用
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      try {
        await navigator.clipboard.writeText(text);
        copied = true;
      } catch (_error) {
        copied = false;
      }
    }

    // 2. 利用不可・権限拒否時は一時テキストエリアでフォールバック
    if (!copied) {
      const textarea = document.createElement('textarea');
      textarea.value = text;
      textarea.setAttribute('readonly', '');
      textarea.style.position = 'fixed';
      textarea.style.top = '-9999px';
      textarea.style.left = '-9999px';
      document.body.appendChild(textarea);
      textarea.focus();
      textarea.select();
      try {
        copied = document.execCommand('copy');
      } catch (_error) {
        copied = false;
      }
      document.body.removeChild(textarea);
    }

    if (copied) {
      showToast('結果テキストをコピーしました！');
      btnCopy.textContent = 'コピーしました！';
      btnCopy.classList.add('is-copied');
      if (copyButtonTimerId !== null) {
        window.clearTimeout(copyButtonTimerId);
      }
      copyButtonTimerId = window.setTimeout(() => {
        btnCopy.textContent = '結果テキストをコピー';
        btnCopy.classList.remove('is-copied');
        copyButtonTimerId = null;
      }, 2000);
    } else {
      showToast('コピーに失敗しました。もう一度お試しください。');
    }
  }

  /**
   * 結果画面を描画して表示する。
   */
  function showResult() {
    currentResult = calculateDiagnosisResult(questions, answers);

    // メイン結果の反映
    resultRank.textContent = currentResult.rankLabel;
    resultPercent.textContent = currentResult.percentText;
    resultPercent.classList.toggle('is-tiny', currentResult.percentText.length >= 9);
    resultOneIn.textContent = currentResult.oneInText;

    // 最レア項目ハイライトカードの描画（同率最小も全件表示）
    resultRarestList.innerHTML = '';
    currentResult.rarestItems.forEach((item) => {
      const li = document.createElement('li');
      li.className = 'rarest-item';

      const textWrap = document.createElement('div');
      textWrap.className = 'rarest-item-text';

      const categorySpan = document.createElement('span');
      categorySpan.className = 'rarest-category';
      categorySpan.textContent = item.category;

      const labelSpan = document.createElement('span');
      labelSpan.className = 'rarest-label';
      labelSpan.textContent = item.label;

      textWrap.appendChild(categorySpan);
      textWrap.appendChild(labelSpan);

      const rateSpan = document.createElement('span');
      rateSpan.className = 'rarest-rate';
      rateSpan.textContent = formatRate(item.rate);

      li.appendChild(textWrap);
      li.appendChild(rateSpan);
      resultRarestList.appendChild(li);
    });

    // 全8問の回答内訳リストの描画
    resultBreakdownList.innerHTML = '';
    currentResult.items.forEach((item) => {
      const isRarest = item.rate === currentResult.minRate;

      const li = document.createElement('li');
      li.className = 'breakdown-row';
      if (isRarest) {
        li.classList.add('is-rarest');
      }

      const head = document.createElement('div');
      head.className = 'breakdown-row-head';

      const categoryWrap = document.createElement('span');
      categoryWrap.className = 'breakdown-category';
      categoryWrap.textContent = `Q${item.index + 1} ${item.category}`;

      if (isRarest) {
        const rareTag = document.createElement('span');
        rareTag.className = 'rare-tag';
        rareTag.textContent = 'RARE';
        categoryWrap.appendChild(rareTag);
      }

      const rateSpan = document.createElement('span');
      rateSpan.className = 'breakdown-rate';
      rateSpan.textContent = formatRate(item.rate);

      head.appendChild(categoryWrap);
      head.appendChild(rateSpan);

      const labelP = document.createElement('p');
      labelP.className = 'breakdown-label';
      labelP.textContent = item.label;

      const barTrack = document.createElement('div');
      barTrack.className = 'rate-bar-track';
      barTrack.setAttribute('aria-hidden', 'true');

      const barFill = document.createElement('div');
      barFill.className = 'rate-bar-fill';
      barFill.style.width = `${Math.max(2, Math.min(100, item.rate))}%`;
      barTrack.appendChild(barFill);

      li.appendChild(head);
      li.appendChild(labelP);
      li.appendChild(barTrack);
      resultBreakdownList.appendChild(li);
    });

    // 出典メモ一覧の描画（再表示時は折りたたみを閉じておく）
    resultSources.open = false;
    resultSourcesList.innerHTML = '';
    currentResult.items.forEach((item) => {
      const li = document.createElement('li');
      li.className = 'source-item';

      const title = document.createElement('strong');
      title.textContent = `Q${item.index + 1} ${item.category}：`;

      li.appendChild(title);
      li.appendChild(document.createTextNode(item.sourceNote));
      resultSourcesList.appendChild(li);
    });

    // Xシェアリンクの更新
    const shareText = buildShareText(currentResult);
    btnShareX.href = `https://twitter.com/intent/tweet?text=${encodeURIComponent(shareText)}`;

    // コピーボタンの状態をリセット
    if (copyButtonTimerId !== null) {
      window.clearTimeout(copyButtonTimerId);
      copyButtonTimerId = null;
    }
    btnCopy.textContent = '結果テキストをコピー';
    btnCopy.classList.remove('is-copied');

    showScreen('result');
  }

  /**
   * 診断を最初からやり直す。
   */
  function startDiagnosis() {
    currentIndex = 0;
    answers = new Array(totalQuestions).fill(null);
    isTransitioning = false;
    currentResult = null;
    renderQuestion();
    showScreen('quiz');
  }

  /**
   * 仮データの注記を各画面へ反映し、イベントリスナーを登録する。
   */
  function init() {
    const notice = DIAGNOSIS_DATA.isProvisionalData ? DIAGNOSIS_DATA.provisionalNotice : '';
    titleProvisionalNote.textContent = notice;
    titleProvisionalNote.hidden = !notice;
    resultProvisionalNote.textContent = notice;
    resultProvisionalNote.hidden = !notice;

    btnStart.addEventListener('click', startDiagnosis);

    btnBack.addEventListener('click', () => {
      if (isTransitioning || currentIndex === 0) return;
      currentIndex -= 1;
      renderQuestion();
    });

    btnCopy.addEventListener('click', () => {
      if (!currentResult) return;
      const shareText = buildShareText(currentResult);
      copyShareText(shareText);
    });

    btnRetry.addEventListener('click', startDiagnosis);
  }

  init();
})();
