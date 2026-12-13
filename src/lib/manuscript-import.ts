import { strFromU8, unzipSync } from 'fflate';
/** Text only: links, embedded objects, metadata and HTML never pass through. */
export async function importManuscript(file: File): Promise<string> {
 if (!/\.(txt|docx)$/i.test(file.name)) throw new Error('Upload a TXT or DOCX manuscript. PDF and DOC are not accepted.');
 if (!file.size || file.size > 10 * 1024 * 1024) throw new Error('Choose a nonempty manuscript under 10 MB.');
 let text: string;
 if (/\.txt$/i.test(file.name)) {
  try { text = new TextDecoder('utf-8', { fatal: true }).decode(await file.arrayBuffer()); } catch { throw new Error('Save your TXT manuscript using UTF-8 encoding.'); }
 } else {
  let xml: string;
  try {
   const files = unzipSync(new Uint8Array(await file.arrayBuffer()), { filter: entry => {
    if (entry.name !== 'word/document.xml') return false;
    if (entry.originalSize > 2 * 1024 * 1024) throw new Error('Document is too large.'); return true;
   } });
   if (!files['word/document.xml']) throw new Error('Missing document.'); xml = strFromU8(files['word/document.xml']);
  } catch { throw new Error('This DOCX could not be opened. Save a fresh DOCX or UTF-8 TXT copy.'); }
  if (/<!DOCTYPE|<!ENTITY/i.test(xml)) throw new Error('Save this manuscript as a new DOCX without external references.');
  const document = new DOMParser().parseFromString(xml, 'application/xml');
  if (document.getElementsByTagName('parsererror').length) throw new Error('This Word document is damaged. Save a fresh copy.');
  const word = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
  text = Array.from(document.getElementsByTagNameNS(word, 'p')).map(paragraph => {
   let output = '';
   const walk = (node: Node) => {
    if (node instanceof Element) {
     if (node.namespaceURI === word && ['del', 'drawing', 'object', 'pict'].includes(node.localName)) return;
     if (node.namespaceURI === word && node.localName === 'r' && node.getElementsByTagNameNS(word, 'vanish').length) return;
     if (node.namespaceURI === word && node.localName === 't') { output += node.textContent || ''; return; }
     if (node.namespaceURI === word && ['br', 'cr'].includes(node.localName)) { output += '\n'; return; }
     if (node.namespaceURI === word && node.localName === 'tab') { output += '\t'; return; }
    }
    Array.from(node.childNodes).forEach(walk);
   }; walk(paragraph); return output;
  }).join('\n\n');
 }
 text = text.replace(/\r\n?/g, '\n').replace(/\u0000/g, '').trim();
 if (text.length < 30 || text.length > 150000) throw new Error('Use a manuscript of 30–150,000 characters.');
 return text;
}
