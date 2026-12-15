/* eslint-disable @typescript-eslint/no-require-imports -- Node CommonJS verification fixture. */
// In-memory Google services for executing the actual Apps Script, never Google APIs.
const fs = require('node:fs');
const vm = require('node:vm');
const crypto = require('node:crypto');

module.exports = function createBackend(options = {}) {
  const folders = new Map();
  const properties = new Map();
  const iterator = items => { let i = 0; return { hasNext: () => i < items.length, next: () => items[i++] }; };
  const blob = (bytes, type = '', name = '') => ({
    bytes: Buffer.from(bytes), type, name,
    getBytes() { return this.bytes; }, getDataAsString() { return this.bytes.toString(); }, getContentType() { return this.type; },
    getName() { return this.name; }, setName(value) { this.name = value; return this; },
  });
  class Folder {
    constructor(name) { this.name = name; this.id = crypto.randomUUID(); this.files = []; this.children = []; this.description = ''; folders.set(this.id, this); }
    getId() { return this.id; }
    setDescription(value) { this.description = value; }
    getDescription() { return this.description; }
    getFoldersByName(name) { return iterator(this.children.filter(item => item.name === name)); }
    createFolder(name) { const folder = new Folder(name); this.children.push(folder); return folder; }
    getFilesByName(name) { return iterator(this.files.filter(item => item.name === name && !item.trashed)); }
    createFile(value, contents) {
      const data = typeof value === 'string' ? blob(Buffer.from(contents), 'text/plain', value) : value;
      const file = { name: data.getName(), data, id: crypto.randomUUID(), trashed: false,
        getBlob() { return this.data; }, getUrl() { return `https://drive.google.com/file/d/${this.id}/view`; }, getName() { return this.name; }, getSize() { return this.data.bytes.length; },
        setTrashed(value) { this.trashed = value; },
      };
      this.files.push(file); return file;
    }
    setTrashed(value) { this.trashed = value; }
  }
  class Sheet {
    constructor(rows) { this.rows = rows; this.notes = new Map(); }
    getLastRow() { return this.rows.length; }
    appendRow(row) { this.rows.push(row); return this; }
    setFrozenRows() { return this; }
    deleteRow(row) { this.rows.splice(row - 1, 1); }
    getRange(row, column, height = 1, width = 1) {
      const rows = this.rows, notes = this.notes;
      const rangeAt = (...args) => this.getRange(...args);
      const values = () => Array.from({ length: height }, (_, i) => Array.from({ length: width }, (_, j) => rows[row + i - 1]?.[column + j - 1] ?? ''));
      return {
        getValues: values, getDisplayValues: () => values().map(line => line.map(String)),
        setValues(lines) { lines.forEach((line, i) => { rows[row + i - 1] ??= []; line.forEach((value, j) => { rows[row + i - 1][column + j - 1] = value; }); }); return this; },
        setValue(value) { return this.setValues([[value]]); },
        getCell(i, j) { return rangeAt(row + i - 1, column + j - 1); },
        getValue: () => values()[0][0],
        setNote(value) { notes.set(`${row}:${column}`, value); return this; },
        getNote: () => notes.get(`${row}:${column}`) ?? '',
        clearNote() { notes.delete(`${row}:${column}`); return this; },
        clearContent() { this.setValues(Array.from({ length: height }, () => Array(width).fill(''))); return this; },
        createTextFinder(text) { return { matchEntireCell() { return this; }, findNext() {
          for (let i = row; i < row + height; i++) if (String(rows[i - 1]?.[column - 1]) === text) return rangeAt(i, column);
          return null;
        } }; },
      };
    }
  }
  const credentials = { bcwoId: 'BCWO-MIGRATION-TEST', verificationEmail: 'migration@example.invalid' };
  const writers = new Sheet([Array(9).fill('Header'), [credentials.bcwoId, '2', 'Individual', 'Migration Fixture', credentials.verificationEmail, 'Active', 0, '', 99]]);
  const submissions = new Sheet([Array(14).fill('Header')]);
  const sheets = new Map([['Authorized Writers', writers], ['Submissions', submissions]]);
  const spreadsheet = { getSheetByName: name => sheets.get(name) ?? null, insertSheet: name => { const sheet = new Sheet([]); sheets.set(name, sheet); return sheet; } };
  const root = new Folder('Submissions');
  const cache = new Map(), sent = [];
  const context = vm.createContext({
    console,
    ContentService: { createTextOutput: text => ({ text, setMimeType() { return this; } }), MimeType: { JSON: 'application/json' } },
    LockService: { getScriptLock: () => {let held=false;return {tryLock(){held=true;return true;},waitLock(){held=true;},hasLock(){return held;},releaseLock(){held=false;}};} },
    SpreadsheetApp: { openById: () => spreadsheet, flush() {} },
    DriveApp: { getFolderById: id => folders.get(id) ?? root, createFolder: name => new Folder(name), getFileById: id => [...folders.values()].flatMap(folder => folder.files).find(file => file.id === id) },
    PropertiesService: { getScriptProperties: () => ({ getProperty: key => properties.get(key), setProperty: (key, value) => properties.set(key, value) }) },
    CacheService: { getScriptCache: () => ({ get: key => { const entry = cache.get(key); return entry && entry.expires > Date.now() ? entry.value : null; }, put: (key, value, ttl) => cache.set(key, { value, expires: Date.now() + ttl * 1000 }), remove: key => cache.delete(key) }) },
    MailApp: { getRemainingDailyQuota: () => 100 - sent.length, sendEmail: message => sent.push(message) },
    Utilities: {
      DigestAlgorithm: { SHA_256: 'sha256' }, Charset: { UTF_8: 'utf8' },
      computeDigest: (algorithm, text) => Array.from(crypto.createHash(algorithm).update(text).digest()),
      computeHmacSha256Signature: (text, secret) => crypto.createHmac('sha256', secret).update(text).digest(),
      base64EncodeWebSafe: value => Buffer.from(value).toString('base64url'),
      base64Decode: text => Buffer.from(text, 'base64'), base64Encode: bytes => Buffer.from(bytes).toString('base64'), newBlob: blob,
      base64DecodeWebSafe: text => Buffer.from(text, 'base64url'),
      formatDate: () => '20261213-120000', getUuid: () => crypto.randomUUID(),
    },
    Session: { getScriptTimeZone: () => 'Asia/Dhaka' },
  });
  vm.runInContext(fs.readFileSync('apps-script/tamed-submission.gs', 'utf8'), context);
  if (options.accounts) { vm.runInContext(fs.readFileSync('apps-script/tamed-accounts.gs', 'utf8'), context); if(options.editorial!==false)vm.runInContext(fs.readFileSync('apps-script/tamed-editorial-update.gs','utf8'),context); }
  return { credentials, root, writers, submissions, sheets, sent, cache, context, post: data => JSON.parse(context.doPost({ postData: { contents: JSON.stringify(data) } }).text) };
};
