// Dữ liệu demo cho tài khoản dvan (TimeTribe). Chạy bằng mongosh, đang đứng ở database timetribe:
//
//   mongosh "mongodb+srv://<user>:<password>@<cluster>.mongodb.net/timetribe" --file demo_data.js
//
// hoặc dán toàn bộ file vào tab _MONGOSH của MongoDB Compass (gõ `use timetribe` trước).
//
// Script chạy lại bao nhiêu lần cũng được: lần nào cũng xoá dữ liệu demo cũ (theo id cố định) rồi
// tạo lại, ngày giờ tính lại theo hôm nay. Không đụng tới tài khoản thật nào khác ngoài dvan.
//
// Tạo ra:
//   - 8 tài khoản ở 5 múi giờ, mật khẩu chung 123456, mỗi người có lịch cá nhân 7 ngày trước tới 14 ngày sau
//   - 3 nhóm: dvan là trưởng nhóm "Đồ án Capstone", phó nhóm "CLB Cầu lông Vancouver",
//     thành viên "Team Marketing Global"; mỗi nhóm 3 hoạt động (quá khứ, ngày mai, 3 ngày nữa)
//   - 2 lịch mẫu của dvan, 1 cái có mã chia sẻ FALLWK26
//   - lịch cá nhân của dvan từ 5 ngày trước tới 7 ngày sau (có lịch đã qua, đang diễn ra, sắp tới)
//   - vài thông báo cho dvan; ngày tạo tài khoản dvan lùi về 60 ngày trước

const ME = "1f18bca0-a32d-4a10-a7a9-e3c60cc67b85"; // tài khoản dvan
const ME_TZ = "America/Vancouver";
const PASSWORD_HASH = "$2a$10$gu5v4Qz9m/0wuBdX8cQ0z.zsyl407s13Ki9YD6oIN6TeRjR6Dcw3K"; // bcrypt của "123456"

const U = {
  minh: { id: "37caeb2f-08d0-4dfa-944a-7e0c67b8931c", nick: "Minh Trần", email: "minh.tran@timetribe.app", tz: "Asia/Ho_Chi_Minh", lang: "vi" },
  linh: { id: "58f3911b-9996-4890-8ab1-b1567f4759ef", nick: "Linh Phạm", email: "linh.pham@timetribe.app", tz: "Asia/Ho_Chi_Minh", lang: "vi" },
  hana: { id: "2bd99538-2c2c-4270-9482-2a6f6dde4eb7", nick: "Hana Sato", email: "hana.sato@timetribe.app", tz: "Asia/Tokyo", lang: "en" },
  khoa: { id: "0e0f26f2-279a-4192-8c6f-801e1bb45dbe", nick: "Khoa Đỗ", email: "khoa.do@timetribe.app", tz: "Europe/London", lang: "vi" },
  vy: { id: "8ad9d09d-ce8f-49b3-ac1d-fa6cb5816d2c", nick: "Vy Ngô", email: "vy.ngo@timetribe.app", tz: "Australia/Sydney", lang: "vi" },
  david: { id: "4b459bb2-5164-492c-849d-a28c7a0ce417", nick: "David Nguyen", email: "david.nguyen@timetribe.app", tz: "America/Vancouver", lang: "en" },
  emily: { id: "ccad9a6d-f0b5-49ec-8f86-f560aa1fb18b", nick: "Emily Chen", email: "emily.chen@timetribe.app", tz: "America/Vancouver", lang: "en" },
  ryan: { id: "25528fbf-4e8a-44e1-9666-7075a64b8ec9", nick: "Ryan Park", email: "ryan.park@timetribe.app", tz: "America/Vancouver", lang: "en" },
};
const T = {
  caps: { id: "f9b2fceb-535e-4b15-acce-7fc42b131a4c", name: "Đồ án Capstone", code: "CAPSTN26" },
  bad: { id: "71ecb6e8-c84a-4c89-97bf-66488693e433", name: "CLB Cầu lông Vancouver", code: "BADMNT26" },
  mkt: { id: "428ccf2e-79c7-4862-a0eb-63798a73fd48", name: "Team Marketing Global", code: "MKTGLB26" },
};
const TPL = { fall: "abf4422f-63ef-4d98-9b95-3e34ffa3b820", gym: "83228782-338c-48cc-b184-4483f3873fdc" };

// ---------- tiện ích ngày giờ ----------
const now = new Date();
const DAY = 86400000;
const ago = (days, hours = 0) => new Date(now.getTime() - days * DAY - hours * 3600000);
// UUID v4 ngẫu nhiên (không phụ thuộc phiên bản mongosh)
const uid = () =>
  "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    return (c === "x" ? r : (r & 0x3) | 0x8).toString(16);
  });

// Ngày hôm nay (YYYY-MM-DD) theo một múi giờ
function todayIn(tz) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
}
function addDays(d, n) {
  const t = new Date(d + "T00:00:00Z");
  t.setUTCDate(t.getUTCDate() + n);
  return t.toISOString().slice(0, 10);
}
// 1 = thứ Hai ... 7 = Chủ nhật
function weekday(d) {
  const w = new Date(d + "T00:00:00Z").getUTCDay();
  return w === 0 ? 7 : w;
}
const sec = (hm) => hm + ":00";

// Độ lệch UTC (giờ) dùng để đổi giờ hoạt động nhóm ra UTC. Ghi cứng thay vì hỏi Intl vì bản mongosh cũ
// có dữ liệu múi giờ cũ: từ 11/2026 British Columbia giữ giờ mùa hè quanh năm (UTC-7), server dùng dữ liệu
// mới nhất nên cũng tính UTC-7. London tháng 11 là UTC+0.
const UTC_OFFSET = { "America/Vancouver": -7, "Europe/London": 0 };
const toUtc = (d, hm, tz) => new Date(new Date(d + "T" + hm + ":00Z").getTime() - UTC_OFFSET[tz] * 3600000);

// ---------- xoá dữ liệu demo cũ ----------
const otherIds = Object.values(U).map((u) => u.id);
const tribeIds = Object.values(T).map((t) => t.id);
const tplIds = Object.values(TPL);
const oldBlocks = db.tribe_blocks.find({ tribe_id: { $in: tribeIds } }, { _id: 1 }).toArray().map((b) => b._id);
db.tribe_block_attendance.deleteMany({ $or: [{ tribe_block_id: { $in: oldBlocks } }, { user_id: { $in: otherIds } }] });
db.tribe_blocks.deleteMany({ tribe_id: { $in: tribeIds } });
db.tribe_attendees.deleteMany({ $or: [{ tribe_id: { $in: tribeIds } }, { user_id: { $in: otherIds } }] });
db.tribes.deleteMany({ _id: { $in: tribeIds } });
db.template_blocks.deleteMany({ template_id: { $in: tplIds } });
db.templates.deleteMany({ _id: { $in: tplIds } });
db.timeblocks.deleteMany({ $or: [{ user_id: { $in: otherIds } }, { user_id: ME, demo: true }] });
db.notifications.deleteMany({ $or: [{ user_id: { $in: otherIds } }, { user_id: ME, demo: true }] });
db.user_tokens.deleteMany({ user_id: { $in: otherIds } });
db.user_securities.deleteMany({ _id: { $in: otherIds } });
db.users.deleteMany({ _id: { $in: otherIds } });

const clash = db.users.findOne({ $or: [{ email: { $in: Object.values(U).map((u) => u.email) } }, { nick_name: { $in: Object.values(U).map((u) => u.nick) } }] });
if (clash) {
  throw new Error("Đã có tài khoản khác dùng email/tên " + clash.email + " / " + clash.nick_name + ". Đổi trong script rồi chạy lại.");
}

// ---------- tài khoản dvan: lùi ngày tạo ----------
db.users.updateOne({ _id: ME }, { $set: { created_at: ago(60), updated_at: ago(2) } });

// ---------- 8 tài khoản khác ----------
Object.values(U).forEach((u, i) => {
  const created = ago(55 - i * 4);
  db.users.insertOne({
    _id: u.id, email: u.email, nick_name: u.nick, avatar_url: null, timezone: u.tz, fcm_token: null,
    language: u.lang, timezone_auto: true, created_at: created, updated_at: created,
  });
  db.user_securities.insertOne({
    _id: u.id, role: "customer", auth_provider: "local", password_hash: PASSWORD_HASH, password_changed_at: created,
    is_banned: false, ban_reason: null, delete_at: null, delete_reason: null,
  });
});

// ---------- lịch cá nhân lặp theo thứ của 8 người (giờ địa phương của từng người) ----------
const weekly = {
  minh: { 1: [["Làm việc ở công ty", "08:00", "12:00", "#3A86FF"], ["Làm việc ở công ty", "13:30", "17:30", "#3A86FF"]], 2: [["Làm việc ở công ty", "08:00", "17:30", "#3A86FF"]], 3: [["Làm việc ở công ty", "08:00", "17:30", "#3A86FF"]], 4: [["Làm việc ở công ty", "08:00", "17:30", "#3A86FF"]], 5: [["Họp tổng kết tuần", "14:00", "16:00", "#9B5DE5"]], 6: [["Đá bóng với bạn", "07:00", "09:00", "#00B894"]] },
  linh: { 1: [["Học trên trường", "07:30", "11:30", "#FFB703"]], 2: [["Dạy kèm tiếng Anh", "19:00", "21:00", "#00B894"]], 3: [["Học trên trường", "07:30", "11:30", "#FFB703"], ["Làm đồ án", "14:00", "17:00", "#FF7F50"]], 4: [["Dạy kèm tiếng Anh", "19:00", "21:00", "#00B894"]], 5: [["Học trên trường", "07:30", "11:30", "#FFB703"]] },
  hana: { 1: [["Work at office", "09:00", "18:00", "#0FA3B1"]], 2: [["Work at office", "09:00", "18:00", "#0FA3B1"]], 3: [["Work at office", "09:00", "18:00", "#0FA3B1"]], 4: [["Work at office", "09:00", "18:00", "#0FA3B1"]], 5: [["Work at office", "09:00", "17:00", "#0FA3B1"]], 6: [["Japanese tea class", "10:00", "12:00", "#FF007F"]] },
  khoa: { 1: [["Lecture", "10:00", "12:00", "#3A86FF"]], 2: [["Part-time barista", "08:00", "13:00", "#6C757D"]], 3: [["Lecture", "10:00", "12:00", "#3A86FF"], ["Library", "13:00", "16:00", "#FFB703"]], 4: [["Part-time barista", "08:00", "13:00", "#6C757D"]], 5: [["Football", "18:00", "20:00", "#00B894"]] },
  vy: { 1: [["Thực tập", "09:00", "17:00", "#9B5DE5"]], 2: [["Thực tập", "09:00", "17:00", "#9B5DE5"]], 3: [["Thực tập", "09:00", "17:00", "#9B5DE5"]], 4: [["Thực tập", "09:00", "17:00", "#9B5DE5"]], 6: [["Đi biển Bondi", "08:00", "11:00", "#0FA3B1"]] },
  david: { 1: [["Shift at store", "09:00", "17:00", "#6C757D"]], 2: [["Shift at store", "09:00", "17:00", "#6C757D"]], 3: [["French class", "18:00", "20:00", "#9B5DE5"]], 5: [["Shift at store", "09:00", "13:00", "#6C757D"]] },
  emily: { 1: [["Design studio", "10:00", "15:00", "#FF007F"]], 3: [["Design studio", "10:00", "15:00", "#FF007F"]], 4: [["Yoga", "07:00", "08:00", "#00B894"]], 5: [["Client meeting", "13:00", "14:00", "#3A86FF"]] },
  ryan: { 1: [["Co-op at tech company", "09:00", "17:00", "#3A86FF"]], 2: [["Co-op at tech company", "09:00", "17:00", "#3A86FF"]], 3: [["Co-op at tech company", "09:00", "17:00", "#3A86FF"]], 4: [["Co-op at tech company", "09:00", "17:00", "#3A86FF"]], 5: [["Basketball", "18:00", "19:30", "#FF7F50"]] },
};
let personalCount = 0;
for (const [key, pattern] of Object.entries(weekly)) {
  const u = U[key];
  const today = todayIn(u.tz);
  for (let d = -7; d <= 14; d++) {
    const date = addDays(today, d);
    for (const [task, st, en, color] of pattern[weekday(date)] || []) {
      db.timeblocks.insertOne({
        _id: uid(), user_id: u.id, task, description: null, date, start_time: sec(st), end_time: sec(en),
        color_code: color, repeating_dates: null, remind: 15, created_at: ago(20),
      });
      personalCount++;
    }
  }
}

// ---------- lịch cá nhân của dvan (giờ Vancouver) ----------
// [số ngày so với hôm nay, tên, bắt đầu, kết thúc, màu, nhắc trước, ghi chú]
const myBlocks = [
  [-5, "Học Data Structures", "09:00", "11:00", "#3A86FF", 15, "Phòng B204"],
  [-3, "Làm part-time", "13:00", "17:00", "#FFB703", 30, null],
  [-2, "Tập Gym", "18:00", "19:30", "#FF007F", 15, "Push day"],
  [-1, "Học nhóm ở thư viện", "14:00", "16:00", "#9B5DE5", 15, null],
  [0, "Học Data Structures", "09:00", "11:00", "#3A86FF", 15, "Phòng B204"],
  [0, "Ăn trưa với bạn", "12:00", "13:00", "#00B894", 0, null],
  [0, "Làm part-time", "13:30", "17:30", "#FFB703", 30, null],
  [0, "Tập Gym", "18:00", "19:30", "#FF007F", 15, "Leg day"],
  [0, "Gọi điện cho gia đình", "20:30", "21:00", "#0FA3B1", 5, null],
  [1, "Học Web Development", "10:00", "12:00", "#3A86FF", 15, "Làm bài lab 7"],
  [1, "Đi chợ", "17:00", "18:00", "#00B894", 0, null],
  [2, "Làm part-time", "13:00", "17:00", "#FFB703", 30, null],
  [3, "Tập Gym", "18:00", "19:30", "#FF007F", 15, "Pull day"],
  [4, "Cà phê cuối tuần", "10:00", "11:30", "#9B5DE5", 15, "Với Emily và Ryan"],
  [6, "Ôn thi giữa kỳ", "19:00", "21:00", "#FF7F50", 60, "Chương 5 tới chương 8"],
];
const myToday = todayIn(ME_TZ);
myBlocks.forEach(([d, task, st, en, color, remind, desc]) => {
  db.timeblocks.insertOne({
    _id: uid(), user_id: ME, task, description: desc, date: addDays(myToday, d), start_time: sec(st), end_time: sec(en),
    color_code: color, repeating_dates: null, remind, created_at: ago(Math.max(1, 7 - d)), demo: true,
  });
});

// ---------- 3 nhóm ----------
const members = {
  caps: [[ME, "leader", 40], [U.minh.id, "vice_leader", 39], [U.linh.id, "member", 38], [U.hana.id, "member", 36], [U.khoa.id, "member", 20]],
  bad: [[U.david.id, "leader", 50], [ME, "vice_leader", 45], [U.emily.id, "member", 44], [U.ryan.id, "member", 30]],
  mkt: [[U.khoa.id, "leader", 35], [U.vy.id, "vice_leader", 34], [ME, "member", 33], [U.hana.id, "member", 32], [U.linh.id, "member", 31], [U.emily.id, "member", 25]],
};
const leaderOf = { caps: ME, bad: U.david.id, mkt: U.khoa.id };
for (const [key, t] of Object.entries(T)) {
  db.tribes.insertOne({ _id: t.id, name: t.name, created_by: leaderOf[key], invite_code: t.code, created_at: ago(members[key][0][2]), deleted_at: null });
  members[key].forEach(([userId, role, days]) => {
    db.tribe_attendees.insertOne({ _id: uid(), tribe_id: t.id, user_id: userId, role, joined_at: ago(days) });
  });
}

// ---------- hoạt động nhóm (lưu UTC) + trả lời tham gia ----------
// [nhóm, khoá, người tạo, tên, ghi chú, số ngày so với hôm nay, giờ bắt đầu, giờ kết thúc, múi giờ của giờ đó, màu, trả lời]
const blocks = [
  ["caps", "caps-1", ME, "Họp tiến độ tuần", "Mỗi người báo cáo phần việc tuần này", -2, "07:00", "08:00", ME_TZ, "#3A86FF", { [ME]: "accepted", [U.minh.id]: "accepted", [U.linh.id]: "accepted", [U.hana.id]: "declined", [U.khoa.id]: "accepted" }],
  ["caps", "caps-2", U.minh.id, "Code review sprint 4", "Review pull request trước khi merge", 1, "07:00", "08:30", ME_TZ, "#FFB703", { [ME]: "accepted", [U.minh.id]: "accepted", [U.linh.id]: "pending", [U.hana.id]: "accepted", [U.khoa.id]: "pending" }],
  ["caps", "caps-3", ME, "Chạy thử demo với giảng viên", "Chuẩn bị slide và bản APK", 3, "07:30", "09:00", ME_TZ, "#3A86FF", { [ME]: "accepted", [U.minh.id]: "pending", [U.linh.id]: "pending", [U.hana.id]: "pending", [U.khoa.id]: "pending" }],
  ["bad", "bad-1", U.david.id, "Đánh cầu cuối tuần", "Sân Richmond Olympic Oval", -3, "10:00", "12:00", ME_TZ, "#00B894", { [U.david.id]: "accepted", [ME]: "accepted", [U.emily.id]: "accepted", [U.ryan.id]: "declined" }],
  ["bad", "bad-2", ME, "Tập đôi nam nữ", "Nhớ mang vợt và giày", 2, "10:00", "12:00", ME_TZ, "#00B894", { [U.david.id]: "accepted", [ME]: "accepted", [U.emily.id]: "pending", [U.ryan.id]: "accepted" }],
  ["bad", "bad-3", U.david.id, "Giải giao hữu cuối tháng", "Đăng ký đôi trước thứ Năm", 5, "09:00", "13:00", ME_TZ, "#FF7F50", { [U.david.id]: "accepted", [ME]: "pending", [U.emily.id]: "pending", [U.ryan.id]: "pending" }],
  ["mkt", "mkt-1", U.khoa.id, "Họp tuần Marketing", "", -1, "15:00", "16:00", "Europe/London", "#9B5DE5", { [U.khoa.id]: "accepted", [U.vy.id]: "accepted", [ME]: "accepted", [U.hana.id]: "accepted", [U.linh.id]: "declined", [U.emily.id]: "accepted" }],
  ["mkt", "mkt-2", U.vy.id, "Chốt nội dung video quảng cáo", "Mỗi người mang 3 ý tưởng", 1, "15:00", "16:00", "Europe/London", "#9B5DE5", { [U.khoa.id]: "accepted", [U.vy.id]: "accepted", [ME]: "pending", [U.hana.id]: "accepted", [U.linh.id]: "pending", [U.emily.id]: "pending" }],
  ["mkt", "mkt-3", U.khoa.id, "Lên kế hoạch chiến dịch Tết", "", 4, "15:00", "16:30", "Europe/London", "#9B5DE5", { [U.khoa.id]: "accepted", [U.vy.id]: "pending", [ME]: "pending", [U.hana.id]: "pending", [U.linh.id]: "pending", [U.emily.id]: "pending" }],
];
const blockId = {};
blocks.forEach(([tribe, key, creator, task, desc, d, st, en, tz, color, att]) => {
  const start = toUtc(addDays(todayIn(tz), d), st, tz);
  const end = toUtc(addDays(todayIn(tz), d), en, tz);
  const id = uid();
  blockId[key] = id;
  db.tribe_blocks.insertOne({
    _id: id, tribe_id: T[tribe].id, created_by: creator, task, description: desc || null,
    date: start.toISOString().slice(0, 10), start_time: start.toISOString().slice(11, 19), end_time: end.toISOString().slice(11, 19),
    color_code: color, remind: 60, created_at: d < 0 ? ago(-d + 4) : ago(2),
  });
  for (const [userId, status] of Object.entries(att)) {
    db.tribe_block_attendance.insertOne({ _id: uid(), tribe_block_id: id, user_id: userId, status, updated_at: ago(1) });
  }
});

// ---------- 2 lịch mẫu của dvan ----------
db.templates.insertOne({ _id: TPL.fall, user_id: ME, original_template_id: null, template_name: "Tuần học kỳ Fall 2026", share_code: "FALLWK26", date_modified: ago(3), created_at: ago(25) });
db.templates.insertOne({ _id: TPL.gym, user_id: ME, original_template_id: null, template_name: "Gym 3 buổi mỗi tuần", date_modified: ago(10), created_at: ago(18) });
const tplBlocks = [
  [TPL.fall, 1, "Học Data Structures", "09:00", "11:00", "#3A86FF", "Phòng B204"],
  [TPL.fall, 2, "Học Web Development", "10:00", "12:00", "#3A86FF", null],
  [TPL.fall, 3, "Học Data Structures", "09:00", "11:00", "#3A86FF", "Phòng B204"],
  [TPL.fall, 4, "Học Web Development", "10:00", "12:00", "#3A86FF", null],
  [TPL.fall, 5, "Học nhóm ở thư viện", "14:00", "16:00", "#9B5DE5", null],
  [TPL.gym, 1, "Push day", "18:00", "19:30", "#FF007F", "Ngực, vai, tay sau"],
  [TPL.gym, 3, "Pull day", "18:00", "19:30", "#9B5DE5", "Lưng, tay trước"],
  [TPL.gym, 5, "Leg day", "18:00", "19:30", "#00B894", "Đùi, mông, bắp chân"],
];
tplBlocks.forEach(([tpl, day, title, st, en, color, desc]) => {
  db.template_blocks.insertOne({ _id: uid(), template_id: tpl, day_index: day, title, description: desc, start_time: sec(st), end_time: sec(en), color_code: color, remind: 15 });
});

// ---------- thông báo của dvan ----------
const noti = (from, kind, type, args, refId, refType, hoursAgo, read) =>
  db.notifications.insertOne({
    _id: uid(), user_id: ME, created_by: from, title: kind, content: JSON.stringify(args), type,
    reference_id: refId, reference_type: refType, is_read: read, created_at: ago(0, hoursAgo), demo: true,
  });
noti(U.khoa.id, "tribeNewBlock", "group_schedule", { actor: "Khoa Đỗ", tribe: T.mkt.name, tribe_id: T.mkt.id, task: "Lên kế hoạch chiến dịch Tết" }, blockId["mkt-3"], "tribe_block", 2, false);
noti(U.vy.id, "tribeNewBlock", "group_schedule", { actor: "Vy Ngô", tribe: T.mkt.name, tribe_id: T.mkt.id, task: "Chốt nội dung video quảng cáo" }, blockId["mkt-2"], "tribe_block", 20, false);
noti(U.minh.id, "tribeResponseAccepted", "group_schedule", { actor: "Minh Trần", tribe: T.caps.name, tribe_id: T.caps.id, task: "Code review sprint 4" }, blockId["caps-2"], "tribe_block_response", 5, false);
noti(U.hana.id, "tribeResponseDeclined", "group_schedule", { actor: "Hana Sato", tribe: T.caps.name, tribe_id: T.caps.id, task: "Họp tiến độ tuần" }, blockId["caps-1"], "tribe_block_response", 60, true);
noti(U.khoa.id, "tribeMemberJoined", "tribe_join", { actor: "Khoa Đỗ", tribe: T.caps.name, tribe_id: T.caps.id }, T.caps.id, "tribe", 24 * 20, true);
noti(U.david.id, "tribeRoleVice", "tribe_role", { actor: "David Nguyen", tribe: T.bad.name, tribe_id: T.bad.id }, T.bad.id, "tribe", 24 * 9, true);
noti(null, "personalReminder", "reminder", { task: "Tập Gym", time: "18:00" }, null, null, 24 * 2 + 1, true);

print("Xong: 8 tài khoản (mật khẩu 123456), " + personalCount + " lịch cá nhân của họ, " + myBlocks.length + " lịch của dvan, 3 nhóm, " + blocks.length + " hoạt động nhóm, 2 lịch mẫu, 7 thông báo.");
print("Mã mời: CAPSTN26 (dvan trưởng nhóm), BADMNT26 (dvan phó nhóm), MKTGLB26 (dvan thành viên). Mã lịch mẫu: FALLWK26");
