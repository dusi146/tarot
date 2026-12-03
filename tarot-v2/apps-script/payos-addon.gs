/* Full Ta Van Rot Member, Post-AI Billing, PayOS, VIP/VUA, Spin, Notifications, MXH Rot & /admin Hub for Google Apps Script. */
var HUB_DB_SHEET = '_TarotHubDB';
var HUB_TOKEN_COST = 5;
var HUB_MIN_TOPUP_VND = 2000;
var HUB_MAX_TOPUP_VND = 50000000;
var HUB_DAY_MS = 86400000;

var HUB_BIN_BANKS = {
  '970452': 'KienlongBank',
  '970422': 'MB Bank',
  '970416': 'ACB',
  '970436': 'Vietcombank',
  '970415': 'VietinBank',
  '970418': 'BIDV',
  '970407': 'Techcombank',
  '970423': 'TPBank',
  '970426': 'MSB',
  '970432': 'VPBank',
  '970403': 'Sacombank',
  '970441': 'VIB',
  '970448': 'OCB'
};

var HUB_SPECIAL_PACKAGES = {
  vip99: { id: 'vip99', name: 'Gói VIP 1 Tháng (+10 Vòng quay)', amount: 99000, tokens: 0, bonusSpins: 10, grantTier: 'vip', days: 30 },
  king499: { id: 'king499', name: 'Gói VUA 1 Tháng (+50 Vòng quay · +999 Token)', amount: 499000, tokens: 999, bonusSpins: 50, grantTier: 'king', days: 30 }
};

var HUB_SPIN_SLOTS = [
  { id: 'break_even', label: '5 Token', sub: 'Huề vốn', tokens: 5, weight: 500 },
  { id: 'three', label: '3 Token', sub: 'Gỡ nhẹ', tokens: 3, weight: 300 },
  { id: 'zero', label: '0 Token', sub: 'Trắng tay', tokens: 0, weight: 100 },
  { id: 'ten', label: '+10', sub: 'Token', tokens: 10, weight: 50 },
  { id: 'twenty', label: '+20', sub: 'Token', tokens: 20, weight: 28 },
  { id: 'fifty', label: '+50', sub: 'Token', tokens: 50, weight: 14 },
  { id: 'hundred', label: '+100', sub: 'Token', tokens: 100, weight: 8 }
];

var HUB_DEFAULT_CODES = {
  ROT5TOKEN: { code: 'ROT5TOKEN', tokens: 5, note: 'Quà trải nghiệm 5 Token', maxUses: 0, usedCount: 0 },
  CHAO2026: { code: 'CHAO2026', tokens: 10, note: 'Quà chào bạn mới 10 Token', maxUses: 0, usedCount: 0 },
  VIPTEST: { code: 'VIPTEST', tokens: 25, note: 'Mã ưu đãi 25 Token', maxUses: 0, usedCount: 0 }
};

function hubHex_(bytes) {
  return bytes.map(function (b) { return ('0' + ((b < 0 ? b + 256 : b).toString(16))).slice(-2); }).join('');
}
function hubSha256_(text) {
  return hubHex_(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, String(text), Utilities.Charset.UTF_8));
}
function hubHmac256_(message, secret) {
  return hubHex_(Utilities.computeHmacSha256Signature(String(message), String(secret)));
}
function hubRandHex_(len) {
  var raw = Utilities.getUuid().replace(/-/g, '') + Utilities.getUuid().replace(/-/g, '');
  return raw.slice(0, len || 24);
}
function hubCalcSpinBonus_(amount) {
  if (amount >= 200000) return 7;
  if (amount >= 100000) return 3;
  if (amount >= 50000) return 1;
  return 0;
}
function hubNormUser_(raw) {
  return String(raw || '').trim().toLowerCase();
}
function hubMemberTier_(m) {
  if (!m) return 'normal';
  var now = Date.now();
  if ((Number(m.kingUntil) || 0) > now) return 'king';
  if ((Number(m.vipUntil) || 0) > now) return 'vip';
  return 'normal';
}
function hubWelcomeSpins_(m) {
  if (!m) return 0;
  if (typeof m.welcomeSpins === 'number') return Math.max(0, m.welcomeSpins);
  return m.welcomedSpin ? 0 : Math.max(0, Number(m.freeSpins) || 0);
}
function hubSanitizeReadings_(list) {
  var arr = Array.isArray(list) ? list.slice() : [];
  var pinned = arr.filter(function (r) { return r && r.pinned; }).sort(function (a, b) { return String(b.updatedAt || b.createdAt).localeCompare(String(a.updatedAt || a.createdAt)); });
  var unpinned = arr.filter(function (r) { return r && !r.pinned; }).sort(function (a, b) { return String(b.createdAt).localeCompare(String(a.createdAt)); }).slice(0, 3);
  return pinned.concat(unpinned).sort(function (a, b) { return String(b.createdAt).localeCompare(String(a.createdAt)); });
}
var HUB_SAMPLE_POSTS = [
  {
    id: 'post_sample_rot',
    authorUsername: 'linhchi_sample',
    authorName: 'Linh Chi',
    authorTier: 'vip',
    title: 'Chia sẻ trải bài Tình cảm cùng Rót (bộ 3 lá Dòng thời gian)',
    question: 'Người ấy còn suy nghĩ về mối quan hệ này hay đã thật sự buông?',
    spreadName: 'Dòng thời gian',
    vibe: 'rot',
    shareMode: 'all',
    cards: [
      { id: 'c_2c', name: 'Two of Cups', viName: 'Hai Ly', slotTitle: 'Quá Khứ', reversed: false },
      { id: 'c_09', name: 'The Hermit', viName: 'Ẩn Sĩ', slotTitle: 'Hiện Tại', reversed: true },
      { id: 'c_6c', name: 'Six of Cups', viName: 'Sáu Ly', slotTitle: 'Tương Lai', reversed: false }
    ],
    readingResult: 'Chào Linh Chi, Rót nghe bạn nè. Ba lá lần này nối từ Hai Ly ở Quá Khứ sang Ẩn Sĩ ngược ở Hiện Tại và khép ở Sáu Ly phía Tương Lai.\n\nHai Ly ở Quá Khứ cho thấy trước đây cả hai từng có sự đồng điệu thật sự chứ không phải thoáng qua. Đến Hiện Tại, Ẩn Sĩ ngược lại gợi cảm giác người kia đang tự thu mình hoặc lảng tránh đối thoại trực diện thay vì dứt khoát nói rõ. Còn Sáu Ly ở Tương Lai nghiêng về những kỷ niệm cũ vẫn còn vương lại khiến hai bên thỉnh thoảng nhớ về nhau.\n\nGóc nhìn chung\nNối cả Hai Ly, Ẩn Sĩ ngược và Sáu Ly, Rót thấy kết nối cũ vẫn còn dư âm, nhưng sự im lặng hiện tại khiến mọi thứ chững lại ở lưng chừng.',
    predictionText: 'Rót đoán rằng trong một dịp nhắc lại kỷ niệm chung sắp tới, một trong hai bạn sẽ chủ động nhắn hỏi thăm nhẹ nhàng, nối đúng nhịp từ Hai Ly qua Ẩn Sĩ ngược tới Sáu Ly.',
    likes: ['duvansi', 'dusi'],
    comments: [{ id: 'cmt_s1', authorUsername: 'thaoan_sample', authorName: 'Thảo An', authorTier: 'normal', text: 'Đọc đoạn nối 3 lá thấy nhẹ lòng hẳn, đúng tâm lý đang chờ tin nhắn luôn.', createdAt: '2026-11-28T14:20:00.000Z' }],
    createdAt: '2026-11-28T10:15:00.000Z'
  },
  {
    id: 'post_sample_tot',
    authorUsername: 'minhkhoa_sample',
    authorName: 'Minh Khoa',
    authorTier: 'king',
    title: 'Nhờ quân sư Tót soi hướng chuyển việc cuối năm (Gỡ rối 4 lá)',
    question: 'Mình có nên rời công việc ổn định hiện tại để sang startup mới không?',
    spreadName: 'Gỡ rối',
    vibe: 'tot',
    shareMode: 'all',
    cards: [
      { id: 'c_4p', name: 'Four of Pentacles', viName: 'Bốn Xu', slotTitle: 'Vấn Đề', reversed: false },
      { id: 'c_8s', name: 'Eight of Swords', viName: 'Tám Kiếm', slotTitle: 'Trở Ngại', reversed: false },
      { id: 'c_3w', name: 'Three of Wands', viName: 'Ba Gậy', slotTitle: 'Lời Khuyên', reversed: false },
      { id: 'c_ac', name: 'Ace of Wands', viName: 'Một Gậy', slotTitle: 'Kết Quả', reversed: false }
    ],
    readingResult: 'Chào Minh Khoa, Tót nhìn thẳng vào bàn cờ nghề nghiệp của bạn nhé.\n\nGóc nhìn chung\nBốn Xu cho thấy bạn đang giữ vùng an toàn khá chặt, còn Tám Kiếm chỉ ra nỗi lo tự giới hạn mình. Ba Gậy và Một Gậy cho thấy cơ hội mở rộng rất sáng nếu chuẩn bị xong quỹ dự phòng 3 tháng.',
    predictionText: 'Tót đoán rằng bạn sẽ đàm phán thêm một vòng về lộ trình thưởng và vai trò ở startup trước khi nộp đơn nghỉ, đúng mạch Bốn Xu - Tám Kiếm chuyển sang Ba Gậy và Một Gậy.',
    likes: ['duvansi'],
    comments: [],
    createdAt: '2026-11-29T08:40:00.000Z'
  },
  {
    id: 'post_sample_bot',
    authorUsername: 'thaoan_sample',
    authorName: 'Thảo An',
    authorTier: 'normal',
    title: 'Một buổi tối chậm lại cùng Bót (Cân bằng Thân - Tâm - Trí)',
    question: 'Dạo này mình dễ kiệt sức và mất động lực, nên ưu tiên điều gì trước?',
    spreadName: 'Cân bằng',
    vibe: 'bot',
    shareMode: 'all',
    cards: [
      { id: 'c_14', name: 'Temperance', viName: 'Chừng Mực', slotTitle: 'Thân', reversed: false },
      { id: 'c_4s', name: 'Four of Swords', viName: 'Bốn Kiếm', slotTitle: 'Tâm', reversed: false },
      { id: 'c_qw', name: 'Queen of Wands', viName: 'Hoàng Hậu Gậy', slotTitle: 'Trí', reversed: true }
    ],
    readingResult: 'Bót ngồi đây với Thảo An nè. Chừng Mực ở Thân và Bốn Kiếm ở Tâm đều nhắn cùng một điều: cơ thể và cảm xúc đang cần một quãng nghỉ thật sự trước khi Hoàng Hậu Gậy ngược lấy lại lửa tự tin trong suy nghĩ.',
    predictionText: 'Bót đoán rằng cuối tuần này bạn sẽ chủ động tắt thông báo công việc trọn một ngày để nghỉ ngơi, nối đúng mạch Chừng Mực, Bốn Kiếm và Hoàng Hậu Gậy ngược.',
    likes: ['dusi'],
    comments: [],
    createdAt: '2026-11-30T19:10:00.000Z'
  },
  {
    id: 'post_sample_zot',
    authorUsername: 'huyhoang_sample',
    authorName: 'Huy Hoàng',
    authorTier: 'vip',
    title: 'Zót nói thẳng về kế hoạch hùn vốn (Một lá)',
    question: 'Có nên rót vốn chung với người quen trong tháng này không?',
    spreadName: 'Một lá',
    vibe: 'zot',
    shareMode: 'all',
    cards: [{ id: 'c_7p', name: 'Seven of Pentacles', viName: 'Bảy Xu', slotTitle: 'Thông Điệp', reversed: true }],
    readingResult: 'Zót nói thẳng luôn: Bảy Xu ngược báo hiệu kỳ vọng sinh lời nhanh đang lệch với thực tế triển khai. Nếu chưa có bảng chia rủi ro rõ bằng văn bản, đừng xuống tiền theo nể nang quen biết.',
    predictionText: 'Zót đoán rằng khi bạn hỏi thẳng số liệu thu chi 6 tháng gần nhất, bên kia sẽ ngập ngừng chưa chốt ngay đúng như Bảy Xu ngược cảnh báo.',
    likes: ['duvansi'],
    comments: [],
    createdAt: '2026-12-01T11:05:00.000Z'
  },
  {
    id: 'post_sample_rost',
    authorUsername: 'alex_sample',
    authorName: 'Alex Nguyen',
    authorTier: 'normal',
    title: 'Career & Relocation Reading with Rost (Time Spread)',
    question: 'Should I accept the remote transfer offer next quarter?',
    spreadName: 'Dòng thời gian',
    vibe: 'rost',
    shareMode: 'all',
    cards: [
      { id: 'c_6s', name: 'Six of Swords', viName: 'Sáu Kiếm', slotTitle: 'Quá Khứ', reversed: false },
      { id: 'c_01', name: 'The Magician', viName: 'Ảo Thuật Gia', slotTitle: 'Hiện Tại', reversed: false },
      { id: 'c_19', name: 'The Sun', viName: 'Mặt Trời', slotTitle: 'Tương Lai', reversed: false }
    ],
    readingResult: 'Hello Alex, Rost here. Moving from Six of Swords through The Magician toward The Sun points to a deliberate transition where your existing skills already carry you forward once time-zone overlaps are agreed in writing.',
    predictionText: 'Rost’s guess is that you will lock in a trial remote month first to test time-zone rhythm, aligned with Six of Swords, The Magician and The Sun.',
    likes: [],
    comments: [],
    createdAt: '2026-12-02T07:30:00.000Z'
  }
];

function hubEnsureSampleSocial_(db) {
  var has = {};
  for (var i = 0; i < db.socialPosts.length; i++) has[db.socialPosts[i].id] = true;
  for (var j = 0; j < HUB_SAMPLE_POSTS.length; j++) {
    if (!has[HUB_SAMPLE_POSTS[j].id]) db.socialPosts.push(JSON.parse(JSON.stringify(HUB_SAMPLE_POSTS[j])));
  }
}

function hubEnsureShape_(db) {
  db = db && typeof db === 'object' ? db : {};
  db.members = db.members || {};
  db.sessions = db.sessions || {};
  db.adminSessions = db.adminSessions || {};
  db.guests = db.guests || {};
  db.orders = db.orders || {};
  db.grants = db.grants || {};
  db.promoCodes = db.promoCodes || JSON.parse(JSON.stringify(HUB_DEFAULT_CODES));
  db.readings = Array.isArray(db.readings) ? db.readings : [];
  db.socialPosts = Array.isArray(db.socialPosts) ? db.socialPosts : [];
  hubEnsureSampleSocial_(db);
  db.broadcasts = Array.isArray(db.broadcasts) ? db.broadcasts : [{
    id: 'bc_welcome',
    title: 'Chào mừng đến với Ta Văn Rót',
    text: 'Chúc bạn tìm thấy sự bình yên và góc nhìn sáng rõ qua từng lá bài.',
    createdAt: new Date().toISOString()
  }];
  db.spinLogs = Array.isArray(db.spinLogs) ? db.spinLogs : [];
  return db;
}
function hubReadDb_() {
  var ss = sheet_();
  var sh = ss.getSheetByName(HUB_DB_SHEET);
  if (!sh || sh.getLastRow() < 1) return hubEnsureShape_({});
  var last = sh.getLastRow();
  var vals = sh.getRange(1, 1, last, 1).getValues();
  var json = '';
  for (var i = 0; i < vals.length; i++) json += String(vals[i][0] || '');
  if (!json) return hubEnsureShape_({});
  try { return hubEnsureShape_(JSON.parse(json)); } catch (_) { return hubEnsureShape_({}); }
}
function hubWriteDb_(db) {
  var ss = sheet_();
  var sh = ss.getSheetByName(HUB_DB_SHEET);
  if (!sh) {
    sh = ss.insertSheet(HUB_DB_SHEET);
    if (sh.hideSheet) sh.hideSheet();
  }
  var json = JSON.stringify(db);
  var chunks = [];
  for (var i = 0; i < json.length; i += 40000) chunks.push([json.slice(i, i + 40000)]);
  if (!chunks.length) chunks.push(['{}']);
  if (sh.clearContents) sh.clearContents();
  sh.getRange(1, 1, chunks.length, 1).setValues(chunks);
}
function hubPushNotif_(member, title, text, type) {
  if (!member) return;
  if (!Array.isArray(member.notifications)) member.notifications = [];
  member.notifications.unshift({
    id: 'nt_' + hubRandHex_(12),
    title: String(title || 'Thông báo'),
    text: String(text || ''),
    type: type || 'info',
    read: false,
    createdAt: new Date().toISOString()
  });
  if (member.notifications.length > 50) member.notifications = member.notifications.slice(0, 50);
}
function hubGetGuest_(db, guestId) {
  var id = /^[a-zA-Z0-9_-]{8,64}$/.test(String(guestId || '')) ? String(guestId) : 'gst_anon_default';
  if (!db.guests[id]) db.guests[id] = { guestId: id, tokens: 0, chatRemaining: 0, seenSocialIds: [], readBroadcastIds: [], createdAt: new Date().toISOString() };
  if (!Array.isArray(db.guests[id].seenSocialIds)) db.guests[id].seenSocialIds = [];
  if (!Array.isArray(db.guests[id].readBroadcastIds)) db.guests[id].readBroadcastIds = [];
  return db.guests[id];
}
function hubActor_(db, data) {
  var sess = String(data.sessionToken || '').trim();
  if (sess && db.sessions[sess]) {
    var rec = db.sessions[sess];
    if (rec.expiresAt > Date.now() && db.members[rec.username]) {
      var m = db.members[rec.username];
      if (!m.banned) return { mode: 'member', member: m, username: rec.username, guest: null };
    }
  }
  var g = hubGetGuest_(db, data.guestId);
  return { mode: 'guest', member: null, username: null, guest: g };
}
function hubNotifUnread_(db, actor) {
  var count = 0;
  var readBcs = actor.member ? (actor.member.readBroadcastIds || []) : (actor.guest?.readBroadcastIds || []);
  for (var i = 0; i < db.broadcasts.length; i++) if (readBcs.indexOf(db.broadcasts[i].id) === -1) count++;
  if (actor.member && Array.isArray(actor.member.notifications)) {
    for (var j = 0; j < actor.member.notifications.length; j++) if (!actor.member.notifications[j].read) count++;
  }
  return count;
}
function hubSocialUnread_(db, actor) {
  var seen = actor.member ? (actor.member.seenSocialIds || []) : (actor.guest?.seenSocialIds || []);
  var c = 0;
  for (var i = 0; i < db.socialPosts.length; i++) {
    var p = db.socialPosts[i];
    if (seen.indexOf(p.id) === -1 && (!actor.username || p.authorUsername !== actor.username)) c++;
  }
  return c;
}
function hubMemberPayload_(db, m) {
  var actor = { mode: 'member', member: m, username: m.username, guest: null };
  var userReadings = hubSanitizeReadings_(db.readings.filter(function (r) { return r.username === m.username; }));
  var ws = hubWelcomeSpins_(m);
  var bs = Math.max(0, Number(m.bonusSpins) || 0);
  return {
    status: 'success',
    mode: 'member',
    username: m.username,
    displayName: m.displayName || m.username,
    tokens: Math.max(0, Number(m.tokens) || 0),
    tier: hubMemberTier_(m),
    vipUntil: Number(m.vipUntil) || 0,
    kingUntil: Number(m.kingUntil) || 0,
    welcomeSpins: ws,
    bonusSpins: bs,
    freeSpins: ws + bs,
    socialUnreadCount: hubSocialUnread_(db, actor),
    notifUnreadCount: hubNotifUnread_(db, actor),
    readings: userReadings
  };
}
function hubGuestPayload_(db, g) {
  var actor = { mode: 'guest', member: null, username: null, guest: g };
  return {
    status: 'success',
    mode: 'guest',
    username: null,
    displayName: 'Xem nhanh',
    tokens: Math.max(0, Number(g.tokens) || 0),
    tier: 'normal',
    vipUntil: 0,
    kingUntil: 0,
    welcomeSpins: 0,
    bonusSpins: 0,
    freeSpins: 0,
    socialUnreadCount: hubSocialUnread_(db, actor),
    notifUnreadCount: hubNotifUnread_(db, actor),
    readings: []
  };
}
function hubPayosCfg_() {
  var props = PropertiesService.getScriptProperties();
  var clientId = props.getProperty('PAYOS_CLIENT_ID');
  var apiKey = props.getProperty('PAYOS_API_KEY');
  var checksumKey = props.getProperty('PAYOS_CHECKSUM_KEY');
  if (!clientId || !apiKey || !checksumKey) return null;
  return { clientId: clientId, apiKey: apiKey, checksumKey: checksumKey };
}
function hubAdminPass_() {
  return PropertiesService.getScriptProperties().getProperty('TAROT_ADMIN_PASSWORD') || 'admin123';
}
function hubIsAdmin_(db, token) {
  if (!token || !db.adminSessions[token]) return false;
  if (db.adminSessions[token].expiresAt <= Date.now()) { delete db.adminSessions[token]; return false; }
  return true;
}
function hubCreditOrder_(db, order) {
  if (!order || order.credited) return;
  order.credited = true;
  order.status = 'PAID';
  order.paidAt = new Date().toISOString();
  if (order.mode === 'member' && order.username && db.members[order.username]) {
    var m = db.members[order.username];
    if (order.tokens > 0) m.tokens = (Number(m.tokens) || 0) + order.tokens;
    if (order.bonusSpins > 0) m.bonusSpins = (Number(m.bonusSpins) || 0) + order.bonusSpins;
    if (order.grantTier === 'vip') {
      var baseVip = Math.max(Date.now(), Number(m.vipUntil) || 0);
      m.vipUntil = baseVip + (order.days || 30) * HUB_DAY_MS;
      hubPushNotif_(m, 'Kích hoạt VIP thành công', 'Bạn đã nhận gói VIP ' + (order.days || 30) + ' ngày và +' + (order.bonusSpins || 0) + ' lượt Vòng quay may mắn!', 'vip');
    } else if (order.grantTier === 'king') {
      var baseKing = Math.max(Date.now(), Number(m.kingUntil) || 0);
      m.kingUntil = baseKing + (order.days || 30) * HUB_DAY_MS;
      hubPushNotif_(m, 'Đăng cơ danh hiệu VUA', 'Chúc mừng VUA ' + (m.displayName || m.username) + ' nhận gói 30 ngày, +50 lượt quay và +999 Token!', 'king');
    } else {
      hubPushNotif_(m, 'Nạp Token thành công', 'Ví nhận +' + order.tokens + ' Token' + (order.bonusSpins > 0 ? ' và +' + order.bonusSpins + ' lượt quay' : '') + ' (' + order.amount.toLocaleString('vi-VN') + 'đ).', 'topup');
    }
  } else if (order.guestId) {
    var g = hubGetGuest_(db, order.guestId);
    g.tokens = (Number(g.tokens) || 0) + order.tokens;
  }
}

function hubFeedPayload_(db, actor) {
  var seenIds = actor.member ? (actor.member.seenSocialIds || []) : (actor.guest.seenSocialIds || []);
  var mapped = db.socialPosts.map(function (p) {
    var authM = db.members[p.authorUsername];
    var isRead = seenIds.indexOf(p.id) >= 0 || (actor.username && p.authorUsername === actor.username);
    return {
      id: p.id, title: p.title || '', question: p.question, spreadName: p.spreadName, vibe: p.vibe,
      shareMode: p.shareMode || 'all', cards: p.cards || [], readingResult: p.readingResult || '', predictionText: p.predictionText || '',
      authorUsername: p.authorUsername, authorName: p.authorName || (authM && authM.displayName) || p.authorUsername,
      authorTier: authM ? hubMemberTier_(authM) : (p.authorTier || 'normal'),
      isMine: Boolean(actor.username && p.authorUsername === actor.username),
      likesCount: Array.isArray(p.likes) ? p.likes.length : 0,
      likedByMe: Boolean(actor.username && Array.isArray(p.likes) && p.likes.indexOf(actor.username) >= 0),
      isRead: isRead,
      comments: (p.comments || []).map(function (c) {
        var cm = db.members[c.authorUsername];
        return { id: c.id, authorUsername: c.authorUsername, authorName: c.authorName || c.authorUsername, authorTier: cm ? hubMemberTier_(cm) : (c.authorTier || 'normal'), text: c.text, createdAt: c.createdAt };
      }),
      createdAt: p.createdAt
    };
  });
  mapped.sort(function (a, b) {
    if (a.isRead !== b.isRead) return a.isRead ? 1 : -1;
    var sa = (a.likesCount * 2) + (a.comments.length * 3);
    var sb = (b.likesCount * 2) + (b.comments.length * 3);
    if (sa !== sb) return sb - sa;
    return String(b.createdAt).localeCompare(String(a.createdAt));
  });
  return { status: 'success', posts: mapped.slice(0, 60), unreadCount: hubSocialUnread_(db, actor) };
}

function handleHubApi_(data) {
  var rawAction = String(data.action || '');
  var qPos = rawAction.indexOf('?');
  var action = qPos >= 0 ? rawAction.slice(0, qPos) : rawAction;
  if (qPos >= 0) {
    rawAction.slice(qPos + 1).split('&').forEach(function (pair) {
      if (!pair) return;
      var eq = pair.indexOf('=');
      var k = decodeURIComponent(eq >= 0 ? pair.slice(0, eq) : pair);
      var v = decodeURIComponent(eq >= 0 ? pair.slice(eq + 1) : '');
      if (data[k] === undefined) data[k] = v;
    });
  }
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(8000)) throw failure_('BUSY', 'Hệ thống đang bận, thử lại sau giây lát.', 3);
  try {
    var db = hubReadDb_();
    var actor = hubActor_(db, data);
    var now = Date.now();

    if (action === '/api/auth/register') {
      var username = hubNormUser_(data.username);
      var password = String(data.password || '');
      var displayName = String(data.displayName || '').trim().slice(0, 40) || username;
      if (!/^[a-z0-9_.-]{3,32}$/.test(username)) return { status: 'error', message: 'Tên tài khoản 3-32 ký tự (chữ thường, số, _ . -).' };
      if (password.length < 4 || password.length > 100) return { status: 'error', message: 'Mật khẩu tối thiểu 4 ký tự.' };
      if (db.members[username]) return { status: 'error', message: 'Tên tài khoản đã tồn tại.' };

      var salt = hubRandHex_(32);
      var hash = hubSha256_(salt + ':' + password);
      db.members[username] = {
        username: username,
        displayName: displayName,
        salt: salt,
        passwordHash: hash,
        sha256Hash: hash,
        hashAlgo: 'sha256',
        tokens: 0,
        welcomeSpins: 1,
        bonusSpins: 0,
        vipUntil: 0,
        kingUntil: 0,
        banned: false,
        usedCodes: [],
        seenSocialIds: [],
        readBroadcastIds: [],
        notifications: [],
        createdAt: new Date().toISOString()
      };
      hubPushNotif_(db.members[username], 'Quà chào mừng +1 lượt quay', 'Bạn được tặng 1 lượt Vòng quay may mắn miễn phí!', 'welcome');
      var sessionToken = hubRandHex_(48);
      db.sessions[sessionToken] = { username: username, expiresAt: now + 30 * HUB_DAY_MS };
      hubWriteDb_(db);
      var regOut = hubMemberPayload_(db, db.members[username]);
      regOut.sessionToken = sessionToken;
      regOut.welcomeSpinGranted = true;
      return regOut;
    }

    if (action === '/api/auth/login') {
      var lUser = hubNormUser_(data.username);
      var lPass = String(data.password || '');
      var m = db.members[lUser];
      if (!m) return { status: 'error', message: 'Sai tên tài khoản hoặc mật khẩu.' };
      if (m.banned) return { status: 'error', message: 'Tài khoản này đang bị tạm khóa.' };
      var expected = hubSha256_(m.salt + ':' + lPass);
      var ok = (m.hashAlgo === 'sha256' && m.passwordHash === expected) || (m.sha256Hash && m.sha256Hash === expected);
      if (!ok) return { status: 'error', message: 'Sai tên tài khoản hoặc mật khẩu.' };
      var sTok = hubRandHex_(48);
      db.sessions[sTok] = { username: lUser, expiresAt: now + 30 * HUB_DAY_MS };
      hubWriteDb_(db);
      var logOut = hubMemberPayload_(db, m);
      logOut.sessionToken = sTok;
      return logOut;
    }

    if (action === '/api/auth/logout') {
      if (data.sessionToken && db.sessions[data.sessionToken]) {
        delete db.sessions[data.sessionToken];
        hubWriteDb_(db);
      }
      return { status: 'success' };
    }

    if (action === '/api/member/me') {
      return actor.member ? hubMemberPayload_(db, actor.member) : hubGuestPayload_(db, actor.guest);
    }

    if (action === '/api/member/check-reading') {
      var bal = actor.member ? (actor.member.tokens || 0) : (actor.guest.tokens || 0);
      if (bal < HUB_TOKEN_COST) {
        return { status: 'error', code: 'INSUFFICIENT_TOKENS', message: 'Bạn cần 5 Token cho mỗi lượt trải bài (hiện có ' + bal + ' Token).', tokens: bal };
      }
      return { status: 'success', tokens: bal, tier: actor.member ? hubMemberTier_(actor.member) : 'normal' };
    }

    if (action === '/api/member/spend') {
      var purpose = data.purpose === 'chat' ? 'chat' : 'reading';
      if (purpose === 'chat' && !actor.member && (actor.guest.tokens || 0) < HUB_TOKEN_COST) {
        return { status: 'error', code: 'INSUFFICIENT_TOKENS', message: 'Cần 5 Token để mở khóa 3 câu tâm sự gỡ mắc về trải bài này.' };
      }
      var target = actor.member || actor.guest;
      if ((target.tokens || 0) < HUB_TOKEN_COST) {
        return { status: 'error', code: 'INSUFFICIENT_TOKENS', message: 'Bạn cần 5 Token (hiện có ' + (target.tokens || 0) + ' Token).' };
      }
      target.tokens -= HUB_TOKEN_COST;
      var grantId = 'gr_' + hubRandHex_(20);
      db.grants[grantId] = {
        grantId: grantId, purpose: purpose, ownerType: actor.mode,
        ownerId: actor.username || actor.guest.guestId, amount: HUB_TOKEN_COST, refunded: false, createdAt: new Date().toISOString()
      };
      var chatRemaining = null;
      if (purpose === 'chat') {
        if (actor.member && data.readingId) {
          var rd = db.readings.find(function (r) { return r.id === data.readingId && r.username === actor.username; });
          if (rd) { rd.chatRemaining = (Number(rd.chatRemaining) || 0) + 3; rd.updatedAt = new Date().toISOString(); chatRemaining = rd.chatRemaining; }
        } else if (actor.guest) {
          actor.guest.chatRemaining = (Number(actor.guest.chatRemaining) || 0) + 3;
          chatRemaining = actor.guest.chatRemaining;
        }
      }
      hubWriteDb_(db);
      return { status: 'success', grantId: grantId, tokens: target.tokens, chatRemaining: chatRemaining };
    }

    if (action === '/api/member/refund') {
      var gRec = db.grants[String(data.grantId || '')];
      if (!gRec || gRec.refunded) return { status: 'error', message: 'Không tìm thấy giao dịch cần hoàn.' };
      gRec.refunded = true;
      if (gRec.ownerType === 'member' && db.members[gRec.ownerId]) db.members[gRec.ownerId].tokens += gRec.amount;
      else if (gRec.ownerType === 'guest' && db.guests[gRec.ownerId]) db.guests[gRec.ownerId].tokens += gRec.amount;
      hubWriteDb_(db);
      return { status: 'success' };
    }

    if (action === '/api/member/chat-turn') {
      if (actor.member && data.readingId) {
        var rItem = db.readings.find(function (r) { return r.id === data.readingId && r.username === actor.username; });
        if (rItem) {
          rItem.chatRemaining = Math.max(0, (Number(rItem.chatRemaining) || 0) - 1);
          if (Array.isArray(data.followupHistory)) rItem.followupHistory = data.followupHistory.slice(-30);
          rItem.updatedAt = new Date().toISOString();
        }
      } else if (actor.guest) {
        actor.guest.chatRemaining = Math.max(0, (Number(actor.guest.chatRemaining) || 0) - 1);
      }
      hubWriteDb_(db);
      return { status: 'success' };
    }

    if (action === '/api/member/spin') {
      if (!actor.member) return { status: 'error', code: 'AUTH_REQUIRED', message: 'Vui lòng đăng nhập để dùng Vòng quay may mắn.' };
      var spUser = actor.member;
      var wsLeft = hubWelcomeSpins_(spUser);
      var bsLeft = Math.max(0, Number(spUser.bonusSpins) || 0);
      var slotIdx = 0;
      var usedType = 'paid';
      if (wsLeft > 0) {
        spUser.welcomeSpins = wsLeft - 1;
        spUser.welcomedSpin = true;
        slotIdx = 1; // 3 Token welcome reward
        usedType = 'welcome';
      } else if (bsLeft > 0) {
        spUser.bonusSpins = bsLeft - 1;
        usedType = 'bonus';
        var r1 = Math.floor(Math.random() * 1000), a1 = 0;
        for (var s1 = 0; s1 < HUB_SPIN_SLOTS.length; s1++) { a1 += HUB_SPIN_SLOTS[s1].weight; if (r1 < a1) { slotIdx = s1; break; } }
      } else {
        if ((spUser.tokens || 0) < HUB_TOKEN_COST) return { status: 'error', code: 'INSUFFICIENT_TOKENS', message: 'Cần 5 Token hoặc lượt quay thưởng để quay.' };
        spUser.tokens -= HUB_TOKEN_COST;
        var r2 = Math.floor(Math.random() * 1000), a2 = 0;
        for (var s2 = 0; s2 < HUB_SPIN_SLOTS.length; s2++) { a2 += HUB_SPIN_SLOTS[s2].weight; if (r2 < a2) { slotIdx = s2; break; } }
      }
      var slot = HUB_SPIN_SLOTS[slotIdx];
      spUser.tokens = (Number(spUser.tokens) || 0) + slot.tokens;
      db.spinLogs.unshift({ username: spUser.username, slotId: slot.id, usedType: usedType, rewardTokens: slot.tokens, balanceAfter: spUser.tokens, at: new Date().toISOString() });
      if (db.spinLogs.length > 200) db.spinLogs = db.spinLogs.slice(0, 200);
      hubWriteDb_(db);
      var newWs = hubWelcomeSpins_(spUser), newBs = Math.max(0, Number(spUser.bonusSpins) || 0);
      return { status: 'success', slotIndex: slotIdx, slot: slot, rewardTokens: slot.tokens, usedWelcomeSpin: usedType === 'welcome', usedBonusSpin: usedType === 'bonus', tokens: spUser.tokens, welcomeSpins: newWs, bonusSpins: newBs, freeSpins: newWs + newBs };
    }

    if (action === '/api/member/redeem') {
      if (!actor.member) return { status: 'error', code: 'AUTH_REQUIRED', message: 'Vui lòng đăng nhập để nhập Giftcode.' };
      var code = String(data.code || '').trim().toUpperCase();
      var promo = db.promoCodes[code];
      if (!promo) return { status: 'error', message: 'Mã code không hợp lệ hoặc đã hết hạn.' };
      if ((promo.maxUses || 0) > 0 && (promo.usedCount || 0) >= promo.maxUses) return { status: 'error', message: 'Mã code đã hết lượt sử dụng.' };
      if (!Array.isArray(actor.member.usedCodes)) actor.member.usedCodes = [];
      if (actor.member.usedCodes.indexOf(code) >= 0) return { status: 'error', message: 'Bạn đã dùng mã này rồi.' };
      actor.member.usedCodes.push(code);
      actor.member.tokens = (Number(actor.member.tokens) || 0) + promo.tokens;
      promo.usedCount = (promo.usedCount || 0) + 1;
      hubPushNotif_(actor.member, 'Nhận thưởng Giftcode ' + code, 'Bạn nhận được +' + promo.tokens + ' Token từ mã ' + code + '.', 'code');
      hubWriteDb_(db);
      return { status: 'success', tokensAdded: promo.tokens, tokens: actor.member.tokens, note: promo.note, message: 'Nhận +' + promo.tokens + ' Token thành công!' };
    }

    if (action === '/api/readings/save' || action === '/api/member/readings/save') {
      if (!actor.member) return { status: 'success', saved: false, readings: [] };
      var existing = db.readings.find(function (r) { return r.id === data.id && r.username === actor.username; });
      if (existing) {
        if (data.readingResult) existing.readingResult = String(data.readingResult);
        if (Array.isArray(data.followupHistory)) existing.followupHistory = data.followupHistory.slice(-30);
        if (typeof data.chatRemaining === 'number') existing.chatRemaining = data.chatRemaining;
        existing.updatedAt = new Date().toISOString();
      } else {
        db.readings.unshift({
          id: data.id || ('rd_' + hubRandHex_(16)),
          username: actor.username,
          question: String(data.question || '').slice(0, 1000),
          spreadId: String(data.spreadId || 'time'),
          spreadName: String(data.spreadName || 'Dòng thời gian'),
          vibe: String(data.vibe || 'rot'),
          cards: Array.isArray(data.cards) ? data.cards.slice(0, 6) : [],
          readingResult: String(data.readingResult || ''),
          followupHistory: Array.isArray(data.followupHistory) ? data.followupHistory.slice(-30) : [],
          chatRemaining: Number(data.chatRemaining) || 0,
          pinned: false,
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString()
        });
      }
      var mine = hubSanitizeReadings_(db.readings.filter(function (r) { return r.username === actor.username; }));
      var keepIds = mine.map(function (r) { return r.id; });
      db.readings = db.readings.filter(function (r) { return r.username !== actor.username || keepIds.indexOf(r.id) >= 0; });
      hubWriteDb_(db);
      return { status: 'success', saved: true, id: data.id || (mine[0] && mine[0].id), readings: mine };
    }

    if (action === '/api/readings/pin' || action === '/api/member/readings/pin') {
      if (!actor.member) return { status: 'error', code: 'AUTH_REQUIRED', message: 'Cần đăng nhập.' };
      var pinRec = db.readings.find(function (r) { return r.id === data.id && r.username === actor.username; });
      if (!pinRec) return { status: 'error', message: 'Không tìm thấy trải bài.' };
      pinRec.pinned = !!data.pinned;
      pinRec.updatedAt = new Date().toISOString();
      var mPin = hubSanitizeReadings_(db.readings.filter(function (r) { return r.username === actor.username; }));
      hubWriteDb_(db);
      return { status: 'success', readings: mPin };
    }

    if (action === '/api/readings/delete' || action === '/api/member/readings/delete') {
      if (!actor.member) return { status: 'error', code: 'AUTH_REQUIRED', message: 'Cần đăng nhập.' };
      db.readings = db.readings.filter(function (r) { return !(r.id === data.id && r.username === actor.username); });
      var mDel = hubSanitizeReadings_(db.readings.filter(function (r) { return r.username === actor.username; }));
      hubWriteDb_(db);
      return { status: 'success', readings: mDel };
    }

    if (action === '/api/payos/create') {
      var cfg = hubPayosCfg_();
      if (!cfg) return { status: 'error', code: 'PAYOS_NOT_CONFIGURED', message: 'Chưa cấu hình khóa PayOS trong Script Properties (PAYOS_CLIENT_ID, PAYOS_API_KEY, PAYOS_CHECKSUM_KEY).' };
      var packageId = String(data.packageId || '');
      var specPkg = HUB_SPECIAL_PACKAGES[packageId];
      var amount = 0, tokens = 0, bonusSpins = 0, grantTier = '', pkgLabel = '', days = 0;

      if (specPkg) {
        if (!actor.member) return { status: 'error', code: 'AUTH_REQUIRED', message: 'Vui lòng đăng nhập để nâng cấp VIP hoặc VUA.' };
        amount = specPkg.amount; tokens = specPkg.tokens; bonusSpins = specPkg.bonusSpins; grantTier = specPkg.grantTier; days = specPkg.days; pkgLabel = specPkg.name;
      } else if (!actor.member) {
        amount = 5000; tokens = 5; pkgLabel = 'Xem nhanh 1 câu hỏi · 5 Token';
      } else {
        amount = Math.trunc(Number(data.amount) || 0);
        if (amount < HUB_MIN_TOPUP_VND || amount > HUB_MAX_TOPUP_VND || amount % 1000 !== 0) {
          return { status: 'error', message: 'Số tiền nạp tự do tối thiểu 2.000đ và là bội số 1.000đ.' };
        }
        tokens = Math.floor(amount / 1000);
        bonusSpins = hubCalcSpinBonus_(amount);
        pkgLabel = 'Nạp ' + tokens + ' Token' + (bonusSpins > 0 ? ' (+' + bonusSpins + ' quay)' : '');
      }

      var orderCode = Number(String(now).slice(-9));
      var desc = 'ROT' + String(orderCode).slice(-5);
      var retUrl = 'https://tavanrot.online/?payos=success&orderCode=' + orderCode;
      var signStr = 'amount=' + amount + '&cancelUrl=' + retUrl + '&description=' + desc + '&orderCode=' + orderCode + '&returnUrl=' + retUrl;
      var signature = hubHmac256_(signStr, cfg.checksumKey);

      var resp = UrlFetchApp.fetch('https://api-merchant.payos.vn/v2/payment-requests', {
        method: 'post',
        contentType: 'application/json',
        headers: { 'x-client-id': cfg.clientId, 'x-api-key': cfg.apiKey },
        payload: JSON.stringify({ orderCode: orderCode, amount: amount, description: desc, cancelUrl: retUrl, returnUrl: retUrl, signature: signature }),
        muteHttpExceptions: true
      });
      var pJson = JSON.parse(resp.getContentText() || '{}');
      if (resp.getResponseCode() !== 200 || pJson.code !== '00' || !pJson.data || !pJson.data.qrCode) {
        return { status: 'error', message: pJson.desc || 'PayOS từ chối tạo mã QR.' };
      }
      var pd = pJson.data;
      db.orders[String(orderCode)] = {
        orderCode: String(orderCode), mode: actor.mode, username: actor.username || null,
        guestId: actor.guest ? actor.guest.guestId : null, packageId: packageId || 'custom',
        pkgLabel: pkgLabel, tokens: tokens, bonusSpins: bonusSpins, grantTier: grantTier || null,
        days: days, amount: amount, status: pd.status || 'PENDING', credited: false, createdAt: new Date().toISOString()
      };
      hubWriteDb_(db);
      var bin = String(pd.bin || '');
      var bankName = HUB_BIN_BANKS[bin] || (bin ? 'Ngân hàng (' + bin + ')' : 'Ngân hàng liên kết');
      var qrImageUrl = 'https://api.qrserver.com/v1/create-qr-code/?size=240x240&margin=10&data=' + encodeURIComponent(pd.qrCode);
      return {
        status: 'success', orderCode: String(orderCode), amount: amount, tokens: tokens, bonusSpins: bonusSpins,
        grantTier: grantTier || null, pkgLabel: pkgLabel, qrCode: pd.qrCode, qrImageUrl: qrImageUrl,
        accountNumber: pd.accountNumber, accountName: pd.accountName, bin: bin,
        bankName: bankName, description: pd.description || desc, checkoutUrl: pd.checkoutUrl || ''
      };
    }

    if (action === '/api/payos/status') {
      var oCode = String(data.orderCode || '');
      var ord = db.orders[oCode];
      if (!ord) return { status: 'error', message: 'Không tìm thấy đơn hàng.' };
      if (!ord.credited) {
        var cfg2 = hubPayosCfg_();
        if (cfg2) {
          var stResp = UrlFetchApp.fetch('https://api-merchant.payos.vn/v2/payment-requests/' + encodeURIComponent(oCode), {
            headers: { 'x-client-id': cfg2.clientId, 'x-api-key': cfg2.apiKey },
            muteHttpExceptions: true
          });
          var stJson = JSON.parse(stResp.getContentText() || '{}');
          if (stJson.code === '00' && stJson.data) {
            ord.status = stJson.data.status || ord.status;
            if (ord.status === 'PAID') hubCreditOrder_(db, ord);
            hubWriteDb_(db);
          }
        }
      }
      if (ord.credited || ord.status === 'PAID') {
        var paidBase = actor.member ? hubMemberPayload_(db, actor.member) : hubGuestPayload_(db, actor.guest);
        paidBase.status = 'PAID';
        paidBase.addedTokens = ord.tokens || 0;
        paidBase.addedBonusSpins = ord.bonusSpins || 0;
        paidBase.grantTier = ord.grantTier || null;
        return paidBase;
      }
      return { status: ord.status || 'PENDING', credited: false };
    }

    if (action === '/api/payos/cancel') {
      var cCode = String(data.orderCode || '');
      if (db.orders[cCode] && !db.orders[cCode].credited) {
        db.orders[cCode].status = 'CANCELLED';
        hubWriteDb_(db);
      }
      return { status: 'CANCELLED' };
    }

    if (action === '/api/social/feed') {
      return hubFeedPayload_(db, actor);
    }

    if (action === '/api/social/mark-seen') {
      var targetSeen = actor.member || actor.guest;
      if (!Array.isArray(targetSeen.seenSocialIds)) targetSeen.seenSocialIds = [];
      var ids = Array.isArray(data.postIds) ? data.postIds : [];
      for (var k = 0; k < ids.length; k++) if (targetSeen.seenSocialIds.indexOf(ids[k]) === -1) targetSeen.seenSocialIds.push(ids[k]);
      if (targetSeen.seenSocialIds.length > 200) targetSeen.seenSocialIds = targetSeen.seenSocialIds.slice(-200);
      hubWriteDb_(db);
      return hubFeedPayload_(db, actor);
    }

    if (action === '/api/social/share') {
      if (!actor.member) return { status: 'error', code: 'AUTH_REQUIRED', message: 'Đăng nhập để chia sẻ lên MXH Rót.' };
      var isFree = data.shareMode === 'free';
      var title = String(data.title || '').trim().slice(0, 120);
      var q = String(data.question || '').trim().slice(0, 500);
      var body = String(data.readingResult || '').trim().slice(0, 8000);
      var pred = String(data.predictionText || '').trim().slice(0, 3000);
      if (isFree) { if (!title && !body) return { status: 'error', message: 'Nhập tiêu đề hoặc nội dung để đăng bài.' }; }
      else if (!q || (!body && !pred)) return { status: 'error', message: 'Thiếu nội dung trải bài.' };
      var np = {
        id: 'post_' + hubRandHex_(16), authorUsername: actor.username, authorName: actor.member.displayName || actor.username,
        title: title, question: q, spreadName: isFree ? 'Tâm sự tự do' : String(data.spreadName || 'Trải bài'),
        vibe: String(data.vibe || 'rot'), shareMode: isFree ? 'free' : (data.shareMode === 'prediction' ? 'prediction' : 'all'),
        cards: Array.isArray(data.cards) ? data.cards.slice(0, 6) : [], readingResult: body, predictionText: pred,
        likes: [], comments: [], createdAt: new Date().toISOString()
      };
      db.socialPosts.unshift(np);
      if (db.socialPosts.length > 100) db.socialPosts = db.socialPosts.slice(0, 100);
      hubWriteDb_(db);
      var shRes = hubFeedPayload_(db, actor);
      shRes.post = np;
      return shRes;
    }

    if (action === '/api/social/edit') {
      if (!actor.member) return { status: 'error', code: 'AUTH_REQUIRED', message: 'Cần đăng nhập.' };
      var ep = db.socialPosts.find(function (p) { return p.id === data.postId; });
      if (!ep || ep.authorUsername !== actor.username) return { status: 'error', message: 'Không có quyền sửa bài này.' };
      ep.title = String(data.title || '').trim().slice(0, 120);
      if (typeof data.readingResult === 'string' && ep.shareMode === 'free') ep.readingResult = data.readingResult.trim().slice(0, 8000);
      hubWriteDb_(db);
      return hubFeedPayload_(db, actor);
    }

    if (action === '/api/social/unshare') {
      if (!actor.member) return { status: 'error', code: 'AUTH_REQUIRED', message: 'Cần đăng nhập.' };
      db.socialPosts = db.socialPosts.filter(function (p) { return !(p.id === data.postId && p.authorUsername === actor.username); });
      hubWriteDb_(db);
      return hubFeedPayload_(db, actor);
    }

    if (action === '/api/social/like') {
      if (!actor.member) return { status: 'error', code: 'AUTH_REQUIRED', message: 'Đăng nhập để thả tim bài viết.' };
      var lp = db.socialPosts.find(function (p) { return p.id === data.postId; });
      if (!lp) return { status: 'error', message: 'Bài viết không tồn tại.' };
      if (!Array.isArray(lp.likes)) lp.likes = [];
      var li = lp.likes.indexOf(actor.username);
      var liked = false;
      if (li >= 0) lp.likes.splice(li, 1);
      else {
        lp.likes.push(actor.username); liked = true;
        if (lp.authorUsername !== actor.username && db.members[lp.authorUsername]) {
          hubPushNotif_(db.members[lp.authorUsername], 'Lượt thích mới trên MXH Rót', (actor.member.displayName || actor.username) + ' đã thích bài "' + (lp.title || lp.question || 'tâm sự').slice(0, 40) + '".', 'like');
        }
      }
      hubWriteDb_(db);
      return { status: 'success', liked: liked, likesCount: lp.likes.length };
    }

    if (action === '/api/social/comment') {
      if (!actor.member) return { status: 'error', code: 'AUTH_REQUIRED', message: 'Đăng nhập để bình luận.' };
      var cp = db.socialPosts.find(function (p) { return p.id === data.postId; });
      if (!cp) return { status: 'error', message: 'Bài viết không tồn tại.' };
      var cText = String(data.text || '').trim().slice(0, 600);
      if (!cText) return { status: 'error', message: 'Nội dung bình luận trống.' };
      if (!Array.isArray(cp.comments)) cp.comments = [];
      cp.comments.push({ id: 'cmt_' + hubRandHex_(12), authorUsername: actor.username, authorName: actor.member.displayName || actor.username, text: cText, createdAt: new Date().toISOString() });
      if (cp.authorUsername !== actor.username && db.members[cp.authorUsername]) {
        hubPushNotif_(db.members[cp.authorUsername], 'Bình luận mới từ ' + (actor.member.displayName || actor.username), '"' + cText.slice(0, 80) + '"', 'comment');
      }
      hubWriteDb_(db);
      return hubFeedPayload_(db, actor);
    }

    if (action === '/api/notifications') {
      var readBc = actor.member ? (actor.member.readBroadcastIds || []) : (actor.guest.readBroadcastIds || []);
      var items = [];
      for (var bi = 0; bi < db.broadcasts.length; bi++) {
        var b = db.broadcasts[bi];
        items.push({ id: b.id, title: b.title, text: b.text, type: 'broadcast', read: readBc.indexOf(b.id) >= 0, createdAt: b.createdAt });
      }
      if (actor.member && Array.isArray(actor.member.notifications)) {
        for (var ni = 0; ni < actor.member.notifications.length; ni++) items.push(actor.member.notifications[ni]);
      }
      items.sort(function (a, b) { return String(b.createdAt).localeCompare(String(a.createdAt)); });
      return { status: 'success', notifications: items.slice(0, 60), unreadCount: hubNotifUnread_(db, actor) };
    }

    if (action === '/api/notifications/read') {
      var rTarget = actor.member || actor.guest;
      if (!Array.isArray(rTarget.readBroadcastIds)) rTarget.readBroadcastIds = [];
      for (var rbi = 0; rbi < db.broadcasts.length; rbi++) {
        if (rTarget.readBroadcastIds.indexOf(db.broadcasts[rbi].id) === -1) rTarget.readBroadcastIds.push(db.broadcasts[rbi].id);
      }
      if (actor.member && Array.isArray(actor.member.notifications)) {
        for (var rni = 0; rni < actor.member.notifications.length; rni++) actor.member.notifications[rni].read = true;
      }
      hubWriteDb_(db);
      return { status: 'success', unreadCount: 0 };
    }

    if (action === '/api/admin/login') {
      if (String(data.password || '') !== hubAdminPass_()) return { status: 'error', message: 'Mật khẩu Admin không đúng.' };
      var aTok = 'adm_' + hubRandHex_(40);
      db.adminSessions[aTok] = { expiresAt: now + 7 * HUB_DAY_MS, createdAt: new Date().toISOString() };
      hubWriteDb_(db);
      return { status: 'success', adminToken: aTok };
    }

    if (action.indexOf('/api/admin/') === 0) {
      if (!hubIsAdmin_(db, data.adminToken)) return { status: 'error', code: 'ADMIN_AUTH_REQUIRED', message: 'Phiên Admin hết hạn hoặc chưa đăng nhập.' };

      if (action === '/api/admin/overview') {
        var memList = Object.keys(db.members).map(function (u) {
          var mm = db.members[u];
          return {
            username: mm.username, displayName: mm.displayName || mm.username, tokens: mm.tokens || 0,
            tier: hubMemberTier_(mm), vipUntil: Number(mm.vipUntil) || 0, kingUntil: Number(mm.kingUntil) || 0,
            welcomeSpins: hubWelcomeSpins_(mm), bonusSpins: Number(mm.bonusSpins) || 0, banned: !!mm.banned, createdAt: mm.createdAt
          };
        }).sort(function (a, b) { return String(b.createdAt).localeCompare(String(a.createdAt)); });
        var ordList = Object.keys(db.orders).map(function (k) { return db.orders[k]; }).sort(function (a, b) { return String(b.createdAt).localeCompare(String(a.createdAt)); });
        var paidRev = ordList.filter(function (o) { return o.status === 'PAID'; }).reduce(function (s, o) { return s + (Number(o.amount) || 0); }, 0);
        return {
          status: 'success',
          stats: {
            memberCount: memList.length,
            totalTokens: memList.reduce(function (s, x) { return s + (x.tokens || 0); }, 0),
            paidRevenue: paidRev,
            socialPostCount: db.socialPosts.length,
            orderCount: ordList.length
          },
          members: memList,
          promoCodes: Object.keys(db.promoCodes).map(function (k) { return db.promoCodes[k]; }),
          orders: ordList.slice(0, 80),
          spinLogs: db.spinLogs.slice(0, 60),
          socialPosts: db.socialPosts.map(function (p) { return Object.assign({}, p, { likesCount: (p.likes || []).length }); }),
          broadcasts: db.broadcasts
        };
      }

      if (action === '/api/admin/export-db') {
        return { status: 'success', db: db };
      }

      if (action === '/api/admin/import-db') {
        var imp = data.db;
        if (!imp || typeof imp !== 'object') return { status: 'error', message: 'Dữ liệu DB JSON không hợp lệ.' };
        if (imp.members) Object.assign(db.members, imp.members);
        if (imp.sessions) Object.assign(db.sessions, imp.sessions);
        if (imp.orders) Object.assign(db.orders, imp.orders);
        if (imp.grants) Object.assign(db.grants, imp.grants);
        if (imp.promoCodes) Object.assign(db.promoCodes, imp.promoCodes);
        if (Array.isArray(imp.readings)) {
          var seenR = {}; db.readings.forEach(function (r) { seenR[r.id] = true; });
          imp.readings.forEach(function (r) { if (r && r.id && !seenR[r.id]) db.readings.push(r); });
        }
        if (Array.isArray(imp.socialPosts)) {
          var seenP = {}; db.socialPosts.forEach(function (p) { seenP[p.id] = true; });
          imp.socialPosts.forEach(function (p) { if (p && p.id && !seenP[p.id]) db.socialPosts.push(p); });
        }
        if (Array.isArray(imp.spinLogs) && !db.spinLogs.length) db.spinLogs = imp.spinLogs;
        if (Array.isArray(imp.broadcasts)) {
          var seenB = {}; db.broadcasts.forEach(function (b) { seenB[b.id] = true; });
          imp.broadcasts.forEach(function (b) { if (b && b.id && !seenB[b.id]) db.broadcasts.push(b); });
        }
        hubWriteDb_(db);
        return { status: 'success', memberCount: Object.keys(db.members).length, postCount: db.socialPosts.length };
      }

      if (action === '/api/admin/member/update') {
        var mu = hubNormUser_(data.username);
        var um = db.members[mu];
        if (!um) return { status: 'error', message: 'Không tìm thấy tài khoản.' };
        if (data.deleteMember) {
          delete db.members[mu];
          Object.keys(db.sessions).forEach(function (k) { if (db.sessions[k].username === mu) delete db.sessions[k]; });
          db.readings = db.readings.filter(function (r) { return r.username !== mu; });
          db.socialPosts = db.socialPosts.filter(function (p) { return p.authorUsername !== mu; });
          hubWriteDb_(db);
          return { status: 'success' };
        }
        if (Number.isFinite(Number(data.deltaTokens)) && Number(data.deltaTokens) !== 0) {
          var dt = Math.trunc(Number(data.deltaTokens));
          um.tokens = Math.max(0, (um.tokens || 0) + dt);
          hubPushNotif_(um, 'Cập nhật số dư từ Admin', 'Admin đã ' + (dt >= 0 ? 'cộng +' : 'trừ ') + dt + ' Token.', 'admin');
        }
        if (Number.isFinite(Number(data.deltaSpins)) && Number(data.deltaSpins) !== 0) {
          var ds = Math.trunc(Number(data.deltaSpins));
          um.bonusSpins = Math.max(0, (Number(um.bonusSpins) || 0) + ds);
          hubPushNotif_(um, 'Cập nhật lượt quay từ Admin', 'Admin đã ' + (ds >= 0 ? 'cộng +' : 'trừ ') + ds + ' lượt quay.', 'admin');
        }
        if (data.tier === 'none') { um.vipUntil = 0; um.kingUntil = 0; }
        else if (data.tier === 'vip') { var dv = Math.max(1, Number(data.days) || 30); um.vipUntil = now + dv * HUB_DAY_MS; hubPushNotif_(um, 'Cấp quyền VIP', 'Admin đã kích hoạt VIP ' + dv + ' ngày cho bạn!', 'vip'); }
        else if (data.tier === 'king') { var dk = Math.max(1, Number(data.days) || 30); um.kingUntil = now + dk * HUB_DAY_MS; hubPushNotif_(um, 'Cấp quyền VUA', 'Admin đã kích hoạt VUA ' + dk + ' ngày cho bạn!', 'king'); }
        if (typeof data.banned === 'boolean') um.banned = data.banned;
        hubWriteDb_(db);
        return { status: 'success' };
      }

      if (action === '/api/admin/code/create') {
        var nc = String(data.code || '').trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '');
        var nt = Math.max(1, Math.trunc(Number(data.tokens) || 0));
        var mx = Math.max(0, Math.trunc(Number(data.maxUses) || 0));
        if (!nc) return { status: 'error', message: 'Mã code không hợp lệ.' };
        db.promoCodes[nc] = { code: nc, tokens: nt, note: String(data.note || ('Quà ' + nt + ' Token')).slice(0, 120), maxUses: mx, usedCount: 0, createdAt: new Date().toISOString() };
        hubWriteDb_(db);
        return { status: 'success', code: db.promoCodes[nc] };
      }

      if (action === '/api/admin/code/delete') {
        delete db.promoCodes[String(data.code || '').trim().toUpperCase()];
        hubWriteDb_(db);
        return { status: 'success' };
      }

      if (action === '/api/admin/notify') {
        var nTitle = String(data.title || 'Thông báo từ Admin').trim().slice(0, 120);
        var nText = String(data.text || '').trim().slice(0, 1500);
        if (!nText) return { status: 'error', message: 'Thiếu nội dung thông báo.' };
        var targetU = hubNormUser_(data.username || '');
        if (targetU) {
          if (!db.members[targetU]) return { status: 'error', message: 'Không tìm thấy thành viên.' };
          hubPushNotif_(db.members[targetU], nTitle, nText, 'admin');
        } else {
          db.broadcasts.unshift({ id: 'bc_' + hubRandHex_(12), title: nTitle, text: nText, createdAt: new Date().toISOString() });
          if (db.broadcasts.length > 40) db.broadcasts = db.broadcasts.slice(0, 40);
        }
        hubWriteDb_(db);
        return { status: 'success' };
      }

      if (action === '/api/admin/social/delete') {
        var pId = String(data.postId || '');
        var cId = String(data.commentId || '');
        if (cId) {
          var sp = db.socialPosts.find(function (p) { return p.id === pId; });
          if (sp && Array.isArray(sp.comments)) sp.comments = sp.comments.filter(function (c) { return c.id !== cId; });
        } else {
          db.socialPosts = db.socialPosts.filter(function (p) { return p.id !== pId; });
        }
        hubWriteDb_(db);
        return { status: 'success' };
      }

      if (action === '/api/admin/broadcast/delete') {
        db.broadcasts = db.broadcasts.filter(function (b) { return b.id !== String(data.id || ''); });
        hubWriteDb_(db);
        return { status: 'success' };
      }
    }

    return { status: 'error', message: 'Action không được hỗ trợ: ' + action };
  } finally {
    lock.releaseLock();
  }
}
