// ตัวจำลอง Google Apps Script (ชีต / Properties / Cache / Lock) สำหรับทดสอบ Code.gs ด้วย node --test
// ใช้: var gas = require('./harness').load();  gas.call('getMonth_', '2026-11')
var fs = require('fs'), path = require('path'), vm = require('vm'), crypto = require('crypto');

function makeSheet(name) {
  var cells = []; // cells[r][c] เริ่มที่ 0
  function get(r, c) { return (cells[r] && cells[r][c] != null) ? cells[r][c] : ''; }
  function set(r, c, v) { while (cells.length <= r) cells.push([]); cells[r][c] = v == null ? '' : String(v); }
  var sh = {
    name: name, cells: cells,
    getLastRow: function () {
      for (var r = cells.length - 1; r >= 0; r--) if ((cells[r] || []).some(function (x) { return x != null && x !== ''; })) return r + 1;
      return 0;
    },
    setFrozenRows: function () { },
    getRange: function (row, col, nr, nc) {
      nr = nr || 1; nc = nc || 1;
      var rg = {
        setNumberFormat: function () { return rg; }, setFontWeight: function () { return rg; },
        getDisplayValues: function () {
          var out = [];
          for (var r = 0; r < nr; r++) { var a = []; for (var c = 0; c < nc; c++) a.push(get(row - 1 + r, col - 1 + c)); out.push(a); }
          return out;
        },
        setValues: function (v) {
          if (v.length !== nr || v.some(function (x) { return x.length !== nc; })) throw new Error('setValues: ขนาดไม่ตรงกับช่วง');
          v.forEach(function (a, r) { a.forEach(function (x, c) { set(row - 1 + r, col - 1 + c, x); }); });
          return rg;
        },
        setValue: function (v) { set(row - 1, col - 1, v); return rg; },
        clearContent: function () { for (var r = 0; r < nr; r++) for (var c = 0; c < nc; c++) set(row - 1 + r, col - 1 + c, ''); return rg; }
      };
      return rg;
    }
  };
  return sh;
}

exports.load = function () {
  var sheets = {}, props = {}, cache = {};
  var ss = {
    getSheetByName: function (n) { return sheets[n] || null; },
    insertSheet: function (n) { return (sheets[n] = makeSheet(n)); }
  };
  var ctx = {
    console: console,
    SpreadsheetApp: { getActiveSpreadsheet: function () { return ss; }, getUi: function () { throw new Error('no ui'); } },
    PropertiesService: { getScriptProperties: function () {
      return {
        getProperty: function (k) { return k in props ? props[k] : null; },
        setProperty: function (k, v) { props[k] = String(v); },
        deleteProperty: function (k) { delete props[k]; },
        getProperties: function () { return Object.assign({}, props); }
      };
    } },
    CacheService: { getScriptCache: function () {
      return { get: function (k) { return k in cache ? cache[k] : null; }, put: function (k, v) { cache[k] = String(v); }, remove: function (k) { delete cache[k]; } };
    } },
    LockService: { getScriptLock: function () { return { tryLock: function () { return true; }, releaseLock: function () { } }; } },
    Utilities: {
      DigestAlgorithm: { SHA_256: 'sha256' }, Charset: { UTF_8: 'utf8' },
      getUuid: function () { return crypto.randomUUID(); },
      computeDigest: function (alg, s) { return Array.prototype.map.call(crypto.createHash('sha256').update(String(s), 'utf8').digest(), function (b) { return b > 127 ? b - 256 : b; }); }
    },
    ContentService: { MimeType: { JSON: 'json' }, createTextOutput: function (t) { return { text: t, setMimeType: function () { return this; } }; } },
    HtmlService: {}
  };
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'Code.gs'), 'utf8'), ctx, { filename: 'Code.gs' });
  return {
    ctx: ctx, sheets: sheets, props: props,
    // เรียกฟังก์ชันใน Code.gs แบบ "คำขอใหม่" (ล้าง MEMO_ เหมือน Apps Script ที่เริ่มใหม่ทุกครั้ง)
    call: function (fn) {
      vm.runInContext('MEMO_ = {}', ctx);
      var out = ctx[fn].apply(null, [].slice.call(arguments, 1));
      return out === undefined ? out : JSON.parse(JSON.stringify(out));
    },
    run: function (code) { return vm.runInContext(code, ctx); }
  };
};
