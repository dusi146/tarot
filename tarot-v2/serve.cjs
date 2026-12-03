// Local server for Ta Van Rot V2: Post-AI Billing, VIP/VUA Tiers, Social Compose/Manage, Notifications & /admin Console
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const zlib = require('node:zlib');

const root = __dirname;
const DATA_DIR = path.join(root, 'data');
const DB_FILE = path.join(DATA_DIR, 'db.json');
const DB_BACKUP_FILE = path.join(DATA_DIR, 'db.backup.json');
const staticGzipCache = new Map();
const COMPRESSIBLE_EXTS = new Set(['.html', '.css', '.js', '.json', '.ttf', '.svg']);

const types = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.png': 'image/png',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.json': 'application/json; charset=utf-8'
};

const TOKEN_COST = 5;
const MIN_TOPUP_VND = 2000;
const MAX_TOPUP_VND = 50000000;
const DAY_MS = 86400 * 1000;

const SPECIAL_PACKAGES = {
  vip99: { id: 'vip99', name: 'Gói VIP 1 Tháng (+10 Vòng quay)', amount: 99000, tokens: 0, bonusSpins: 10, grantTier: 'vip', days: 30 },
  king499: { id: 'king499', name: 'Gói VUA 1 Tháng (+50 Vòng quay · +999 Token)', amount: 499000, tokens: 999, bonusSpins: 50, grantTier: 'king', days: 30 }
};

function calcSpinBonusForAmount(amount) {
  if (amount >= 200000) return 7;
  if (amount >= 100000) return 3;
  if (amount >= 50000) return 1;
  return 0;
}

// 50% huề (5), 30% ra 3, 10% trắng tay (0), 10% còn lại (+10/+20/+50/+100)
const SPIN_SLOTS = [
  { id: 'break_even', label: '5 Token', sub: 'Huề vốn', tokens: 5, weight: 500, color: '#273157' },
  { id: 'three', label: '3 Token', sub: 'Gỡ nhẹ', tokens: 3, weight: 300, color: '#1b223f' },
  { id: 'zero', label: '0 Token', sub: 'Trắng tay', tokens: 0, weight: 100, color: '#331d2c' },
  { id: 'ten', label: '+10', sub: 'Token', tokens: 10, weight: 50, color: '#364170' },
  { id: 'twenty', label: '+20', sub: 'Token', tokens: 20, weight: 28, color: '#4c3d22' },
  { id: 'fifty', label: '+50', sub: 'Token', tokens: 50, weight: 14, color: '#634b21' },
  { id: 'hundred', label: '+100', sub: 'Token', tokens: 100, weight: 8, color: '#84601b' }
];

const DEFAULT_PROMO_CODES = {
  ROT5TOKEN: { code: 'ROT5TOKEN', tokens: 5, note: 'Quà trải nghiệm 5 Token', maxUses: 0, usedCount: 0 },
  CHAO2026: { code: 'CHAO2026', tokens: 10, note: 'Quà chào bạn mới 10 Token', maxUses: 0, usedCount: 0 },
  VIPTEST: { code: 'VIPTEST', tokens: 25, note: 'Mã ưu đãi 25 Token', maxUses: 0, usedCount: 0 }
};

const BIN_BANKS = {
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

const SAMPLE_SOCIAL_POSTS = [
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
    readingResult: 'Chào Linh Chi, Rót nghe bạn nè. Ba lá lần này nối từ Hai Ly ở Quá Khứ sang Ẩn Sĩ ngược ở Hiện Tại và khép ở Sáu Ly phía Tương Lai.\n\nHai Ly ở Quá Khứ cho thấy trước đây cả hai từng có sự đồng điệu thật sự chứ không phải thoáng qua. Đến Hiện Tại, Ẩn Sĩ ngược lại gợi cảm giác người kia đang tự thu mình hoặc lảng tránh đối thoại trực diện thay vì dứt khoát nói rõ. Còn Sáu Ly ở Tương Lai nghiêng về những kỷ niệm cũ vẫn còn vương lại khiến hai bên thỉnh thoảng nhớ về nhau.\n\nGóc nhìn chung\nNối cả Hai Ly, Ẩn Sĩ ngược và Sáu Ly, Rót thấy kết nối cũ vẫn còn dư âm, nhưng sự im lặng hiện tại khiến mọi thứ chững lại ở lưng chừng. Điểm thuận là kỷ niệm đẹp vẫn giữ được thiện cảm; điểm vướng là nếu ai cũng chờ đối phương mở lời trước thì khoảng cách sẽ kéo dài thêm.',
    predictionText: 'Rót đoán rằng trong một dịp nhắc lại kỷ niệm chung sắp tới, một trong hai bạn sẽ chủ động nhắn hỏi thăm nhẹ nhàng, nối đúng nhịp từ Hai Ly qua Ẩn Sĩ ngược tới Sáu Ly. Dấu hiệu để đối chiếu là một tin nhắn ngắn không mang tính trách móc.',
    likes: ['duvansi', 'dusi'],
    comments: [
      { id: 'cmt_s1', authorUsername: 'thaoan_sample', authorName: 'Thảo An', authorTier: 'normal', text: 'Đọc đoạn nối 3 lá thấy nhẹ lòng hẳn, đúng tâm lý đang chờ tin nhắn luôn.', createdAt: '2026-11-28T14:20:00.000Z' }
    ],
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
    readingResult: 'Chào Minh Khoa, Tót nhìn thẳng vào bàn cờ nghề nghiệp của bạn nhé.\n\nGóc nhìn chung\nBốn Xu ở Vấn Đề cho thấy bạn đang giữ vùng an toàn khá chặt, còn Tám Kiếm ở Trở Ngại chỉ ra nỗi lo tự giới hạn mình nhiều hơn là rào cản thật. Tuy nhiên Ba Gậy và Một Gậy cho thấy cơ hội mở rộng rất sáng nếu bạn chuẩn bị xong quỹ dự phòng 3 tháng và hỏi kỹ KPI trước khi ký offer.',
    predictionText: 'Tót đoán rằng bạn sẽ đàm phán thêm một vòng về lộ trình thưởng và vai trò ở startup trước khi nộp đơn nghỉ, đúng như mạch Bốn Xu - Tám Kiếm chuyển sang Ba Gậy và Một Gậy. Dấu hiệu kiểm chứng là một email trao đổi chi tiết các điều khoản.',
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
    readingResult: 'Bót ngồi đây với Thảo An nè. Chừng Mực ở Thân và Bốn Kiếm ở Tâm đều nhắn cùng một điều: cơ thể và cảm xúc đang cần một quãng nghỉ thật sự trước khi Hoàng Hậu Gậy ngược lấy lại lửa tự tin trong suy nghĩ.\n\nGóc nhìn chung\nHãy ưu tiên ngủ đủ và cắt bớt việc ôm đồm tuần này; khi Thân và Tâm êm lại, trí óc sẽ tự sáng ra hướng đi mới.',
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
    cards: [
      { id: 'c_7p', name: 'Seven of Pentacles', viName: 'Bảy Xu', slotTitle: 'Thông Điệp', reversed: true }
    ],
    readingResult: 'Zót nói thẳng luôn: Bảy Xu ngược báo hiệu kỳ vọng sinh lời nhanh đang lệch với thực tế triển khai.\n\nGóc nhìn chung\nNếu chưa có bảng chia rủi ro rõ bằng văn bản, đừng xuống tiền theo nể nang quen biết.',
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
    readingResult: 'Hello Alex, Rost here. Moving from Six of Swords through The Magician toward The Sun points to a deliberate transition where your existing skills already carry you forward.\n\nOverview\nConnecting Six of Swords, The Magician and The Sun shows momentum is on your side once living costs and team time-zone overlaps are agreed in writing.',
    predictionText: 'Rost’s guess is that you will lock in a trial remote month first to test time-zone rhythm, aligned with Six of Swords, The Magician and The Sun.',
    likes: [],
    comments: [],
    createdAt: '2026-12-02T07:30:00.000Z'
  }
];

function ensureSampleSocialPosts(db) {
  db.socialPosts ||= [];
  const existing = new Set(db.socialPosts.map(p => p.id));
  let added = false;
  for (const sample of SAMPLE_SOCIAL_POSTS) {
    if (!existing.has(sample.id)) {
      db.socialPosts.push(JSON.parse(JSON.stringify(sample)));
      added = true;
    }
  }
  return added;
}

function ensureDb() {
  if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
  if (!fs.existsSync(DB_FILE) && fs.existsSync(DB_BACKUP_FILE)) {
    fs.copyFileSync(DB_BACKUP_FILE, DB_FILE);
    return;
  }
  if (!fs.existsSync(DB_FILE)) {
    const initial = {
      members: {},
      sessions: {},
      adminSessions: {},
      guests: {},
      orders: {},
      grants: {},
      promoCodes: DEFAULT_PROMO_CODES,
      readings: [],
      socialPosts: [],
      broadcasts: [
        {
          id: 'bc_welcome',
          title: 'Chào mừng đến với Ta Văn Rót',
          text: 'Chúc bạn tìm thấy sự bình yên và góc nhìn sáng rõ qua từng lá bài.',
          createdAt: new Date().toISOString()
        }
      ],
      spinLogs: []
    };
    fs.writeFileSync(DB_FILE, JSON.stringify(initial, null, 2));
  }
}

function readDb() {
  ensureDb();
  const db = JSON.parse(fs.readFileSync(DB_FILE, 'utf8'));
  db.members ||= {};
  db.sessions ||= {};
  db.adminSessions ||= {};
  db.guests ||= {};
  db.orders ||= {};
  db.grants ||= {};
  db.promoCodes ||= { ...DEFAULT_PROMO_CODES };
  db.readings ||= [];
  db.socialPosts ||= [];
  db.broadcasts ||= [];
  db.spinLogs ||= [];
  if (ensureSampleSocialPosts(db)) writeDb(db);
  return db;
}

function writeDb(db) {
  ensureDb();
  const payload = JSON.stringify(db, null, 2);
  const tmp = DB_FILE + '.tmp';
  fs.writeFileSync(tmp, payload);
  fs.renameSync(tmp, DB_FILE);
  const bakTmp = DB_BACKUP_FILE + '.tmp';
  fs.writeFileSync(bakTmp, payload);
  fs.renameSync(bakTmp, DB_BACKUP_FILE);
}

function readPayosConfig() {
  try {
    return JSON.parse(fs.readFileSync(path.join(root, 'payos.local.json'), 'utf8'));
  } catch {
    return null;
  }
}

function getAdminPassword() {
  if (process.env.TAROT_ADMIN_PASSWORD) return process.env.TAROT_ADMIN_PASSWORD;
  const cfg = readPayosConfig();
  return cfg?.adminPassword || 'admin123';
}

function hmacSha256(data, key) {
  return crypto.createHmac('sha256', key).update(data).digest('hex');
}

function hashSha256(password, salt) {
  return crypto.createHash('sha256').update(String(salt) + ':' + String(password)).digest('hex');
}

function hashPassword(password, salt) {
  return crypto.scryptSync(password, salt, 32).toString('hex');
}

function normalizeUsername(raw) {
  return String(raw || '').trim().toLowerCase();
}

function sendJson(res, status, payload) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(payload));
}

async function readJsonBody(req) {
  let body = '';
  for await (const chunk of req) {
    body += chunk;
    if (body.length > 524288) throw new Error('Payload too large');
  }
  return JSON.parse(body || '{}');
}

function getMemberTier(member) {
  if (!member) return 'normal';
  const now = Date.now();
  if ((Number(member.kingUntil) || 0) > now) return 'king';
  if ((Number(member.vipUntil) || 0) > now) return 'vip';
  return 'normal';
}

function pushMemberNotification(member, title, text, type = 'info') {
  if (!member) return;
  member.notifications ||= [];
  member.notifications.unshift({
    id: 'nt_' + crypto.randomBytes(6).toString('hex'),
    title: String(title || 'Thông báo'),
    text: String(text || ''),
    type,
    read: false,
    createdAt: new Date().toISOString()
  });
  if (member.notifications.length > 60) member.notifications.length = 60;
}

function getActor(req, db) {
  const auth = req.headers['x-tarot-session'];
  if (auth && db.sessions[auth]) {
    const sess = db.sessions[auth];
    if (sess.expiresAt > Date.now() && db.members[sess.username]) {
      return { type: 'member', member: db.members[sess.username], sessionToken: auth };
    }
    delete db.sessions[auth];
  }
  const guestRaw = String(req.headers['x-tarot-guest'] || '').trim();
  const guestId = /^[a-zA-Z0-9_-]{8,64}$/.test(guestRaw) ? guestRaw : '';
  if (guestId) {
    if (!db.guests[guestId]) {
      db.guests[guestId] = { guestId, tokens: 0, chatRemaining: 0, seenSocialIds: [], readBroadcastIds: [], createdAt: new Date().toISOString() };
    }
    db.guests[guestId].seenSocialIds ||= [];
    db.guests[guestId].readBroadcastIds ||= [];
    return { type: 'guest', guest: db.guests[guestId], guestId };
  }
  return { type: 'anonymous' };
}

function isAdminAuthorized(req, db) {
  const tok = req.headers['x-tarot-admin'];
  if (!tok || !db.adminSessions[tok]) return false;
  if (db.adminSessions[tok].expiresAt <= Date.now()) {
    delete db.adminSessions[tok];
    return false;
  }
  return true;
}

function sanitizeReadings(readings) {
  return readings
    .slice()
    .sort((a, b) => new Date(b.updatedAt || b.createdAt).getTime() - new Date(a.updatedAt || a.createdAt).getTime());
}

function pruneMemberReadings(db, username) {
  const mine = db.readings.filter(r => r.username === username);
  const pinned = mine.filter(r => r.pinned);
  const unpinned = mine
    .filter(r => !r.pinned)
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
    .slice(0, 3);
  const keepIds = new Set([...pinned, ...unpinned].map(r => r.id));
  db.readings = db.readings.filter(r => r.username !== username || keepIds.has(r.id));
}

function getSeenSet(actor) {
  if (actor.type === 'member') return new Set(actor.member.seenSocialIds || []);
  if (actor.type === 'guest') return new Set(actor.guest.seenSocialIds || []);
  return new Set();
}

function countSocialUnread(db, actor) {
  const seen = getSeenSet(actor);
  const viewer = actor.type === 'member' ? actor.member.username : null;
  let unread = 0;
  for (const p of db.socialPosts) {
    if (viewer && p.authorUsername === viewer) continue;
    if (!seen.has(p.id)) unread++;
  }
  return unread;
}

function getCombinedNotifications(db, actor) {
  const items = [];
  const readBroadcasts = new Set(
    actor.type === 'member' ? (actor.member.readBroadcastIds || []) :
    actor.type === 'guest' ? (actor.guest.readBroadcastIds || []) : []
  );
  for (const b of db.broadcasts) {
    items.push({
      id: b.id,
      title: b.title,
      text: b.text,
      type: 'system',
      read: readBroadcasts.has(b.id),
      createdAt: b.createdAt
    });
  }
  if (actor.type === 'member') {
    for (const n of (actor.member.notifications || [])) {
      items.push(n);
    }
  }
  items.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  const unreadCount = items.filter(i => !i.read).length;
  return { items: items.slice(0, 50), unreadCount };
}

function formatSocialFeed(db, actor) {
  const viewer = actor.type === 'member' ? actor.member.username : null;
  const seen = getSeenSet(actor);
  const mapped = db.socialPosts.map(p => {
    const likesCount = Array.isArray(p.likes) ? p.likes.length : 0;
    const rawComments = Array.isArray(p.comments) ? p.comments : [];
    const comments = rawComments.map(c => ({
      ...c,
      authorTier: db.members[c.authorUsername] ? getMemberTier(db.members[c.authorUsername]) : (c.authorTier || 'normal')
    }));
    const isMine = Boolean(viewer && p.authorUsername === viewer);
    const isRead = isMine || seen.has(p.id);
    const hotScore = likesCount * 2 + comments.length * 3;
    const authorTier = db.members[p.authorUsername] ? getMemberTier(db.members[p.authorUsername]) : (p.authorTier || 'normal');
    return {
      id: p.id,
      readingId: p.readingId || null,
      authorUsername: p.authorUsername,
      authorName: db.members[p.authorUsername]?.displayName || p.authorName,
      authorTier,
      title: p.title || '',
      question: p.question || '',
      spreadName: p.spreadName || '',
      vibe: p.vibe || 'rot',
      shareMode: p.shareMode === 'free' ? 'free' : (p.shareMode === 'prediction' ? 'prediction' : 'all'),
      cards: p.cards || [],
      readingResult: p.readingResult || '',
      predictionText: p.predictionText || '',
      likesCount,
      likedByMe: Boolean(viewer && Array.isArray(p.likes) && p.likes.includes(viewer)),
      comments,
      isMine,
      isRead,
      hotScore,
      createdAt: p.createdAt
    };
  });

  mapped.sort((a, b) => {
    if (a.isRead !== b.isRead) return a.isRead ? 1 : -1;
    if (b.hotScore !== a.hotScore) return b.hotScore - a.hotScore;
    return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
  });

  return mapped.slice(0, 80);
}

function getMemberSpinCounts(m) {
  const welcomeSpins = Number(m.welcomeSpins ?? m.freeSpins ?? 0) || 0;
  const bonusSpins = Number(m.bonusSpins) || 0;
  return { welcomeSpins, bonusSpins, totalFreeSpins: welcomeSpins + bonusSpins };
}

function buildPublicState(db, actor) {
  const socialUnreadCount = countSocialUnread(db, actor);
  const notifs = getCombinedNotifications(db, actor);
  if (actor.type === 'member') {
    const m = actor.member;
    const spins = getMemberSpinCounts(m);
    const readings = sanitizeReadings(db.readings.filter(r => r.username === m.username));
    return {
      mode: 'member',
      username: m.username,
      displayName: m.displayName || m.username,
      tokens: m.tokens,
      tier: getMemberTier(m),
      vipUntil: Number(m.vipUntil) || 0,
      kingUntil: Number(m.kingUntil) || 0,
      welcomeSpins: spins.welcomeSpins,
      bonusSpins: spins.bonusSpins,
      freeSpins: spins.totalFreeSpins,
      socialUnreadCount,
      notifUnreadCount: notifs.unreadCount,
      usedCodes: m.usedCodes || [],
      readings
    };
  }
  if (actor.type === 'guest') {
    return {
      mode: 'guest',
      username: null,
      displayName: 'Xem nhanh',
      tokens: actor.guest.tokens || 0,
      tier: 'normal',
      vipUntil: 0,
      kingUntil: 0,
      welcomeSpins: 0,
      bonusSpins: 0,
      freeSpins: 0,
      socialUnreadCount,
      notifUnreadCount: notifs.unreadCount,
      chatRemaining: actor.guest.chatRemaining || 0,
      usedCodes: [],
      readings: []
    };
  }
  return {
    mode: 'guest', username: null, displayName: 'Xem nhanh',
    tokens: 0, tier: 'normal', vipUntil: 0, kingUntil: 0,
    welcomeSpins: 0, bonusSpins: 0, freeSpins: 0,
    socialUnreadCount, notifUnreadCount: notifs.unreadCount,
    chatRemaining: 0, usedCodes: [], readings: []
  };
}

function creditOrder(db, order) {
  if (order.credited) return;
  order.status = 'PAID';
  order.credited = true;
  order.paidAt = new Date().toISOString();
  if (order.mode === 'member' && order.username && db.members[order.username]) {
    const m = db.members[order.username];
    m.tokens += Number(order.tokens) || 0;
    const bonus = Number(order.bonusSpins) || 0;
    if (bonus > 0) m.bonusSpins = (Number(m.bonusSpins) || 0) + bonus;
    const now = Date.now();
    if (order.grantTier === 'king') {
      m.kingUntil = Math.max(now, Number(m.kingUntil) || 0) + (order.days || 30) * DAY_MS;
      pushMemberNotification(m, 'Kích hoạt danh hiệu VUA', `Chúc mừng VUA ${m.displayName}! Bạn nhận +${order.tokens} Token, +${bonus} lượt quay và đặc quyền VUA 30 ngày.`, 'king');
    } else if (order.grantTier === 'vip') {
      m.vipUntil = Math.max(now, Number(m.vipUntil) || 0) + (order.days || 30) * DAY_MS;
      pushMemberNotification(m, 'Kích hoạt thành viên VIP', `Chúc mừng ${m.displayName} nâng hạng VIP 30 ngày và nhận +${bonus} lượt quay!`, 'vip');
    } else {
      pushMemberNotification(m, 'Nạp Token thành công', `Đã cộng +${order.tokens} Token${bonus > 0 ? ` và +${bonus} lượt quay` : ''} vào ví của bạn.`, 'topup');
    }
  } else if (order.guestId) {
    db.guests[order.guestId] ||= { guestId: order.guestId, tokens: 0, chatRemaining: 0, seenSocialIds: [], readBroadcastIds: [], createdAt: new Date().toISOString() };
    db.guests[order.guestId].tokens += Number(order.tokens) || 0;
  }
}

function pickSpinSlot() {
  const roll = crypto.randomInt(0, 1000);
  let acc = 0;
  for (let i = 0; i < SPIN_SLOTS.length; i++) {
    acc += SPIN_SLOTS[i].weight;
    if (roll < acc) return { index: i, slot: SPIN_SLOTS[i], roll };
  }
  return { index: 0, slot: SPIN_SLOTS[0], roll };
}

async function handleApi(req, res, pathname, urlObj) {
  const db = readDb();
  const actor = getActor(req, db);

  // 1. AUTH
  if (pathname === '/api/auth/register' && req.method === 'POST') {
    const body = await readJsonBody(req);
    const username = normalizeUsername(body.username);
    const password = String(body.password || '');
    const displayName = String(body.displayName || body.username || '').trim().slice(0, 50);
    if (!/^[a-z0-9_.-]{3,32}$/.test(username)) {
      return sendJson(res, 400, { status: 'error', message: 'Tên tài khoản 3-32 ký tự (chữ thường, số, ., _, -).' });
    }
    if (password.length < 4 || password.length > 64) {
      return sendJson(res, 400, { status: 'error', message: 'Mật khẩu cần từ 4 đến 64 ký tự.' });
    }
    if (db.members[username]) {
      return sendJson(res, 409, { status: 'error', message: 'Tên tài khoản này đã có người dùng.' });
    }
    const salt = crypto.randomBytes(16).toString('hex');
    db.members[username] = {
      username,
      displayName: displayName || username,
      salt,
      passwordHash: hashPassword(password, salt),
      sha256Hash: hashSha256(password, salt),
      tokens: 0,
      welcomeSpins: 1,
      bonusSpins: 0,
      vipUntil: 0,
      kingUntil: 0,
      welcomedSpin: true,
      usedCodes: [],
      seenSocialIds: [],
      readBroadcastIds: [],
      notifications: [],
      createdAt: new Date().toISOString()
    };
    pushMemberNotification(db.members[username], 'Quà chào thành viên mới', 'Bạn được tặng +1 lượt Vòng quay may mắn miễn phí!', 'gift');
    const sessionToken = crypto.randomBytes(24).toString('hex');
    db.sessions[sessionToken] = { username, expiresAt: Date.now() + 30 * DAY_MS };
    writeDb(db);
    return sendJson(res, 200, {
      status: 'success',
      sessionToken,
      welcomeSpinGranted: true,
      ...buildPublicState(db, { type: 'member', member: db.members[username] })
    });
  }

  if (pathname === '/api/auth/login' && req.method === 'POST') {
    const body = await readJsonBody(req);
    const username = normalizeUsername(body.username);
    const password = String(body.password || '');
    const member = db.members[username];
    const okScrypt = member && member.hashAlgo !== 'sha256' && hashPassword(password, member.salt) === member.passwordHash;
    const okSha = member && ((member.hashAlgo === 'sha256' && hashSha256(password, member.salt) === member.passwordHash) || (member.sha256Hash && hashSha256(password, member.salt) === member.sha256Hash));
    if (!member || (!okScrypt && !okSha)) {
      return sendJson(res, 401, { status: 'error', message: 'Sai tên tài khoản hoặc mật khẩu.' });
    }
    if (!member.sha256Hash) {
      member.sha256Hash = hashSha256(password, member.salt);
      writeDb(db);
    }
    if (member.banned) {
      return sendJson(res, 403, { status: 'error', message: 'Tài khoản này đang bị tạm khóa bởi Admin.' });
    }
    let welcomeSpinGranted = false;
    if (!member.welcomedSpin) {
      member.welcomeSpins = (Number(member.welcomeSpins ?? member.freeSpins ?? 0) || 0) + 1;
      delete member.freeSpins;
      member.welcomedSpin = true;
      welcomeSpinGranted = true;
      pushMemberNotification(member, 'Quà Vòng quay may mắn', 'Bạn nhận được +1 lượt Vòng quay may mắn miễn phí!', 'gift');
    }
    const sessionToken = crypto.randomBytes(24).toString('hex');
    db.sessions[sessionToken] = { username, expiresAt: Date.now() + 30 * DAY_MS };
    writeDb(db);
    return sendJson(res, 200, {
      status: 'success',
      sessionToken,
      welcomeSpinGranted,
      ...buildPublicState(db, { type: 'member', member })
    });
  }

  if (pathname === '/api/auth/logout' && req.method === 'POST') {
    if (actor.type === 'member' && actor.sessionToken) {
      delete db.sessions[actor.sessionToken];
      writeDb(db);
    }
    return sendJson(res, 200, { status: 'success' });
  }

  // 2. MEMBER / GUEST STATE & CHECK READING (KHÔNG TRỪ TIỀN TRƯỚC KHI AI TRẢ LỜI)
  if (pathname === '/api/member/me' && req.method === 'GET') {
    writeDb(db);
    return sendJson(res, 200, { status: 'success', ...buildPublicState(db, actor) });
  }

  if (pathname === '/api/member/check-reading' && req.method === 'POST') {
    const holder = actor.type === 'member' ? actor.member : actor.guest;
    const tokens = holder?.tokens || 0;
    if (tokens < TOKEN_COST) {
      return sendJson(res, 402, {
        status: 'error',
        code: 'INSUFFICIENT_TOKENS',
        message: `Cần ${TOKEN_COST} Token (hiện có ${tokens} Token).`,
        tokens
      });
    }
    return sendJson(res, 200, { status: 'success', ok: true, tokens });
  }

  // 3. SPEND / REFUND TOKENS (Trừ 5 Token khi AI đã trả lời xong hoặc mở chat +3 câu)
  if (pathname === '/api/member/spend' && req.method === 'POST') {
    const body = await readJsonBody(req);
    const purpose = body.purpose === 'chat' ? 'chat' : 'reading';
    const readingId = String(body.readingId || '');
    if (actor.type === 'anonymous') {
      return sendJson(res, 400, { status: 'error', message: 'Thiếu định danh phiên.' });
    }
    const holder = actor.type === 'member' ? actor.member : actor.guest;
    if ((holder.tokens || 0) < TOKEN_COST) {
      return sendJson(res, 402, { status: 'error', code: 'INSUFFICIENT_TOKENS', message: `Cần ${TOKEN_COST} Token (hiện có ${holder.tokens || 0} Token).`, tokens: holder.tokens || 0 });
    }
    holder.tokens -= TOKEN_COST;
    const grantId = 'gr_' + crypto.randomBytes(10).toString('hex');
    db.grants[grantId] = {
      grantId,
      purpose,
      ownerType: actor.type,
      ownerId: actor.type === 'member' ? actor.member.username : actor.guestId,
      amount: TOKEN_COST,
      refunded: false,
      createdAt: new Date().toISOString()
    };

    let chatRemaining = null;
    if (purpose === 'chat') {
      if (actor.type === 'member') {
        const rec = db.readings.find(r => r.id === readingId && r.username === actor.member.username);
        if (rec) {
          rec.chatRemaining = (Number(rec.chatRemaining) || 0) + 3;
          rec.updatedAt = new Date().toISOString();
          chatRemaining = rec.chatRemaining;
        }
      } else {
        actor.guest.chatRemaining = (Number(actor.guest.chatRemaining) || 0) + 3;
        chatRemaining = actor.guest.chatRemaining;
      }
    }

    writeDb(db);
    return sendJson(res, 200, { status: 'success', grantId, tokens: holder.tokens, chatRemaining });
  }

  if (pathname === '/api/member/refund' && req.method === 'POST') {
    const body = await readJsonBody(req);
    const grant = db.grants[String(body.grantId || '')];
    if (!grant || grant.refunded) return sendJson(res, 200, { status: 'ignored' });
    grant.refunded = true;
    if (grant.ownerType === 'member' && db.members[grant.ownerId]) {
      db.members[grant.ownerId].tokens += grant.amount;
    } else if (grant.ownerType === 'guest' && db.guests[grant.ownerId]) {
      db.guests[grant.ownerId].tokens += grant.amount;
    }
    writeDb(db);
    return sendJson(res, 200, { status: 'success', ...buildPublicState(db, actor) });
  }

  // 4. GIFTCODE & SPIN WHEEL
  if (pathname === '/api/member/redeem' && req.method === 'POST') {
    if (actor.type !== 'member') {
      return sendJson(res, 401, { status: 'error', code: 'AUTH_REQUIRED', message: 'Cần đăng nhập tài khoản thành viên để nhập code.' });
    }
    const body = await readJsonBody(req);
    const code = String(body.code || '').trim().toUpperCase();
    const promo = db.promoCodes[code];
    if (!promo) {
      return sendJson(res, 404, { status: 'error', message: 'Mã code không tồn tại hoặc đã hết hạn.' });
    }
    if (promo.maxUses > 0 && (promo.usedCount || 0) >= promo.maxUses) {
      return sendJson(res, 410, { status: 'error', message: 'Mã code đã hết lượt sử dụng.' });
    }
    actor.member.usedCodes ||= [];
    if (actor.member.usedCodes.includes(code)) {
      return sendJson(res, 409, { status: 'error', message: 'Tài khoản của bạn đã sử dụng mã này rồi.' });
    }
    actor.member.usedCodes.push(code);
    promo.usedCount = (promo.usedCount || 0) + 1;
    actor.member.tokens += promo.tokens;
    pushMemberNotification(actor.member, 'Đổi mã quà tặng thành công', `Bạn vừa nhận +${promo.tokens} Token từ mã ${code}.`, 'gift');
    writeDb(db);
    return sendJson(res, 200, {
      status: 'success',
      addedTokens: promo.tokens,
      tokens: actor.member.tokens,
      message: `Nhận thành công +${promo.tokens} Token!`
    });
  }

  if (pathname === '/api/member/spin' && req.method === 'POST') {
    if (actor.type !== 'member') {
      return sendJson(res, 401, { status: 'error', code: 'AUTH_REQUIRED', message: 'Vòng quay chỉ dành cho thành viên có tài khoản.' });
    }
    const m = actor.member;
    const spins = getMemberSpinCounts(m);
    let spinMode = 'paid';
    let resultPick = null;

    if (spins.welcomeSpins > 0) {
      m.welcomeSpins = spins.welcomeSpins - 1;
      delete m.freeSpins;
      spinMode = 'welcome_free';
      resultPick = { index: 1, slot: SPIN_SLOTS[1] }; // Auto ra 3 Token
    } else if (spins.bonusSpins > 0) {
      m.bonusSpins = spins.bonusSpins - 1;
      spinMode = 'deposit_bonus';
      resultPick = pickSpinSlot();
    } else if (m.tokens >= TOKEN_COST) {
      m.tokens -= TOKEN_COST;
      spinMode = 'paid';
      resultPick = pickSpinSlot();
    } else {
      return sendJson(res, 402, { status: 'error', code: 'INSUFFICIENT_TOKENS', message: `Cần ${TOKEN_COST} Token cho mỗi lượt quay.` });
    }

    m.tokens += resultPick.slot.tokens;
    db.spinLogs.unshift({
      username: m.username,
      slotId: resultPick.slot.id,
      spinMode,
      rewardTokens: resultPick.slot.tokens,
      balanceAfter: m.tokens,
      at: new Date().toISOString()
    });
    if (db.spinLogs.length > 200) db.spinLogs.length = 200;
    writeDb(db);

    const nextSpins = getMemberSpinCounts(m);
    return sendJson(res, 200, {
      status: 'success',
      slotIndex: resultPick.index,
      slot: resultPick.slot,
      spinMode,
      usedFreeSpin: spinMode !== 'paid',
      welcomeSpins: nextSpins.welcomeSpins,
      bonusSpins: nextSpins.bonusSpins,
      freeSpins: nextSpins.totalFreeSpins,
      rewardTokens: resultPick.slot.tokens,
      tokens: m.tokens
    });
  }

  // 5. NOTIFICATIONS
  if (pathname === '/api/notifications' && req.method === 'GET') {
    const data = getCombinedNotifications(db, actor);
    return sendJson(res, 200, { status: 'success', notifications: data.items, unreadCount: data.unreadCount });
  }

  if (pathname === '/api/notifications/read' && req.method === 'POST') {
    if (actor.type === 'member') {
      for (const n of (actor.member.notifications || [])) n.read = true;
      actor.member.readBroadcastIds = db.broadcasts.map(b => b.id);
      writeDb(db);
    } else if (actor.type === 'guest') {
      actor.guest.readBroadcastIds = db.broadcasts.map(b => b.id);
      writeDb(db);
    }
    const data = getCombinedNotifications(db, actor);
    return sendJson(res, 200, { status: 'success', notifications: data.items, unreadCount: data.unreadCount });
  }

  // 6. READINGS HISTORY
  if (pathname === '/api/readings' && req.method === 'GET') {
    if (actor.type !== 'member') return sendJson(res, 200, { status: 'success', readings: [] });
    const readings = sanitizeReadings(db.readings.filter(r => r.username === actor.member.username));
    return sendJson(res, 200, { status: 'success', readings });
  }

  if (pathname === '/api/readings/save' && req.method === 'POST') {
    const body = await readJsonBody(req);
    if (actor.type === 'guest') {
      if (body.consumeChat && (actor.guest.chatRemaining || 0) > 0) {
        actor.guest.chatRemaining -= 1;
        writeDb(db);
      }
      return sendJson(res, 200, { status: 'success', chatRemaining: actor.guest.chatRemaining || 0 });
    }
    if (actor.type !== 'member') return sendJson(res, 401, { status: 'error' });

    const id = String(body.id || ('rd_' + crypto.randomBytes(8).toString('hex')));
    let rec = db.readings.find(r => r.id === id && r.username === actor.member.username);
    if (!rec) {
      rec = {
        id,
        username: actor.member.username,
        question: String(body.question || '').slice(0, 3000),
        spreadId: String(body.spreadId || 'time'),
        spreadName: String(body.spreadName || 'Dòng thời gian'),
        vibe: String(body.vibe || 'rot'),
        cards: Array.isArray(body.cards) ? body.cards.slice(0, 4) : [],
        readingResult: String(body.readingResult || ''),
        followupHistory: Array.isArray(body.followupHistory) ? body.followupHistory : [],
        chatRemaining: Number(body.chatRemaining) || 0,
        pinned: false,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString()
      };
      db.readings.unshift(rec);
      pruneMemberReadings(db, actor.member.username);
    } else {
      if (typeof body.readingResult === 'string' && body.readingResult) rec.readingResult = body.readingResult;
      if (Array.isArray(body.followupHistory)) rec.followupHistory = body.followupHistory;
      if (body.consumeChat && (rec.chatRemaining || 0) > 0) rec.chatRemaining -= 1;
      rec.updatedAt = new Date().toISOString();
    }
    writeDb(db);
    return sendJson(res, 200, {
      status: 'success',
      reading: rec,
      readings: sanitizeReadings(db.readings.filter(r => r.username === actor.member.username))
    });
  }

  if (pathname === '/api/readings/pin' && req.method === 'POST') {
    if (actor.type !== 'member') return sendJson(res, 401, { status: 'error' });
    const body = await readJsonBody(req);
    const rec = db.readings.find(r => r.id === String(body.id || '') && r.username === actor.member.username);
    if (!rec) return sendJson(res, 404, { status: 'error', message: 'Không tìm thấy trải bài.' });
    rec.pinned = Boolean(body.pinned);
    rec.updatedAt = new Date().toISOString();
    pruneMemberReadings(db, actor.member.username);
    writeDb(db);
    return sendJson(res, 200, { status: 'success', readings: sanitizeReadings(db.readings.filter(r => r.username === actor.member.username)) });
  }

  if (pathname === '/api/readings/delete' && req.method === 'POST') {
    if (actor.type !== 'member') return sendJson(res, 401, { status: 'error' });
    const body = await readJsonBody(req);
    const id = String(body.id || '');
    db.readings = db.readings.filter(r => !(r.id === id && r.username === actor.member.username));
    writeDb(db);
    return sendJson(res, 200, { status: 'success', readings: sanitizeReadings(db.readings.filter(r => r.username === actor.member.username)) });
  }

  // 7. MXH CỦA RÓT (SHARE FREE / READING, EDIT, UNSHARE, LIKE, COMMENT, MARK SEEN)
  if (pathname === '/api/social/feed' && req.method === 'GET') {
    return sendJson(res, 200, {
      status: 'success',
      unreadCount: countSocialUnread(db, actor),
      posts: formatSocialFeed(db, actor)
    });
  }

  if (pathname === '/api/social/mark-seen' && req.method === 'POST') {
    const body = await readJsonBody(req);
    const postIds = Array.isArray(body.postIds) ? body.postIds.map(String) : [String(body.postId || '')];
    const validIds = postIds.filter(id => db.socialPosts.some(p => p.id === id));
    if (validIds.length && (actor.type === 'member' || actor.type === 'guest')) {
      const target = actor.type === 'member' ? actor.member : actor.guest;
      target.seenSocialIds ||= [];
      const set = new Set(target.seenSocialIds);
      for (const id of validIds) set.add(id);
      target.seenSocialIds = [...set].slice(-300);
      writeDb(db);
    }
    return sendJson(res, 200, {
      status: 'success',
      unreadCount: countSocialUnread(db, actor),
      posts: formatSocialFeed(db, actor)
    });
  }

  if (pathname === '/api/social/share' && req.method === 'POST') {
    if (actor.type !== 'member') {
      return sendJson(res, 401, { status: 'error', code: 'AUTH_REQUIRED', message: 'Cần đăng nhập tài khoản để đăng bài lên MXH Rót.' });
    }
    const body = await readJsonBody(req);
    const readingId = body.readingId ? String(body.readingId) : null;
    const shareMode = body.shareMode === 'free' ? 'free' : (body.shareMode === 'prediction' ? 'prediction' : 'all');
    const title = String(body.title || '').trim().slice(0, 140);
    const question = String(body.question || '').trim().slice(0, 3000);
    const readingResult = String(body.readingResult || '').trim().slice(0, 15000);
    const predictionText = String(body.predictionText || '').trim().slice(0, 4000);

    if (shareMode === 'free') {
      if (!title && !readingResult) {
        return sendJson(res, 400, { status: 'error', message: 'Hãy nhập tiêu đề hoặc nội dung bài viết.' });
      }
    } else if (!question || (!readingResult && !predictionText)) {
      return sendJson(res, 400, { status: 'error', message: 'Thiếu nội dung trải bài để chia sẻ.' });
    }

    if (readingId && db.socialPosts.some(p => p.readingId === readingId && p.authorUsername === actor.member.username)) {
      return sendJson(res, 200, {
        status: 'success',
        alreadyShared: true,
        unreadCount: countSocialUnread(db, actor),
        posts: formatSocialFeed(db, actor)
      });
    }

    const post = {
      id: 'post_' + crypto.randomBytes(8).toString('hex'),
      readingId,
      authorUsername: actor.member.username,
      authorName: actor.member.displayName || actor.member.username,
      title: title || (shareMode === 'free' ? 'Chia sẻ từ thành viên' : ''),
      question: shareMode === 'free' ? '' : question,
      spreadName: shareMode === 'free' ? 'Bài viết cộng đồng' : String(body.spreadName || 'Trải bài Tarot'),
      vibe: String(body.vibe || 'rot'),
      shareMode,
      cards: shareMode === 'free' ? [] : (Array.isArray(body.cards) ? body.cards.slice(0, 4) : []),
      readingResult: shareMode === 'prediction' ? '' : readingResult,
      predictionText: shareMode === 'free' ? '' : predictionText,
      likes: [],
      comments: [],
      createdAt: new Date().toISOString()
    };
    db.socialPosts.unshift(post);
    writeDb(db);
    return sendJson(res, 200, {
      status: 'success',
      postId: post.id,
      unreadCount: countSocialUnread(db, actor),
      posts: formatSocialFeed(db, actor)
    });
  }

  if (pathname === '/api/social/edit' && req.method === 'POST') {
    if (actor.type !== 'member') return sendJson(res, 401, { status: 'error', code: 'AUTH_REQUIRED' });
    const body = await readJsonBody(req);
    const post = db.socialPosts.find(p => p.id === String(body.postId || '') && p.authorUsername === actor.member.username);
    if (!post) return sendJson(res, 404, { status: 'error', message: 'Không tìm thấy bài của bạn.' });
    if (typeof body.title === 'string') post.title = body.title.trim().slice(0, 140);
    if (post.shareMode === 'free' && typeof body.readingResult === 'string') {
      post.readingResult = body.readingResult.trim().slice(0, 15000);
    }
    writeDb(db);
    return sendJson(res, 200, { status: 'success', unreadCount: countSocialUnread(db, actor), posts: formatSocialFeed(db, actor) });
  }

  if (pathname === '/api/social/unshare' && req.method === 'POST') {
    if (actor.type !== 'member') return sendJson(res, 401, { status: 'error', code: 'AUTH_REQUIRED' });
    const body = await readJsonBody(req);
    const postId = String(body.postId || '');
    db.socialPosts = db.socialPosts.filter(p => !(p.id === postId && p.authorUsername === actor.member.username));
    writeDb(db);
    return sendJson(res, 200, { status: 'success', unreadCount: countSocialUnread(db, actor), posts: formatSocialFeed(db, actor) });
  }

  if (pathname === '/api/social/like' && req.method === 'POST') {
    if (actor.type !== 'member') {
      return sendJson(res, 401, { status: 'error', code: 'AUTH_REQUIRED', message: 'Hãy đăng nhập để thả tim bài chia sẻ.' });
    }
    const body = await readJsonBody(req);
    const post = db.socialPosts.find(p => p.id === String(body.postId || ''));
    if (!post) return sendJson(res, 404, { status: 'error', message: 'Không tìm thấy bài chia sẻ.' });
    post.likes ||= [];
    const idx = post.likes.indexOf(actor.member.username);
    if (idx >= 0) post.likes.splice(idx, 1);
    else {
      post.likes.push(actor.member.username);
      if (post.authorUsername !== actor.member.username && db.members[post.authorUsername]) {
        pushMemberNotification(
          db.members[post.authorUsername],
          'Lượt thích mới trên MXH Rót',
          `${actor.member.displayName || actor.member.username} đã thích bài "${post.title || post.question || 'chia sẻ của bạn'}".`,
          'social'
        );
      }
    }
    actor.member.seenSocialIds ||= [];
    if (!actor.member.seenSocialIds.includes(post.id)) actor.member.seenSocialIds.push(post.id);
    writeDb(db);
    return sendJson(res, 200, { status: 'success', unreadCount: countSocialUnread(db, actor), posts: formatSocialFeed(db, actor) });
  }

  if (pathname === '/api/social/comment' && req.method === 'POST') {
    if (actor.type !== 'member') {
      return sendJson(res, 401, { status: 'error', code: 'AUTH_REQUIRED', message: 'Hãy đăng nhập để bình luận.' });
    }
    const body = await readJsonBody(req);
    const post = db.socialPosts.find(p => p.id === String(body.postId || ''));
    if (!post) return sendJson(res, 404, { status: 'error', message: 'Không tìm thấy bài chia sẻ.' });
    const text = String(body.text || '').trim().slice(0, 600);
    if (!text) return sendJson(res, 400, { status: 'error', message: 'Bạn chưa nhập bình luận.' });
    post.comments ||= [];
    post.comments.push({
      id: 'cmt_' + crypto.randomBytes(6).toString('hex'),
      authorUsername: actor.member.username,
      authorName: actor.member.displayName || actor.member.username,
      text,
      createdAt: new Date().toISOString()
    });
    if (post.authorUsername !== actor.member.username && db.members[post.authorUsername]) {
      pushMemberNotification(
        db.members[post.authorUsername],
        'Bình luận mới trên MXH Rót',
        `${actor.member.displayName || actor.member.username}: "${text.slice(0, 80)}"`,
        'social'
      );
    }
    actor.member.seenSocialIds ||= [];
    if (!actor.member.seenSocialIds.includes(post.id)) actor.member.seenSocialIds.push(post.id);
    writeDb(db);
    return sendJson(res, 200, { status: 'success', unreadCount: countSocialUnread(db, actor), posts: formatSocialFeed(db, actor) });
  }

  // 8. PAYOS ORDERS (Hỗ trợ Guest 5k, Member min 2k + thưởng quay, Gói VIP 99k, Gói VUA 499k)
  if (pathname === '/api/payos/create' && req.method === 'POST') {
    const body = await readJsonBody(req);
    const special = SPECIAL_PACKAGES[body.packageId];
    let amount, tokens, bonusSpins, grantTier = null, days = 0, pkgLabel = '';

    if (special) {
      if (actor.type !== 'member') {
        return sendJson(res, 401, {
          status: 'error',
          code: 'AUTH_REQUIRED',
          message: `Gói ${special.id === 'king499' ? 'VUA' : 'VIP'} yêu cầu tài khoản thành viên để kích hoạt đặc quyền 1 tháng.`
        });
      }
      amount = special.amount;
      tokens = special.tokens;
      bonusSpins = special.bonusSpins;
      grantTier = special.grantTier;
      days = special.days;
      pkgLabel = special.name;
    } else {
      amount = Number(body.amount);
      if (!Number.isFinite(amount) && body.packageId === 'quick5') amount = 5000;
      if (actor.type !== 'member') {
        if (amount !== 5000) {
          return sendJson(res, 401, {
            status: 'error',
            code: 'AUTH_REQUIRED',
            message: 'Chế độ Xem nhanh chỉ cho nạp đúng 5.000đ (1 câu hỏi). Tạo tài khoản để nạp tự do từ 2.000đ!'
          });
        }
        tokens = 5;
        bonusSpins = 0;
        pkgLabel = 'Xem nhanh · 5 Token';
      } else {
        if (!Number.isInteger(amount) || amount < MIN_TOPUP_VND || amount > MAX_TOPUP_VND || amount % 1000 !== 0) {
          return sendJson(res, 400, { status: 'error', message: 'Số tiền nạp cần là bội số 1.000đ và tối thiểu 2.000đ.' });
        }
        tokens = Math.floor(amount / 1000);
        bonusSpins = calcSpinBonusForAmount(amount);
        pkgLabel = `${tokens} Token` + (bonusSpins ? ` (+${bonusSpins} quay)` : '');
      }
    }

    const orderCode = Number(String(Date.now()).slice(-9));
    const description = 'ROT' + String(orderCode).slice(-5);

    if (body.previewDemo === true) {
      db.orders[String(orderCode)] = {
        orderCode: String(orderCode),
        mode: actor.type === 'member' ? 'member' : 'guest',
        username: actor.type === 'member' ? actor.member.username : null,
        guestId: actor.type === 'guest' ? actor.guestId : null,
        packageId: special ? special.id : (actor.type === 'member' ? 'custom' : 'quick5'),
        pkgLabel,
        tokens,
        bonusSpins,
        grantTier,
        days,
        amount,
        status: 'PENDING',
        credited: false,
        isDemo: true,
        createdAt: new Date().toISOString()
      };
      writeDb(db);
      return sendJson(res, 200, {
        status: 'success',
        orderCode: String(orderCode),
        pkgLabel,
        amount,
        tokens,
        bonusSpins,
        grantTier,
        description,
        isDemo: true
      });
    }

    const cfg = readPayosConfig();
    if (!cfg || !cfg.clientId || !cfg.apiKey || !cfg.checksumKey) {
      return sendJson(res, 500, { status: 'error', message: 'Thiếu cấu hình payos.local.json trên server local.' });
    }

    const returnUrl = 'http://127.0.0.1:' + (process.env.PORT || 4182) + '/';
    const cancelUrl = returnUrl;
    const signStr = `amount=${amount}&cancelUrl=${cancelUrl}&description=${description}&orderCode=${orderCode}&returnUrl=${returnUrl}`;
    const signature = hmacSha256(signStr, cfg.checksumKey);

    const apiRes = await fetch('https://api-merchant.payos.vn/v2/payment-requests', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-client-id': cfg.clientId, 'x-api-key': cfg.apiKey },
      body: JSON.stringify({ orderCode, amount, description, returnUrl, cancelUrl, signature })
    });
    const json = await apiRes.json();
    if (json.code !== '00' || !json.data || !json.data.qrCode) {
      return sendJson(res, 400, { status: 'error', code: json.code, message: json.desc || 'Không tạo được đơn PayOS.' });
    }

    db.orders[String(orderCode)] = {
      orderCode: String(orderCode),
      mode: actor.type === 'member' ? 'member' : 'guest',
      username: actor.type === 'member' ? actor.member.username : null,
      guestId: actor.type === 'guest' ? actor.guestId : null,
      packageId: special ? special.id : (actor.type === 'member' ? 'custom' : 'quick5'),
      pkgLabel,
      tokens,
      bonusSpins,
      grantTier,
      days,
      amount,
      status: 'PENDING',
      credited: false,
      createdAt: new Date().toISOString()
    };
    writeDb(db);

    const bin = String(json.data.bin || '');
    const bankName = BIN_BANKS[bin] || (bin ? 'Ngân hàng (' + bin + ')' : 'Ngân hàng liên kết');
    const qrImageUrl = `https://api.qrserver.com/v1/create-qr-code/?size=240x240&margin=10&data=${encodeURIComponent(json.data.qrCode)}`;
    return sendJson(res, 200, {
      status: 'success',
      orderCode: String(orderCode),
      pkgLabel,
      amount,
      tokens,
      bonusSpins,
      grantTier,
      description: json.data.description,
      bin,
      bankName,
      accountNumber: json.data.accountNumber,
      accountName: json.data.accountName,
      qrCode: json.data.qrCode,
      qrImageUrl,
      checkoutUrl: json.data.checkoutUrl
    });
  }

  if (pathname === '/api/payos/status' && req.method === 'GET') {
    const orderCode = String(urlObj.searchParams.get('orderCode') || '');
    if (!/^\d+$/.test(orderCode)) return sendJson(res, 400, { status: 'error', message: 'orderCode không hợp lệ.' });
    const order = db.orders[orderCode];
    if (order?.credited) {
      return sendJson(res, 200, {
        status: 'PAID',
        addedTokens: order.tokens,
        addedBonusSpins: order.bonusSpins || 0,
        grantTier: order.grantTier || null,
        ...buildPublicState(db, actor)
      });
    }
    if (order?.isDemo) return sendJson(res, 200, { status: order.status });

    const cfg = readPayosConfig();
    if (!cfg) return sendJson(res, 500, { status: 'error', message: 'Thiếu payos.local.json' });

    const apiRes = await fetch(`https://api-merchant.payos.vn/v2/payment-requests/${encodeURIComponent(orderCode)}`, {
      headers: { 'x-client-id': cfg.clientId, 'x-api-key': cfg.apiKey }
    });
    const json = await apiRes.json();
    if (json.code !== '00' || !json.data) {
      return sendJson(res, 400, { status: 'error', code: json.code, message: json.desc || 'Không kiểm tra được trạng thái.' });
    }
    if (json.data.status === 'PAID') {
      if (order) creditOrder(db, order);
      writeDb(db);
      return sendJson(res, 200, {
        status: 'PAID',
        addedTokens: order?.tokens || 0,
        addedBonusSpins: order?.bonusSpins || 0,
        grantTier: order?.grantTier || null,
        ...buildPublicState(db, actor)
      });
    }
    return sendJson(res, 200, { status: json.data.status || 'PENDING' });
  }

  if (pathname === '/api/payos/demo-confirm' && req.method === 'POST') {
    const body = await readJsonBody(req);
    const orderCode = String(body.orderCode || '');
    const order = db.orders[orderCode];
    if (!order || !order.isDemo) return sendJson(res, 404, { status: 'error', message: 'Không tìm thấy đơn xem thử.' });
    creditOrder(db, order);
    writeDb(db);
    return sendJson(res, 200, {
      status: 'PAID',
      addedTokens: order.tokens,
      addedBonusSpins: order.bonusSpins || 0,
      grantTier: order.grantTier || null,
      ...buildPublicState(db, actor)
    });
  }

  if (pathname === '/api/payos/cancel' && req.method === 'POST') {
    const body = await readJsonBody(req);
    const orderCode = String(body.orderCode || '');
    if (!/^\d+$/.test(orderCode)) return sendJson(res, 400, { status: 'error' });
    const order = db.orders[orderCode];
    if (order && !order.credited) {
      order.status = 'CANCELLED';
      writeDb(db);
    }
    const cfg = readPayosConfig();
    if (cfg && !order?.isDemo) {
      await fetch(`https://api-merchant.payos.vn/v2/payment-requests/${encodeURIComponent(orderCode)}/cancel`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-client-id': cfg.clientId, 'x-api-key': cfg.apiKey },
        body: JSON.stringify({ cancellationReason: 'Khach doi goi hoac dong popup' })
      }).catch(() => {});
    }
    return sendJson(res, 200, { status: 'CANCELLED' });
  }

  // 9. ADMIN PANEL APIS (/api/admin/...)
  if (pathname === '/api/admin/login' && req.method === 'POST') {
    const body = await readJsonBody(req);
    const pass = String(body.password || '');
    if (!pass || pass !== getAdminPassword()) {
      return sendJson(res, 401, { status: 'error', message: 'Mật khẩu Admin không đúng.' });
    }
    const adminToken = 'adm_' + crypto.randomBytes(24).toString('hex');
    db.adminSessions[adminToken] = { expiresAt: Date.now() + 7 * DAY_MS, createdAt: new Date().toISOString() };
    writeDb(db);
    return sendJson(res, 200, { status: 'success', adminToken });
  }

  if (pathname.startsWith('/api/admin/')) {
    if (!isAdminAuthorized(req, db)) {
      return sendJson(res, 401, { status: 'error', code: 'ADMIN_AUTH_REQUIRED', message: 'Phiên Admin hết hạn hoặc chưa đăng nhập.' });
    }

    if (pathname === '/api/admin/overview' && req.method === 'GET') {
      const members = Object.values(db.members).map(m => ({
        username: m.username,
        displayName: m.displayName || m.username,
        tokens: m.tokens || 0,
        tier: getMemberTier(m),
        vipUntil: Number(m.vipUntil) || 0,
        kingUntil: Number(m.kingUntil) || 0,
        welcomeSpins: Number(m.welcomeSpins ?? m.freeSpins ?? 0) || 0,
        bonusSpins: Number(m.bonusSpins) || 0,
        banned: Boolean(m.banned),
        createdAt: m.createdAt
      }));
      const orders = Object.values(db.orders).sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
      const paidRevenue = orders.filter(o => o.credited && !o.isDemo).reduce((s, o) => s + (Number(o.amount) || 0), 0);
      const totalTokens = members.reduce((s, m) => s + m.tokens, 0);
      return sendJson(res, 200, {
        status: 'success',
        stats: {
          memberCount: members.length,
          totalTokens,
          paidRevenue,
          socialPostCount: db.socialPosts.length,
          orderCount: orders.length
        },
        members,
        promoCodes: Object.values(db.promoCodes),
        orders: orders.slice(0, 100),
        socialPosts: formatSocialFeed(db, { type: 'anonymous' }),
        broadcasts: db.broadcasts.slice().reverse(),
        spinLogs: db.spinLogs.slice(0, 50)
      });
    }

    if (pathname === '/api/admin/member/update' && req.method === 'POST') {
      const body = await readJsonBody(req);
      const username = normalizeUsername(body.username);
      const m = db.members[username];
      if (!m) return sendJson(res, 404, { status: 'error', message: 'Không tìm thấy tài khoản.' });

      if (body.deleteMember) {
        delete db.members[username];
        for (const k of Object.keys(db.sessions)) if (db.sessions[k].username === username) delete db.sessions[k];
        db.readings = db.readings.filter(r => r.username !== username);
        db.socialPosts = db.socialPosts.filter(p => p.authorUsername !== username);
        writeDb(db);
        return sendJson(res, 200, { status: 'success' });
      }

      if (Number.isFinite(Number(body.deltaTokens)) && Number(body.deltaTokens) !== 0) {
        const dt = Math.trunc(Number(body.deltaTokens));
        m.tokens = Math.max(0, (m.tokens || 0) + dt);
        pushMemberNotification(m, 'Cập nhật số dư từ Admin', `Admin đã ${dt >= 0 ? 'cộng +' : 'trừ '}${dt} Token vào ví của bạn.`, 'admin');
      }
      if (Number.isFinite(Number(body.deltaSpins)) && Number(body.deltaSpins) !== 0) {
        const ds = Math.trunc(Number(body.deltaSpins));
        m.bonusSpins = Math.max(0, (Number(m.bonusSpins) || 0) + ds);
        pushMemberNotification(m, 'Cập nhật lượt quay từ Admin', `Admin đã ${ds >= 0 ? 'cộng +' : 'trừ '}${ds} lượt Vòng quay may mắn.`, 'admin');
      }
      if (body.tier === 'none') {
        m.vipUntil = 0; m.kingUntil = 0;
      } else if (body.tier === 'vip') {
        const days = Math.max(1, Number(body.days) || 30);
        m.vipUntil = Date.now() + days * DAY_MS;
        pushMemberNotification(m, 'Cấp quyền VIP', `Admin đã kích hoạt danh hiệu VIP ${days} ngày cho bạn!`, 'vip');
      } else if (body.tier === 'king') {
        const days = Math.max(1, Number(body.days) || 30);
        m.kingUntil = Date.now() + days * DAY_MS;
        pushMemberNotification(m, 'Cấp quyền VUA', `Admin đã kích hoạt danh hiệu VUA ${days} ngày cho bạn!`, 'king');
      }
      if (typeof body.banned === 'boolean') m.banned = body.banned;

      writeDb(db);
      return sendJson(res, 200, { status: 'success' });
    }

    if (pathname === '/api/admin/code/create' && req.method === 'POST') {
      const body = await readJsonBody(req);
      const code = String(body.code || '').trim().toUpperCase();
      const tokens = Math.trunc(Number(body.tokens) || 0);
      const maxUses = Math.max(0, Math.trunc(Number(body.maxUses) || 0));
      const note = String(body.note || '').trim().slice(0, 120) || `Quà tặng ${tokens} Token`;
      if (!/^[A-Z0-9_-]{3,24}$/.test(code) || tokens < 1) {
        return sendJson(res, 400, { status: 'error', message: 'Mã code (3-24 ký tự A-Z, 0-9) và số Token >= 1.' });
      }
      db.promoCodes[code] = { code, tokens, note, maxUses, usedCount: 0, createdAt: new Date().toISOString() };
      writeDb(db);
      return sendJson(res, 200, { status: 'success', promoCode: db.promoCodes[code] });
    }

    if (pathname === '/api/admin/code/delete' && req.method === 'POST') {
      const body = await readJsonBody(req);
      const code = String(body.code || '').trim().toUpperCase();
      delete db.promoCodes[code];
      writeDb(db);
      return sendJson(res, 200, { status: 'success' });
    }

    if (pathname === '/api/admin/notify' && req.method === 'POST') {
      const body = await readJsonBody(req);
      const title = String(body.title || '').trim().slice(0, 100) || 'Thông báo từ Ta Văn Rót';
      const text = String(body.text || '').trim().slice(0, 1000);
      const targetUser = normalizeUsername(body.username || '');
      if (!text) return sendJson(res, 400, { status: 'error', message: 'Chưa nhập nội dung thông báo.' });

      if (targetUser) {
        if (!db.members[targetUser]) return sendJson(res, 404, { status: 'error', message: 'Không tìm thấy tài khoản nhận.' });
        pushMemberNotification(db.members[targetUser], title, text, 'admin');
      } else {
        db.broadcasts.push({
          id: 'bc_' + crypto.randomBytes(6).toString('hex'),
          title,
          text,
          createdAt: new Date().toISOString()
        });
        if (db.broadcasts.length > 50) db.broadcasts.shift();
      }
      writeDb(db);
      return sendJson(res, 200, { status: 'success' });
    }

    if (pathname === '/api/admin/social/delete' && req.method === 'POST') {
      const body = await readJsonBody(req);
      const postId = String(body.postId || '');
      const commentId = String(body.commentId || '');
      if (commentId) {
        const post = db.socialPosts.find(p => p.id === postId);
        if (post && Array.isArray(post.comments)) {
          post.comments = post.comments.filter(c => c.id !== commentId);
        }
      } else {
        db.socialPosts = db.socialPosts.filter(p => p.id !== postId);
      }
      writeDb(db);
      return sendJson(res, 200, { status: 'success' });
    }

    if (pathname === '/api/admin/broadcast/delete' && req.method === 'POST') {
      const body = await readJsonBody(req);
      db.broadcasts = db.broadcasts.filter(b => b.id !== String(body.id || ''));
      writeDb(db);
      return sendJson(res, 200, { status: 'success' });
    }

    if (pathname === '/api/admin/export-db' && req.method === 'GET') {
      return sendJson(res, 200, { status: 'success', db });
    }

    if (pathname === '/api/admin/import-db' && req.method === 'POST') {
      const body = await readJsonBody(req);
      const imp = body.db;
      if (!imp || typeof imp !== 'object') return sendJson(res, 400, { status: 'error', message: 'Dữ liệu DB JSON không hợp lệ.' });
      if (imp.members) Object.assign(db.members, imp.members);
      if (imp.sessions) Object.assign(db.sessions, imp.sessions);
      if (imp.orders) Object.assign(db.orders, imp.orders);
      if (imp.grants) Object.assign(db.grants, imp.grants);
      if (imp.promoCodes) Object.assign(db.promoCodes, imp.promoCodes);
      if (Array.isArray(imp.readings)) {
        const seenR = new Set(db.readings.map(r => r.id));
        for (const r of imp.readings) if (r?.id && !seenR.has(r.id)) db.readings.push(r);
      }
      if (Array.isArray(imp.socialPosts)) {
        const seenP = new Set(db.socialPosts.map(p => p.id));
        for (const p of imp.socialPosts) if (p?.id && !seenP.has(p.id)) db.socialPosts.push(p);
      }
      if (Array.isArray(imp.spinLogs) && !db.spinLogs.length) db.spinLogs = imp.spinLogs;
      if (Array.isArray(imp.broadcasts)) {
        const seenB = new Set(db.broadcasts.map(b => b.id));
        for (const b of imp.broadcasts) if (b?.id && !seenB.has(b.id)) db.broadcasts.push(b);
      }
      writeDb(db);
      return sendJson(res, 200, { status: 'success', memberCount: Object.keys(db.members).length, postCount: db.socialPosts.length });
    }
  }

  return sendJson(res, 404, { status: 'error', message: 'API not found' });
}

http.createServer((req, res) => {
  let urlObj, pathname;
  try {
    urlObj = new URL(req.url, 'http://localhost');
    pathname = decodeURIComponent(urlObj.pathname);
  } catch { res.writeHead(400).end(); return; }

  if (pathname.startsWith('/api/')) {
    handleApi(req, res, pathname, urlObj).catch(err => sendJson(res, 500, { status: 'error', message: err.message }));
    return;
  }

  if (pathname === '/admin' || pathname === '/admin.html') pathname = '/admin/index.html';
  else if (pathname.endsWith('/')) pathname += 'index.html';

  const file = path.resolve(root, '.' + pathname);
  const relative = path.relative(root, file);
  const firstSegment = relative.split(path.sep)[0];
  if (!file.startsWith(root + path.sep) || relative.split(path.sep).some(part => part.startsWith('.'))
      || ['tests', 'artifacts', 'apps-script', 'data'].includes(firstSegment)
      || file.endsWith('.cjs') || relative === 'payos.local.json') { res.writeHead(403).end(); return; }
  fs.stat(file, (statErr, stat) => {
    if (statErr || !stat.isFile()) { res.writeHead(404).end(); return; }
    const ext = path.extname(file);
    const mime = types[ext] || 'application/octet-stream';
    const isMediaOrFont = ['.png', '.ttf', '.woff2', '.svg'].includes(ext) || firstSegment === 'vendor';
    const cacheControl = ext === '.html' ? 'no-store' : (isMediaOrFont ? 'public, max-age=3600' : 'public, max-age=120');
    const acceptsGzip = /\bgzip\b/i.test(String(req.headers['accept-encoding'] || ''));

    if (acceptsGzip && COMPRESSIBLE_EXTS.has(ext) && stat.size >= 1024) {
      const cached = staticGzipCache.get(file);
      if (cached && cached.mtimeMs === stat.mtimeMs) {
        res.writeHead(200, { 'Content-Type': mime, 'Content-Encoding': 'gzip', 'Cache-Control': cacheControl, 'Vary': 'Accept-Encoding' });
        res.end(cached.buf);
        return;
      }
      fs.readFile(file, (error, data) => {
        if (error) { res.writeHead(404).end(); return; }
        const gz = zlib.gzipSync(data, { level: 6 });
        staticGzipCache.set(file, { mtimeMs: stat.mtimeMs, buf: gz });
        res.writeHead(200, { 'Content-Type': mime, 'Content-Encoding': 'gzip', 'Cache-Control': cacheControl, 'Vary': 'Accept-Encoding' });
        res.end(gz);
      });
      return;
    }

    fs.readFile(file, (error, data) => {
      if (error) { res.writeHead(404).end(); return; }
      res.writeHead(200, { 'Content-Type': mime, 'Cache-Control': cacheControl });
      res.end(data);
    });
  });
}).listen(Number(process.env.PORT || 4182), '127.0.0.1', function () {
  console.log('Ta Văn Rót V2: http://127.0.0.1:' + this.address().port + '/  |  Admin: http://127.0.0.1:' + this.address().port + '/admin');
});
