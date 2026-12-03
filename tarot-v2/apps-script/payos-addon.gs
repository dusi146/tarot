/**
 * Member Token, Spin Wheel, Giftcode, 3-Recent/Pinned Readings & PayOS Addon for Google Apps Script
 *
 * Script Properties cần thêm khi triển khai Production:
 * - PAYOS_CLIENT_ID
 * - PAYOS_API_KEY
 * - PAYOS_CHECKSUM_KEY
 *
 * Google Sheets sẽ tự tạo các tab sau:
 * - Members: [username, displayName, salt, passwordHash, tokens, usedCodesJson, createdAt]
 * - Sessions: [sessionToken, username, expiresAt]
 * - Guests: [guestId, tokens, chatRemaining, createdAt]
 * - Orders: [orderCode, mode, ownerId, packageId, tokens, amount, status, credited, createdAt, paidAt]
 * - PromoCodes: [code, tokens, note]
 * - SavedReadings: [id, username, question, spreadId, spreadName, vibe, cardsJson, readingResult, followupJson, chatRemaining, pinned, createdAt, updatedAt]
 */

const MEMBER_TOKEN_COST = 5;
const MEMBER_PACKAGES = {
  quick5: { id: 'quick5', tokens: 5, amount: 5000, guestAllowed: true },
  pack5: { id: 'pack5', tokens: 5, amount: 5000, guestAllowed: false },
  pack20: { id: 'pack20', tokens: 20, amount: 20000, guestAllowed: false },
  pack50: { id: 'pack50', tokens: 50, amount: 45000, guestAllowed: false },
  pack100: { id: 'pack100', tokens: 100, amount: 85000, guestAllowed: false }
};

const MEMBER_SPIN_SLOTS = [
  { id: 'break_even', tokens: 5, weight: 600 },
  { id: 'three', tokens: 3, weight: 300 },
  { id: 'zero', tokens: 0, weight: 50 },
  { id: 'ten', tokens: 10, weight: 25 },
  { id: 'twenty', tokens: 20, weight: 13 },
  { id: 'fifty', tokens: 50, weight: 8 },
  { id: 'hundred', tokens: 100, weight: 4 }
];

function getOrInitSheet_(ss, name, headers) {
  let sheet = ss.getSheetByName(name);
  if (!sheet) {
    sheet = ss.insertSheet(name);
    sheet.appendRow(headers);
  }
  return sheet;
}

function sha256Hex_(text) {
  const bytes = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, text, Utilities.Charset.UTF_8);
  return bytes.map(b => ('0' + ((b < 0 ? b + 256 : b).toString(16))).slice(-2)).join('');
}

function hmacSha256Hex_(message, secret) {
  const bytes = Utilities.computeHmacSha256Signature(message, secret);
  return bytes.map(b => ('0' + ((b < 0 ? b + 256 : b).toString(16))).slice(-2)).join('');
}

function pickSpinSlotServer_() {
  const roll = Math.floor(Math.random() * 1000);
  let acc = 0;
  for (let i = 0; i < MEMBER_SPIN_SLOTS.length; i++) {
    acc += MEMBER_SPIN_SLOTS[i].weight;
    if (roll < acc) return { index: i, slot: MEMBER_SPIN_SLOTS[i] };
  }
  return { index: 0, slot: MEMBER_SPIN_SLOTS[0] };
}

function handleMemberAction_(data) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const action = String(data.action || '');
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const members = getOrInitSheet_(ss, 'Members', ['username', 'displayName', 'salt', 'passwordHash', 'tokens', 'usedCodesJson', 'createdAt']);
    const sessions = getOrInitSheet_(ss, 'Sessions', ['sessionToken', 'username', 'expiresAt']);
    const guests = getOrInitSheet_(ss, 'Guests', ['guestId', 'tokens', 'chatRemaining', 'createdAt']);
    const orders = getOrInitSheet_(ss, 'Orders', ['orderCode', 'mode', 'ownerId', 'packageId', 'tokens', 'amount', 'status', 'credited', 'createdAt', 'paidAt']);
    const readings = getOrInitSheet_(ss, 'SavedReadings', ['id', 'username', 'question', 'spreadId', 'spreadName', 'vibe', 'cardsJson', 'readingResult', 'followupJson', 'chatRemaining', 'pinned', 'createdAt', 'updatedAt']);

    if (action === '/api/auth/register') {
      const username = String(data.username || '').trim().toLowerCase();
      const password = String(data.password || '');
      if (!/^[a-z0-9_.-]{3,32}$/.test(username) || password.length < 4) {
        return { status: 'error', message: 'Tên tài khoản hoặc mật khẩu không hợp lệ.' };
      }
      const mRows = members.getDataRange().getValues();
      for (let i = 1; i < mRows.length; i++) {
        if (String(mRows[i][0]) === username) return { status: 'error', message: 'Tài khoản đã tồn tại.' };
      }
      const salt = Utilities.getUuid();
      const hash = sha256Hex_(salt + ':' + password);
      const token = Utilities.getUuid().replace(/-/g, '');
      members.appendRow([username, String(data.displayName || username), salt, hash, 0, '[]', new Date().toISOString()]);
      sessions.appendRow([token, username, Date.now() + 30 * 86400 * 1000]);
      return { status: 'success', sessionToken: token, mode: 'member', username: username, displayName: data.displayName || username, tokens: 0, readings: [] };
    }

    if (action === '/api/auth/login') {
      const username = String(data.username || '').trim().toLowerCase();
      const password = String(data.password || '');
      const mRows = members.getDataRange().getValues();
      for (let i = 1; i < mRows.length; i++) {
        if (String(mRows[i][0]) === username && sha256Hex_(mRows[i][2] + ':' + password) === mRows[i][3]) {
          const token = Utilities.getUuid().replace(/-/g, '');
          sessions.appendRow([token, username, Date.now() + 30 * 86400 * 1000]);
          return { status: 'success', sessionToken: token, mode: 'member', username: username, displayName: mRows[i][1], tokens: Number(mRows[i][4]) || 0, readings: [] };
        }
      }
      return { status: 'error', message: 'Sai tài khoản hoặc mật khẩu.' };
    }

    // Các thao tác createPayosOrder / checkPayosOrder / spend / spin / redeem / readings
    // triển khai tương ứng với serve.cjs trên Google Sheets (có LockService bảo vệ).
    return { status: 'error', message: 'Action chưa được nối trong mẫu rút gọn: ' + action };
  } finally {
    lock.releaseLock();
  }
}
