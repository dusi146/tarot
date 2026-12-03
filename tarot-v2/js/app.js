/* Application UI and services around the original Gemini 3D director. */
(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const engine = window.TarotExperience, persona = window.TarotPersona, reading = window.TarotReading;
  const preview = ['localhost', '127.0.0.1'].includes(location.hostname) && new URLSearchParams(location.search).get('preview') === '1';
  const spreads = {
    time: { id: 'time', name: 'Dòng thời gian', count: 3, slots: ['Quá Khứ', 'Hiện Tại', 'Tương Lai'] },
    single: { id: 'single', name: 'Một lá', count: 1, slots: ['Thông Điệp'] },
    mind: { id: 'mind', name: 'Cân bằng', count: 3, slots: ['Thân', 'Tâm', 'Trí'] },
    solution: { id: 'solution', name: 'Gỡ rối', count: 4, slots: ['Vấn Đề', 'Trở Ngại', 'Lời Khuyên', 'Kết Quả'] }
  };
  Object.values(spreads).forEach(spread => { spread.slots = spread.slots.map(title => ({ title })); });
  const profile = window.TarotProfile.create(() => localStorage);
  const ai = window.TarotAI.create({ endpoint: window.TAROT_SHEETS_CONFIG.endpoint });
  let version = 0, readingPending = false, chatPending = false, sheetSession = null, feedbackPending = false, nudged = false, authPending = false;
  let state = { userName: '', userGender: '', userQuestion: '', userVibe: 'rot', dob: {}, zodiac: '', activeSpread: spreads.time, selectedCards: [], readingResult: '', followupHistory: [], readingGrantId: null, savedReadingId: null, chatRemaining: 0 };
  let ready = false, optionsAnimation = null, toastTimer, restarting = false, readingRetryTimer;
  const picked = name => document.querySelector('input[name="' + name + '"]:checked')?.value;
  const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
  function toast(text) { $('toast').textContent = text; $('toast').classList.add('show'); clearTimeout(toastTimer); toastTimer = setTimeout(() => $('toast').classList.remove('show'), 3600); }
  window.addEventListener('tarot:notice', event => toast(event.detail));
  function getProfile() {
    return { name: $('name').value, gender: $('gender').value,
      dob: { day: Number($('birth-day').value) || '', month: Number($('birth-month').value) || '', year: Number($('birth-year').value) || '' },
      vibe: picked('vibe'), spread: picked('spread') };
  }
  function updateProfile() {
    const value = getProfile(), dob = value.dob;
    profile.save(value);
    $('tone-description').textContent = persona.tone(value.vibe).description;
    $('zodiac').textContent = dob.day && dob.month ? persona.zodiac(dob.day, dob.month, dob.year || 2000) || 'Bạn kiểm tra lại ngày sinh nhé.' : '';
  }
  function restoreProfile(value) {
    $('name').value = value.name; $('gender').value = value.gender;
    for (const key of ['day', 'month', 'year']) $('birth-' + key).value = value.dob[key];
    for (const name of ['spread', 'vibe']) {
      const field = document.querySelector('input[name="' + name + '"][value="' + value[name] + '"]'); if (field) field.checked = true;
    }
    updateProfile();
  }
  for (const [id, maximum] of [['birth-day', 31], ['birth-month', 12]]) {
    for (let i = 1; i <= maximum; i++) $(id).add(new Option(String(i).padStart(2, '0'), i));
  }
  for (let year = new Date().getFullYear(); year >= 1920; year--) $('birth-year').add(new Option(String(year), year));
  restoreProfile(profile.load());
  $('intent-form').addEventListener('input', updateProfile);
  $('intent-form').addEventListener('change', updateProfile);
  $('forget-profile').addEventListener('click', () => { restoreProfile(window.TarotProfile.clean()); profile.clear(); toast('Rót đã quên thông tin đã nhớ.'); });
  $('options-toggle').addEventListener('click', () => {
    window.TarotMobile?.feel('ui');
    const content = $('personal-options'), button = $('options-toggle'), opening = button.getAttribute('aria-expanded') !== 'true';
    const before = content.hidden ? 0 : content.getBoundingClientRect().height;
    optionsAnimation?.cancel(); content.hidden = false; content.style.height = 'auto';
    const after = opening ? content.scrollHeight : 0;
    button.setAttribute('aria-expanded', String(opening));
    optionsAnimation = content.animate([{ height: before + 'px', opacity: opening ? .4 : 1 }, { height: after + 'px', opacity: opening ? 1 : 0 }],
      { duration: matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 440, easing: 'cubic-bezier(.22,1,.36,1)' });
    optionsAnimation.onfinish = () => { content.hidden = !opening; content.style.height = ''; optionsAnimation = null; };
  });
  function clearSession() {
    clearTimeout(readingRetryTimer); $('retry-reading').disabled = false; $('retry-reading').textContent = 'Thử lại lời giải';
    if ($('reading-share-btn')) $('reading-share-btn').hidden = true;
    if ($('vip-greeting-banner')) { $('vip-greeting-banner').hidden = true; $('vip-greeting-banner').textContent = ''; }
    version++; readingPending = chatPending = feedbackPending = false; sheetSession = null; nudged = false;
    state.readingResult = ''; state.selectedCards = []; state.followupHistory = [];
    state.readingGrantId = null; state.savedReadingId = null; state.chatRemaining = 0;
    window.TarotSpoiler?.destroy($('reading-text'));
    $('reading-text').textContent = ''; $('messages').textContent = ''; $('chat-input').value = '';
    $('reading-loading').hidden = false; $('retry-reading').hidden = true;
    $('conversation').hidden = $('feedback-panel').hidden = true;
    $('chat-send').disabled = $('feedback-send').disabled = false;
    $('feedback-form').reset(); $('feedback-status').textContent = $('sheet-status').textContent = '';
    $('sheet-status').hidden = true;
    document.querySelector('#reading-modal .sheet-scroll').scrollTop = 0; $('reading-cards').scrollLeft = 0;
    $('open-reading').disabled = true;
    $('open-reading').classList.remove('reading-ready');
    $('open-reading').textContent = 'Xem lời giải';
  }
  async function restart() {
    if (restarting) return;
    restarting = true; version++;
    await Promise.all([...document.querySelectorAll('dialog[open]')].map(closeDialog));
    try {
      await engine.returnHome();
      clearSession(); state.userQuestion = ''; $('question').value = '';
    } finally { restarting = false; }
  }
  $('intent-form').addEventListener('submit', async event => {
    event.preventDefault(); if (!ready || restarting || authPending || document.body.dataset.act !== 'HOME') return;
    const value = getProfile(), dob = value.dob, anyDate = dob.day || dob.month || dob.year;
    if (anyDate && (!dob.day || !dob.month || !dob.year || !persona.validDate(dob.day, dob.month, dob.year))) {
      $('form-error').textContent = 'Bạn nhập đủ ngày, tháng, năm sinh hợp lệ hoặc để trống cả ba nhé.'; return;
    }
    const question = $('question').value.trim();
    if (!question) { $('form-error').textContent = 'Bạn để lại một câu hỏi để Rót hiểu điều bạn đang nghĩ nhé.'; $('question').focus(); return; }
    // Phương án A (Onboarding): Khách mới xáo bài 3D, rút và lật bài miễn phí trước khi mở khóa lời giải 5 Token.
    clearSession();
    state = { userName: value.name.trim(), userGender: value.gender, userQuestion: question, userVibe: value.vibe, dob, zodiac: persona.zodiac(dob.day, dob.month, dob.year),
      activeSpread: spreads[value.spread], selectedCards: [], readingResult: '', followupHistory: [],
      readingGrantId: null, savedReadingId: null, chatRemaining: 0 };
    $('form-error').textContent = ''; profile.save(value); engine.start(state.activeSpread);
  });
  function onStage(event) {
    const home = event.detail === 'HOME', returning = event.detail === 'RETURN';
    $('welcome-panel').hidden = !(home || returning);
    $('welcome-panel').inert = !home;
    $('begin-reading').disabled = !home;
    if (!home && !returning) document.body.classList.remove('return-arriving');
  }
  window.addEventListener('tarot:stage', onStage);
  window.addEventListener('tarot:selection', event => {
    if (document.body.dataset.act === 'RETURN') return;
    const selected = event.detail;
    if (!selected.length) return;
    state.selectedCards = selected;
    const complete = selected.length === state.activeSpread.count && selected.every(card => card.isFlipped);
    const becameComplete = complete && !$('open-reading').classList.contains('reading-ready');
    $('open-reading').disabled = !complete;
    $('open-reading').classList.toggle('reading-ready', complete);
    $('open-reading').textContent = complete ? (state.userVibe === 'rost' ? 'Read with Rost' : 'Đọc trải bài cùng ' + persona.tone(state.userVibe).label) : 'Xem lời giải';
    $('flip-all').hidden = complete;
    if (complete) $('reveal-header-hint').textContent = state.userVibe === 'rost' ? 'Tap a card for a closer look, or read the spread with Rost.' : 'Chạm vào lá để ngắm gần, hoặc cùng ' + persona.tone(state.userVibe).label + ' đọc trải bài.';
    if (becameComplete && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
      for (const element of [$('reveal-header-hint'), $('open-reading')]) {
        element.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 950, easing: 'ease-out' });
      }
    }
  });
  function setReady() { ready = true; $('begin-reading').disabled = false; if (document.body.dataset.act === 'HOME') $('welcome-panel').hidden = false; }
  window.addEventListener('tarot:ready', setReady);
  $('skip-intro').addEventListener('click', () => engine.skipIntro());
  $('brand-crest').addEventListener('click', () => { if (ready) restart(); });
  $('brand-crest').setAttribute('role', 'button'); $('brand-crest').tabIndex = 0;
  $('brand-crest').addEventListener('keydown', event => { if (event.key === 'Enter') restart(); });
  $('new-reading').addEventListener('click', restart);
  document.querySelectorAll('[data-restart]').forEach(button => button.addEventListener('click', restart));
  $('flip-all').addEventListener('click', () => engine.flipAll());
  const dialogFocus = new WeakMap(), dialogClosures = new WeakMap();
  function finalizeClosingDialogs() {
    for (const item of document.querySelectorAll('dialog.is-closing')) {
      if (item.open) item.close();
      item.removeAttribute('open');
      item.classList.remove('is-closing');
      item.inert = false;
      item.style.pointerEvents = '';
      dialogClosures.delete(item);
    }
  }
  function showDialog(id) {
    finalizeClosingDialogs();
    const dialog = $(id); if (!dialog) return;
    dialog.classList.remove('is-closing');
    dialog.inert = false;
    dialog.style.pointerEvents = '';
    if (dialog.open) return;
    dialogFocus.set(dialog, document.activeElement); engine.blockInput(true); dialog.showModal();
    $('modal-shade').classList.add('visible');
    dialog.querySelector('h2')?.focus({ preventScroll: true });
    requestAnimationFrame(() => requestAnimationFrame(() => { if (dialog.open && !dialog.classList.contains('is-closing')) dialog.classList.add('is-visible'); }));
  }
  function closeDialog(dialog) {
    if (!dialog || (!dialog.open && !dialog.classList.contains('is-closing'))) return Promise.resolve();
    if (dialogClosures.has(dialog)) return dialogClosures.get(dialog);
    const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
    dialog.classList.remove('is-visible');
    dialog.close(); // Immediately release top-layer ::backdrop & page inertness so rapid clicks never get swallowed
    if (![...document.querySelectorAll('dialog[open]')].some(item => !item.classList.contains('is-closing'))) $('modal-shade').classList.remove('visible');
    if (reduced) {
      dialog.classList.remove('is-closing');
      return Promise.resolve();
    }
    dialog.classList.add('is-closing');
    dialog.style.pointerEvents = 'none';
    dialog.setAttribute('open', '');
    const closing = new Promise(resolve => {
      setTimeout(() => {
        if (dialog.classList.contains('is-closing')) {
          dialog.removeAttribute('open');
          dialog.classList.remove('is-closing');
          dialog.style.pointerEvents = '';
        }
        dialogClosures.delete(dialog);
        resolve();
      }, 220);
    });
    dialogClosures.set(dialog, closing); return closing;
  }
  for (const dialog of document.querySelectorAll('dialog')) {
    dialog.addEventListener('close', () => {
      engine.blockInput(Boolean(document.querySelector('dialog[open]')));
      dialog.classList.remove('is-visible');
      if (!document.querySelector('dialog[open]')) $('modal-shade').classList.remove('visible');
      dialogFocus.get(dialog)?.focus({ preventScroll: true });
    });
    dialog.addEventListener('cancel', event => { event.preventDefault(); closeDialog(dialog); });
    dialog.addEventListener('click', event => { if (event.target === dialog) closeDialog(dialog); });
  }
  document.querySelectorAll('[data-close]').forEach(button => button.addEventListener('click', () => closeDialog($(button.dataset.close))));
  const handle = document.querySelector('.sheet-handle');
  let handleStart = null;
  handle.addEventListener('pointerdown', event => { handleStart = event.clientY; handle.setPointerCapture(event.pointerId); });
  handle.addEventListener('pointerup', event => { if (handleStart !== null && event.clientY - handleStart > 70) closeDialog($('reading-modal')); handleStart = null; });
  handle.addEventListener('pointercancel', () => { handleStart = null; });
  function logProfile(result) {
    return { name: state.userName || 'Khách', dob: state.dob.day ? [state.dob.day, state.dob.month, state.dob.year].join('/') : 'Không rõ',
      zodiac: state.zodiac || 'Không rõ', gender: state.userGender || 'Không rõ', question: state.userQuestion,
      spread: state.activeSpread.count + ' lá', vibe: state.userVibe,
      solver: (result?.provider ? 'Ta Văn Rót V2 / ' + result.provider + ' / ' + result.model : 'Ta Văn Rót V2 / Chưa có lời giải')
        + (window.TarotAI.diagnostics(result) ? ' [' + window.TarotAI.diagnostics(result) + ']' : ''),
      source: 'Ta Văn Rót V2 / ' + (new URLSearchParams(location.search).get('ref') || 'Trực tiếp / Không rõ') };
  }
  function demoReading() {
    if (state.userVibe === 'rost') return reading.fromStructured({
      greeting: 'Hello' + (state.userName ? ', ' + state.userName : '') + ', Rost here. Let’s take a closer look at your question.',
      cards: Object.fromEntries(state.selectedCards.map((card, i) => ['card_' + i, card.data.name + ' offers a starting point for reflecting on this question. Its position and orientation would shape the full interpretation, alongside the other cards and the details you shared. This is a layout preview, not an AI reading.'])),
      summary: 'This preview illustrates how Rost connects the spread to your question. A full reading would weigh the actual cards together, explain what supports a direction and what might complicate it, then identify a real-world sign to check. No conclusion about your circumstances is being made in this sample.',
      advice: 'This is a preview of the prediction section, rather than a prediction about your life. In the full reading, Rost would name one observable development, explain which cards suggest it and give a practical sign to check.'
    }, state);
    const opening = { rot: 'Mình chậm lại một chút nhé. Rót đang nghe điều bạn băn khoăn.',
      zot: 'Zót nói thẳng vào điều cần nhìn nhận nhé.', tot: 'Mình tách câu chuyện thành những việc có thể chủ động.',
      bot: 'Bót nghe bạn nè. Mình thử nhìn điều đang lặp lại trong câu chuyện của bạn.' }[state.userVibe];
    return [opening, ...state.selectedCards.map((card, index) => state.activeSpread.slots[index].title + ': ' + card.data.viName + '\n'
      + card.data.viName + ' ở vị trí này gợi ý về ' + (card.isReversed ? card.data.revMeaning : card.data.meaning).toLowerCase()
      + '. Bạn có thể đối chiếu điều ấy với câu hỏi của mình và chọn một việc thực tế để thay đổi, thay vì vội kết luận về tương lai.'),
      'Góc nhìn chung\nRót nghiêng về việc thử một bước vừa sức trước khi quyết định thay đổi lớn. ' + state.selectedCards[0].data.viName
        + ' gợi trọng tâm để bạn đối chiếu, còn cả trải bài cần được đọc cùng câu hỏi và những gì đã thực sự xảy ra. Điểm thuận là bạn có thể quan sát kết quả của một lựa chọn nhỏ; điểm vướng là mình chưa có đủ bối cảnh để kết luận thay bạn. Nếu thông tin mới khác với điều đang nghĩ, hướng đi cũng cần được điều chỉnh. Hãy đối chiếu bằng một phản hồi cụ thể, thay vì chỉ chờ cảm giác chắc chắn. Đây là nội dung minh họa bố cục, chưa phải lời giải AI.',
      'Phán đoán của Rót\nRót đoán rằng bạn sẽ thử một cách bắt đầu nhỏ trước khi quyết định thay đổi hẳn. Trong mẫu minh họa này, '
        + state.selectedCards[0].data.viName + ' gợi ý về ' + (state.selectedCards[0].isReversed ? state.selectedCards[0].data.revMeaning : state.selectedCards[0].data.meaning).toLowerCase()
        + ', từ đó nối sang khả năng thử trước một việc vừa sức. Dấu hiệu để đối chiếu là bạn chọn thử một việc cụ thể, thay vì chỉ tiếp tục cân nhắc. Bản thật sẽ dựa vào câu hỏi và toàn bộ lá bạn rút.\n\n' + reading.PREDICTION_NOTICE].join('\n\n').replace(/Rót/g, persona.tone(state.userVibe).label);
  }
  function syncReaderUI() {
    const name = persona.tone(state.userVibe).label, english = state.userVibe === 'rost';
    $('reader-eyebrow').textContent = english ? 'A PERSPECTIVE FROM ROST' : 'GÓC NHÌN TỪ ' + name.toUpperCase();
    $('reading-loading').querySelector('p').textContent = english ? 'Rost is reading your cards…' : name + ' đang đọc những lá bài…';
    $('conversation-title').textContent = english ? 'Clarify this spread' : 'Tâm sự gỡ mắc trải bài này';
    document.querySelector('.conversation-invitation').textContent = english ? 'Ask follow-up questions to unpack the cards you drew in this reading.' : 'Có điều gì còn cấn hoặc chưa rõ trong các lá bài vừa rút, cứ hỏi thêm để ' + name + ' gỡ mắc sâu hơn về trải bài này nha.';
    $('chat-input').placeholder = english ? 'Ask about this reading…' : 'Hỏi thêm để gỡ mắc về trải bài này…';
    $('chat-input').lang = english ? 'en' : 'vi';
    $('chat-send').textContent = english ? 'Send message' : 'Gửi tâm sự';
  }
  function renderSelectedCards() {
    reading.renderCards($('reading-cards'), state, document, 'images/');
    $('reading-cards').querySelectorAll('img').forEach((image, index) => { image.src = state.selectedCards[index].image; });
  }
  function updateReadingRetry() {
    clearTimeout(readingRetryTimer);
    const remaining = preview ? 0 : ai.retryAfter(), button = $('retry-reading');
    button.hidden = false; button.disabled = remaining > 0;
    button.textContent = remaining > 0 ? 'Thử lại sau ' + remaining + ' giây' : 'Thử lại lời giải';
    if (remaining > 0 && $('reading-modal').open) readingRetryTimer = setTimeout(updateReadingRetry, 1000);
  }
  function syncChatGate() {
    if (!window.TarotHub) return;
    const left = Math.max(0, Number(state.chatRemaining) || 0);
    const lockedBox = $('chat-gate-locked'), activeBox = $('chat-gate-active'), form = $('chat-form'), badge = $('chat-remaining-badge');
    if (lockedBox) lockedBox.hidden = left > 0;
    if (activeBox) activeBox.hidden = left <= 0;
    if (form) form.hidden = left <= 0;
    if (badge) badge.textContent = state.userVibe === 'rost' ? `${left} follow-up turns remaining` : `Còn ${left} câu tâm sự`;
    const desc = $('chat-gate-desc');
    if (desc) {
      const name = persona.tone(state.userVibe).label;
      desc.textContent = state.userVibe === 'rost'
        ? 'Unlock 3 follow-up questions for this reading with 5 Tokens (5,000đ).'
        : `Mở khóa 3 câu hỏi tâm sự thêm cùng ${name} với 5 Token (5.000đ).`;
    }
  }
  async function unlockChatFromModal() {
    if (!window.TarotHub) return;
    const res = await window.TarotHub.authorizeChat(state.savedReadingId);
    if (!res?.ok) return;
    state.chatRemaining = res.chatRemaining != null ? res.chatRemaining : (state.chatRemaining || 0) + 3;
    syncChatGate();
    $('chat-input')?.focus();
  }
  $('chat-unlock-btn')?.addEventListener('click', unlockChatFromModal);

  function streamReadingText(container, requestVersion) {
    if (!container || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const paras = [...container.querySelectorAll('.reading-section-content p')];
    if (!paras.length) return;
    const queue = paras.map(p => ({ el: p, full: p.textContent, pos: 0 }));
    for (const item of queue) item.el.textContent = '';
    let idx = 0;
    let done = false;
    const finishAll = () => {
      if (done) return;
      done = true;
      for (const item of queue) item.el.textContent = item.full;
    };
    container.addEventListener('click', finishAll, { once: true });
    const timer = setInterval(() => {
      if (done || requestVersion !== version || !$('reading-modal').open) {
        clearInterval(timer);
        if (requestVersion === version) finishAll();
        return;
      }
      const cur = queue[idx];
      if (!cur) { clearInterval(timer); done = true; return; }
      const nextSpace = cur.full.indexOf(' ', cur.pos + 14);
      cur.pos = nextSpace === -1 ? cur.full.length : nextSpace + 1;
      cur.el.textContent = cur.full.slice(0, cur.pos);
      if (cur.pos >= cur.full.length) idx++;
    }, 26);
  }

  function renderOnboardingPaywall() {
    const english = state.userVibe === 'rost';
    const reader = persona.tone(state.userVibe).label;
    const c0 = state.selectedCards[0];
    const c0Name = c0 ? (english ? c0.data.name : c0.data.viName) : '';
    const c0Ori = c0 ? (english ? (c0.isReversed ? 'Reversed' : 'Upright') : (c0.isReversed ? 'Ngược' : 'Xuôi')) : '';
    const cardsSummary = state.selectedCards.map(c => (english ? c.data.name : c.data.viName) + (c.isReversed ? (english ? ' (Rev)' : ' (Ngược)') : '')).join(' · ');

    const wrap = document.createElement('div');
    wrap.className = 'reading-paywall-wrap';

    const hook = document.createElement('section');
    hook.className = 'reading-section reading-hook-preview';
    const hookRole = document.createElement('p');
    hookRole.className = 'reading-section-role';
    hookRole.textContent = english ? 'FIRST IMPRESSION' : 'MỞ ĐẦU TỪ ' + reader.toUpperCase();
    const hookTitle = document.createElement('h4');
    hookTitle.textContent = english ? `${c0Name} (${c0Ori}) opens your spread` : `${c0Name} (${c0Ori}) mở đầu thông điệp của bạn`;
    const hookText = document.createElement('p');
    const qPreview = state.userQuestion.length > 76 ? state.userQuestion.slice(0, 76) + '…' : state.userQuestion;
    hookText.textContent = english
      ? `You drew ${cardsSummary} for “${qPreview}”. ${c0Name} immediately points toward ${(c0?.isReversed ? c0?.data.revMeaning : c0?.data.meaning || 'a turning point').toLowerCase()}, setting the tone for the rest of the spread.`
      : `Bạn vừa rút bộ ${cardsSummary} cho câu hỏi “${qPreview}”. Riêng ${c0Name} (${c0Ori}) đã chạm ngay vào điểm mấu chốt về ${(c0?.isReversed ? c0?.data.revMeaning : c0?.data.meaning || 'nhịp chuyển động hiện tại').toLowerCase()} — đây là manh mối đầu tiên trước khi ${reader} nối toàn bộ các lá lại với nhau.`;
    hook.append(hookRole, hookTitle, hookText);

    const card = document.createElement('section');
    card.className = 'reading-paywall-card';
    card.innerHTML = english
      ? `<span class="eyebrow">UNLOCK FULL READING</span>
         <h4>Read all ${state.selectedCards.length} cards, Overview &amp; ${reader}'s Prediction</h4>
         <p class="field-note">Only <strong>5 Tokens (5,000đ)</strong> via instant VietQR — deducted <strong>only after</strong> the AI finishes writing your full reading.</p>
         <div class="paywall-actions">
           <button type="button" id="paywall-qr-btn" class="gold-button">Unlock Full Reading · 5.000đ →</button>
           <button type="button" id="paywall-auth-btn" class="outline-button">Login / Giftcode (+1 Free Spin)</button>
         </div>`
      : `<span class="eyebrow">MỞ KHÓA LỜI GIẢI CHI TIẾT</span>
         <h4>Xem trọn diễn giải ${state.selectedCards.length} lá, Góc nhìn chung &amp; Phán đoán của ${reader}</h4>
         <p class="field-note">Chỉ <strong>5 Token (5.000đ)</strong> qua VietQR tức thì — cam kết <strong>chỉ trừ Token sau khi AI trả lời hoàn chỉnh</strong> (lỗi kết nối hoàn 100%).</p>
         <div class="paywall-actions">
           <button type="button" id="paywall-qr-btn" class="gold-button">Mở khóa lời giải · 5.000đ →</button>
           <button type="button" id="paywall-auth-btn" class="outline-button">Đăng nhập (+1 quay) / Nhập Code</button>
         </div>`;

    wrap.append(hook, card);
    const out = $('reading-text');
    out.textContent = '';
    out.appendChild(wrap);
    $('paywall-qr-btn')?.addEventListener('click', () => {
      window.TarotHub?.openUnlockReading(() => requestReading(), 'wallet');
    });
    $('paywall-auth-btn')?.addEventListener('click', () => {
      window.TarotHub?.openUnlockReading(() => requestReading(), 'auth');
    });
  }

  async function requestReading() {
    if (readingPending || state.readingResult || !state.selectedCards.every(card => card.isFlipped)) return;
    const remaining = preview ? 0 : ai.retryAfter();
    if (remaining > 0) {
      $('reading-loading').hidden = true;
      $('reading-text').textContent = 'Rót đang tạm bận. Các lá bài vẫn được giữ; bạn thử lại sau khoảng ' + remaining + ' giây nhé.';
      updateReadingRetry(); return;
    }
    if (!preview && window.TarotHub && !state.readingGrantId) {
      const hasQuota = await window.TarotHub.hasQuotaAsync();
      if (!hasQuota) {
        $('reading-loading').hidden = true;
        $('retry-reading').hidden = true;
        renderOnboardingPaywall();
        return;
      }
    }
    clearTimeout(readingRetryTimer);
    readingPending = true; const requestVersion = version;
    const loadingEl = $('reading-loading');
    const loadingMsg = loadingEl.querySelector('p');
    const readerNameStr = persona.tone(state.userVibe).label;
    const stageSteps = state.userVibe === 'rost'
      ? ['Connecting the spread positions…', 'Synthesizing the Overview…', 'Writing Rost’s final prediction…']
      : [readerNameStr + ' đang lắng nghe câu hỏi của bạn…', 'Đang đối chiếu các lá và viết Góc nhìn chung…', 'Đang hoàn thiện Phán đoán của ' + readerNameStr + '…'];
    let stageIdx = 0;
    loadingMsg.textContent = stageSteps[0];
    const stageTimer = setInterval(() => {
      if (!readingPending || requestVersion !== version) return;
      stageIdx = Math.min(stageSteps.length - 1, stageIdx + 1);
      loadingMsg.textContent = stageSteps[stageIdx];
    }, 4200);
    loadingEl.hidden = false; $('retry-reading').hidden = true; $('reading-text').textContent = '';
    if ($('vip-greeting-banner')) $('vip-greeting-banner').hidden = true;
    let session = null;
    try {
      const response = preview ? (await wait(500), { text: demoReading(), provider: 'preview', model: 'minh họa' }) : await ai.readResult(state);
      const result = response.text;
      reading.assertComplete(result, state);
      if (requestVersion !== version) return;

      // Chỉ trừ 5 Token KHI ĐÃ CÓ CÂU TRẢ LỜI HOÀN CHỈNH TỪ AI (bỏ qua ở chế độ preview)
      if (!preview && window.TarotHub && !state.readingGrantId) {
        const billed = await window.TarotHub.chargeReading();
        if (!billed?.ok) {
          renderOnboardingPaywall();
          return;
        }
        state.readingGrantId = billed.grantId || 'billed';
      }

      session = preview ? null : window.TarotSheets.begin(logProfile(response));
      state.readingResult = result; sheetSession = session;
      window.TarotHub?.renderTierGreeting($('vip-greeting-banner'), state);
      window.TarotSpoiler?.destroy($('reading-text'));
      reading.render($('reading-text'), result, state, document);
      window.TarotSpoiler?.init($('reading-text'));
      streamReadingText($('reading-text'), requestVersion);
      $('conversation').hidden = $('feedback-panel').hidden = false;
      if ($('reading-share-btn')) $('reading-share-btn').hidden = false;
      syncChatGate();
      window.TarotHub?.saveReading(state).then(saved => {
        if (requestVersion === version && saved?.id) state.savedReadingId = saved.id;
      }).catch(() => {});
      if (session) session.record(result, 'Thành công').catch(() => {
        if (requestVersion === version) {
          $('sheet-status').hidden = false;
          $('sheet-status').textContent = 'Chưa xác nhận lưu trải bài. Lời giải vẫn ở đây để bạn đọc.';
        }
      });
    } catch (error) {
      if (requestVersion !== version) return;
      $('reading-text').textContent = error.message || 'Rót chưa kết nối được. Bạn thử lại sau một chút nhé.';
      updateReadingRetry();
      if (!preview) window.TarotSheets.begin(logProfile(error)).record(error.message, 'Thất bại').catch(() => {});
    } finally {
      clearInterval(stageTimer);
      if (requestVersion === version) { readingPending = false; $('reading-loading').hidden = true; }
    }
  }
  $('open-reading').addEventListener('click', () => {
    if ($('open-reading').disabled || restarting) return;
    syncReaderUI();
    $('reading-title').textContent = state.userQuestion; $('preview-notice').hidden = !preview;
    renderSelectedCards(); showDialog('reading-modal');
    if (!state.readingResult) document.querySelector('#reading-modal .sheet-scroll').scrollTop = 0;
    requestReading();
  });
  $('retry-reading').addEventListener('click', requestReading);
  function message(text, role) { const element = document.createElement('div'); element.className = 'message ' + role; element.textContent = text; $('messages').appendChild(element); return element; }
  $('chat-form').addEventListener('submit', async event => {
    event.preventDefault(); if (chatPending || !state.readingResult) return;
    if (window.TarotHub && (state.chatRemaining || 0) <= 0) { syncChatGate(); return; }
    const remaining = preview ? 0 : ai.retryAfter();
    if (remaining > 0) { toast('Rót đang tạm bận. Bạn thử lại sau ' + remaining + ' giây nhé.'); return; }
    const text = $('chat-input').value.trim(); if (!text) return;
    const requestVersion = version, history = [...state.followupHistory, { role: 'user', text }];
    chatPending = true; $('chat-send').disabled = true; message(text, 'user'); $('chat-input').value = '';
    const pending = message(state.userVibe === 'rost' ? 'Rost is listening…' : persona.tone(state.userVibe).label + ' đang nghe bạn…', 'pending');
    try {
      const card = state.selectedCards[0];
      const answer = preview ? (await wait(350), 'Rót nghe bạn. Trong trải bài mình vừa xem, ' + card.data.viName + ' ở vị trí ' + card.slotTitle
        + ' gợi một điều để mình cùng đối chiếu với câu chuyện bạn kể. Bạn có thể nói rõ điều khiến mình nặng lòng nhất lúc này. Đây là phản hồi minh họa; bản thật sẽ dùng lời giải và toàn bộ lịch sử để trò chuyện cùng bạn.') : await ai.chat(state, history);
      if (requestVersion !== version) return;
      pending.className = 'message assistant'; window.TarotChat.render(pending, answer, document);
      state.followupHistory = [...history, { role: 'model', text: answer }];
      if (window.TarotHub) {
        state.chatRemaining = Math.max(0, (state.chatRemaining || 0) - 1);
        syncChatGate();
        window.TarotHub.recordChatTurn(state).catch(() => {});
      }
      const turns = state.followupHistory.filter(item => item.role === 'model').length;
      if (turns === 3 && !nudged) {
        nudged = true; const nudge = document.createElement('aside'); nudge.className = 'support-nudge';
        const paragraph = document.createElement('p'); paragraph.textContent = persona.DONATION_NUDGE;
        const link = document.createElement('a'); link.href = persona.DONATION_URL; link.target = '_blank'; link.rel = 'noopener noreferrer'; link.textContent = 'Chuyển đổi link đơn hàng ủng hộ Rót';
        nudge.append(paragraph, link); $('messages').appendChild(nudge);
      }
      if (sheetSession) sheetSession.followup({
        followUpQ: state.followupHistory.filter(item => item.role === 'user').map((item, i) => (i + 1) + '. ' + item.text).join('\n\n'),
        followUpA: state.followupHistory.filter(item => item.role === 'model').map((item, i) => (i + 1) + '. ' + item.text).join('\n\n')
      }).catch(() => { if (requestVersion === version) toast('Chưa xác nhận lưu phần tâm sự.'); });
    } catch (error) {
      if (requestVersion === version) { pending.className = 'message error'; pending.textContent = error.message; $('chat-input').value = text; }
    } finally {
      if (requestVersion === version) { chatPending = false; $('chat-send').disabled = false; pending.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); }
    }
  });
  $('feedback-form').addEventListener('submit', async event => {
    event.preventDefault(); if (feedbackPending) return;
    if (preview) { $('feedback-status').textContent = 'Bản xem thử: đánh giá chưa được gửi Google Sheets.'; return; }
    if (!sheetSession) { $('feedback-status').textContent = 'Bạn đợi lời giải được lưu rồi gửi đánh giá nhé.'; return; }
    feedbackPending = true; const requestVersion = version; $('feedback-send').disabled = true;
    try {
      await sheetSession.feedback({ rating: Number(picked('rating')), ratingNote: $('rating-note').value.trim(), feedback: $('feedback').value.trim() });
      if (requestVersion === version) $('feedback-status').textContent = 'Rót đã nhận đánh giá. Cảm ơn bạn đã sẻ chia.';
    } catch (error) { if (requestVersion === version) $('feedback-status').textContent = 'Chưa gửi được đánh giá. ' + error.message; }
    finally { if (requestVersion === version) { feedbackPending = false; $('feedback-send').disabled = false; } }
  });
  let topLoaded = false;
  async function support() {
    if (restarting) return;
    showDialog('support-modal');
    document.querySelector('#support-modal .sheet-scroll').scrollTop = 0;
    if (topLoaded || preview) return;
    try {
      const result = await window.TarotSheets.topDonates(); if (result.status !== 'success' || !Array.isArray(result.data)) return;
      topLoaded = true; $('top-donates').textContent = '';
      for (const donor of result.data.slice(0, 10)) {
        const row = document.createElement('div'); row.className = 'donor-row';
        const name = document.createElement('span'); name.textContent = donor.name;
        const amount = document.createElement('span'); amount.textContent = new Intl.NumberFormat('vi-VN').format(Number(donor.amount) || 0) + ' đ';
        row.append(name, amount); $('top-donates').appendChild(row);
      }
      if (!result.data.length) $('top-donates').textContent = 'Rót cảm ơn mọi sự sẻ chia.';
    } catch { $('top-donates').textContent = 'Cảm ơn bạn đã giữ góc nhỏ này sáng đèn.'; }
  }
  $('open-support').addEventListener('click', support); document.querySelectorAll('[data-support]').forEach(button => button.addEventListener('click', support));
  $('reading-share-btn')?.addEventListener('click', () => {
    if (!state.readingResult) return;
    window.TarotHub?.shareReading(state);
  });
  $('share-rot').addEventListener('click', async () => {
    const url = ['localhost', '127.0.0.1'].includes(location.hostname) ? 'https://tavanrot.online/' : location.origin + location.pathname;
    try {
      if (navigator.share) await navigator.share({ title: 'Một khoảng lặng cùng Ta Văn Rót', text: 'Gửi bạn một góc nhỏ để chậm lại, trải bài và tâm sự.', url });
      else { await navigator.clipboard.writeText(url); toast('Đã sao chép link. Bạn gửi đến người mình nghĩ tới nha.'); }
    } catch (error) { if (error.name !== 'AbortError') toast('Bạn có thể chia sẻ link: ' + url); }
  });

  async function openSavedReading(record) {
    if (!record || restarting) return;
    await closeDialog($('payos-modal'));
    clearSession();
    const spread = spreads[record.spreadId] || spreads.time;
    const cards = (record.cards || []).map((item, idx) => {
      const found = (window.TAROT_CARDS || []).find(c => c.id === item.id) || {
        id: item.id, name: item.name, viName: item.viName, numeral: item.numeral || '', image: item.image || '', meaning: '', revMeaning: ''
      };
      return {
        data: found,
        isReversed: Boolean(item.reversed),
        isFlipped: true,
        slotTitle: item.slotTitle || spread.slots[idx]?.title || '',
        image: 'images/' + (found.image || item.image || '')
      };
    });
    state = {
      userName: '', userGender: '', userQuestion: record.question || '',
      userVibe: record.vibe || 'rot', dob: {}, zodiac: '',
      activeSpread: spread, selectedCards: cards,
      readingResult: record.readingResult || '',
      followupHistory: Array.isArray(record.followupHistory) ? record.followupHistory.slice() : [],
      readingGrantId: 'saved', savedReadingId: record.id,
      chatRemaining: Number(record.chatRemaining) || 0
    };
    syncReaderUI();
    $('reading-title').textContent = state.userQuestion;
    $('preview-notice').hidden = !preview;
    $('reading-loading').hidden = true;
    $('retry-reading').hidden = true;
    renderSelectedCards();
    window.TarotHub?.renderTierGreeting($('vip-greeting-banner'), state);
    window.TarotSpoiler?.destroy($('reading-text'));
    reading.render($('reading-text'), state.readingResult, state, document);
    window.TarotSpoiler?.init($('reading-text'));
    $('conversation').hidden = false;
    $('feedback-panel').hidden = true;
    if ($('reading-share-btn')) $('reading-share-btn').hidden = false;
    for (const turn of state.followupHistory) {
      const el = message(turn.text, turn.role === 'user' ? 'user' : 'assistant');
      if (turn.role !== 'user') window.TarotChat.render(el, turn.text, document);
    }
    syncChatGate();
    showDialog('reading-modal');
    document.querySelector('#reading-modal .sheet-scroll').scrollTop = 0;
  }

  window.TarotAppBridge = {
    showDialog,
    closeDialog,
    openSavedReading,
    syncChatGate,
    submitIntentForm: () => $('intent-form')?.requestSubmit()
  };
})();
