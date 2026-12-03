(() => {
  'use strict';
  const ADMIN_TOKEN_KEY = 'tarot_admin_session_v1';
  const $ = id => document.getElementById(id);
  const isLocal = ['localhost', '127.0.0.1'].includes(location.hostname);

  let overview = null;

  function getToken() { try { return sessionStorage.getItem(ADMIN_TOKEN_KEY) || ''; } catch { return ''; } }
  function setToken(t) { try { t ? sessionStorage.setItem(ADMIN_TOKEN_KEY, t) : sessionStorage.removeItem(ADMIN_TOKEN_KEY); } catch {} }

  function toast(msg) {
    const el = $('admin-toast');
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(el._t);
    el._t = setTimeout(() => el.classList.remove('show'), 3200);
  }

  async function api(path, { method = 'GET', body } = {}) {
    const token = getToken();
    const headers = { 'X-Tarot-Admin': token };
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    const url = isLocal ? path : (window.TAROT_SHEETS_CONFIG?.endpoint || '');
    const res = await fetch(url, isLocal
      ? { method, headers, body: body !== undefined ? JSON.stringify(body) : undefined }
      : { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ action: path, adminToken: token, ...(body || {}) }) });
    const data = await res.json();
    if (!res.ok || data.status === 'error') {
      let msg = data.message || 'Lỗi máy chủ';
      if (!isLocal && data.code === 'INVALID_REQUEST' && path.startsWith('/api/')) {
        msg = 'Google Apps Script chưa cập nhật Code.gs mới cho trang Admin. Hãy dán tarot-v2/apps-script/Code.gs và triển khai lại.';
      }
      const err = new Error(msg);
      err.code = data.code;
      throw err;
    }
    return data;
  }

  async function loadOverview() {
    try {
      overview = await api('/api/admin/overview');
      $('login-view').hidden = true;
      $('app-view').hidden = false;
      renderAll();
    } catch (e) {
      if (e.code === 'ADMIN_AUTH_REQUIRED') {
        setToken('');
        $('login-view').hidden = false;
        $('app-view').hidden = true;
      } else {
        toast(e.message);
      }
    }
  }

  function renderAll() {
    if (!overview) return;
    const s = overview.stats || {};
    $('kpi-grid').innerHTML = `
      <div class="kpi"><span>Thành viên</span><strong>${s.memberCount || 0}</strong></div>
      <div class="kpi"><span>Tổng Token</span><strong>${new Intl.NumberFormat('vi-VN').format(s.totalTokens || 0)}</strong></div>
      <div class="kpi"><span>Doanh thu PayOS</span><strong>${new Intl.NumberFormat('vi-VN').format(s.paidRevenue || 0)} đ</strong></div>
      <div class="kpi"><span>Bài MXH Rót</span><strong>${s.socialPostCount || 0}</strong></div>
      <div class="kpi"><span>Tổng đơn hàng</span><strong>${s.orderCount || 0}</strong></div>
    `;
    renderMembers();
    renderCodes();
    renderBroadcasts();
    renderSocial();
    renderOrders();
  }

  function renderMembers() {
    const q = ($('member-search')?.value || '').trim().toLowerCase();
    const list = $('members-list');
    list.textContent = '';
    const members = (overview.members || []).filter(m => !q || m.username.includes(q) || m.displayName.toLowerCase().includes(q));
    if (!members.length) { list.innerHTML = '<p class="muted">Không có thành viên nào.</p>'; return; }

    for (const m of members) {
      const card = document.createElement('div');
      card.className = 'item-card';
      const crownSvg = '<svg style="width:12px;height:12px;vertical-align:-2px;margin-right:3px" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 18h18"/><path d="M4 15 2.8 7.5 8 11l4-6 4 6 5.2-3.5L20 15H4Z"/></svg>';
      const tierBadge = m.tier === 'king' ? `<span class="pill king">${crownSvg}VUA</span>` : (m.tier === 'vip' ? '<span class="pill vip">VIP</span>' : '<span class="pill">Thường</span>');
      const banBadge = m.banned ? '<span class="pill ban">Đã khóa</span>' : '';
      card.innerHTML = `
        <div class="item-top">
          <div>
            <strong>${m.displayName}</strong> <span class="muted">@${m.username}</span> ${tierBadge} ${banBadge}
            <div class="muted">Số dư: <strong>${m.tokens} Token</strong> · Lượt quay: <strong>${m.welcomeSpins + m.bonusSpins}</strong></div>
          </div>
        </div>
      `;
      const actions = document.createElement('div');
      actions.className = 'item-actions';

      const mkBtn = (label, cls, fn) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'btn sm ' + cls;
        b.textContent = label;
        b.addEventListener('click', fn);
        return b;
      };

      const updateMember = async (body, msg) => {
        await api('/api/admin/member/update', { method: 'POST', body: { username: m.username, ...body } });
        toast(msg);
        await loadOverview();
      };

      actions.append(
        mkBtn('+10 Token', 'outline', () => updateMember({ deltaTokens: 10 }, 'Đã cộng +10 Token')),
        mkBtn('+50 Token', 'outline', () => updateMember({ deltaTokens: 50 }, 'Đã cộng +50 Token')),
        mkBtn('Tùy chỉnh Token', 'outline', () => {
          const val = prompt(`Nhập số Token cộng/trừ cho @${m.username} (vd: 100 hoặc -20):`);
          if (val !== null && Number.isFinite(Number(val))) updateMember({ deltaTokens: Number(val) }, 'Đã cập nhật Token');
        }),
        mkBtn('+5 Quay', 'outline', () => updateMember({ deltaSpins: 5 }, 'Đã cộng +5 lượt quay')),
        mkBtn('Cấp VIP 30 ngày', 'outline', () => updateMember({ tier: 'vip', days: 30 }, 'Đã cấp VIP')),
        mkBtn('Cấp VUA 30 ngày', 'gold', () => updateMember({ tier: 'king', days: 30 }, 'Đã cấp VUA')),
        mkBtn('Gỡ VIP/VUA', 'outline', () => updateMember({ tier: 'none' }, 'Đã gỡ danh hiệu')),
        mkBtn(m.banned ? 'Mở khóa' : 'Khóa TK', 'danger', () => updateMember({ banned: !m.banned }, m.banned ? 'Đã mở khóa' : 'Đã khóa tài khoản')),
        mkBtn('Xóa TK', 'danger', () => {
          if (confirm(`Xóa vĩnh viễn tài khoản @${m.username}?`)) updateMember({ deleteMember: true }, 'Đã xóa tài khoản');
        })
      );

      card.appendChild(actions);
      list.appendChild(card);
    }
  }

  function renderCodes() {
    const list = $('codes-list');
    list.textContent = '';
    const codes = overview.promoCodes || [];
    if (!codes.length) { list.innerHTML = '<p class="muted">Chưa có mã code nào.</p>'; return; }
    for (const c of codes) {
      const card = document.createElement('div');
      card.className = 'item-card';
      card.innerHTML = `
        <div class="item-top">
          <div>
            <strong>${c.code}</strong> <span class="pill">+${c.tokens} Token</span>
            <div class="muted">${c.note || ''} · Đã dùng: ${c.usedCount || 0}${c.maxUses > 0 ? '/' + c.maxUses : ' (Vô hạn)'}</div>
          </div>
        </div>
      `;
      const del = document.createElement('button');
      del.type = 'button';
      del.className = 'btn sm danger';
      del.textContent = 'Xóa mã';
      del.addEventListener('click', async () => {
        await api('/api/admin/code/delete', { method: 'POST', body: { code: c.code } });
        toast('Đã xóa mã ' + c.code);
        await loadOverview();
      });
      card.querySelector('.item-top').appendChild(del);
      list.appendChild(card);
    }
  }

  function renderBroadcasts() {
    const list = $('broadcasts-list');
    list.textContent = '';
    const items = overview.broadcasts || [];
    if (!items.length) { list.innerHTML = '<p class="muted">Chưa có thông báo tổng nào.</p>'; return; }
    for (const b of items) {
      const card = document.createElement('div');
      card.className = 'item-card';
      card.innerHTML = `<div class="item-top"><div><strong>${b.title}</strong><div class="muted">${b.text}</div></div></div>`;
      const del = document.createElement('button');
      del.type = 'button';
      del.className = 'btn sm danger';
      del.textContent = 'Xóa';
      del.addEventListener('click', async () => {
        await api('/api/admin/broadcast/delete', { method: 'POST', body: { id: b.id } });
        toast('Đã xóa thông báo');
        await loadOverview();
      });
      card.querySelector('.item-top').appendChild(del);
      list.appendChild(card);
    }
  }

  function renderSocial() {
    const list = $('admin-social-list');
    list.textContent = '';
    const posts = overview.socialPosts || [];
    if (!posts.length) { list.innerHTML = '<p class="muted">Chưa có bài đăng nào trên MXH Rót.</p>'; return; }
    for (const p of posts) {
      const card = document.createElement('div');
      card.className = 'item-card';
      card.innerHTML = `
        <div class="item-top">
          <div>
            <strong>${p.title || p.question}</strong>
            <div class="muted">@${p.authorUsername} (${p.authorTier}) · ♥ ${p.likesCount} · ${(p.comments || []).length} bình luận</div>
          </div>
        </div>
      `;
      const del = document.createElement('button');
      del.type = 'button';
      del.className = 'btn sm danger';
      del.textContent = 'Xóa bài';
      del.addEventListener('click', async () => {
        await api('/api/admin/social/delete', { method: 'POST', body: { postId: p.id } });
        toast('Đã xóa bài đăng');
        await loadOverview();
      });
      card.querySelector('.item-top').appendChild(del);
      list.appendChild(card);
    }
  }

  function renderOrders() {
    const ordersEl = $('orders-list');
    ordersEl.textContent = '';
    for (const o of (overview.orders || [])) {
      const card = document.createElement('div');
      card.className = 'item-card';
      card.innerHTML = `
        <div class="item-top">
          <div>
            <strong>#${o.orderCode}</strong> · ${o.pkgLabel || (o.tokens + ' Token')} · <strong>${new Intl.NumberFormat('vi-VN').format(o.amount)} đ</strong>
            <div class="muted">${o.username ? '@' + o.username : 'Xem nhanh'} · ${new Date(o.createdAt).toLocaleString('vi-VN')} ${o.isDemo ? '(Demo)' : ''}</div>
          </div>
          <span class="pill ${o.credited ? 'paid' : ''}">${o.status}</span>
        </div>
      `;
      ordersEl.appendChild(card);
    }
    const spinsEl = $('spins-list');
    spinsEl.textContent = '';
    for (const sp of (overview.spinLogs || [])) {
      const card = document.createElement('div');
      card.className = 'item-card';
      card.innerHTML = `<div><strong>@${sp.username}</strong> · ${sp.spinMode} ➔ <strong>+${sp.rewardTokens} Token</strong> (Còn ${sp.balanceAfter}) <span class="muted">· ${new Date(sp.at).toLocaleString('vi-VN')}</span></div>`;
      spinsEl.appendChild(card);
    }
  }

  function init() {
    document.querySelectorAll('[data-tab]').forEach(btn => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('[data-tab]').forEach(b => b.classList.toggle('active', b === btn));
        for (const name of ['members', 'codes', 'notify', 'social', 'orders']) {
          $('tab-' + name).hidden = name !== btn.dataset.tab;
        }
      });
    });

    $('admin-login-form')?.addEventListener('submit', async e => {
      e.preventDefault();
      $('admin-login-error').textContent = '';
      try {
        const res = await api('/api/admin/login', { method: 'POST', body: { password: $('admin-password').value } });
        setToken(res.adminToken);
        $('admin-password').value = '';
        await loadOverview();
      } catch (err) {
        $('admin-login-error').textContent = err.message;
      }
    });

    $('admin-logout-btn')?.addEventListener('click', () => {
      setToken('');
      $('app-view').hidden = true;
      $('login-view').hidden = false;
    });
    $('admin-refresh-btn')?.addEventListener('click', loadOverview);
    $('admin-export-btn')?.addEventListener('click', async () => {
      try {
        const res = await api('/api/admin/export-db');
        const blob = new Blob([JSON.stringify(res.db, null, 2)], { type: 'application/json' });
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = 'tavanrot-db-' + new Date().toISOString().slice(0, 10) + '.json';
        a.click();
        URL.revokeObjectURL(a.href);
        toast('Đã tải xuống file backup DB');
      } catch (err) { toast(err.message); }
    });
    $('admin-import-btn')?.addEventListener('click', () => $('admin-import-file')?.click());
    $('admin-import-file')?.addEventListener('change', async e => {
      const file = e.target.files?.[0];
      e.target.value = '';
      if (!file) return;
      try {
        const parsed = JSON.parse(await file.text());
        const res = await api('/api/admin/import-db', { method: 'POST', body: { db: parsed } });
        toast(`Đã đồng bộ DB (${res.memberCount || 0} thành viên, ${res.postCount || 0} bài MXH)`);
        await loadOverview();
      } catch (err) { toast('Lỗi nạp DB: ' + err.message); }
    });
    $('member-search')?.addEventListener('input', renderMembers);

    $('code-create-form')?.addEventListener('submit', async e => {
      e.preventDefault();
      try {
        await api('/api/admin/code/create', {
          method: 'POST',
          body: {
            code: $('code-name').value,
            tokens: Number($('code-tokens').value),
            maxUses: Number($('code-max').value) || 0,
            note: $('code-note').value
          }
        });
        $('code-create-form').reset();
        toast('Đã tạo Giftcode mới');
        await loadOverview();
      } catch (err) { toast(err.message); }
    });

    $('notify-form')?.addEventListener('submit', async e => {
      e.preventDefault();
      try {
        await api('/api/admin/notify', {
          method: 'POST',
          body: { title: $('notify-title').value, username: $('notify-user').value, text: $('notify-text').value }
        });
        $('notify-form').reset();
        toast('Đã gửi thông báo');
        await loadOverview();
      } catch (err) { toast(err.message); }
    });

    if (getToken()) loadOverview();
  }

  document.addEventListener('DOMContentLoaded', init);
})();
