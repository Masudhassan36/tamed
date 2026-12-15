/**
 * Add to the existing TAMED Apps Script project. In doPost, after parsing data:
 * if (data && /^final_(access|submit)$/.test(data.action)) return seasonOneFinalResponse(data);
 * Uses existing Sheets permission. Does not change TAMED submissions or writer counters.
 * The two read-only lookup tabs are seeded from the live journal and official shortlist.
 */
function seasonOneFinalResponse(data) {
  const reply = value => ContentService.createTextOutput(JSON.stringify(Object.assign({service:'season-one-final'}, value))).setMimeType(ContentService.MimeType.JSON);
  const fail = (code, message) => reply({success:false, code:code, message:message});
  const norm = value => String(value || '').trim().toLowerCase();
  const text = value => { const s = String(value || ''); return /^[\s]*[=+\-@]/.test(s) ? "'" + s : s; };
  const rows = (book, name, columns) => { const sheet = book.getSheetByName(name); if (!sheet) throw new Error('Missing lookup tab'); return sheet.getLastRow() > 1 ? sheet.getRange(2,1,sheet.getLastRow()-1,columns).getValues() : []; };
  const hash = value => Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256,value,Utilities.Charset.UTF_8).map(b=>('0'+((b+256)%256).toString(16)).slice(-2)).join('');
  const opens = Date.parse('2026-12-07T00:00:00+06:00');
  const closes = Date.parse('2027-01-09T00:00:00+06:00');
  const lock = LockService.getScriptLock();
  try {
    if (!data || !['final_access','final_submit'].includes(data.action)) return fail('INVALID','Please reopen the finalist form.');
    const id = String(data.registration_id || '').trim().toUpperCase();
    if (!/^BCWO-(?:[A-Z0-9]{4}-\d{3}|01-[A-Z0-9]{6})$/.test(id)) return fail('INVALID','Enter your complete Season 1 Registration ID.');
    if (JSON.stringify(data).length > 20000) return fail('INVALID','Please shorten your feedback.');
    const book = SpreadsheetApp.openById(CONFIG.SPREADSHEET_ID);
    const writer = rows(book,'Authorized Writers',6).find(row=>String(row[0]).trim().toUpperCase()===id);
    if (!writer || /inactive|blocked|disqualified|revoked|rejected|cancelled/i.test(String(writer[5]))) return fail('NOT_FINALIST','This Registration ID could not be verified as a Season 1 finalist. Check the ID or contact BCWO.');
    const email = norm(writer[4]);
    const finalist = rows(book,'Season 1 Finalists',3).find(row=>[row[0]].concat(JSON.parse(row[2] || '[]')).includes(hash(email)));
    if (!email || !finalist) return fail('NOT_FINALIST','This Registration ID could not be verified as a Season 1 finalist. Check the ID or contact BCWO.');
    const emails = [String(finalist[0])].concat(JSON.parse(finalist[2] || '[]'));
    const owned = new Set(rows(book,'Submissions',5).filter(row=>emails.includes(hash(norm(row[4])))).map(row=>String(row[0]).trim()));
    const pieces = rows(book,'Season 1 Published Pieces',6).filter(row=>owned.has(String(row[0])) && /^https:\/\/www\.tamed\.online\/article\//.test(String(row[2]))).map(row=>({id:String(row[0]),title:String(row[1]),url:String(row[2]),rating:String(row[3] || ''),field:String(row[4]),issue:Number(row[5])}));
    // Original and replacement Registration IDs share one finalist key.
    const selections = () => rows(book,'Season 1 Final Round',16).filter(row=>String(row[15])===String(finalist[0]));
    const receiptOf = row => row ? {receipt:String(row[7]),pieceId:String(row[3]),title:String(row[4]),savedAt:new Date(row[0]).toISOString()} : null;
    const response = selection => reply({success:true,name:String(finalist[1]),pieces:pieces,selection:selection});
    if (data.action==='final_access') return response(receiptOf(selections().pop()));
    const feedback = data.feedback || {};
    const fields = ['experience','improvements','contribution','anythingElse'];
    if (typeof feedback !== 'object' || Array.isArray(feedback) || fields.some(key=>feedback[key]!==undefined && (typeof feedback[key]!=='string' || feedback[key].length>3000))) return fail('INVALID','Please keep each feedback answer within 3,000 characters.');
    const choices = ['', 'Yes','Maybe, I would like to know more','Not at the moment'];
    const allowedRoles = ['Writing & editing','Curating the Circle','Hosting & speaking','Design & creative work','Events & outreach','Something else'];
    if (!choices.includes(feedback.collaboration || '') || (feedback.roles!==undefined && (!Array.isArray(feedback.roles) || feedback.roles.length>6 || feedback.roles.some(role=>!allowedRoles.includes(role))))) return fail('INVALID','Please check your collaboration answers.');
    const piece = pieces.find(item=>item.id===data.piece_id);
    if (!piece || data.confirmed!==true) return fail('INVALID_PIECE','Choose one of your own published pieces and confirm your selection.');
    lock.waitLock(25000);
    const previous = selections().pop();
    const canContact = ['Yes','Maybe, I would like to know more'].includes(feedback.collaboration || '');
    const feedbackValues = [text(feedback.experience),text(feedback.improvements),text(feedback.collaboration),text(canContact ? (feedback.roles || []).join(', ') : ''),text(canContact ? feedback.contribution : ''),canContact && feedback.contactConsent===true ? 'Yes' : 'No',text(feedback.anythingElse)];
    // Retried identical writes return the existing receipt, including after the deadline.
    if (previous && String(previous[3])===piece.id && JSON.stringify(previous.slice(8,15).map(String))===JSON.stringify(feedbackValues)) return response(receiptOf(previous));
    if (Date.now()<opens || Date.now()>=closes) return fail('CLOSED','Season 1 piece selection closed on 8 January 2027 at 11:59 PM Bangladesh time.');
    const savedAt = new Date();
    const receipt = 'S1-'+Utilities.getUuid();
    book.getSheetByName('Season 1 Final Round').appendRow([savedAt,id,text(finalist[1]),piece.id,text(piece.title),piece.url,text(piece.rating),receipt].concat(feedbackValues,[String(finalist[0])]));
    SpreadsheetApp.flush();
    return response({receipt:receipt,pieceId:piece.id,title:piece.title,savedAt:savedAt.toISOString()});
  } catch (error) {
    console.log('Season 1 final request could not be confirmed.');
    return fail('UNAVAILABLE','We could not confirm your request. Please enter your Registration ID again to check your selection, then retry if needed.');
  } finally { if (lock.hasLock()) lock.releaseLock(); }
}
