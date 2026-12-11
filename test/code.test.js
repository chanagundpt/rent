// ทดสอบ Code.gs ด้วยชีตจำลอง:  node --test test/code.test.js
var test = require('node:test'), assert = require('node:assert');
var harness = require('./harness');

function row(d, room) { return d.rows.filter(function (r) { return r.room === room; })[0]; }
function fresh() { var gas = harness.load(); gas.call('getMonth_', '2026-11'); return gas; }

test('คิดหน่วย: ปัดขึ้นเป็นหน่วยเต็ม / มิเตอร์วนรอบ / ครบกำหนดข้ามปี', function () {
  var gas = fresh();
  assert.strictEqual(gas.run('units_(946, 980.5, false)'), 35);
  assert.strictEqual(gas.run('units_(1245.3, 1245.3, false)'), 0);
  assert.strictEqual(gas.run('units_(9950.5, 250.2, true)'), 300);
  assert.strictEqual(gas.run('units_(10136, 250, true)'), 114);
  assert.strictEqual(gas.run('units_(100, 90, false)'), -10);
  assert.strictEqual(gas.run('dueDate_("2026-12", 10)'), '2027-01-10');
  assert.strictEqual(gas.run('dueDate_("2027-01", 31)'), '2027-02-28');
});

test('ออกบิล: ยอดรวม และยกยอดค้าง (ชำระบางส่วน) ไปบิลเดือนถัดไป', function () {
  var gas = fresh();
  gas.call('saveReading_', { month: '2026-11', room: '101', elec: '980.5', water: '3447' });
  var nov = row(gas.call('issueBills_', '2026-11', ['101']).data, '101').bill;
  assert.strictEqual(nov.total, 2800 + 35 * 7 + 4 * 18);
  assert.strictEqual(nov.dueDate, '2026-12-10');
  gas.call('setPaid_', nov.no, { paidAmt: '1000', paidAt: '2026-12-05' });
  gas.call('saveReading_', { month: '2026-12', room: '101', elec: '1000', water: '3450' });
  var dec = row(gas.call('issueBills_', '2026-12', ['101']).data, '101').bill;
  assert.strictEqual(dec.arrears, 2117);
  assert.strictEqual(dec.total, 2800 + 20 * 7 + 3 * 18 + 2117);
  var hist = gas.call('roomHistory_', '101').bills;
  assert.strictEqual(hist[1].status, 'ยกยอดไปบิลถัดไป');
  gas.call('cancelBill_', dec.no);
  assert.strictEqual(gas.call('roomHistory_', '101').bills[0].status, 'ค้างชำระ');
});

test('สองเครื่องแยกจดไฟ/น้ำห้องเดียวกัน: เครื่องหลังไม่ล้างเลขของเครื่องแรก', function () {
  var gas = fresh();
  gas.call('saveReading_', { month: '2026-11', room: '103', elec: '', water: '4360', fields: ['water'] });
  // เครื่องที่จดไฟโหลดหน้าไว้ก่อน จึงส่งช่องน้ำมาเป็นค่าว่าง
  var r = gas.call('saveReading_', { month: '2026-11', room: '103', elec: '3100', water: '', fields: ['elec'] });
  assert.strictEqual(r.reading.elec, '3100');
  assert.strictEqual(r.reading.water, '4360');
  assert.deepStrictEqual(r.errors, []);
  // โหมดไฟ+น้ำ: ล้างช่องเองได้เหมือนเดิม
  r = gas.call('saveReading_', { month: '2026-11', room: '103', elec: '3100', water: '', fields: ['elec', 'water'] });
  assert.strictEqual(r.reading.water, '');
});

test('รับเงิน: ยอดที่ไม่ใช่ตัวเลขต้องไม่ถูกบันทึกเป็นชำระเต็มจำนวน', function () {
  var gas = fresh();
  gas.call('saveReading_', { month: '2026-11', room: '101', elec: '980.5', water: '3447' });
  var no = row(gas.call('issueBills_', '2026-11', ['101']).data, '101').bill.no;
  assert.throws(function () { gas.call('setPaid_', no, { paidAmt: '1500 บาท', paidAt: '2026-12-05' }); }, /ตัวเลข/);
  assert.throws(function () { gas.call('setPaid_', no, { paidAmt: '1000', paidAt: '2026-02-31' }); }, /วันที่ชำระ/);
  assert.strictEqual(row(gas.call('getMonth_', '2026-11'), '101').bill.status, 'ค้างชำระ');
  var b = row(gas.call('setPaid_', no, { paidAmt: '1,500', paidAt: '2026-12-05' }), '101').bill;
  assert.strictEqual(b.paidAmt, 1500); assert.strictEqual(b.status, 'ค้างชำระ');
  b = row(gas.call('setPaid_', no, { paidAmt: '', paidAt: '2026-12-06' }), '101').bill; // เว้นว่าง = รับเต็มยอด
  assert.strictEqual(b.status, 'ชำระแล้ว');
});

test('จองรายวัน: วันที่ที่ไม่มีจริงไม่ผ่าน / ห้องที่มีการจองลบไม่ได้', function () {
  var gas = fresh();
  gas.call('saveRoomForm_', { room: 'D1', floor: '1', rent: '0', status: 'มีผู้เช่า', daily: true }, '', '2026-12');
  assert.throws(function () { gas.call('saveBooking_', { room: 'D1', guest: 'ก', checkIn: '2026-02-31', checkOut: '2026-03-05', rate: '500' }); }, /วันเข้าพัก/);
  var bk = gas.call('saveBooking_', { room: 'D1', guest: 'ก', checkIn: '2026-12-30', checkOut: '2027-01-02', rate: '500' });
  assert.strictEqual(bk.saved.nights, 3); assert.strictEqual(bk.saved.total, 1500);
  assert.strictEqual(gas.call('getBookings_', '2027-01').list.length, 1);
  assert.throws(function () { gas.call('saveBooking_', { room: 'D1', guest: 'ข', checkIn: '2027-01-01', checkOut: '2027-01-03' }); }, /จองซ้อน/);
  assert.throws(function () { gas.call('deleteRoom_', 'D1', '2026-12'); }, /ลบไม่ได้/);
});

test('บันทึกห้อง: อ่านรายการห้องใหม่หลังได้คิว (ไม่ทับการแก้ของอีกเครื่อง)', function () {
  var gas = fresh();
  // จำลอง: เครื่อง ข. แก้ห้อง 202 เสร็จระหว่างที่คำขอของเครื่อง ก. (แก้ห้อง 101) รอคิวอยู่
  gas.run('MEMO_ = {}; var _lk = LockService.getScriptLock; LockService.getScriptLock = function () { return { tryLock: function () {' +
    ' var sh = sheet_(T.rooms), v = sh.getRange(2, 1, sh.getLastRow() - 1, T.rooms.keys.length).getDisplayValues();' +
    ' v.forEach(function (r) { if (r[0] === "202") r[2] = "ผู้เช่าใหม่ 202"; });' +
    ' sh.getRange(2, 1, v.length, T.rooms.keys.length).setValues(v); return true; }, releaseLock: function () { } }; };');
  var d = JSON.parse(JSON.stringify(gas.run('saveRoomForm_({ room: "101", floor: "1", tenant: "ก", rent: "2800", status: "มีผู้เช่า" }, "101", "2026-11")')));
  gas.run('LockService.getScriptLock = _lk');
  assert.strictEqual(row(d, '101').tenant, 'ก');
  assert.strictEqual(row(d, '202').tenant, 'ผู้เช่าใหม่ 202');
});
