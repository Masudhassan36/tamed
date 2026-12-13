"use client";
import { useCallback, useEffect, useImperativeHandle, useRef, useState, type RefObject } from 'react';
import Link from 'next/link';
import { accountRequest, validAnnotation } from '@/lib/account-client';
import { textPoint, type ReadingPosition } from '@/lib/reader-position';
import type { Annotation } from '@/types/account';

type Draft = Pick<Annotation, 'start' | 'end' | 'quote'>;
const colors = ['yellow', 'green', 'blue', 'pink'] as const;
type Registry = { set(key: string, value: unknown): void; delete(key: string): void };
function rangeFor(root: HTMLElement, item: Draft): Range | null {
  const blocks = Array.from(root.querySelectorAll('[data-reader-block]'));
  const first = blocks.find(block => block.id === item.start.block), last = blocks.find(block => block.id === item.end.block);
  if (!first || !last) return null;
  const start = textPoint(first, item.start.offset), end = textPoint(last, item.end.offset, true);
  if (!start || !end) return null;
  // Only reapply ranges whose text still matches; edits must not highlight unrelated passages.
  const range = document.createRange();
  range.setStart(start.node, start.offset); range.setEnd(end.node, end.offset);
  return range.toString() === item.quote ? range : null;
}
function localItems(key: string): Annotation[] {
  try { const value = JSON.parse(localStorage.getItem(key) || '[]'); return Array.isArray(value) ? value.filter(validAnnotation).slice(0, 500) : []; } catch { return []; }
}
export default function ReadingLibrary({ slug, title, root, onJump, getPosition, actions }: {
  slug: string; title: string; root: RefObject<HTMLDivElement | null>;
  onJump: (point: ReadingPosition) => void; getPosition: () => ReadingPosition; actions: RefObject<{ bookmark: () => void } | null>;
}) {
  const key = `tamed-library:${slug}`;
  const [items, setItems] = useState<Annotation[]>(() => typeof window === 'undefined' ? [] : localItems(key));
  const [signedIn, setSignedIn] = useState(false);
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [note, setNote] = useState('');
  const [color, setColor] = useState<Annotation['color']>('yellow');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [canPaint] = useState(() => typeof CSS !== 'undefined' && 'highlights' in CSS && 'Highlight' in window);
  const [editing, setEditing] = useState<string | null>(null);
  const editor = useRef<HTMLElement>(null);
  const jumpRef = useRef(onJump);
  useEffect(() => { jumpRef.current = onJump; });
  useEffect(() => {
    let active = true;
    accountRequest<{ annotations: Annotation[]; nextCursor?: number | null }>(undefined, {}, slug).then(async value => {
      if (!active) return;
      setSignedIn(true); setItems(value.annotations.filter(validAnnotation));
      const savedId = new URLSearchParams(location.search).get('saved');
      const saved = value.annotations.find(item => item.id === savedId);
      if (saved) jumpRef.current(saved.start);
      let cursor = value.nextCursor;
      const collected = [...value.annotations];
      while (active && cursor != null) {
        const page = await accountRequest<{ annotations: Annotation[]; nextCursor?: number | null }>(undefined, {}, slug, cursor);
        collected.push(...page.annotations.filter(validAnnotation));
        if (active) setItems(current => [...new Map([...collected, ...current].map(item => [item.id, item])).values()]);
        const selected = page.annotations.find(item => item.id === savedId);
        if (selected && active) jumpRef.current(selected.start);
        if (page.nextCursor == null || page.nextCursor <= cursor) break;
        cursor = page.nextCursor;
      }
    }).catch(() => { /* Guests retain their device library. Private account data is not cached here. */ });
    return () => { active = false; };
  }, [key, slug]);
  useEffect(() => {
    const clear = () => { setSignedIn(false); setItems(localItems(key)); setDraft(null); setNote(''); };
    const storage = (event: StorageEvent) => { if (event.key === 'tamed-account-signout') clear(); };
    const restored = (event: PageTransitionEvent) => { if (event.persisted) accountRequest<{ annotations: Annotation[] }>(undefined, {}, slug).then(value => { setSignedIn(true); setItems(value.annotations.filter(validAnnotation)); }).catch(clear); };
    window.addEventListener('tamed-account-signed-out', clear); window.addEventListener('storage', storage); window.addEventListener('pageshow', restored);
    return () => { window.removeEventListener('tamed-account-signed-out', clear); window.removeEventListener('storage', storage); window.removeEventListener('pageshow', restored); };
  }, [key, slug]);
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    const capture = () => {
      if (editor.current?.contains(document.activeElement)) return;
      const selection = window.getSelection();
      if (!selection || selection.isCollapsed || !selection.rangeCount || !root.current) return;
      const range = selection.getRangeAt(0);
      const first = (range.startContainer.nodeType === Node.ELEMENT_NODE ? range.startContainer as Element : range.startContainer.parentElement)?.closest<HTMLElement>('[data-reader-block]');
      const last = (range.endContainer.nodeType === Node.ELEMENT_NODE ? range.endContainer as Element : range.endContainer.parentElement)?.closest<HTMLElement>('[data-reader-block]');
      if (!first || !last || !root.current.contains(first) || !root.current.contains(last) || !first.closest('.article-body') || !last.closest('.article-body')) return;
      const quote = range.toString();
      if (!quote.trim() || quote.length > 4000) { setMessage('Select a passage of up to 4,000 characters.'); return; }
      const prefix = document.createRange(); prefix.selectNodeContents(first); prefix.setEnd(range.startContainer, range.startOffset);
      const suffix = document.createRange(); suffix.selectNodeContents(last); suffix.setEnd(range.endContainer, range.endOffset);
      setDraft({ quote, start: { block: first.id, offset: prefix.toString().length }, end: { block: last.id, offset: suffix.toString().length } });
      setNote(''); setEditing(null); setMessage('');
    };
    const changed = () => { clearTimeout(timer); timer = setTimeout(capture, 250); };
    document.addEventListener('mouseup', capture); document.addEventListener('touchend', capture);
    document.addEventListener('selectionchange', changed);
    return () => { clearTimeout(timer); document.removeEventListener('mouseup', capture); document.removeEventListener('touchend', capture); document.removeEventListener('selectionchange', changed); };
  }, [root]);
  useEffect(() => {
    if (typeof CSS === 'undefined') return;
    const registry = (CSS as unknown as { highlights?: Registry }).highlights;
    const Constructor = (window as unknown as { Highlight?: new(...ranges: Range[]) => unknown }).Highlight;
    if (!registry || !Constructor || !root.current) return;
    for (const color of colors) {
      const ranges = items.filter(item => item.color === color && item.kind !== 'bookmark').flatMap(item => { const range = rangeFor(root.current!, item); return range ? [range] : []; });
      registry.set(`tamed-${color}`, new Constructor(...ranges));
    }
    return () => { for (const color of colors) registry.delete(`tamed-${color}`); };
  }, [items, root]);
  const persist = useCallback(async (next: Annotation[], item?: Annotation, deleted?: string) => {
    if (signedIn) {
      if (item) await accountRequest('save', { annotation: item });
      if (deleted) await accountRequest('delete', { id: deleted });
    } else {
      try { localStorage.setItem(key, JSON.stringify(next)); } catch { throw new Error('Device storage is unavailable. Sign in to save this passage.'); }
    }
    setItems(next);
  }, [signedIn, key]);
  async function save(kind: Annotation['kind']) {
    const point = getPosition();
    const selection = kind === 'bookmark' ? { start: point, end: point, quote: title } : draft ?? { start: point, end: point, quote: title };
    const item: Annotation = { id: kind === 'bookmark' ? crypto.randomUUID() : editing ?? crypto.randomUUID(), slug, kind, ...selection, color, note: kind === 'bookmark' ? '' : note, updatedAt: new Date().toISOString() };
    if (!validAnnotation(item)) return;
    setBusy(true);
    try {
      await persist([item, ...items.filter(value => value.id !== item.id)].slice(0, 500), item);
      setDraft(null); setNote(''); setEditing(null); window.getSelection()?.removeAllRanges();
      setMessage(signedIn ? 'Saved to your private reading library.' : 'Saved on this device. Sign in to keep a synced library.');
    } catch (error) { setMessage((error as Error).message); } finally { setBusy(false); }
  }
  useImperativeHandle(actions, () => ({ bookmark: () => { void save('bookmark'); } }));
  async function remove(id: string) {
    setBusy(true);
    try { await persist(items.filter(item => item.id !== id), undefined, id); }
    catch (error) { setMessage((error as Error).message); } finally { setBusy(false); }
  }
  async function importLocal() {
    setBusy(true);
    try {
      const merged = new Map(items.map(item => [item.id, item]));
      for (const item of localItems(key)) if (!merged.has(item.id)) { await accountRequest('save', { annotation: item }); merged.set(item.id, item); }
      setItems([...merged.values()]); localStorage.removeItem(key); setMessage('Device passages imported into your account.');
    } catch (error) { setMessage((error as Error).message); } finally { setBusy(false); }
  }
  return <div className="reading-library">
    <button type="button" className="reading-library-toggle" aria-expanded={open} onClick={() => setOpen(!open)}>✎ <span>Highlights & notes</span>{items.length > 0 && ` · ${items.length}`}</button>
    {open && <aside className="reading-library-panel" aria-label="Your reading library"><header><h2>Your margins</h2><button type="button" onClick={() => setOpen(false)} aria-label="Close reading library">×</button></header>
      <p className="reader-panel-note">{signedIn ? 'Private and saved to your account.' : <>Saved on this device. <Link href="/login">Sign in to sync ↗</Link></>}</p>
      <button type="button" disabled={busy} onClick={() => { setDraft(null); setNote(''); setEditing(null); void save('bookmark'); }}>+ Bookmark current page</button>
      {signedIn && <button type="button" disabled={busy} onClick={importLocal}>Import device passages</button>}
      {!canPaint && <p className="reader-panel-note">This browser can save passages and notes, but cannot display coloured text highlights.</p>}
      {!items.length && <p className="reader-panel-note">Select words in the writing to highlight them or leave yourself a note.</p>}
      {items.map(item => <article data-color={item.color} key={item.id}><button type="button" className="reading-library-quote" onClick={() => { onJump(item.start); setOpen(false); }}>{item.quote || 'Saved place'}</button>{item.note && <p>{item.note}</p>}<div><button type="button" onClick={() => { setDraft({ start: item.start, end: item.end, quote: item.quote }); setNote(item.note); setColor(item.color); setEditing(item.id); }}>Edit note</button><button type="button" disabled={busy} onClick={() => remove(item.id)}>Remove</button></div></article>)}
      <Link href="/account">Open my full library ↗</Link>
    </aside>}
    {draft && <section className="reading-annotation-editor" ref={editor} aria-label="Save selected passage"><header><p>{editing ? 'Your note in the margin' : 'Keep this passage'}</p><button type="button" aria-label="Cancel selection" onClick={() => { setDraft(null); setEditing(null); }}>×</button></header><blockquote>{draft.quote}</blockquote><fieldset><legend>Highlight colour</legend><div className="reading-colors">{colors.map(value => <button key={value} type="button" data-color={value} aria-pressed={color === value} onClick={() => setColor(value)}>{value}</button>)}</div></fieldset><label>A note to yourself<textarea maxLength={2000} value={note} onChange={event => setNote(event.target.value)} placeholder="What stayed with you?" /></label><button type="button" disabled={busy} onClick={() => save(note.trim() ? 'note' : 'highlight')}>{busy ? 'Saving…' : 'Save passage'}</button></section>}
    {message && <p className="reading-library-message" role="status">{message}<button type="button" aria-label="Dismiss message" onClick={() => setMessage('')}>×</button></p>}
  </div>;
}
