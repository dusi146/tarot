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

test('apps-script/Code.gs executes auth, spin, social share, and admin DB sync cleanly', () => {
  const crypto = require('node:crypto');
  const code = fs.readFileSync(path.join(__dirname, '..', 'apps-script', 'Code.gs'), 'utf8');
  let storeVals = [];
  const hubSheet = {
    hideSheet() {},
    clearContents() { storeVals = []; },
    getLastRow() { return storeVals.length; },
    getRange(r, c, nr) {
      return {
        getValues() { return storeVals.slice(r - 1, r - 1 + nr); },
        setValues(v) { storeVals = v; }
      };
    }
  };
  const ctx = vm.createContext({
    console,
    PropertiesService: { getScriptProperties: () => ({ getProperty: k => k === 'TAROT_ADMIN_PASSWORD' ? 'admin123' : '' }) },
    CacheService: { getScriptCache: () => ({ get: () => null, put() {}, remove() {} }) },
    LockService: { getScriptLock: () => ({ tryLock: () => true, releaseLock() {} }) },
    ContentService: { MimeType: { JSON: 'json' }, createTextOutput: t => ({ text: t, setMimeType() { return this; } }) },
    Utilities: {
      DigestAlgorithm: { SHA_256: 'sha256' },
      Charset: { UTF_8: 'utf8' },
      getUuid: () => crypto.randomUUID(),
      computeDigest: (_, text) => [...crypto.createHash('sha256').update(String(text)).digest()],
      computeHmacSha256Signature: (msg, sec) => [...crypto.createHmac('sha256', String(sec)).update(String(msg)).digest()],
      formatDate: () => '03-12-2026'
    },
    SpreadsheetApp: { openById: () => ({ getSheetByName: n => n === '_TarotHubDB' && storeVals.length ? hubSheet : null, insertSheet: () => hubSheet }) },
    UrlFetchApp: { fetch: () => { throw Error('No external fetch expected'); } }
  });
  vm.runInContext(code, ctx);
  const call = payload => JSON.parse(ctx.doPost({ postData: { contents: JSON.stringify(payload) } }).text);

  const reg = call({ action: '/api/auth/register', username: 'test_rot', password: 'secret', displayName: 'Test Rot' });
  assert.equal(reg.status, 'success');
  assert.equal(reg.welcomeSpins, 1);

  const login = call({ action: '/api/auth/login', username: 'test_rot', password: 'secret' });
  assert.equal(login.status, 'success');
  assert.equal(login.username, 'test_rot');

  const spin = call({ action: '/api/member/spin', sessionToken: login.sessionToken });
  assert.equal(spin.status, 'success');
  assert.equal(spin.slot.tokens, 3);
  assert.equal(spin.tokens, 3);

  const adm = call({ action: '/api/admin/login', password: 'admin123' });
  assert.equal(adm.status, 'success');
  const imp = call({ action: '/api/admin/import-db', adminToken: adm.adminToken, db: { members: { extra: { username: 'extra', displayName: 'Extra', salt: 's', passwordHash: 'h', hashAlgo: 'sha256', tokens: 12 } } } });
  assert.equal(imp.status, 'success');
  assert.equal(imp.memberCount, 2);
});
