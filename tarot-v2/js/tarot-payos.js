/* Member Account, Post-AI Billing, Min-2k Topup, VIP 99k / VUA 499k, Notifications & Separate MXH Rot */
(() => {
  'use strict';

  const SESSION_KEY = 'tarot_member_session_v2';
  const GUEST_KEY = 'tarot_guest_id_v2';
  const TOKEN_COST = 5;
  const MIN_TOPUP_VND = 2000;

  const SPIN_SLOTS = [
    { id: 'break_even', label: '5 Token', sub: 'Huề vốn', tokens: 5, color: '#273157' },
    { id: 'three', label: '3 Token', sub: 'Gỡ nhẹ', tokens: 3, color: '#1b223f' },
    { id: 'zero', label: '0 Token', sub: 'Trắng tay', tokens: 0, color: '#331d2c' },
    { id: 'ten', label: '+10', sub: 'Token', tokens: 10, color: '#364170' },
    { id: 'twenty', label: '+20', sub: 'Token', tokens: 20, color: '#4c3d22' },
    { id: 'fifty', label: '+50', sub: 'Token', tokens: 50, color: '#634b21' },
    { id: 'hundred', label: '+100', sub: 'Token', tokens: 100, color: '#84601b' }
  ];

  // Các câu chào riêng cho VIP & VUA (mỗi lần trải chọn khác nhau, không tác động nội dung hay cấu trúc giải bài của AI)
  const VIP_GREETINGS = [
    'Kính chào quý thành viên VIP {name}, ánh vàng tri ân gửi đến bạn trước khi mở từng lá bài hôm nay.',
    'Hân hạnh đón tiếp VIP {name} ghé lại bàn trải bài — chúc khoảnh khắc chiêm nghiệm của bạn thật sáng rõ.',
    'Trân quý sự đồng hành của thành viên VIP {name}, mọi thông điệp bên dưới được giữ nguyên vẹn và chân thành nhất.',
    'Chào mừng thành viên VIP {name} trở lại góc nhỏ yên tĩnh này, mời bạn lắng nghe những lá bài vừa lên.',
    'Thật quý khi được ngồi cùng VIP {name} trong phiên trải bài hôm nay — chúc bạn tìm thấy điều mình đang kiếm tìm.',
    'Gửi lời chào trân trọng tới thành viên VIP {name}, bàn bài đã sẵn sàng cho câu chuyện của bạn.'
  ];

  const KING_GREETINGS = [
    'Thần xin kính cẩn nghênh đón VUA {name} giá lâm bàn trải bài — chúc bệ hạ một phiên chiêm nghiệm sáng suốt và uy nghi.',
    'Hào quang hoàng gia tỏa sáng khắp bàn bài đón bước VUA {name}; mời người xem trọn vẹn thông điệp chân thật nhất từ những lá bài.',
    'Kính bẩm VUA {name}, mọi tinh tú và lá bài đêm nay đều hướng về sự hiện diện tôn quý của người.',
    'Vinh dự lớn nhất của góc nhỏ này là được hầu chuyện cùng VUA {name} — xin giữ nguyên từng ý bài trung thực nhất dâng người.',
    'Ánh kim hoàng triều rạng rỡ đón VUA {name} trở lại, chúc người mọi quyết định đều hanh thông và vững chãi.',
    'Xin kính chào VUA {name}, người cầm trịch vận trình hôm nay — mời người thư thái ngắm nhìn những thông điệp vừa hé lộ.'
  ];

  const $ = id => document.getElementById(id);
  const preview = ['localhost', '127.0.0.1'].includes(location.hostname) && new URLSearchParams(location.search).get('preview') === '1';
  const isLocal = ['localhost', '127.0.0.1'].includes(location.hostname);

  let hubState = {
    mode: 'guest',
    username: null,
    displayName: 'Xem nhanh',
    tokens: 0,
    tier: 'normal',
    vipUntil: 0,
    kingUntil: 0,
    welcomeSpins: 0,
    bonusSpins: 0,
    freeSpins: 0,
    socialUnreadCount: 0,
    notifUnreadCount: 0,
    readings: []
  };

  let socialPosts = [];
  let socialFilter = 'all'; // 'all' | 'mine'
  let expandedPosts = new Set();
  let revealedSpoilers = new Set();
  let editingPostId = null;
  let lastGreetingIdx = { vip: -1, king: -1 };

  let authMode = 'login';
  let topupAmount = 5000;
  let activeOrder = null;
  let pollTimer = null;
  let countdownTimer = null;
  let createPending = false;
  let checkPending = false;
  let spinning = false;
  let wheelAngle = 0;
  let pendingContinuation = null;
  let pendingShareDraft = null;
  let composeSource = 'free'; // 'free' | 'history'

  function getGuestId() {
    try {
      let id = localStorage.getItem(GUEST_KEY);
      if (!id || !/^[a-zA-Z0-9_-]{8,64}$/.test(id)) {
        id = 'gst_' + Math.random().toString(36).slice(2) + Date.now().toString(36);
        localStorage.setItem(GUEST_KEY, id);
      }
      return id;
    } catch {
      return 'gst_fallback_session';
    }
  }

  function getSessionToken() {
    try { return localStorage.getItem(SESSION_KEY) || ''; } catch { return ''; }
  }

  function setSessionToken(token) {
    try {
      if (token) localStorage.setItem(SESSION_KEY, token);
      else localStorage.removeItem(SESSION_KEY);
    } catch {}
  }

  function notice(text) {
    window.dispatchEvent(new CustomEvent('tarot:notice', { detail: text }));
  }

  async function withBtnLoading(btn, loadingText, fn) {
    if (btn && btn.dataset.busy === '1') return;
    const prevText = btn ? btn.textContent : '';
    const wasDisabled = btn ? btn.disabled : false;
    if (btn) {
      btn.dataset.busy = '1';
      btn.disabled = true;
      btn.classList.add('is-loading');
      if (loadingText) btn.textContent = loadingText;
    }
    try {
      return await fn();
    } finally {
      if (btn) {
        delete btn.dataset.busy;
        btn.disabled = wasDisabled;
        btn.classList.remove('is-loading');
        if (loadingText) btn.textContent = prevText;
      }
    }
  }

  function formatVnd(amount) {
    return new Intl.NumberFormat('vi-VN').format(amount) + ' đ';
  }

  function calcSpinBonus(amount) {
    if (amount >= 200000) return 7;
    if (amount >= 100000) return 3;
    if (amount >= 50000) return 1;
    return 0;
  }

  function splitReadingAndPrediction(fullText) {
    const raw = String(fullText || '').trim();
    if (!raw) return { mainText: '', predictionText: '' };
    const blocks = raw.split(/\n{2,}/);
    const predIdx = blocks.findIndex(b => /^(?:Phán đoán của|Dự đoán của|Prediction|Rót đoán|Bót đoán|Tót đoán|Zót đoán|Rost's prediction)/i.test(b.trim()));
    if (predIdx >= 0) {
      const mainText = blocks.slice(0, predIdx).join('\n\n').trim();
      const predBlock = blocks.slice(predIdx).join('\n\n').trim();
      const cleanedPred = predBlock
        .replace(/^(?:Phán đoán của [^\n]+|Dự đoán của [^\n]+|Rost's prediction[^\n]*)\n?/i, '')
        .replace(/\n*Đây chỉ là dự đoán dựa trên năng lượng của bạn với trải bài này\.?\s*$/i, '')
        .trim();
      return { mainText, predictionText: cleanedPred || predBlock };
    }
    return { mainText: raw, predictionText: '' };
  }

  function createTierSvg(type) {
    const svgNS = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(svgNS, 'svg');
    svg.setAttribute('class', 'tier-svg-icon');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('fill', 'none');
    svg.setAttribute('stroke', 'currentColor');
    svg.setAttribute('stroke-width', '1.8');
    svg.setAttribute('stroke-linecap', 'round');
    svg.setAttribute('stroke-linejoin', 'round');
    svg.setAttribute('aria-hidden', 'true');
    if (type === 'king') {
      const p1 = document.createElementNS(svgNS, 'path');
      p1.setAttribute('d', 'M3 18h18');
      const p2 = document.createElementNS(svgNS, 'path');
      p2.setAttribute('d', 'M4 15 2.8 7.5 8 11l4-6 4 6 5.2-3.5L20 15H4Z');
      svg.append(p1, p2);
    } else {
      const poly = document.createElementNS(svgNS, 'polygon');
      poly.setAttribute('points', '12 2 15.2 8.6 22 9.6 17 14.5 18.2 21.5 12 18.1 5.8 21.5 7 14.5 2 9.6 8.8 8.6 12 2');
      svg.appendChild(poly);
    }
    return svg;
  }

  function buildTierIdentitySpan(name, tier) {
    const wrap = document.createElement('span');
    wrap.className = 'tier-identity';
    if (tier === 'king') {
      const badge = document.createElement('span');
      badge.className = 'badge-king';
      badge.append(createTierSvg('king'), document.createTextNode(' VUA'));
      const nm = document.createElement('span');
      nm.className = 'name-king';
      nm.textContent = name;
      wrap.append(badge, nm);
    } else if (tier === 'vip') {
      const nm = document.createElement('span');
      nm.className = 'name-vip';
      nm.textContent = name;
      const badge = document.createElement('span');
      badge.className = 'badge-vip';
      badge.append(createTierSvg('vip'), document.createTextNode(' VIP'));
      wrap.append(nm, badge);
    } else {
      wrap.textContent = name;
    }
    return wrap;
  }

  async function apiRequest(path, { method = 'GET', body } = {}) {
    const headers = { 'X-Tarot-Guest': getGuestId() };
    const sess = getSessionToken();
    if (sess) headers['X-Tarot-Session'] = sess;
    if (body !== undefined) headers['Content-Type'] = 'application/json';

    const url = isLocal ? path : window.TAROT_SHEETS_CONFIG?.endpoint;
    if (!url) throw new Error('Chưa cấu hình máy chủ thành viên.');

    const res = await fetch(url, isLocal
      ? { method, headers, body: body !== undefined ? JSON.stringify(body) : undefined }
      : {
          method: 'POST',
          headers: { 'Content-Type': 'text/plain;charset=utf-8' },
          body: JSON.stringify({ action: path, sessionToken: sess, guestId: getGuestId(), ...(body || {}) })
        });
    const data = await res.json();
    if (!res.ok || data.status === 'error') {
      let msg = data.message || 'Có lỗi xảy ra.';
      if (!isLocal && data.code === 'INVALID_REQUEST' && path.startsWith('/api/')) {
        msg = 'Google Apps Script chưa cập nhật Code.gs mới cho tính năng tài khoản. Hãy dán apps-script/Code.gs và triển khai phiên bản mới.';
      }
      const err = new Error(msg);
      err.code = data.code;
      err.httpStatus = res.status;
      throw err;
    }
    return data;
  }

  function applyServerState(data) {
    if (!data) return;
    hubState = {
      mode: data.mode === 'member' ? 'member' : 'guest',
      username: data.username || null,
      displayName: data.displayName || (data.mode === 'member' ? data.username : 'Xem nhanh'),
      tokens: Math.max(0, Number(data.tokens) || 0),
      tier: data.tier || 'normal',
      vipUntil: Number(data.vipUntil) || 0,
      kingUntil: Number(data.kingUntil) || 0,
      welcomeSpins: Math.max(0, Number(data.welcomeSpins) || 0),
      bonusSpins: Math.max(0, Number(data.bonusSpins) || 0),
      freeSpins: Math.max(0, Number(data.freeSpins) || 0),
      socialUnreadCount: data.socialUnreadCount != null ? Number(data.socialUnreadCount) : hubState.socialUnreadCount,
      notifUnreadCount: data.notifUnreadCount != null ? Number(data.notifUnreadCount) : hubState.notifUnreadCount,
      readings: Array.isArray(data.readings) ? data.readings : hubState.readings
    };
    renderAll();
  }

  async function syncFromServer() {
    try {
      const data = await apiRequest('/api/member/me');
      applyServerState(data);
    } catch {
      renderAll();
    }
  }

  function renderBadge(id, count) {
    const el = $(id);
    if (!el) return;
    const val = Math.max(0, Number(count) || 0);
    el.hidden = val <= 0;
    el.textContent = val > 99 ? '99+' : String(val);
  }

  function renderUnreadBadges() {
    renderBadge('social-unread-badge', hubState.socialUnreadCount);
    renderBadge('social-unread-badge-form', hubState.socialUnreadCount);
    renderBadge('notif-unread-badge', hubState.notifUnreadCount);
    renderBadge('notif-unread-badge-form', hubState.notifUnreadCount);
  }

  function renderTopupSummary() {
    const isMember = hubState.mode === 'member';
    const amount = isMember ? topupAmount : 5000;
    const valid = isMember ? (Number.isInteger(amount) && amount >= MIN_TOPUP_VND && amount % 1000 === 0) : true;
    const tokens = valid ? Math.floor(amount / 1000) : 0;
    const bonus = isMember && valid ? calcSpinBonus(amount) : 0;

    if ($('topup-summary-tokens')) {
      $('topup-summary-tokens').innerHTML = valid
        ? `Nhận: <strong>${tokens} Token</strong>`
        : 'Nhập bội số 1.000đ (tối thiểu 2.000đ)';
    }
    const bonusEl = $('topup-summary-bonus');
    if (bonusEl) {
      bonusEl.hidden = bonus <= 0;
      if (bonus > 0) bonusEl.textContent = `+${bonus} lượt Vòng quay`;
    }
    document.querySelectorAll('.topup-chip').forEach(btn => {
      btn.classList.toggle('active', Number(btn.dataset.topup) === amount);
    });
  }

  function renderAll() {
    const isMember = hubState.mode === 'member';
    const tokenStr = `${hubState.tokens} Token`;

    const topBarWrap = document.querySelector('.hub-top-bar');
    if (topBarWrap) topBarWrap.setAttribute('data-mode', hubState.mode);
    const topBtn = $('hub-top-account');
    const topLabel = $('hub-top-label');
    if (topBtn) topBtn.dataset.mode = hubState.mode;
    if (topLabel) {
      topLabel.textContent = '';
      if (isMember) {
        topLabel.append(buildTierIdentitySpan(hubState.displayName, hubState.tier), document.createTextNode(' · ' + tokenStr));
      } else {
        topLabel.textContent = `Xem nhanh · ${tokenStr}`;
      }
    }

    const quotaEl = $('payos-quota-text');
    const codeTag = $('payos-active-code');
    if (quotaEl) {
      quotaEl.textContent = '';
      if (isMember) {
        quotaEl.append(buildTierIdentitySpan(hubState.displayName, hubState.tier), document.createTextNode(' · ' + tokenStr));
      } else {
        quotaEl.textContent = `${tokenStr} · Xem nhanh`;
      }
      quotaEl.dataset.state = hubState.tokens >= TOKEN_COST ? (isMember ? 'vip' : 'ok') : 'empty';
    }
    if (codeTag) {
      codeTag.hidden = !isMember;
      if (isMember) codeTag.textContent = `@${hubState.username}`;
    }

    renderUnreadBadges();

    const hdrMode = $('hub-header-mode');
    const hdrBal = $('hub-header-balance');
    if (hdrMode) hdrMode.textContent = isMember ? `THÀNH VIÊN @${hubState.username?.toUpperCase()}` : 'CHẾ ĐỘ XEM NHANH · 5 TOKEN = 5.000Đ';
    if (hdrBal) hdrBal.textContent = tokenStr;

    if ($('hub-guest-banner')) $('hub-guest-banner').hidden = isMember;
    if ($('hub-member-banner')) $('hub-member-banner').hidden = !isMember;
    if ($('hub-member-name')) {
      $('hub-member-name').textContent = '';
      $('hub-member-name').append(buildTierIdentitySpan(hubState.displayName, hubState.tier), document.createTextNode(` (@${hubState.username || ''})`));
    }
    if ($('hub-member-tier-info')) {
      if (hubState.tier === 'king') {
        $('hub-member-tier-info').textContent = 'Đặc quyền VUA đến ' + new Date(hubState.kingUntil).toLocaleDateString('vi-VN');
      } else if (hubState.tier === 'vip') {
        $('hub-member-tier-info').textContent = 'Thành viên VIP đến ' + new Date(hubState.vipUntil).toLocaleDateString('vi-VN');
      } else {
        $('hub-member-tier-info').textContent = 'Đồng bộ đa thiết bị.';
      }
    }

    if ($('payos-guest-pkgs')) $('payos-guest-pkgs').hidden = isMember;
    if ($('payos-member-pkgs')) $('payos-member-pkgs').hidden = !isMember;

    renderTopupSummary();

    document.querySelectorAll('[data-requires-auth]').forEach(el => { el.hidden = isMember; });
    document.querySelectorAll('[data-member-only]').forEach(el => { el.hidden = !isMember; });

    const beginBtn = $('begin-reading');
    if (beginBtn && beginBtn.dataset.busy !== '1') {
      beginBtn.innerHTML = hubState.tokens >= TOKEN_COST
        ? 'Bắt đầu trải bài · 5 Token <span aria-hidden="true">→</span>'
        : 'Xáo &amp; rút bài miễn phí <span aria-hidden="true">→</span>';
    }

    const spinBtn = $('spin-go-btn');
    if (spinBtn) {
      if (!isMember) {
        spinBtn.textContent = 'Đăng nhập / Tạo TK (+1 quay miễn phí) ✦';
      } else if (hubState.welcomeSpins > 0) {
        spinBtn.textContent = 'Quay miễn phí (Quà tạo TK) ✦';
      } else if (hubState.bonusSpins > 0) {
        spinBtn.textContent = `Quay thưởng (Còn ${hubState.bonusSpins} lượt) ✦`;
      } else {
        spinBtn.textContent = 'Quay ngay · 5 Token ✦';
      }
    }

    renderHistory();
  }

  function showAppDialog(id) {
    if (window.TarotAppBridge?.showDialog) {
      window.TarotAppBridge.showDialog(id);
    } else {
      $(id)?.showModal?.();
    }
  }

  function closeAppDialog(id) {
    const modal = $(id);
    if (!modal) return Promise.resolve();
    if (window.TarotAppBridge?.closeDialog) return window.TarotAppBridge.closeDialog(modal);
    modal.close?.();
    return Promise.resolve();
  }

  // ---- NOTIFICATIONS ----
  async function openNotificationsModal() {
    showAppDialog('notif-modal');
    const listEl = $('notif-list');
    if (listEl) listEl.innerHTML = '<p class="field-note">Đang tải thông báo…</p>';
    try {
      const data = await apiRequest('/api/notifications');
      renderNotificationsList(data.notifications || []);
      if (data.unreadCount > 0) {
        const readRes = await apiRequest('/api/notifications/read', { method: 'POST', body: {} });
        hubState.notifUnreadCount = Number(readRes.unreadCount) || 0;
        renderUnreadBadges();
      }
    } catch {
      if (listEl) listEl.innerHTML = '<p class="field-note">Chưa tải được thông báo lúc này.</p>';
    }
  }

  function renderNotificationsList(items) {
    const listEl = $('notif-list');
    if (!listEl) return;
    listEl.textContent = '';
    if (!items.length) {
      listEl.innerHTML = '<p class="field-note">Chưa có thông báo nào.</p>';
      return;
    }
    for (const item of items) {
      const box = document.createElement('article');
      box.className = 'notif-item' + (item.read ? '' : ' is-unread');
      const top = document.createElement('div');
      top.className = 'notif-item-top';
      const title = document.createElement('strong');
      title.textContent = item.title;
      const date = document.createElement('span');
      date.textContent = new Date(item.createdAt).toLocaleString('vi-VN', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
      top.append(title, date);
      const body = document.createElement('p');
      body.textContent = item.text;
      box.append(top, body);
      listEl.appendChild(box);
    }
  }

  // ---- SHARE COMPOSE (+ BUTTON / READING / HISTORY) & MXH RÓT ----
  function buildShareDraftFromState(src) {
    const fullResult = src.readingResult || '';
    const { mainText, predictionText } = splitReadingAndPrediction(fullResult);
    return {
      readingId: src.readingId || src.id || src.savedReadingId || null,
      question: src.question || src.userQuestion || '',
      spreadName: src.spreadName || src.activeSpread?.name || 'Trải bài Tarot',
      vibe: src.vibe || src.userVibe || 'rot',
      cards: src.cards || (src.selectedCards || []).map(c => ({
        id: c.data?.id || c.id,
        name: c.data?.name || c.name,
        viName: c.data?.viName || c.viName,
        slotTitle: c.slotTitle,
        reversed: Boolean(c.isReversed ?? c.reversed)
      })),
      readingResult: fullResult,
      mainText,
      predictionText
    };
  }

  function updateSharePreview() {
    if (composeSource === 'free') {
      if ($('share-preview-box')) $('share-preview-box').hidden = true;
      return;
    }
    if ($('share-preview-box')) $('share-preview-box').hidden = !pendingShareDraft;
    if (!pendingShareDraft) return;

    const mode = document.querySelector('input[name="shareMode"]:checked')?.value === 'prediction' ? 'prediction' : 'all';
    if ($('share-preview-question')) $('share-preview-question').textContent = pendingShareDraft.question;
    const bodyEl = $('share-preview-body');
    if (!bodyEl) return;
    if (mode === 'prediction') {
      bodyEl.textContent = pendingShareDraft.predictionText
        ? '[Phán đoán của Rót — làm mờ để chạm mở]\n' + pendingShareDraft.predictionText
        : 'Bài này không có mục Phán đoán riêng; hãy chọn Chia sẻ tất cả.';
    } else {
      bodyEl.textContent = pendingShareDraft.readingResult;
    }
  }

  function setComposeSource(source) {
    composeSource = source === 'history' ? 'history' : 'free';
    document.querySelectorAll('[data-compose-source]').forEach(b => b.classList.toggle('active', b.dataset.composeSource === composeSource));
    if ($('compose-free-body')) $('compose-free-body').hidden = composeSource !== 'free';
    if ($('compose-history-picker')) $('compose-history-picker').hidden = composeSource !== 'history';
    if ($('compose-reading-modes')) $('compose-reading-modes').hidden = composeSource !== 'history';

    if (composeSource === 'history') {
      const sel = $('compose-history-select');
      const readings = hubState.readings || [];
      if (sel) {
        sel.textContent = '';
        if (!readings.length) {
          sel.add(new Option('Chưa có trải bài đã lưu', ''));
          pendingShareDraft = null;
        } else {
          readings.forEach(r => sel.add(new Option(r.question.slice(0, 60), r.id)));
          pendingShareDraft = buildShareDraftFromState(readings[0]);
        }
      }
    } else {
      pendingShareDraft = null;
    }
    updateSharePreview();
  }

  function openComposeModal({ draft = null, allowSourceSwitch = false } = {}) {
    if (hubState.mode !== 'member') {
      pendingContinuation = { type: 'compose', draft, allowSourceSwitch };
      openHub('wallet', true);
      notice('Hãy đăng nhập hoặc tạo tài khoản để đăng bài lên MXH Rót.');
      return;
    }
    if ($('share-title-input')) $('share-title-input').value = '';
    if ($('share-free-textarea')) $('share-free-textarea').value = '';
    if ($('compose-source-switch')) $('compose-source-switch').hidden = !allowSourceSwitch;

    if (draft) {
      composeSource = 'history';
      pendingShareDraft = draft;
      if ($('compose-free-body')) $('compose-free-body').hidden = true;
      if ($('compose-history-picker')) $('compose-history-picker').hidden = true;
      if ($('compose-reading-modes')) $('compose-reading-modes').hidden = false;
      const allRadio = document.querySelector('input[name="shareMode"][value="all"]');
      if (allRadio) allRadio.checked = true;
      updateSharePreview();
    } else {
      setComposeSource('free');
    }
    showAppDialog('share-compose-modal');
  }

  async function openSocialModal() {
    // Chỉ mở khi người dùng chủ động bấm (không bao giờ tự động nhảy khi đang xem bài)
    showAppDialog('social-modal');
    await loadSocialFeed();
  }

  async function markPostsSeen(postIds) {
    if (!postIds.length) return;
    try {
      const data = await apiRequest('/api/social/mark-seen', { method: 'POST', body: { postIds } });
      hubState.socialUnreadCount = Number(data.unreadCount) || 0;
      renderUnreadBadges();
      if (data.posts) {
        socialPosts = data.posts;
        renderSocialFeed();
      }
    } catch {}
  }

  async function loadSocialFeed() {
    const feedEl = $('hub-social-feed');
    if (feedEl && !socialPosts.length) {
      feedEl.innerHTML = '<p class="field-note">Đang tải bảng tin…</p>';
    }
    try {
      const data = await apiRequest('/api/social/feed');
      socialPosts = data.posts || [];
      hubState.socialUnreadCount = Number(data.unreadCount) || 0;
      renderUnreadBadges();
      if ($('social-mark-all-btn')) $('social-mark-all-btn').hidden = hubState.socialUnreadCount <= 0;
      renderSocialFeed();
    } catch {
      if (feedEl) feedEl.innerHTML = '<p class="field-note">Chưa tải được bảng tin lúc này.</p>';
    }
  }

  function createSocialSpoiler(predictionText, postId, isAlreadyRevealed) {
    const wrap = document.createElement('div');
    wrap.className = 'social-prediction-block';
    const eyebrow = document.createElement('span');
    eyebrow.className = 'eyebrow';
    eyebrow.textContent = 'PHÁN ĐOÁN CỦA RÓT';

    const spoiler = document.createElement('div');
    spoiler.className = 'prediction-spoiler' + (isAlreadyRevealed ? ' is-revealed revealed' : '');

    const content = document.createElement('div');
    content.className = 'prediction-content';
    content.id = 'social-pred-' + postId;
    if (!isAlreadyRevealed) {
      content.setAttribute('aria-hidden', 'true');
      content.inert = true;
    }
    const p = document.createElement('p');
    p.textContent = predictionText;
    content.appendChild(p);

    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'prediction-reveal';
    button.setAttribute('aria-expanded', String(Boolean(isAlreadyRevealed)));
    button.setAttribute('aria-controls', content.id);
    const label = document.createElement('span');
    label.className = 'prediction-reveal-label';
    label.textContent = 'Chạm để xem phán đoán';
    button.appendChild(label);

    button.addEventListener('click', () => {
      if (spoiler.classList.contains('is-revealed')) return;
      revealedSpoilers.add(postId);
      spoiler.classList.add('is-revealed');
      content.removeAttribute('aria-hidden');
      content.inert = false;
      button.setAttribute('aria-expanded', 'true');
      button.disabled = true;
      markPostsSeen([postId]);
    });

    spoiler.append(content, button);
    wrap.append(eyebrow, spoiler);
    return wrap;
  }

  function renderSocialFeed() {
    const feedEl = $('hub-social-feed');
    if (!feedEl) return;
    window.TarotSpoiler?.destroy(feedEl);
    feedEl.textContent = '';

    const visiblePosts = socialFilter === 'mine'
      ? socialPosts.filter(p => p.isMine)
      : socialPosts;

    if (!visiblePosts.length) {
      feedEl.innerHTML = socialFilter === 'mine'
        ? '<p class="field-note">Bạn chưa có bài đăng nào. Bấm nút <strong>+</strong> ở góc trên để viết bài hoặc chia sẻ trải bài!</p>'
        : '<p class="field-note">Chưa có bài chia sẻ nào. Bấm nút <strong>+</strong> ở góc trên để mở đầu nhé!</p>';
      return;
    }

    for (const post of visiblePosts) {
      const tierCls = post.authorTier === 'king' ? ' tier-king' : (post.authorTier === 'vip' ? ' tier-vip' : '');
      const card = document.createElement('article');
      card.className = 'social-post' + (post.isRead ? '' : ' is-unread') + tierCls;

      const head = document.createElement('div');
      head.className = 'social-post-head';
      const author = document.createElement('div');
      author.className = 'social-author';
      const avatar = document.createElement('div');
      avatar.className = 'social-avatar';
      avatar.textContent = (post.authorName || post.authorUsername || 'R').slice(0, 1).toUpperCase();
      const authorMeta = document.createElement('div');
      const authorName = document.createElement('strong');
      authorName.append(buildTierIdentitySpan(post.authorName || post.authorUsername, post.authorTier));
      const timeSpan = document.createElement('span');
      timeSpan.textContent = `${post.spreadName || 'Chia sẻ'} · ${new Date(post.createdAt).toLocaleString('vi-VN', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}`;
      authorMeta.append(authorName, timeSpan);
      author.append(avatar, authorMeta);
      head.appendChild(author);

      const rightHead = document.createElement('div');
      rightHead.style.display = 'flex';
      rightHead.style.gap = '6px';
      rightHead.style.alignItems = 'center';
      if (!post.isRead) {
        const unreadPill = document.createElement('span');
        unreadPill.className = 'social-unread-pill';
        unreadPill.textContent = 'Mới';
        rightHead.appendChild(unreadPill);
      }
      if (post.isMine) {
        const editBtn = document.createElement('button');
        editBtn.type = 'button';
        editBtn.className = 'history-btn';
        editBtn.textContent = editingPostId === post.id ? 'Hủy sửa' : 'Sửa';
        editBtn.addEventListener('click', () => {
          editingPostId = editingPostId === post.id ? null : post.id;
          renderSocialFeed();
        });
        const unshareBtn = document.createElement('button');
        unshareBtn.type = 'button';
        unshareBtn.className = 'history-btn danger';
        unshareBtn.textContent = 'Xóa';
        unshareBtn.addEventListener('click', () => unshareSocialPost(post.id));
        rightHead.append(editBtn, unshareBtn);
      }
      if (rightHead.childNodes.length) head.appendChild(rightHead);
      card.appendChild(head);

      // Form sửa nhanh cho chủ bài
      if (post.isMine && editingPostId === post.id) {
        const editForm = document.createElement('form');
        editForm.className = 'social-edit-inline';
        const titleIn = document.createElement('input');
        titleIn.maxLength = 140;
        titleIn.value = post.title || '';
        titleIn.placeholder = 'Tiêu đề mới…';
        editForm.appendChild(titleIn);
        let bodyIn = null;
        if (post.shareMode === 'free') {
          bodyIn = document.createElement('textarea');
          bodyIn.rows = 3;
          bodyIn.value = post.readingResult || '';
          editForm.appendChild(bodyIn);
        }
        const saveBtn = document.createElement('button');
        saveBtn.type = 'submit';
        saveBtn.className = 'gold-button';
        saveBtn.textContent = 'Lưu thay đổi';
        editForm.appendChild(saveBtn);
        editForm.addEventListener('submit', async e => {
          e.preventDefault();
          try {
            const res = await apiRequest('/api/social/edit', {
              method: 'POST',
              body: { postId: post.id, title: titleIn.value, readingResult: bodyIn ? bodyIn.value : undefined }
            });
            socialPosts = res.posts || socialPosts;
            editingPostId = null;
            renderSocialFeed();
            notice('Đã cập nhật bài đăng.');
          } catch (err) { notice(err.message); }
        });
        card.appendChild(editForm);
      }

      const titleEl = document.createElement('h4');
      titleEl.className = 'social-question';
      titleEl.textContent = post.title ? post.title : post.question;
      card.appendChild(titleEl);

      if (post.title && post.question && post.title !== post.question) {
        const subQ = document.createElement('p');
        subQ.className = 'social-sub-question';
        subQ.textContent = 'Câu hỏi: ' + post.question;
        card.appendChild(subQ);
      }

      if ((post.cards || []).length) {
        const cardsWrap = document.createElement('div');
        cardsWrap.className = 'social-cards';
        for (const c of post.cards) {
          const chip = document.createElement('span');
          chip.className = 'social-card-chip';
          chip.textContent = `${c.viName || c.name}${c.reversed ? ' (Ngược)' : ''}`;
          cardsWrap.appendChild(chip);
        }
        card.appendChild(cardsWrap);
      }

      const parsed = splitReadingAndPrediction(post.readingResult);
      const predText = post.predictionText || parsed.predictionText;
      const mainText = post.shareMode === 'prediction' ? '' : (post.shareMode === 'free' ? post.readingResult : (parsed.mainText || post.readingResult));
      const isExpanded = expandedPosts.has(post.id);

      if (mainText) {
        const bodyEl = document.createElement('div');
        bodyEl.className = 'social-body' + (isExpanded ? ' expanded' : '');
        bodyEl.textContent = mainText;
        card.appendChild(bodyEl);
      }

      if (predText) {
        card.appendChild(createSocialSpoiler(predText, post.id, revealedSpoilers.has(post.id)));
      }

      const actions = document.createElement('div');
      actions.className = 'social-actions';

      const likeBtn = document.createElement('button');
      likeBtn.type = 'button';
      likeBtn.className = 'history-btn social-like-btn' + (post.likedByMe ? ' liked' : '');
      likeBtn.textContent = `♥ ${post.likesCount || 0} Thích`;
      likeBtn.addEventListener('click', () => toggleSocialLike(post.id));
      actions.appendChild(likeBtn);

      if (mainText) {
        const expandBtn = document.createElement('button');
        expandBtn.type = 'button';
        expandBtn.className = 'history-btn';
        expandBtn.textContent = isExpanded ? 'Thu gọn' : 'Đọc trọn vẹn';
        expandBtn.addEventListener('click', () => {
          if (expandedPosts.has(post.id)) expandedPosts.delete(post.id);
          else {
            expandedPosts.add(post.id);
            if (!post.isRead) markPostsSeen([post.id]);
          }
          renderSocialFeed();
        });
        actions.appendChild(expandBtn);
      }

      const cmtCount = document.createElement('span');
      cmtCount.className = 'field-note';
      cmtCount.style.margin = '0';
      cmtCount.textContent = `${(post.comments || []).length} bình luận`;
      actions.appendChild(cmtCount);
      card.appendChild(actions);

      const cmtsWrap = document.createElement('div');
      cmtsWrap.className = 'social-comments';
      for (const cmt of (post.comments || [])) {
        const item = document.createElement('div');
        const cTier = cmt.authorTier === 'king' ? ' tier-king' : (cmt.authorTier === 'vip' ? ' tier-vip' : '');
        item.className = 'social-cmt-item' + cTier;
        const who = document.createElement('strong');
        who.append(buildTierIdentitySpan(cmt.authorName || cmt.authorUsername, cmt.authorTier), document.createTextNode(' '));
        const txt = document.createElement('span');
        txt.textContent = cmt.text;
        item.append(who, txt);
        cmtsWrap.appendChild(item);
      }

      const cmtForm = document.createElement('form');
      cmtForm.className = 'social-cmt-form';
      const cmtInput = document.createElement('input');
      cmtInput.maxLength = 600;
      cmtInput.placeholder = hubState.mode === 'member' ? 'Viết bình luận…' : 'Đăng nhập để bình luận…';
      const cmtBtn = document.createElement('button');
      cmtBtn.type = 'submit';
      cmtBtn.className = 'outline-button';
      cmtBtn.textContent = 'Gửi';
      cmtForm.append(cmtInput, cmtBtn);
      cmtForm.addEventListener('submit', async e => {
        e.preventDefault();
        if (hubState.mode !== 'member') {
          await closeAppDialog('social-modal');
          openHub('wallet', true);
          notice('Đăng nhập để bình luận vào bài chia sẻ nhé.');
          return;
        }
        const text = cmtInput.value.trim();
        if (!text) return;
        cmtBtn.disabled = true;
        cmtBtn.classList.add('is-loading');
        try {
          const res = await apiRequest('/api/social/comment', { method: 'POST', body: { postId: post.id, text } });
          socialPosts = res.posts || socialPosts;
          hubState.socialUnreadCount = Number(res.unreadCount) || 0;
          renderUnreadBadges();
          renderSocialFeed();
        } catch (err) {
          notice(err.message);
        } finally {
          cmtBtn.disabled = false;
          cmtBtn.classList.remove('is-loading');
        }
      });

      card.append(cmtsWrap, cmtForm);
      feedEl.appendChild(card);
    }

    window.TarotSpoiler?.init(feedEl);
  }

  async function toggleSocialLike(postId) {
    if (hubState.mode !== 'member') {
      await closeAppDialog('social-modal');
      openHub('wallet', true);
      notice('Hãy đăng nhập để thả tim bài chia sẻ.');
      return;
    }
    try {
      const res = await apiRequest('/api/social/like', { method: 'POST', body: { postId } });
      socialPosts = res.posts || socialPosts;
      hubState.socialUnreadCount = Number(res.unreadCount) || 0;
      renderUnreadBadges();
      renderSocialFeed();
    } catch (e) { notice(e.message); }
  }

  async function unshareSocialPost(postId) {
    try {
      const res = await apiRequest('/api/social/unshare', { method: 'POST', body: { postId } });
      socialPosts = res.posts || socialPosts;
      hubState.socialUnreadCount = Number(res.unreadCount) || 0;
      renderUnreadBadges();
      renderSocialFeed();
      notice('Đã xóa bài khỏi MXH Rót.');
    } catch (e) { notice(e.message); }
  }

  function renderHistory() {
    const list = $('hub-history-list');
    if (!list) return;
    if (hubState.mode !== 'member') {
      list.textContent = '';
      return;
    }
    const items = hubState.readings || [];
    if (!items.length) {
      list.innerHTML = '<p class="field-note">Bạn chưa có trải bài nào được lưu. 3 bài gần nhất sẽ tự động lưu tại đây.</p>';
      return;
    }
    const pinned = items.filter(r => r.pinned);
    const recent = items.filter(r => !r.pinned).slice(0, 3);
    list.textContent = '';

    const renderGroup = (title, group) => {
      if (!group.length) return;
      const lbl = document.createElement('div');
      lbl.className = 'history-section-label';
      lbl.textContent = title;
      list.appendChild(lbl);
      for (const rec of group) {
        const card = document.createElement('article');
        card.className = 'history-card' + (rec.pinned ? ' is-pinned' : '');

        const top = document.createElement('div');
        top.className = 'history-card-top';
        const titleEl = document.createElement('div');
        titleEl.className = 'history-card-title';
        titleEl.textContent = rec.question || 'Trải bài Tarot';
        const dateEl = document.createElement('span');
        dateEl.className = 'history-card-meta';
        dateEl.textContent = new Date(rec.createdAt).toLocaleString('vi-VN', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
        top.append(titleEl, dateEl);

        const cardsEl = document.createElement('div');
        cardsEl.className = 'history-card-cards';
        cardsEl.textContent = (rec.cards || []).map(c => `${c.viName || c.name}${c.reversed ? ' (Ngược)' : ''}`).join(' · ');

        const actions = document.createElement('div');
        actions.className = 'history-card-actions';

        const viewBtn = document.createElement('button');
        viewBtn.type = 'button';
        viewBtn.className = 'history-btn primary';
        viewBtn.textContent = 'Xem lại & gỡ mắc';
        viewBtn.addEventListener('click', () => window.TarotAppBridge?.openSavedReading(rec));

        const shareBtn = document.createElement('button');
        shareBtn.type = 'button';
        shareBtn.className = 'history-btn';
        shareBtn.textContent = 'Chia sẻ MXH';
        shareBtn.addEventListener('click', () => openComposeModal({ draft: buildShareDraftFromState(rec), allowSourceSwitch: false }));

        const pinBtn = document.createElement('button');
        pinBtn.type = 'button';
        pinBtn.className = 'history-btn';
        pinBtn.textContent = rec.pinned ? 'Bỏ lưu vĩnh viễn' : 'Lưu vĩnh viễn';
        pinBtn.addEventListener('click', () => togglePinReading(rec.id, !rec.pinned));

        const delBtn = document.createElement('button');
        delBtn.type = 'button';
        delBtn.className = 'history-btn danger';
        delBtn.textContent = 'Xóa';
        delBtn.addEventListener('click', () => deleteReading(rec.id));

        actions.append(viewBtn, shareBtn, pinBtn, delBtn);
        card.append(top, cardsEl, actions);
        list.appendChild(card);
      }
    };

    renderGroup(`Đã lưu vĩnh viễn (${pinned.length})`, pinned);
    renderGroup(`Gần đây (${recent.length}/3)`, recent);
  }

  function switchTab(tabName) {
    document.querySelectorAll('[data-hub-tab]').forEach(btn => {
      const active = btn.dataset.hubTab === tabName;
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-selected', String(active));
    });
    for (const name of ['wallet', 'auth', 'spin', 'code', 'history']) {
      const panel = $('hub-panel-' + name);
      if (panel) panel.hidden = name !== tabName;
    }
    if (tabName === 'spin') drawWheel();
  }

  function openHub(tabName = 'wallet', openAuth = false, requestedAuthMode = 'register') {
    if (openAuth && hubState.mode !== 'member') {
      showAuthBox(requestedAuthMode === 'login' ? 'login' : 'register');
    } else {
      switchTab(tabName === 'auth' && hubState.mode === 'member' ? 'wallet' : tabName);
    }
    showAppDialog('payos-modal');
    if (openAuth && hubState.mode !== 'member') {
      setTimeout(() => $('auth-username')?.focus(), 160);
    }
  }

  function closeHub() {
    stopPolling();
    return closeAppDialog('payos-modal');
  }

  function showAuthBox(mode) {
    authMode = mode === 'register' ? 'register' : 'login';
    switchTab('auth');
    if ($('hub-auth-box')) $('hub-auth-box').hidden = false;
    document.querySelectorAll('[data-auth-mode]').forEach(b => b.classList.toggle('active', b.dataset.authMode === authMode));
    if ($('auth-displayname')) $('auth-displayname').hidden = authMode !== 'register';
    if ($('auth-submit-btn')) $('auth-submit-btn').textContent = authMode === 'register' ? 'Đăng ký (+1 quay)' : 'Đăng nhập';
    if ($('auth-error')) $('auth-error').textContent = '';
    setTimeout(() => $('auth-username')?.focus(), 80);
  }

  function stopPolling() {
    clearInterval(pollTimer);
    clearInterval(countdownTimer);
    pollTimer = null;
    countdownTimer = null;
  }

  function resetOrderView(shouldCancel = true) {
    stopPolling();
    if (shouldCancel && activeOrder) {
      apiRequest('/api/payos/cancel', { method: 'POST', body: { orderCode: activeOrder.orderCode } }).catch(() => {});
    }
    activeOrder = null;
    if ($('payos-step-select')) $('payos-step-select').hidden = false;
    if ($('payos-step-qr')) $('payos-step-qr').hidden = true;
    if ($('payos-step-done')) $('payos-step-done').hidden = true;
  }

  function buildDemoPlaceholderSvg(text) {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="240" height="240" viewBox="0 0 240 240"><rect width="240" height="240" rx="14" fill="#14182b"/><rect x="14" y="14" width="212" height="212" rx="10" fill="none" stroke="#E2C285" stroke-dasharray="6 6" stroke-width="2"/><text x="120" y="110" text-anchor="middle" fill="#F8E5B8" font-family="sans-serif" font-size="13" font-weight="700">MÃ MINH HỌA (?preview=1)</text><text x="120" y="136" text-anchor="middle" fill="#E2C285" font-family="sans-serif" font-size="11">${text}</text></svg>`;
    return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
  }

  async function createOrder(specialPackageId = null, triggerBtn = null) {
    if (createPending) return;
    const isMember = hubState.mode === 'member';
    let payload;
    if (specialPackageId) {
      payload = { packageId: specialPackageId, previewDemo: preview };
    } else {
      const amount = isMember ? Number($('payos-custom-amount')?.value || topupAmount) : 5000;
      if (isMember && (!Number.isInteger(amount) || amount < MIN_TOPUP_VND || amount % 1000 !== 0)) {
        notice('Số tiền nạp cần là bội số 1.000đ và tối thiểu 2.000đ.');
        return;
      }
      payload = { amount, packageId: isMember ? 'custom' : 'quick5', previewDemo: preview };
    }

    const btn = triggerBtn || (isMember ? $('payos-create-btn') : $('payos-guest-create-btn'));
    createPending = true;
    await withBtnLoading(btn, 'Đang tạo mã VietQR…', async () => {
      try {
        const data = await apiRequest('/api/payos/create', { method: 'POST', body: payload });
        const rawQrText = String(data.qrCode || '').trim();
        const primaryQrUrl = data.qrImageUrl || (rawQrText ? `https://api.qrserver.com/v1/create-qr-code/?size=240x240&margin=10&data=${encodeURIComponent(rawQrText)}` : '');
        const fallbackQrUrl = rawQrText ? `https://quickchart.io/qr?size=240&margin=2&text=${encodeURIComponent(rawQrText)}` : '';
        activeOrder = {
          orderCode: data.orderCode,
          pkgLabel: data.pkgLabel || `${data.tokens} Token`,
          amount: data.amount,
          tokens: data.tokens || 0,
          bonusSpins: data.bonusSpins || 0,
          grantTier: data.grantTier || null,
          addInfo: data.description || data.orderCode,
          accountName: data.accountName || (data.isDemo ? 'XEM THỬ' : '—'),
          bankName: data.bankName || (data.isDemo ? 'Mô phỏng' : 'Ngân hàng liên kết'),
          accountNumber: data.accountNumber || '—',
          qrImageUrl: data.isDemo ? buildDemoPlaceholderSvg('Dùng nút xác nhận bên dưới') : primaryQrUrl,
          fallbackQrUrl: data.isDemo ? '' : fallbackQrUrl,
          checkoutUrl: data.checkoutUrl || '',
          expiresAt: Date.now() + 10 * 60 * 1000,
          isDemo: Boolean(data.isDemo)
        };
        showQrStep(activeOrder);
      } catch (error) {
        if (error.code === 'AUTH_REQUIRED') showAuthBox('register');
        notice(error.message || 'Chưa tạo được mã PayOS.');
      } finally {
        createPending = false;
      }
    });
  }

  function showQrStep(order) {
    $('payos-step-select').hidden = true;
    $('payos-step-done').hidden = true;
    $('payos-step-qr').hidden = false;

    const qrImg = $('payos-qr-img');
    const qrBox = qrImg?.closest('.payos-qr-box');
    if (qrBox) qrBox.classList.add('is-loading');
    let triedFallback = false;
    qrImg.onload = () => { if (qrBox) qrBox.classList.remove('is-loading'); };
    qrImg.onerror = () => {
      if (!triedFallback && order.fallbackQrUrl) {
        triedFallback = true;
        qrImg.src = order.fallbackQrUrl;
        return;
      }
      qrImg.onerror = null;
      if (qrBox) qrBox.classList.remove('is-loading');
      qrImg.src = buildDemoPlaceholderSvg('Mở trang PayOS bên dưới');
    };
    qrImg.src = order.qrImageUrl || buildDemoPlaceholderSvg('Mở trang PayOS bên dưới');

    $('payos-order-pkg').textContent = order.pkgLabel;
    $('payos-order-owner').textContent = order.accountName;
    $('payos-order-bank').textContent = order.bankName;
    $('payos-order-account').textContent = order.accountNumber;
    $('payos-copy-account').hidden = !order.accountNumber || order.accountNumber === '—';
    $('payos-order-amount').textContent = formatVnd(order.amount);
    $('payos-order-content').textContent = order.addInfo;

    const tip = $('payos-verify-tip');
    if (tip) {
      tip.hidden = order.isDemo || !order.accountName || order.accountName === '—';
      $('payos-verify-name').textContent = order.accountName;
    }

    $('payos-sim-paid').hidden = !order.isDemo;
    $('payos-demo-note').hidden = !order.isDemo;
    $('payos-check-now').hidden = order.isDemo;

    const checkoutLink = $('payos-checkout-link');
    if (checkoutLink) {
      checkoutLink.href = order.checkoutUrl || '#';
      checkoutLink.hidden = !order.checkoutUrl;
    }

    $('payos-poll-status').innerHTML = order.isDemo
      ? '<span class="payos-dot"></span> Bấm nút bên dưới để hoàn tất mô phỏng.'
      : '<span class="payos-dot"></span> Đang chờ hệ thống PayOS xác nhận tự động…';

    updateCountdown();
    countdownTimer = setInterval(updateCountdown, 1000);
    if (!order.isDemo) {
      pollTimer = setInterval(() => checkOrderStatus(order.orderCode, false), 2500);
    }
  }

  function updateCountdown() {
    if (!activeOrder) return;
    const left = Math.max(0, Math.floor((activeOrder.expiresAt - Date.now()) / 1000));
    const m = String(Math.floor(left / 60)).padStart(2, '0');
    const s = String(left % 60).padStart(2, '0');
    if ($('payos-countdown')) $('payos-countdown').textContent = `${m}:${s}`;
    if (left === 0) {
      stopPolling();
      if ($('payos-poll-status')) $('payos-poll-status').textContent = 'Mã QR đã hết hạn. Vui lòng tạo lại mã mới.';
    }
  }

  async function checkOrderStatus(orderCode, manual) {
    if (checkPending || !activeOrder || activeOrder.orderCode !== orderCode) return;
    checkPending = true;
    const btn = $('payos-check-now');
    if (manual && btn) { btn.disabled = true; btn.classList.add('is-loading'); btn.textContent = 'Đang kiểm tra trên PayOS…'; }
    try {
      const data = await apiRequest(`/api/payos/status?orderCode=${encodeURIComponent(orderCode)}`);
      if (data.status === 'PAID') {
        handlePaidSuccess(data);
        return;
      }
      if (data.status === 'CANCELLED' || data.status === 'EXPIRED') {
        stopPolling();
        if ($('payos-poll-status')) $('payos-poll-status').textContent = 'Đơn thanh toán đã bị hủy hoặc hết hạn.';
        return;
      }
      if (manual) notice('Chưa thấy giao dịch mới trên PayOS. Hệ thống vẫn đang tự kiểm tra…');
    } catch (e) {
      if (manual) notice(e.message || 'Chưa kiểm tra được lúc này.');
    } finally {
      checkPending = false;
      if (manual && btn) { btn.disabled = false; btn.classList.remove('is-loading'); btn.textContent = 'Tôi đã chuyển khoản — Kiểm tra ngay'; }
    }
  }

  function handlePaidSuccess(data) {
    stopPolling();
    const added = data.addedTokens || activeOrder?.tokens || 0;
    const addedSpins = data.addedBonusSpins || activeOrder?.bonusSpins || 0;
    const tier = data.grantTier || activeOrder?.grantTier || null;
    activeOrder = null;
    applyServerState(data);
    $('payos-step-qr').hidden = true;
    $('payos-step-done').hidden = false;

    const parts = [];
    if (tier === 'king') parts.push('Kích hoạt danh hiệu VUA (30 ngày)');
    else if (tier === 'vip') parts.push('Kích hoạt danh hiệu VIP (30 ngày)');
    if (added > 0) parts.push(`+${added} Token`);
    if (addedSpins > 0) parts.push(`+${addedSpins} lượt Vòng quay`);
    $('payos-issued-summary').textContent = parts.join(' · ') + ` (Số dư: ${hubState.tokens} Token).`;
    notice('Thanh toán thành công!');
  }

  function drawWheel() {
    const canvas = $('spin-canvas');
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    const size = canvas.width;
    const cx = size / 2, cy = size / 2, r = size / 2 - 6;
    const slice = (Math.PI * 2) / SPIN_SLOTS.length;
    ctx.clearRect(0, 0, size, size);

    for (let i = 0; i < SPIN_SLOTS.length; i++) {
      const start = -Math.PI / 2 - slice / 2 + i * slice;
      const end = start + slice;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.arc(cx, cy, r, start, end);
      ctx.closePath();
      ctx.fillStyle = SPIN_SLOTS[i].color;
      ctx.fill();
      ctx.strokeStyle = 'rgba(226, 194, 133, 0.45)';
      ctx.lineWidth = 1.5;
      ctx.stroke();

      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(start + slice / 2);
      ctx.textAlign = 'right';
      ctx.fillStyle = '#F8E5B8';
      ctx.font = 'bold 14px sans-serif';
      ctx.fillText(SPIN_SLOTS[i].label, r - 18, 2);
      ctx.fillStyle = 'rgba(244, 239, 230, 0.72)';
      ctx.font = '10px sans-serif';
      ctx.fillText(SPIN_SLOTS[i].sub, r - 18, 16);
      ctx.restore();
    }

    ctx.beginPath();
    ctx.arc(cx, cy, 24, 0, Math.PI * 2);
    ctx.fillStyle = '#0e1326';
    ctx.fill();
    ctx.strokeStyle = '#E2C285';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fillStyle = '#F8E5B8';
    ctx.font = 'bold 12px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('RÓT', cx, cy);
  }

  async function spinWheel() {
    if (spinning) return;
    if (hubState.mode !== 'member') {
      showAuthBox('register');
      notice('Đăng nhập hoặc tạo tài khoản để nhận ngay +1 lượt quay miễn phí!');
      return;
    }
    if (hubState.freeSpins <= 0 && hubState.tokens < TOKEN_COST) {
      notice('Cần 5 Token để quay. Bạn nạp thêm Token nhé!');
      switchTab('wallet');
      return;
    }
    spinning = true;
    const btn = $('spin-go-btn');
    const resultEl = $('spin-result-text');
    if (btn) { btn.disabled = true; btn.classList.add('is-loading'); }
    if (resultEl) resultEl.textContent = 'Đang quay vòng quay vận may…';

    try {
      const data = await apiRequest('/api/member/spin', { method: 'POST', body: {} });
      const idx = Math.max(0, Math.min(SPIN_SLOTS.length - 1, Number(data.slotIndex) || 0));
      const degPerSlot = 360 / SPIN_SLOTS.length;
      const targetMod = (360 - idx * degPerSlot) % 360;
      const currentMod = ((wheelAngle % 360) + 360) % 360;
      const delta = ((targetMod - currentMod + 360) % 360) + 360 * 5;
      wheelAngle += delta;

      const canvas = $('spin-canvas');
      if (canvas) canvas.style.transform = `rotate(${wheelAngle}deg)`;

      await new Promise(r => setTimeout(r, 4300));
      hubState.tokens = data.tokens;
      hubState.welcomeSpins = Number(data.welcomeSpins) || 0;
      hubState.bonusSpins = Number(data.bonusSpins) || 0;
      hubState.freeSpins = Number(data.freeSpins) || 0;
      renderAll();
      const won = Number(data.rewardTokens ?? data.slot?.tokens ?? SPIN_SLOTS[idx]?.tokens ?? 0);
      if (resultEl) {
        resultEl.textContent = won > 0
          ? `Chúc mừng! Bạn trúng ${won} Token (Số dư: ${data.tokens} Token).`
          : `Tiếc quá, ô Trắng tay rồi! (Số dư: ${data.tokens} Token).`;
      }
      notice(won > 0 ? `Vòng quay: +${won} Token!` : 'Vòng quay: Trắng tay (0 Token).');
    } catch (error) {
      if (resultEl) resultEl.textContent = error.message;
      notice(error.message);
    } finally {
      spinning = false;
      if (btn) { btn.disabled = false; btn.classList.remove('is-loading'); }
    }
  }

  async function togglePinReading(id, pinned) {
    try {
      const data = await apiRequest('/api/readings/pin', { method: 'POST', body: { id, pinned } });
      hubState.readings = data.readings || [];
      renderHistory();
      notice(pinned ? 'Đã lưu vĩnh viễn trải bài.' : 'Đã bỏ lưu vĩnh viễn.');
    } catch (e) { notice(e.message); }
  }

  async function deleteReading(id) {
    try {
      const data = await apiRequest('/api/readings/delete', { method: 'POST', body: { id } });
      hubState.readings = data.readings || [];
      renderHistory();
      notice('Đã xóa trải bài.');
    } catch (e) { notice(e.message); }
  }

  async function copyText(text, label) {
    if (!text || text === '—') return;
    try {
      await navigator.clipboard.writeText(text);
      notice(`Đã sao chép ${label}: ${text}`);
    } catch {}
  }

  function pickNonRepeating(list, key) {
    if (!list.length) return '';
    let idx = Math.floor(Math.random() * list.length);
    if (list.length > 1 && idx === lastGreetingIdx[key]) idx = (idx + 1) % list.length;
    lastGreetingIdx[key] = idx;
    return list[idx];
  }

  async function resumeUnlockContinuation() {
    const cont = pendingContinuation;
    if (!cont || cont.type !== 'reading_unlock') return false;
    if (hubState.tokens < TOKEN_COST) return false;
    pendingContinuation = null;
    await closeHub();
    resetOrderView(false);
    cont.onUnlock?.();
    return true;
  }

  window.TarotHub = {
    hasReadingQuota() {
      return hubState.tokens >= TOKEN_COST;
    },

    async hasQuotaAsync() {
      if (hubState.tokens >= TOKEN_COST) return true;
      await syncFromServer();
      return hubState.tokens >= TOKEN_COST;
    },

    openUnlockReading(onUnlock, tab = 'wallet') {
      pendingContinuation = { type: 'reading_unlock', onUnlock };
      resetOrderView(false);
      if (tab === 'auth' && hubState.mode !== 'member') {
        openHub('wallet', true, 'register');
      } else {
        openHub(tab || 'wallet', false);
      }
    },

    async checkReading() {
      try {
        await apiRequest('/api/member/check-reading', { method: 'POST', body: {} });
        return true;
      } catch (e) {
        if (e.code === 'INSUFFICIENT_TOKENS') {
          pendingContinuation = { type: 'reading' };
          resetOrderView(false);
          openHub('wallet', false);
          notice('Cần 5 Token (5.000đ) để trải bài. Chỉ trừ sau khi AI trả lời xong!');
          return false;
        }
        notice(e.message || 'Không kiểm tra được số dư Token.');
        return false;
      }
    },

    async chargeReading() {
      try {
        const res = await apiRequest('/api/member/spend', { method: 'POST', body: { purpose: 'reading' } });
        hubState.tokens = res.tokens;
        renderAll();
        return { ok: true, grantId: res.grantId };
      } catch (e) {
        if (e.code === 'INSUFFICIENT_TOKENS') {
          openHub('wallet', false);
        }
        notice(e.message || 'Chưa trừ được Token.');
        return { ok: false };
      }
    },

    renderTierGreeting(el, state) {
      if (!el) return;
      el.className = 'tier-greeting-banner';
      if (hubState.mode !== 'member' || hubState.tier === 'normal') {
        el.hidden = true;
        el.textContent = '';
        return;
      }
      const name = state?.userName || hubState.displayName || hubState.username || 'bạn';
      if (hubState.tier === 'king') {
        el.classList.add('is-king');
        el.textContent = pickNonRepeating(KING_GREETINGS, 'king').replace(/\{name\}/g, name);
        el.hidden = false;
      } else if (hubState.tier === 'vip') {
        el.classList.add('is-vip');
        el.textContent = pickNonRepeating(VIP_GREETINGS, 'vip').replace(/\{name\}/g, name);
        el.hidden = false;
      }
    },

    async authorizeChat(readingId) {
      try {
        const res = await apiRequest('/api/member/spend', { method: 'POST', body: { purpose: 'chat', readingId: readingId || '' } });
        hubState.tokens = res.tokens;
        renderAll();
        notice('Đã mở khóa +3 câu tâm sự gỡ mắc (-5 Token)!');
        return { ok: true, chatRemaining: res.chatRemaining };
      } catch (e) {
        if (e.code === 'INSUFFICIENT_TOKENS') {
          return new Promise(resolve => {
            pendingContinuation = { type: 'chat', readingId, resolve };
            resetOrderView(false);
            openHub('wallet', false);
            notice('Cần 5 Token để mở +3 câu gỡ mắc trải bài này. Nạp xong sẽ quay lại ngay!');
          });
        }
        notice(e.message);
        return { ok: false };
      }
    },

    async saveReading(state) {
      if (hubState.mode !== 'member') return null;
      const payload = {
        id: state.savedReadingId || undefined,
        question: state.userQuestion,
        spreadId: state.activeSpread?.id || 'time',
        spreadName: state.activeSpread?.name || '',
        vibe: state.userVibe,
        cards: (state.selectedCards || []).map(c => ({
          id: c.data.id,
          name: c.data.name,
          viName: c.data.viName,
          numeral: c.data.numeral,
          image: c.data.image,
          slotTitle: c.slotTitle,
          reversed: Boolean(c.isReversed)
        })),
        readingResult: state.readingResult,
        followupHistory: state.followupHistory,
        chatRemaining: state.chatRemaining || 0
      };
      const data = await apiRequest('/api/readings/save', { method: 'POST', body: payload });
      if (data.readings) hubState.readings = data.readings;
      renderHistory();
      return data.reading || null;
    },

    async recordChatTurn(state) {
      const data = await apiRequest('/api/readings/save', {
        method: 'POST',
        body: {
          id: state.savedReadingId || '',
          followupHistory: state.followupHistory,
          consumeChat: true
        }
      });
      if (data.readings) hubState.readings = data.readings;
      renderHistory();
      return data;
    },

    shareReading(state) {
      openComposeModal({ draft: buildShareDraftFromState(state), allowSourceSwitch: false });
    }
  };

  function init() {
    syncFromServer();
    drawWheel();
    setInterval(syncFromServer, 25000);

    document.querySelectorAll('[data-open-hub]').forEach(btn => {
      btn.addEventListener('click', () => openHub(btn.dataset.openHub || 'wallet', false));
    });
    document.querySelectorAll('[data-open-auth]').forEach(btn => {
      btn.addEventListener('click', () => openHub('wallet', true, btn.dataset.openAuth || 'login'));
    });
    document.querySelectorAll('[data-open-social]').forEach(btn => {
      btn.addEventListener('click', openSocialModal);
    });
    document.querySelectorAll('[data-open-notifs]').forEach(btn => {
      btn.addEventListener('click', openNotificationsModal);
    });
    $('payos-open-btn')?.addEventListener('click', () => openHub('wallet', false));
    $('social-refresh-btn')?.addEventListener('click', loadSocialFeed);
    $('social-new-post-btn')?.addEventListener('click', () => openComposeModal({ draft: null, allowSourceSwitch: true }));
    $('social-filter-all')?.addEventListener('click', () => {
      socialFilter = 'all';
      $('social-filter-all')?.classList.add('active');
      $('social-filter-mine')?.classList.remove('active');
      renderSocialFeed();
    });
    $('social-filter-mine')?.addEventListener('click', () => {
      if (hubState.mode !== 'member') {
        openHub('wallet', true);
        notice('Đăng nhập để quản lý bài viết của bạn.');
        return;
      }
      socialFilter = 'mine';
      $('social-filter-mine')?.classList.add('active');
      $('social-filter-all')?.classList.remove('active');
      renderSocialFeed();
    });
    $('social-mark-all-btn')?.addEventListener('click', () => {
      const unreadIds = socialPosts.filter(p => !p.isRead).map(p => p.id);
      if (unreadIds.length) markPostsSeen(unreadIds);
    });

    document.querySelectorAll('[data-hub-tab]').forEach(btn => {
      btn.addEventListener('click', () => switchTab(btn.dataset.hubTab));
    });
    document.querySelectorAll('[data-go-auth]').forEach(btn => {
      btn.addEventListener('click', () => showAuthBox('register'));
    });

    $('hub-show-auth-btn')?.addEventListener('click', () => showAuthBox('login'));
    $('hub-show-reg-btn')?.addEventListener('click', () => showAuthBox('register'));
    $('hub-upgrade-auth-btn')?.addEventListener('click', () => showAuthBox('register'));
    document.querySelectorAll('[data-auth-mode]').forEach(btn => {
      btn.addEventListener('click', () => showAuthBox(btn.dataset.authMode));
    });

    $('hub-auth-form')?.addEventListener('submit', async e => {
      e.preventDefault();
      const username = $('auth-username').value.trim();
      const password = $('auth-password').value;
      const displayName = $('auth-displayname').value.trim();
      const errEl = $('auth-error');
      const submitBtn = $('auth-submit-btn');
      if (errEl) errEl.textContent = '';
      const loadLabel = authMode === 'register' ? 'Đang tạo tài khoản…' : 'Đang đăng nhập…';
      await withBtnLoading(submitBtn, loadLabel, async () => {
        try {
          const endpoint = authMode === 'register' ? '/api/auth/register' : '/api/auth/login';
          const data = await apiRequest(endpoint, { method: 'POST', body: { username, password, displayName } });
          setSessionToken(data.sessionToken);
          applyServerState(data);
          switchTab('wallet');
          $('hub-auth-form').reset();
          resetOrderView(false);
          if (data.welcomeSpinGranted) {
            notice(`Chào ${hubState.displayName}! Bạn nhận được +1 lượt Vòng quay may mắn miễn phí.`);
          } else {
            notice(`Chào mừng ${hubState.displayName} quay lại!`);
          }
          if (pendingContinuation?.type === 'compose') {
            const { draft, allowSourceSwitch } = pendingContinuation;
            pendingContinuation = null;
            await closeHub();
            openComposeModal({ draft, allowSourceSwitch });
          } else {
            await resumeUnlockContinuation();
          }
        } catch (err) {
          if (errEl) errEl.textContent = err.message;
        }
      });
    });

    $('hub-logout-btn')?.addEventListener('click', async e => {
      await withBtnLoading(e.currentTarget, 'Đang thoát…', async () => {
        await apiRequest('/api/auth/logout', { method: 'POST', body: {} }).catch(() => {});
        setSessionToken('');
        resetOrderView(false);
        await syncFromServer();
        notice('Đã đăng xuất về chế độ Xem nhanh.');
      });
    });

    $('payos-custom-amount')?.addEventListener('input', e => {
      topupAmount = Number(e.target.value) || 0;
      renderTopupSummary();
    });
    document.querySelectorAll('.topup-chip').forEach(btn => {
      btn.addEventListener('click', () => {
        topupAmount = Number(btn.dataset.topup) || 5000;
        if ($('payos-custom-amount')) $('payos-custom-amount').value = String(topupAmount);
        renderTopupSummary();
      });
    });

    $('buy-vip-btn')?.addEventListener('click', e => createOrder('vip99', e.currentTarget));
    $('buy-king-btn')?.addEventListener('click', e => createOrder('king499', e.currentTarget));

    document.querySelectorAll('[data-compose-source]').forEach(btn => {
      btn.addEventListener('click', () => setComposeSource(btn.dataset.composeSource));
    });
    $('compose-history-select')?.addEventListener('change', e => {
      const rec = (hubState.readings || []).find(r => r.id === e.target.value);
      pendingShareDraft = rec ? buildShareDraftFromState(rec) : null;
      updateSharePreview();
    });
    document.querySelectorAll('input[name="shareMode"]').forEach(r => {
      r.addEventListener('change', updateSharePreview);
    });
    $('share-compose-form')?.addEventListener('submit', async e => {
      e.preventDefault();
      const title = $('share-title-input')?.value.trim() || '';
      const btn = $('share-publish-btn');
      let payload;

      if (composeSource === 'free') {
        const text = $('share-free-textarea')?.value.trim() || '';
        if (!title && !text) { notice('Hãy nhập tiêu đề hoặc nội dung bài viết.'); return; }
        payload = { shareMode: 'free', title, readingResult: text };
      } else {
        if (!pendingShareDraft) { notice('Hãy chọn một trải bài để chia sẻ.'); return; }
        const mode = document.querySelector('input[name="shareMode"]:checked')?.value === 'prediction' ? 'prediction' : 'all';
        if (mode === 'prediction' && !pendingShareDraft.predictionText) {
          notice('Bài này không có mục Phán đoán tách riêng, hãy chọn Chia sẻ tất cả.');
          return;
        }
        payload = {
          readingId: pendingShareDraft.readingId,
          title,
          question: pendingShareDraft.question,
          spreadName: pendingShareDraft.spreadName,
          vibe: pendingShareDraft.vibe,
          shareMode: mode,
          cards: pendingShareDraft.cards,
          readingResult: mode === 'prediction' ? '' : pendingShareDraft.readingResult,
          predictionText: pendingShareDraft.predictionText
        };
      }

      if (btn) { btn.disabled = true; btn.classList.add('is-loading'); }
      try {
        const res = await apiRequest('/api/social/share', { method: 'POST', body: payload });
        socialPosts = res.posts || [];
        hubState.socialUnreadCount = Number(res.unreadCount) || 0;
        renderUnreadBadges();
        pendingShareDraft = null;
        await closeAppDialog('share-compose-modal');
        notice(res.alreadyShared ? 'Bài này đã có trên MXH Rót.' : 'Đã đăng bài lên MXH Rót!');
        await openSocialModal();
      } catch (err) {
        notice(err.message || 'Chưa đăng được bài.');
      } finally {
        if (btn) { btn.disabled = false; btn.classList.remove('is-loading'); }
      }
    });

    $('payos-create-btn')?.addEventListener('click', e => createOrder(null, e.currentTarget));
    $('payos-guest-create-btn')?.addEventListener('click', e => createOrder(null, e.currentTarget));
    $('payos-back-btn')?.addEventListener('click', () => resetOrderView(true));
    $('payos-check-now')?.addEventListener('click', () => {
      if (activeOrder) checkOrderStatus(activeOrder.orderCode, true);
    });
    $('payos-sim-paid')?.addEventListener('click', async () => {
      if (!activeOrder?.isDemo) return;
      try {
        const data = await apiRequest('/api/payos/demo-confirm', { method: 'POST', body: { orderCode: activeOrder.orderCode } });
        handlePaidSuccess(data);
      } catch (err) { notice(err.message); }
    });

    $('payos-done-btn')?.addEventListener('click', async () => {
      const cont = pendingContinuation;
      pendingContinuation = null;
      await closeHub();
      resetOrderView(false);
      if (cont?.type === 'reading_unlock' && hubState.tokens >= TOKEN_COST) {
        cont.onUnlock?.();
      } else if (cont?.type === 'reading' && hubState.tokens >= TOKEN_COST) {
        window.TarotAppBridge?.submitIntentForm?.();
      } else if (cont?.type === 'chat') {
        if (hubState.tokens >= TOKEN_COST) {
          const unlocked = await window.TarotHub.authorizeChat(cont.readingId);
          cont.resolve(unlocked);
        } else {
          cont.resolve({ ok: false });
        }
      }
    });

    $('payos-modal')?.addEventListener('close', () => {
      stopPolling();
      if (pendingContinuation?.type === 'chat') {
        const res = pendingContinuation.resolve;
        pendingContinuation = null;
        res({ ok: false });
      } else if (pendingContinuation?.type === 'reading' || pendingContinuation?.type === 'reading_unlock') {
        pendingContinuation = null;
      }
    });

    $('social-modal')?.addEventListener('close', () => {
      window.TarotSpoiler?.destroy($('hub-social-feed'));
    });

    $('payos-copy-content')?.addEventListener('click', () => copyText(activeOrder?.addInfo, 'nội dung CK'));
    $('payos-copy-account')?.addEventListener('click', () => copyText(activeOrder?.accountNumber, 'số tài khoản'));
    document.querySelectorAll('[data-copy-text]').forEach(btn => {
      btn.addEventListener('click', () => copyText(btn.dataset.copyText, 'email hỗ trợ'));
    });

    $('payos-redeem-form')?.addEventListener('submit', async e => {
      e.preventDefault();
      const input = $('payos-redeem-input');
      const status = $('payos-code-status');
      const btn = e.currentTarget.querySelector('button[type="submit"]');
      const code = (input?.value || '').trim().toUpperCase();
      if (!code) return;
      await withBtnLoading(btn, 'Đang kiểm tra…', async () => {
        try {
          const data = await apiRequest('/api/member/redeem', { method: 'POST', body: { code } });
          hubState.tokens = data.tokens;
          renderAll();
          const msg = data.message || `Nhận +${data.tokensAdded || 0} Token thành công!`;
          if (status) status.textContent = msg;
          input.value = '';
          notice(msg);
          await resumeUnlockContinuation();
        } catch (err) {
          if (status) status.textContent = err.message;
        }
      });
    });

    $('spin-go-btn')?.addEventListener('click', spinWheel);
  }

  if (typeof window !== 'undefined' && typeof document !== 'undefined') {
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
    else init();
  }
})();
