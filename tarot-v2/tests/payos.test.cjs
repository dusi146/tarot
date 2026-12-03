const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

test('tarot-payos.js and admin.js parse cleanly with no hardcoded bank accounts or spin percentage leaks', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'js', 'tarot-payos.js'), 'utf8');
  assert.doesNotMatch(src, /0000123456789/);
  assert.doesNotMatch(src, /img\.vietqr\.io/);
  assert.doesNotMatch(src, /DEMO_BANK/);
  new vm.Script(src, { filename: 'tarot-payos.js' });

  const adminJs = fs.readFileSync(path.join(__dirname, '..', 'admin', 'admin.js'), 'utf8');
  new vm.Script(adminJs, { filename: 'admin.js' });

  const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
  assert.doesNotMatch(html, /TỶ LỆ MINH BẠCH/);
  assert.doesNotMatch(html, /60% Huề/);
  assert.match(html, /id="social-modal"/);
  assert.match(html, /id="notif-modal"/);
  assert.match(html, /id="vip-greeting-banner"/);
  assert.match(html, /id="buy-vip-btn"/);
  assert.match(html, /id="buy-king-btn"/);
  assert.match(html, /id="social-new-post-btn"/);
});

test('serve.cjs enforces post-AI billing, VIP/VUA tiers, notifications, social free/edit, and admin routes', () => {
  const serveSrc = fs.readFileSync(path.join(__dirname, '..', 'serve.cjs'), 'utf8');
  assert.match(serveSrc, /vip99:.*amount:\s*99000.*bonusSpins:\s*10/);
  assert.match(serveSrc, /king499:.*amount:\s*499000.*tokens:\s*999.*bonusSpins:\s*50/);
  assert.match(serveSrc, /MIN_TOPUP_VND\s*=\s*2000/);
  assert.match(serveSrc, /weight:\s*500/);
  assert.match(serveSrc, /weight:\s*300/);
  assert.match(serveSrc, /weight:\s*100/);
  for (const route of [
    '/api/member/check-reading', '/api/member/spend',
    '/api/notifications', '/api/notifications/read',
    '/api/social/share', '/api/social/edit',
    '/api/admin/login', '/api/admin/overview', '/api/admin/member/update',
    '/api/admin/code/create', '/api/admin/notify', '/api/admin/social/delete'
  ]) {
    assert.ok(serveSrc.includes(route), 'Missing route: ' + route);
  }
});
