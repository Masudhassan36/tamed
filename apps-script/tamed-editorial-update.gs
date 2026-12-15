/** ADDITIVE PATCH. No doPost/doGet/CONFIG replacement; preserves shared Season 1 routes. */
function tamedEditorialDispatch(e) {
  let data;try{data=JSON.parse(e.postData.contents);}catch(error){return null;}
  if(!data||!['accountEditorialHealth','accountEditorList','accountEditorSubmission','accountEditorFile','accountEditorDecision'].includes(data.action))return null;
  const reply=value=>tamedAccountJson(Object.assign({editorProtocol:2},value));
  if(data.action==='accountEditorialHealth')return reply({success:true,sharedRouterPreserved:true});
  const lock=LockService.getScriptLock();if(!lock.tryLock(5000))return reply({success:false,code:'ACCOUNT_RATE_LIMIT'});
  try{
    const session=tamedAccountSession(data.token);if(!session||!/^ed-\d{6}$/i.test(session.id))return reply({success:false,code:'EDITOR_ONLY'});
    const book=SpreadsheetApp.openById(CONFIG.SPREADSHEET_ID),sheet=book.getSheetByName(CONFIG.SUBMISSION_SHEET),records=sheet&&sheet.getLastRow()>1?sheet.getRange(2,1,sheet.getLastRow()-1,14).getValues():[];
    const authorSheet=book.getSheetByName(CONFIG.AUTHORIZED_SHEET),writers=authorSheet&&authorSheet.getLastRow()>1?authorSheet.getRange(2,1,authorSheet.getLastRow()-1,6).getDisplayValues():[],ownership=tamedAccountRows('ownership');
    const source=row=>{
      const preference=normalize(row[7]),bindings=ownership.filter(link=>String(link[0])===String(row[0]));
      const registered=writers.filter(writer=>(bindings.length?bindings.some(link=>normalize(link[1])===normalize(writer[0])&&normalize(link[2])===normalize(writer[4])):normalize(writer[4])===normalize(row[4])));
      const registrationIds=Array.from(new Set(registered.map(writer=>String(writer[0]))));
      return {id:String(row[0]),title:String(row[9]||'Untitled'),name:String(row[2]||''),email:String(row[4]||''),registrationId:registrationIds.length===1?registrationIds[0]:'',registrationIds,byline:preference.indexOf('anonymous')>=0?'Anonymous':preference.indexOf('pen')>=0?String(row[3]||row[2]||'Anonymous'):String(row[2]||row[3]||'Anonymous'),genre:String(row[8]||'fiction'),language:String(row[10]||'English'),status:String(row[13]||'Received'),hasManuscript:!!row[11],hasCover:!!row[12],submittedAt:row[1] instanceof Date?row[1].toISOString():String(row[1]||'')};
    };
    if(data.action==='accountEditorList'){
      if((data.include!==undefined&&(!Array.isArray(data.include)||data.include.length>10000||data.include.some(id=>typeof id!=='string'||id.length>150)))||!Array.isArray(data.exclude)||data.exclude.length>10000||data.exclude.some(id=>typeof id!=='string'||id.length>150))return reply({success:false,code:'INVALID_REQUEST'});
      const included=Array.isArray(data.include)?new Set(data.include):null;
      const excluded=new Set(data.exclude),offset=Number.isSafeInteger(data.offset)&&data.offset>=0?data.offset:0;
      const all=records.filter(row=>row[0]&&(!included||included.has(String(row[0])))&&!excluded.has(String(row[0]))&&!/^(published|accepted|rejected|declined|approved for thursday|scheduled)(\b|$)/i.test(String(row[13]||'').trim())).map(source).reverse();
      return reply({success:true,submissions:all.slice(offset,offset+100),nextOffset:offset+100<all.length?offset+100:null,total:all.length});
    }
    const index=records.findIndex(row=>String(row[0])===data.id);if(index<0)return reply({success:false,code:'SUBMISSION_NOT_FOUND'});const row=records[index];
    if(data.action==='accountEditorSubmission')return reply({success:true,submission:source(row)});
    if(data.action==='accountEditorDecision'){
      if(!['schedule','reject','hold'].includes(data.decision))return reply({success:false,code:'INVALID_REQUEST'});
      const label=data.decision==='reject'?'Rejected':data.decision==='hold'?'Pending — next issue':'Scheduled · issue '+Number(data.issueNumber)+' · '+new Date(Number(data.releaseAt)).toISOString();
      sheet.getRange(index+2,14).setValue(label);return reply({success:true});
    }
    if(data.action==='accountEditorFile'){
      const match=String(row[data.kind==='cover'?12:11]||'').match(/(?:\/d\/|[?&]id=)([a-zA-Z0-9_-]+)/);if(!match)return reply({success:false,code:'FILE_NOT_FOUND'});const file=DriveApp.getFileById(match[1]);if(file.getSize()>MAX_ATTACHMENT_BYTES)return reply({success:false,code:'FILE_TOO_LARGE'});const blob=file.getBlob();return reply({success:true,name:file.getName(),type:blob.getContentType(),data:Utilities.base64Encode(blob.getBytes())});
    }
  }catch(error){console.error('TAMED editorial action failed',error&&error.name);return reply({success:false,code:'EDITOR_UNAVAILABLE'});}finally{lock.releaseLock();}
  return reply({success:false,code:'INVALID_REQUEST'});
}
