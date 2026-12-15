/** TAMED writer accounts. Add alongside tamed-submission.gs in the TAMED project only. */
const TAMED_ACCOUNT_SHEETS = {
  ledger: ['TAMED Rating Ledger', ['Record ID','Kind','Piece ID','Title','Registration ID','Email','Name','Role','Rating','Weight','Feedback','Shared publicly','Created at']],
  discussions: ['TAMED Discussions', ['Record ID','Kind','Piece ID / Target','Title','Registration ID','Email','Name','Role','Rating','Weight','Text','Shared publicly','Created at']],
  syncIndex: ['TAMED Sync Index', ['Record ID','Kind','State']],
  totals: ['TAMED Rating Totals', ['Piece ID','Title','Editorial average','Community weighted average','Editor votes','Untamed votes','Other writer votes','Community voters','Total points']],
  sessions: ['TAMED Account Sessions', ['Token hash', 'Owner key', 'Registration ID', 'Email', 'Expires', 'Activity read at']],
  reading: ['TAMED Reading Library', ['Owner key', 'Annotation ID', 'Annotation JSON', 'Updated at']],
  ownership: ['TAMED Writer Ownership', ['Submission ID', 'Registration ID', 'Verification email']],
  activity: ['TAMED Writer Activity', ['Event ID', 'Article ID', 'Type', 'Text', 'Created at']],
  ratings: ['TAMED Writer Ratings', ['Submission ID', 'Editorial rating']],
};
function firstAccountText(value, limit) { return String(value == null ? '' : value).slice(0, limit); }
function tamedAccountSheet(kind) {
  const spreadsheet = SpreadsheetApp.openById(CONFIG.SPREADSHEET_ID);
  const definition = TAMED_ACCOUNT_SHEETS[kind];
  let sheet = spreadsheet.getSheetByName(definition[0]);
  if (!sheet) { sheet = spreadsheet.insertSheet(definition[0]); sheet.appendRow(definition[1]); sheet.setFrozenRows(1); }
  return sheet;
}
function tamedAccountRows(kind) {
  const sheet = tamedAccountSheet(kind);
  return sheet.getLastRow() > 1 ? sheet.getRange(2, 1, sheet.getLastRow() - 1, TAMED_ACCOUNT_SHEETS[kind][1].length).getValues() : [];
}
function tamedAccountSecret() {
  const properties = PropertiesService.getScriptProperties();
  let secret = properties.getProperty('TAMED_ACCOUNT_SECRET');
  if (!secret) { secret = Utilities.getUuid() + Utilities.getUuid(); properties.setProperty('TAMED_ACCOUNT_SECRET', secret); }
  return secret;
}
function tamedAccountHash(text) { return Utilities.base64EncodeWebSafe(Utilities.computeHmacSha256Signature(String(text), tamedAccountSecret())).replace(/=+$/, ''); }
function tamedAccountOwner(id, email) { return tamedAccountHash(JSON.stringify([normalize(id), normalize(email)])); }
function tamedAccountJson(data) { return json({ accountProtocol: 1, ...data }); }
function tamedAccountLimit(key, maximum, seconds) {
  const cache = CacheService.getScriptCache();
  const count = Number(cache.get(key) || 0);
  if (count >= maximum) return false;
  cache.put(key, String(count + 1), seconds); return true;
}
function installTamedAccounts() {
  Object.keys(TAMED_ACCOUNT_SHEETS).forEach(tamedAccountSheet);
  tamedAccountSecret();
  Logger.log('TAMED account storage is ready. Google sign-in sends no email codes.');
}
function tamedAccountResponse(data) {
  // likeResponse owns its lock. Authenticate this bridge before entering that handler.
  if (data.action === 'accountGoogleLikes') {
    const session = tamedAccountSession(data.token);
    if (!session) return tamedAccountJson({ success: false, code: 'ACCOUNT_SESSION_EXPIRED' });
    const identity = getCommentIdentity({ bcwoId: session.id, verificationEmail: session.email });
    if (!identity.session) return tamedAccountJson({ success: false });
    return likeResponse({ action: typeof data.liked === 'boolean' ? 'setLike' : 'getLikes', articleId: data.articleId, liked: data.liked, commentSession: renewCommentSession(identity.session, identity.secret) });
  }
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(5000)) return tamedAccountJson({ success: false, code: 'ACCOUNT_RATE_LIMIT' });
  try {
    if (data.action === 'accountCommunitySync') return tamedCommunitySync(data);
    if (data.action === 'accountGoogleBridge') return tamedGoogleBridge(data);
    if (PropertiesService.getScriptProperties().getProperty('TAMED_BRIDGE_SECRET') && ['accountStart', 'accountVerify'].includes(data.action)) return tamedAccountJson({ success: false, code: 'GOOGLE_SIGN_IN_REQUIRED' });
    if (data.action === 'accountStart') return tamedAccountStart(data);
    if (data.action === 'accountVerify') return tamedAccountVerify(data);
    const session = tamedAccountSession(data.token);
    if (!session) return tamedAccountJson({ success: false, code: 'ACCOUNT_SESSION_EXPIRED' });
    if (data.action.indexOf('accountEditor') === 0) return tamedEditorAction(session,data);
    if (data.action === 'accountLogout') {
      tamedAccountSheet('sessions').getRange(session.row, 5).setValue(0);
      return tamedAccountJson({ success: true });
    }
    if (data.action === 'accountProfile') return tamedAccountJson({ success: true, profile: tamedAccountProfile(session) });
    if (data.action === 'accountDownload') return tamedAccountDownload(session, data.id);
    if (data.action === 'accountReading' || data.action === 'accountLibrary') {
      const items = tamedAccountReading(session).filter(item => data.action === 'accountLibrary' || item.slug === data.slug);
      const offset = Number.isSafeInteger(data.offset) && data.offset >= 0 ? data.offset : 0;
      return tamedAccountJson({ success: true, annotations: items.slice(offset, offset + 25), nextCursor: items.length > offset + 25 ? offset + 25 : null });
    }
    if (data.action === 'accountActivity') {
      const profile = tamedAccountProfile(session, data.offset);
      return tamedAccountJson({ success: true, activity: profile.activity, nextCursor: profile.activityCursor });
    }
    if (data.action === 'accountReadActivity') {
      tamedAccountSheet('sessions').getRange(session.row, 6).setValue(new Date().toISOString());
      return tamedAccountJson({ success: true });
    }
    if (data.action === 'accountSaveReading') return tamedAccountSaveReading(session, data.annotation);
    if (data.action === 'accountDeleteReading' && /^[a-z0-9-]{8,80}$/i.test(data.id || '')) {
      const rows = tamedAccountRows('reading');
      const index = rows.findIndex(row => row[0] === session.owner && row[1] === data.id);
      if (index >= 0) tamedAccountSheet('reading').deleteRow(index + 2);
      return tamedAccountJson({ success: true });
    }
    return tamedAccountJson({ success: false, code: 'INVALID_REQUEST' });
  } catch (error) {
    // Never log submitted credentials, codes, session tokens, or private notes.
    console.error('TAMED account service failed', error && error.name);
    return tamedAccountJson({ success: false, code: 'ACCOUNT_UNAVAILABLE' });
  } finally { lock.releaseLock(); }
}

/** Called only by the Worker after Google signature/audience/nonce verification. */
function tamedGoogleBridge(data) {
  const secret = String(PropertiesService.getScriptProperties().getProperty('TAMED_BRIDGE_SECRET') || '').trim();
  if (!secret) return tamedAccountJson({ success: false, code: 'ACCOUNT_BRIDGE_CONFIG' });
  if (typeof data.email !== 'string' || data.email.length > 254 || !Number.isSafeInteger(data.timestamp) || Math.abs(Date.now() - data.timestamp) > 60000 || !/^[a-f0-9-]{36}$/.test(data.nonce || '') || !/^[a-f0-9]{64}$/.test(data.signature || '')) return tamedAccountJson({ success: false, code: 'ACCOUNT_BRIDGE_REQUEST' });
  const requestedId = typeof data.registrationId === 'string' ? normalize(data.registrationId) : '';
  if (requestedId.length > 120) return tamedAccountJson({ success: false, code: 'ACCOUNT_BRIDGE_REQUEST' });
  const assertion = data.bridgeVersion === 2 ? [data.email, data.timestamp, data.nonce, requestedId] : [data.email, data.timestamp, data.nonce];
  const expected = Array.from(Utilities.computeHmacSha256Signature(JSON.stringify(assertion), secret), value => ((value + 256) % 256).toString(16).padStart(2, '0')).join('');
  let difference = 0; for (let i = 0; i < 64; i++) difference |= expected.charCodeAt(i) ^ data.signature.charCodeAt(i);
  if (difference) return tamedAccountJson({ success: false, code: 'ACCOUNT_BRIDGE_SIGNATURE' });
  const cache = CacheService.getScriptCache(), key = 'google-bridge:' + data.nonce;
  if (cache.get(key)) return tamedAccountJson({ success: false });
  cache.put(key, 'used', 120);
  const spreadsheet = SpreadsheetApp.openById(CONFIG.SPREADSHEET_ID);
  const sheet = spreadsheet.getSheetByName(CONFIG.AUTHORIZED_SHEET);
  if (!sheet) throw new Error('Writer register unavailable');
  const records = sheet.getLastRow() > 1 ? sheet.getRange(2, 1, sheet.getLastRow() - 1, 6).getDisplayValues() : [];
  const matches = records.filter(row => normalize(row[4]) === normalize(data.email) && (!normalize(row[5]) || normalize(row[5]) === 'active') && (!requestedId || normalize(row[0]) === requestedId));
  if (!matches.length) return tamedAccountJson({ success: true, registered: false });
  // A verified Google reader can select an exact registration when seasons share an email.
  if (new Set(matches.map(row => normalize(row[0]))).size !== 1) return tamedAccountJson({ success: true, registered: false, requiresRegistrationId: true });
  const writer = matches[0], email = normalize(data.email), registrationId = String(writer[0]);
  let token = data.legacyToken, session = tamedAccountSession(token);
  if (!session || normalize(session.id) !== normalize(registrationId) || normalize(session.email) !== email) {
    token = Utilities.getUuid() + Utilities.getUuid();
    tamedAccountSheet('sessions').appendRow([tamedAccountHash(token), tamedAccountOwner(registrationId, email), cellText(registrationId), cellText(email), Date.now() + 30 * 86400000, '']);
    session = tamedAccountSession(token);
  }
  return tamedAccountJson({ success: true, registered: true, registrationId, name: String(writer[3]), token });
}
function tamedAccountStart(data) {
  const id = firstAccountText(data.registrationId, 121).trim();
  const email = normalize(data.email);
  if (!id || id.length > 120 || email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return tamedAccountJson({ success: false, code: 'INVALID_REQUEST' });
  // Limit by mailbox (across IDs) and globally; the remaining MailApp quota is checked too.
  if (!tamedAccountLimit('account-mail:' + tamedAccountHash(email), 3, 3600)
    || !tamedAccountLimit('account-global-mail', 50, 3600)) return tamedAccountJson({ success: false, code: 'ACCOUNT_RATE_LIMIT' });
  const challengeId = Utilities.getUuid();
  const writer = checkWriter(id, email);
  if (!writer.valid) return tamedAccountJson({ success: true, challengeId });
  if (MailApp.getRemainingDailyQuota() < 1) return tamedAccountJson({ success: false, code: 'ACCOUNT_RATE_LIMIT' });
  const code = String(parseInt(Utilities.getUuid().replace(/-/g, '').slice(0, 12), 16) % 1000000).padStart(6, '0');
  const challenge = { id, email, codeHash: tamedAccountHash(challengeId + ':' + code), attempts: 0, expires: Date.now() + 5 * 60 * 1000 };
  CacheService.getScriptCache().put('account-code:' + challengeId, JSON.stringify(challenge), 300);
  MailApp.sendEmail({ to: email, subject: 'Your TAMED sign-in code', body: 'Your TAMED sign-in code is ' + code + '.\n\nIt expires in five minutes. Do not share this code. If you did not request it, you can ignore this email.', name: 'TAMED' });
  return tamedAccountJson({ success: true, challengeId });
}
function tamedAccountVerify(data) {
  if (!/^[a-f0-9-]{30,80}$/i.test(data.challengeId || '') || !/^\d{6}$/.test(data.code || '')) return tamedAccountJson({ success: false, code: 'ACCOUNT_CODE_INVALID' });
  const cache = CacheService.getScriptCache(), key = 'account-code:' + data.challengeId;
  const stored = cache.get(key);
  if (!stored) return tamedAccountJson({ success: false, code: 'ACCOUNT_CODE_INVALID' });
  const challenge = JSON.parse(stored);
  if (challenge.expires < Date.now() || challenge.attempts >= 5) { cache.remove(key); return tamedAccountJson({ success: false, code: 'ACCOUNT_CODE_INVALID' }); }
  challenge.attempts++;
  cache.put(key, JSON.stringify(challenge), Math.max(1, Math.ceil((challenge.expires - Date.now()) / 1000)));
  if (challenge.codeHash !== tamedAccountHash(data.challengeId + ':' + data.code)) return tamedAccountJson({ success: false, code: 'ACCOUNT_CODE_INVALID' });
  cache.remove(key); // Single use, including concurrent requests protected by the script lock.
  const writer = checkWriter(challenge.id, challenge.email);
  if (!writer.valid) return tamedAccountJson({ success: false, code: 'ACCOUNT_CODE_INVALID' });
  const token = Utilities.getUuid() + Utilities.getUuid();
  tamedAccountSheet('sessions').appendRow([tamedAccountHash(token), tamedAccountOwner(challenge.id, challenge.email), cellText(challenge.id), cellText(challenge.email), Date.now() + 30 * 24 * 60 * 60 * 1000, '']);
  const identity = getCommentIdentity({ bcwoId: challenge.id, verificationEmail: challenge.email });
  const commentSession = identity.session ? renewCommentSession(identity.session, identity.secret) : undefined;
  return tamedAccountJson({ success: true, token, commentSession });
}
function tamedAccountSession(token) {
  if (typeof token !== 'string' || !/^[a-f0-9-]{60,100}$/i.test(token)) return null;
  const hash = tamedAccountHash(token), rows = tamedAccountRows('sessions');
  const index = rows.findIndex(row => row[0] === hash && Number(row[4]) > Date.now());
  if (index < 0) return null;
  const row = rows[index], writer = checkWriter(row[2], row[3]);
  return writer.valid ? { row: index + 2, owner: row[1], id: String(row[2]), email: String(row[3]), name: writer.name, lastRead: String(row[5] || '') } : null;
}
function tamedRecordOwnership(id, registrationId, email) {
  try {
    const rows = tamedAccountRows('ownership');
    if (!rows.some(row => row[0] === id)) tamedAccountSheet('ownership').appendRow([id, cellText(registrationId), cellText(email)]);
  } catch (error) { console.error('TAMED ownership link could not be recorded', error && error.name); }
}
function tamedRecordActivity(articleId, type, text, id, createdAt) {
  try { tamedAccountSheet('activity').appendRow([id || Utilities.getUuid(), articleId, type, cellText(firstAccountText(text, 2100)), createdAt || new Date().toISOString()]); }
  catch (error) { console.error('TAMED activity could not be recorded', error && error.name); }
}
function tamedAccountReading(session) {
  return tamedAccountRows('reading').filter(row => row[0] === session.owner).flatMap(row => {
    try { return [JSON.parse(row[2])]; } catch (error) { return []; }
  });
}
function tamedAccountSaveReading(session, item) {
  const point = value => value && typeof value.block === 'string' && value.block.length <= 160 && Number.isSafeInteger(value.offset) && value.offset >= 0 && value.offset <= 1000000;
  if (!item || !/^[a-z0-9-]{8,80}$/i.test(item.id || '') || typeof item.slug !== 'string' || item.slug.length > 200
    || !['bookmark', 'highlight', 'note'].includes(item.kind) || !point(item.start) || !point(item.end)
    || !['yellow', 'green', 'blue', 'pink'].includes(item.color) || typeof item.quote !== 'string' || item.quote.length > 4000
    || typeof item.note !== 'string' || item.note.length > 2000) return tamedAccountJson({ success: false, code: 'INVALID_REQUEST' });
  const rows = tamedAccountRows('reading');
  const owned = rows.filter(row => row[0] === session.owner);
  const index = rows.findIndex(row => row[0] === session.owner && row[1] === item.id);
  if (index < 0 && owned.length >= 500) return tamedAccountJson({ success: false, code: 'ACCOUNT_LIBRARY_FULL' });
  const annotation = { id: item.id, slug: item.slug, kind: item.kind, start: { block: item.start.block, offset: item.start.offset }, end: { block: item.end.block, offset: item.end.offset }, quote: item.quote, color: item.color, note: item.note, updatedAt: new Date().toISOString() };
  const row = [session.owner, annotation.id, JSON.stringify(annotation), annotation.updatedAt];
  if (index >= 0) tamedAccountSheet('reading').getRange(index + 2, 1, 1, 4).setValues([row]);
  else tamedAccountSheet('reading').appendRow(row);
  return tamedAccountJson({ success: true });
}
function tamedAccountProfile(session, activityOffset) {
  const spreadsheet = SpreadsheetApp.openById(CONFIG.SPREADSHEET_ID);
  const ownership = tamedAccountRows('ownership');
  const linked = new Set(ownership.map(row => String(row[0])));
  const links = new Set(ownership.filter(row => normalize(row[1]) === normalize(session.id) && normalize(row[2]) === normalize(session.email)).map(row => String(row[0])));
  const sheet = spreadsheet.getSheetByName(CONFIG.SUBMISSION_SHEET);
  const rows = sheet && sheet.getLastRow() > 1 ? sheet.getRange(2, 1, sheet.getLastRow() - 1, 14).getValues() : [];
  const ratings = new Map(tamedAccountRows('ratings').filter(row => /^[2-5]\+?$/.test(String(row[1]))).map(row => [String(row[0]), String(row[1])]));
  const works = rows.filter(row => row[0] && (links.has(String(row[0])) || (!linked.has(String(row[0])) && normalize(row[4]) === normalize(session.email)))).map(row => ({ id: String(row[0]), submittedAt: row[1] instanceof Date ? row[1].toISOString() : String(row[1] || ''), title: String(row[9] || 'Untitled'), status: String(row[13] || 'Received'), hasManuscript: Boolean(row[11]), rating: ratings.get(String(row[0])) || null }));
  const ids = new Set(works.map(work => work.id));
  const commentsSheet = spreadsheet.getSheetByName('Comments');
  const comments = commentsSheet && commentsSheet.getLastRow() > 1 ? commentsSheet.getRange(2, 1, commentsSheet.getLastRow() - 1, 5).getDisplayValues() : [];
  const events = new Map();
  for (const row of comments) if (ids.has(row[1])) events.set(row[0], { id: row[0], articleId: row[1], type: 'comment', text: row[2] + ': ' + row[3], createdAt: row[4] });
  for (const row of tamedAccountRows('activity')) if (ids.has(String(row[1]))) events.set(String(row[0]), { id: String(row[0]), articleId: String(row[1]), type: String(row[2]), text: String(row[3]), createdAt: String(row[4]) });
  const likesSheet = spreadsheet.getSheetByName('Verified Likes');
  const likeRows = likesSheet && likesSheet.getLastRow() > 1 ? likesSheet.getRange(2, 1, likesSheet.getLastRow() - 1, 2).getDisplayValues() : [];
  const counts = new Map();
  for (const row of likeRows) if (ids.has(row[0])) counts.set(row[0], (counts.get(row[0]) || 0) + 1);
  const library = tamedAccountReading(session);
  const activity = Array.from(events.values()).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const offset = Number.isSafeInteger(activityOffset) && activityOffset >= 0 ? activityOffset : 0;
  return { name: session.name, registrationId: session.id, email: session.email, works, annotations: library.slice(0, 25), libraryTotal: library.length, libraryCursor: library.length > 25 ? 25 : null,
    likes: Array.from(counts, ([articleId, count]) => ({ articleId, count })),
    activity: activity.slice(offset, offset + 50), activityCursor: activity.length > offset + 50 ? offset + 50 : null, lastRead: session.lastRead };
}
function tamedAccountDownload(session, id) {
  if (typeof id !== 'string' || id.length > 150) return tamedAccountJson({ success: false, code: 'INVALID_REQUEST' });
  const profile = tamedAccountProfile(session);
  if (!profile.works.some(work => work.id === id)) return tamedAccountJson({ success: false, code: 'ACCOUNT_NOT_FOUND' });
  const sheet = SpreadsheetApp.openById(CONFIG.SPREADSHEET_ID).getSheetByName(CONFIG.SUBMISSION_SHEET);
  const rows = sheet.getRange(2, 1, sheet.getLastRow() - 1, 14).getValues();
  const row = rows.find(item => String(item[0]) === id);
  const match = String(row[11] || '').match(/(?:\/d\/|[?&]id=)([a-zA-Z0-9_-]+)/);
  if (!match) return tamedAccountJson({ success: false, code: 'ACCOUNT_NOT_FOUND' });
  const file = DriveApp.getFileById(match[1]);
  if (file.getSize() > MAX_ATTACHMENT_BYTES) return tamedAccountJson({ success: false, code: 'ACCOUNT_FILE_TOO_LARGE' });
  const blob = file.getBlob();
  return tamedAccountJson({ success: true, name: file.getName(), type: blob.getContentType(), data: Utilities.base64Encode(blob.getBytes()) });
}

/** Spreadsheet writes are authenticated service assertions, never public email claims. */
function tamedCommunitySync(data) {
  const secret=String(PropertiesService.getScriptProperties().getProperty('TAMED_BRIDGE_SECRET')||'').trim();
  if(!secret||!Number.isSafeInteger(data.timestamp)||Math.abs(Date.now()-data.timestamp)>60000||!Array.isArray(data.events)||data.events.length>40||!/^[a-f0-9-]{36}$/.test(data.nonce||'')||!/^[a-f0-9]{64}$/.test(data.signature||''))return tamedAccountJson({success:false,code:'SYNC_AUTH'});
  const expected=Array.from(Utilities.computeHmacSha256Signature(JSON.stringify([data.timestamp,data.nonce,data.events]),secret),value=>((value+256)%256).toString(16).padStart(2,'0')).join('');let difference=0;for(let i=0;i<64;i++)difference|=expected.charCodeAt(i)^data.signature.charCodeAt(i);if(difference)return tamedAccountJson({success:false,code:'SYNC_AUTH'});
  const cache=CacheService.getScriptCache(),key='community-sync:'+data.nonce;if(cache.get(key))return tamedAccountJson({success:false,code:'SYNC_REPLAY'});cache.put(key,'used',120);
  const ledger=tamedAccountSheet('ledger'),discussions=tamedAccountSheet('discussions'),index=tamedAccountSheet('syncIndex');
  const indexRows=tamedAccountRows('syncIndex'),discussionIds=new Set(tamedAccountRows('discussions').map(row=>String(row[0]))),ledgerIds=new Set(tamedAccountRows('ledger').map(row=>String(row[0]))),known=new Map(indexRows.map((row,i)=>[String(row[0]),{kind:String(row[1]),state:String(row[2]),row:i+2}]));
  const deleted=[];
  for(const [id,item] of known)if(item.kind!=='rating'&&(item.state==='deleted'||!discussionIds.has(id))){if(item.state!=='deleted')index.getRange(item.row,3).setValue('deleted');item.state='deleted';deleted.push(id);}
  const acknowledged=[];
  for(const event of data.events){if(!event||typeof event.id!=='string'||event.id.length>250||!['rating','comment','feedback','suggestion'].includes(event.kind)||typeof event.text!=='string'||event.text.length>3000)continue;
    const old=known.get(event.id);if(old&&old.state==='deleted'){acknowledged.push(event.id);continue;}
    const ids=event.kind==='rating'?ledgerIds:discussionIds,sheet=event.kind==='rating'?ledger:discussions;
    if(!ids.has(event.id)){sheet.appendRow([event.id,event.kind,event.article,event.title,event.registration,event.email,event.name,event.role,event.rating==null?'':event.rating,event.weight,cellText(event.text),event.shared,event.createdAt].map((value,i)=>[8,9,11].includes(i)?value:cellText(value)));ids.add(event.id);}
    if(!old){index.appendRow([event.id,event.kind,'live']);known.set(event.id,{kind:event.kind,state:'live',row:index.getLastRow()});}acknowledged.push(event.id);
  }
  const totals=new Map();for(const row of tamedAccountRows('ledger')){const value=Number(row[8]),weight=Number(row[9])||1;if(!row[2]||!Number.isFinite(value))continue;const item=totals.get(String(row[2]))||{id:String(row[2]),title:String(row[3]),editor:0,editorN:0,blue:0,green:0,other:0,community:0,weight:0,total:0};item.total+=value*weight;if(row[7]==='Editor'||row[7]==='Editorial baseline'){item.editor+=value;item.editorN++;if(row[7]==='Editor')item.blue++;}else{item.community+=value*weight;item.weight+=weight;if(row[7]==='Untamed')item.green++;else item.other++;}totals.set(item.id,item);}
  const summary=tamedAccountSheet('totals');if(summary.getLastRow()>1)summary.getRange(2,1,summary.getLastRow()-1,9).clearContent();const values=Array.from(totals.values(),item=>[item.id,cellText(item.title),item.editorN?item.editor/item.editorN:'',item.weight?item.community/item.weight:'',item.blue,item.green,item.other,item.green+item.other,item.total]);if(values.length)summary.getRange(2,1,values.length,9).setValues(values);
  return tamedAccountJson({success:true,syncProtocol:1,acknowledged,deleted});
}
function tamedEditorSource(row){const preference=normalize(row[7]);return {id:String(row[0]),title:String(row[9]||'Untitled'),name:String(row[2]||''),email:String(row[4]||''),byline:preference.indexOf('anonymous')>=0?'Anonymous':preference.indexOf('pen')>=0?String(row[3]||row[2]||'Anonymous'):String(row[2]||row[3]||'Anonymous'),genre:String(row[8]||'fiction'),language:String(row[10]||'English'),status:String(row[13]||'Received'),hasManuscript:!!row[11],hasCover:!!row[12],submittedAt:row[1] instanceof Date?row[1].toISOString():String(row[1]||'')};}
function tamedEditorAction(session,data){
  if(!/^ed-\d{6}$/i.test(session.id))return tamedAccountJson({success:false,code:'EDITOR_ONLY'});
  const sheet=SpreadsheetApp.openById(CONFIG.SPREADSHEET_ID).getSheetByName(CONFIG.SUBMISSION_SHEET),records=sheet&&sheet.getLastRow()>1?sheet.getRange(2,1,sheet.getLastRow()-1,14).getValues():[];
  if(data.action==='accountEditorList'){const offset=Number.isSafeInteger(data.offset)&&data.offset>=0?data.offset:0;const all=records.filter(row=>row[0]).map(tamedEditorSource).reverse();return tamedAccountJson({success:true,editorProtocol:1,submissions:all.slice(offset,offset+100),nextOffset:offset+100<all.length?offset+100:null,total:all.length});}
  const index=records.findIndex(row=>String(row[0])===data.id);if(index<0)return tamedAccountJson({success:false,code:'SUBMISSION_NOT_FOUND'});const row=records[index];
  if(data.action==='accountEditorSubmission')return tamedAccountJson({success:true,editorProtocol:1,submission:tamedEditorSource(row)});
  if(data.action==='accountEditorDecision'){if(!['schedule','publish','reject'].includes(data.decision))return tamedAccountJson({success:false});sheet.getRange(index+2,14).setValue(data.decision==='reject'?'Rejected':data.decision==='publish'?'Published':'Approved for Thursday');return tamedAccountJson({success:true,editorProtocol:1});}
  if(data.action==='accountEditorFile'){const match=String(row[data.kind==='cover'?12:11]||'').match(/(?:\/d\/|[?&]id=)([a-zA-Z0-9_-]+)/);if(!match)return tamedAccountJson({success:false,code:'FILE_NOT_FOUND'});const file=DriveApp.getFileById(match[1]);if(file.getSize()>MAX_ATTACHMENT_BYTES)return tamedAccountJson({success:false,code:'FILE_TOO_LARGE'});const blob=file.getBlob();return tamedAccountJson({success:true,editorProtocol:1,name:file.getName(),type:blob.getContentType(),data:Utilities.base64Encode(blob.getBytes())});}
  return tamedAccountJson({success:false,code:'INVALID_REQUEST'});
}
