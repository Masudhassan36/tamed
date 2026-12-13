import assert from 'node:assert/strict';
import { DOMParser } from '@xmldom/xmldom';
import { zipSync, strToU8 } from 'fflate';
import { importManuscript } from '../src/lib/manuscript-import.ts';
// An XML DOM, not a browser. No tabs, page navigation, script execution or network.
globalThis.DOMParser = DOMParser;
globalThis.Element = new DOMParser().parseFromString('<root/>', 'application/xml').documentElement.constructor;
const text = 'A first paragraph with enough words.\n\nA second paragraph.\nA verse line.\nবাংলা ভাষার একটি লেখা।';
assert.equal(await importManuscript(new File([text], 'story.txt')), text);
await assert.rejects(() => importManuscript(new File(['%PDF'], 'story.pdf')), /TXT or DOCX/);
await assert.rejects(() => importManuscript(new File([new Uint8Array([0xff, 0xff])], 'bad.txt')), /UTF-8/);
const xml = `<?xml version="1.0"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:r><w:t>A first paragraph with enough words.</w:t></w:r></w:p><w:p><w:r><w:t>A second paragraph.</w:t><w:br/><w:t>A verse line.</w:t></w:r></w:p><w:p><w:r><w:t>বাংলা ভাষার একটি লেখা।</w:t></w:r><w:del><w:r><w:delText>Deleted author signature</w:delText></w:r></w:del><w:r><w:rPr><w:vanish/></w:rPr><w:t>Hidden name</w:t></w:r><w:drawing><w:t>Embedded author</w:t></w:drawing></w:p></w:body></w:document>`;
const zip = zipSync({ 'word/document.xml': strToU8(xml), 'docProps/core.xml': strToU8('<creator>Private Author</creator>'), 'word/comments.xml': strToU8('<comment>Private email@example.com</comment>') });
assert.equal(await importManuscript(new File([zip], 'story.docx')), text.replace('A verse line.\n', 'A verse line.\n\n'));
await assert.rejects(() => importManuscript(new File([zipSync({ 'word/document.xml': strToU8('<!DOCTYPE x [<!ENTITY writer "private">]><x/>') })], 'entities.docx')), /external references/);
await assert.rejects(() => importManuscript(new File([zipSync({ 'word/document.xml': strToU8('x'.repeat(2 * 1024 * 1024 + 1)) })], 'bomb.docx')), /could not be opened/);
await assert.rejects(() => importManuscript(new File(['not a zip'], 'fake.docx')), /could not be opened/);
console.log('PASS: real TXT/DOCX conversion, UTF-8/Bengali and line breaks, metadata/comment/deleted/hidden-text exclusion, invalid formats, external entities and decompression size bounds. XML DOM only; no browser.');
