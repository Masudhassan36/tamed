/* eslint-disable @next/next/no-img-element -- Writer-linked images use arbitrary HTTPS hosts. */
import { writingFontIds } from '../lib/writing-fonts';
import { Fragment, type ReactNode } from 'react';
import { DOCUMENT_PREFIX, imageLink, writingSource } from '../lib/writing-format';
function inline(text: string, depth = 0): ReactNode {
 if (depth > 4) return text;
 return text.split(/(\*\*[^*\n]+\*\*|\*[^*\n]+\*|~~[^~\n]+~~|__[^_\n]+__)/g).map((part, index) => {
  const content = part.slice(part.startsWith('*') && !part.startsWith('**') ? 1 : 2, part.startsWith('*') && !part.startsWith('**') ? -1 : -2);
  if (part.startsWith('**') && part.endsWith('**')) return <strong key={index}>{inline(content, depth + 1)}</strong>;
  if (part.startsWith('*') && part.endsWith('*')) return <em key={index}>{inline(content, depth + 1)}</em>;
  if (part.startsWith('~~') && part.endsWith('~~')) return <s key={index}>{inline(content, depth + 1)}</s>;
  if (part.startsWith('__') && part.endsWith('__')) return <u key={index}>{inline(content, depth + 1)}</u>;
  return part;
 });
}
export default function WritingBody({ text, privateReading = false }: { text: string; privateReading?: boolean }) {
 const blocks = text.startsWith(DOCUMENT_PREFIX) ? writingSource(text).split(/\n\s*\n/) : null;
 if (!blocks) return <>{text.split(/\n\n+/).map((paragraph, index) => <p key={index} id={'passage-' + index} data-reader-block={'passage-' + index}>{paragraph}</p>)}</>;
 return <>{blocks.map((source, index) => {
  let block = source, font = '';
  const face = block.match(/^::font ([a-z0-9-]+)\n/); if (face && writingFontIds.has(face[1])) { font = face[1]; block = block.slice(face[0].length); }
  const props = { id: 'passage-' + index, 'data-reader-block': 'passage-' + index, className: font ? 'writing-font-' + font : undefined };
  const heading = block.match(/^(#{1,3}) ([\s\S]+)$/), image = block.match(/^!\[([^\]\n]{0,300})\]\(([^\s)]+)\)$/);
  let node: ReactNode;
  if (heading) { const Tag = heading[1].length === 1 ? 'h2' : heading[1].length === 2 ? 'h3' : 'h4'; node = <Tag {...props}>{inline(heading[2])}</Tag>; }
  else if (/^(---|\* \* \*)$/.test(block)) node = <hr aria-label="Section break"/>;
  else if (image && imageLink(image[2])) node = privateReading ? <p {...props}>[Linked image withheld during anonymous review: {image[1] || 'Illustration'}]</p> : <figure><img src={imageLink(image[2])!} alt={image[1]} loading="lazy" referrerPolicy="no-referrer"/>{image[1] && <figcaption>{image[1]}</figcaption>}</figure>;
  else if (block.startsWith('> ')) node = <blockquote {...props}>{inline(block.replace(/^> /gm, ''))}</blockquote>;
  else if (block.startsWith('::note ')) node = <aside {...props} className={'writing-reader-note ' + (props.className || '')}><strong>Note to the reader</strong><p>{inline(block.slice(7))}</p></aside>;
  else if (block.split('\n').every(line => /^- /.test(line))) node = <ul {...props}>{block.split('\n').map((line, n) => <li key={n}>{inline(line.slice(2))}</li>)}</ul>;
  else node = <p {...props}>{inline(block)}</p>;
  return <Fragment key={index}>{node}</Fragment>;
 })}</>;
}
