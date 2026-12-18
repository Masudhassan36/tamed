"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import Link from "next/link";
import AdSenseUnit from './AdSenseUnit';
import ReaderCover from './ReaderCover';
import ReadingLibrary from './ReadingLibrary';
import { capturePosition, positionRange, type ReadingPosition } from "@/lib/reader-position";

type Settings = { mode: 'book' | 'article'; theme: 'site' | 'paper' | 'sepia' | 'warm' | 'dark'; font: 'literary' | 'classic' | 'sans' | 'mono'; size: number; spacing: number; margins: number; spread: boolean; explicitTheme?: boolean };
type Section = { id: string; title: string };
type Bookmark = { position: ReadingPosition; label: string };
const defaults: Settings = { mode: 'book', theme: 'site', font: 'literary', size: 21, spacing: 1.7, margins: 32, spread: false };
const fonts = { literary: 'var(--serif)', classic: 'Georgia, var(--font-reading-bengali), serif', sans: 'var(--sans), var(--font-reading-bengali)', mono: '"Courier New", var(--font-reading-bengali), monospace' };
const initialPosition: ReadingPosition = { block: 'reading-start', offset: 0 };
function pageStride(view: HTMLElement): number {
  const gap = Number.parseFloat(getComputedStyle(view.firstElementChild!).columnGap) || 0;
  return view.clientWidth + gap;
}

function readStored(key: string): unknown {
  try { return JSON.parse(localStorage.getItem(key) ?? 'null'); } catch { return null; }
}
function writeStored(key: string, value: unknown) {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* Reading also works without device storage. */ }
}
function sectionHash(): string {
  try { return decodeURIComponent(window.location.hash.slice(1)); } catch { return ''; }
}
function validPosition(value: unknown): value is ReadingPosition {
  return !!value && typeof value === 'object' && 'block' in value && typeof value.block === 'string'
    && 'offset' in value && typeof value.offset === 'number' && Number.isFinite(value.offset) && value.offset >= 0;
}
function loadSettings(): Settings {
  const value = readStored('tamed-reader-settings') as Partial<Settings> | null;
  return {
    mode: value?.mode === 'article' ? 'article' : 'book',
    theme: value?.theme === 'sepia' || value?.theme === 'dark' || value?.theme === 'warm' ? value.theme : 'paper',
    font: value?.font && ['literary', 'classic', 'sans', 'mono'].includes(value.font) ? value.font : 'literary',
    size: typeof value?.size === 'number' ? Math.min(32, Math.max(16, value.size)) : defaults.size,
    spacing: typeof value?.spacing === 'number' ? Math.min(2.2, Math.max(1.3, value.spacing)) : defaults.spacing,
    margins: typeof value?.margins === 'number' ? Math.min(64, Math.max(16, value.margins)) : defaults.margins,
    spread: value?.spread === true,
  };
}

export default function ImmersiveReader({ slug, title, coverImage, imageAlt, children, privateReading = false }: { slug: string; title: string; coverImage: string; imageAlt: string; children: ReactNode; privateReading?: boolean }) {
  const [settings, setSettings] = useState<Settings>({ ...defaults, mode: 'article' });
  const [ready, setReady] = useState(false);
  const [page, setPage] = useState(0);
  const [pages, setPages] = useState(1);
  const [columns, setColumns] = useState(1);
  const [panel, setPanel] = useState<'contents' | 'settings' | null>(null);
  const [quiet, setQuiet] = useState(false);
  const [sections, setSections] = useState<Section[]>([]);
  const [bookmarks, setBookmarks] = useState<Bookmark[]>([]);
  const [notice, setNotice] = useState('');
  const libraryActions = useRef<{ bookmark: () => void } | null>(null);
  const [fullscreen, setFullscreen] = useState(false);
  const viewport = useRef<HTMLDivElement>(null);
  const content = useRef<HTMLDivElement>(null);
  const tail = useRef<HTMLSpanElement>(null);
  const shell = useRef<HTMLElement>(null);
  const anchor = useRef<ReadingPosition>(initialPosition);
  const pageRef = useRef(0);
  const touch = useRef<{ x: number; y: number; target: EventTarget | null } | null>(null);
  const panelTrigger = useRef<HTMLButtonElement | null>(null);
  const book = ready && settings.mode === 'book';
  const storageKey = `tamed-reading:${slug}`;

  const savePosition = useCallback(() => {
    if (!content.current || !viewport.current) return;
    anchor.current = settings.mode === 'book' && pageRef.current === 0 ? initialPosition : capturePosition(content.current, viewport.current, settings.mode === 'book');
    writeStored(storageKey, anchor.current);
  }, [settings.mode, storageKey]);

  const locate = useCallback((position: ReadingPosition) => {
    if (!content.current || !viewport.current) return;
    if (settings.mode === 'book' && position.block === 'reading-start') {
      pageRef.current = 0; setPage(0); viewport.current.scrollLeft = 0; return;
    }
    const range = positionRange(content.current, position);
    if (!range) return;
    if (settings.mode === 'book') {
      const box = viewport.current.getBoundingClientRect();
      const x = range.getBoundingClientRect().left - box.left + viewport.current.scrollLeft;
      const stride = pageStride(viewport.current);
      const target = Math.max(0, Math.floor((x + 1) / stride)) + 1;
      viewport.current.scrollLeft = (target - 1) * stride;
      pageRef.current = target;
      setPage(target);
    } else {
      window.scrollBy({ top: range.getBoundingClientRect().top - 110, behavior: 'instant' });
    }
  }, [settings.mode]);

  useEffect(() => {
    const root = content.current;
    if (!root) return;
    const blocks = root.querySelectorAll<HTMLElement>('.article-header h1, .article-body > p, .article-body > h2, .article-body > h3, .article-body > blockquote, .article-body td p');
    blocks.forEach((block, index) => {
      block.id ||= index === 0 ? 'reading-start' : `reading-block-${index}`;
      block.dataset.readerBlock = '';
    });
    const headings = Array.from(root.querySelectorAll<HTMLElement>('.article-body h2[id], .article-body h3[id]')).map((heading) => ({ id: heading.id, title: heading.textContent ?? '' }));
    setSections([{ id: 'reading-start', title: 'Beginning' }, ...headings]);
    const stored = readStored(storageKey);
    if (validPosition(stored)) anchor.current = stored;
    const saved = readStored(`${storageKey}:bookmarks`);
    if (Array.isArray(saved)) setBookmarks(saved.filter((item): item is Bookmark => !!item && typeof item.label === 'string' && validPosition(item.position)).slice(0, 30));
    const hash = sectionHash();
    if (hash && Array.from(blocks).some((block) => block.id === hash)) anchor.current = { block: hash, offset: 0 };
    const preferences = loadSettings();
    if (hash === 'reader-discussion') preferences.mode = 'article';
    setSettings(preferences);
    setReady(true);
  }, [storageKey]);

  useLayoutEffect(() => {
    if (!ready || !viewport.current) return;
    let active = true;
    let frame = 0;
    const measure = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        if (!active || !viewport.current) return;
        const view = viewport.current;
        view.style.setProperty('--reader-page-height', `${view.clientHeight}px`);
        const count = settings.spread && view.clientWidth >= 900 && settings.size <= 26 ? 2 : 1;
        view.style.setProperty('--reader-columns', String(count));
        setColumns(count);
        const stride = pageStride(view);
        const total = book ? Math.max(1, Math.ceil(((content.current?.scrollWidth ?? view.clientWidth) + stride - view.clientWidth) / stride - 0.01)) : 1;
        if (tail.current) tail.current.style.left = `${total * stride - (stride - view.clientWidth) - 1}px`;
        setPages(book ? total + 1 : 1);
        if (!book && sectionHash() === 'reader-discussion') document.getElementById('reader-discussion')?.scrollIntoView({ behavior: 'instant' });
        else locate(anchor.current);
      });
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(viewport.current);
    document.fonts.ready.then(() => { if (active) measure(); });
    content.current?.querySelectorAll('img').forEach((image) => image.addEventListener('load', measure));
    const images = content.current?.querySelectorAll('img');
    return () => { active = false; cancelAnimationFrame(frame); observer.disconnect(); images?.forEach((image) => image.removeEventListener('load', measure)); };
  }, [ready, book, settings.size, settings.spacing, settings.margins, settings.spread, settings.font, locate]);

  useEffect(() => {
    if (!ready) return;
    document.body.classList.toggle('tamed-book-open', book);
    if (book) shell.current?.focus({ preventScroll: true });
    return () => document.body.classList.remove('tamed-book-open');
  }, [book, ready]);

  useEffect(() => {
    if (!ready) return;
    let timer: ReturnType<typeof setTimeout>;
    const onScroll = () => { clearTimeout(timer); timer = setTimeout(savePosition, 180); };
    const onHash = () => {
      const id = sectionHash();
      if (Array.from(content.current?.querySelectorAll('[data-reader-block]') ?? []).some((block) => block.id === id)) {
        anchor.current = { block: id, offset: 0 };
        locate(anchor.current);
        savePosition();
      }
    };
    window.addEventListener('hashchange', onHash);
    if (!book) window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('pagehide', savePosition);
    return () => { clearTimeout(timer); window.removeEventListener('scroll', onScroll); window.removeEventListener('hashchange', onHash); window.removeEventListener('pagehide', savePosition); };
  }, [book, ready, savePosition, locate]);

  useEffect(() => {
    if (!panel) return;
    const first = shell.current?.querySelector<HTMLElement>('.reader-panel button, .reader-panel a, .reader-panel input');
    first?.focus({ preventScroll: true });
  }, [panel]);

  useEffect(() => {
    const changed = () => { setFullscreen(document.fullscreenElement === shell.current); if (!document.fullscreenElement) setQuiet(false); };
    document.addEventListener('fullscreenchange', changed);
    return () => { document.removeEventListener('fullscreenchange', changed); };
  }, []);
  async function focus() {
    if (document.fullscreenElement) { await document.exitFullscreen().catch(() => {}); setQuiet(false); return; }
    update({ mode: 'book' }); setPanel(null); setQuiet(true);
    if (shell.current?.requestFullscreen) {
      try { await shell.current.requestFullscreen(); } catch { setNotice('Quiet focus is on. Fullscreen is unavailable in this browser.'); }
    } else setNotice('Quiet focus is on. Fullscreen is unavailable in this browser.');
  }

  const update = (patch: Partial<Settings>) => {
    savePosition();
    const next = { ...settings, ...patch, explicitTheme: patch.theme ? true : settings.explicitTheme };
    setSettings(next);
    writeStored('tamed-reader-settings', next);
    setQuiet(false);
  };
  const turn = (target: number) => {
    if (!viewport.current) return;
    const next = Math.min(pages - 1, Math.max(0, target));
    viewport.current.scrollLeft = Math.max(0, next - 1) * pageStride(viewport.current);
    if (!window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      viewport.current.animate([{ opacity: .72 }, { opacity: 1 }], { duration: 160, easing: 'ease-out' });
    }
    pageRef.current = next;
    setPage(next);
    savePosition();
  };
  const closePanel = () => { setPanel(null); panelTrigger.current?.focus({ preventScroll: true }); };
  const jump = (position: ReadingPosition) => {
    anchor.current = position;
    locate(position);
    writeStored(storageKey, position);
    history.replaceState(null, '', `#${encodeURIComponent(position.block)}`);
    closePanel();
  };
  const bookmark = () => {
    libraryActions.current?.bookmark();
  };
  const finish = () => {
    update({ mode: 'article' });
    requestAnimationFrame(() => document.getElementById('reader-discussion')?.scrollIntoView());
  };

  return (
    <>
    <section ref={shell} className={`immersive-reader ${book ? 'reader--book' : 'reader--article'} ${quiet && !panel ? 'reader--quiet' : ''}`} data-theme={settings.theme} data-spread={settings.spread}
      style={{ '--reader-size': `${settings.size}px`, '--reader-leading': settings.spacing, '--reader-margin': `${settings.margins}px`, '--reader-font': fonts[settings.font] } as CSSProperties}
      aria-label={`${title} reader`} tabIndex={book ? 0 : undefined} onKeyDown={(event) => {
        if (event.key === 'Escape') { if (panel) closePanel(); else setQuiet(false); return; }
        const target = event.target as HTMLElement;
        if (!book || panel || target.closest('input, textarea, select, [contenteditable]') || event.altKey || event.ctrlKey || event.metaKey) return;
        if (['ArrowRight', 'PageDown', 'ArrowLeft', 'PageUp'].includes(event.key)) {
          event.preventDefault(); turn(pageRef.current + (event.key === 'ArrowRight' || event.key === 'PageDown' ? 1 : -1));
        }
      }}>
      <div className="reader-toolbar">
        <Link className="reader-journal" href="/">← <span>TAMED</span></Link>
        <span className="reader-running-title" title={title}>{title}</span>
        <div className="reader-tools">
          <button type="button" onClick={focus} aria-label={fullscreen ? 'Exit fullscreen focus' : 'Enter fullscreen focus'}>⛶</button>
          <button type="button" aria-pressed={settings.mode === 'article'} onClick={() => update({ mode: book ? 'article' : 'book' })}>{book ? 'Article mode' : 'Book mode'}</button>
          <button type="button" aria-expanded={panel === 'contents'} aria-controls="reader-contents" onClick={(event) => { panelTrigger.current = event.currentTarget; setPanel(panel === 'contents' ? null : 'contents'); }}>Contents</button>
          <button type="button" className="reader-type-button" aria-label="Reading settings" aria-expanded={panel === 'settings'} aria-controls="reader-settings" onClick={(event) => { panelTrigger.current = event.currentTarget; setPanel(panel === 'settings' ? null : 'settings'); }}>Aa</button>
        </div>
      </div>
      {panel && <aside className="reader-panel" id={`reader-${panel}`} aria-label={panel === 'contents' ? 'Contents and bookmarks' : 'Reading settings'}>
        <div className="reader-panel-heading"><h2>{panel === 'contents' ? 'Your place in the story' : 'Make yourself comfortable'}</h2><button type="button" onClick={closePanel} aria-label="Close panel">×</button></div>
        {panel === 'contents' ? <>
          <p className="reader-label">CONTENTS</p>
          <nav aria-label="Writing sections">{sections.map((section) => <a href={`#${section.id}`} key={section.id} onClick={(event) => { event.preventDefault(); jump({ block: section.id, offset: 0 }); }}>{section.title}<span>↗</span></a>)}</nav>
          {sections.length === 1 && <p className="reader-panel-note">This piece is presented as one continuous work.</p>}
          <div className="reader-bookmark-heading"><p className="reader-label">BOOKMARKS</p>{!privateReading && <button type="button" onClick={bookmark}>+ Save passage</button>}</div>
          <p className="reader-panel-note">Open Highlights & notes for your reading library. Earlier device bookmarks appear below.</p>
          {bookmarks.map((item, index) => <div className="reader-bookmark" key={`${item.position.block}-${item.position.offset}`}><button type="button" onClick={() => jump(item.position)}>{item.label}</button><button type="button" aria-label={`Remove bookmark ${index + 1}`} onClick={() => { const next = bookmarks.filter((_, i) => i !== index); setBookmarks(next); writeStored(`${storageKey}:bookmarks`, next); }}>×</button></div>)}
        </> : <>
          <fieldset><legend>Page colour</legend><div className="reader-theme-options">{(['site', 'paper', 'warm', 'sepia', 'dark'] as const).map((theme) => <button type="button" key={theme} data-swatch={theme} aria-pressed={settings.theme === theme} onClick={() => update({ theme })}>{theme === 'site' ? 'Match site' : theme === 'warm' ? 'Warm paper' : theme}</button>)}</div></fieldset>
          <label>Reading font<select value={settings.font} onChange={event => update({ font: event.target.value as Settings['font'] })}><option value="literary">TAMED Literary</option><option value="classic">Classic serif</option><option value="sans">Clean sans serif</option><option value="mono">Typewriter</option></select></label>
          <button type="button" onClick={focus}>{fullscreen ? 'Leave fullscreen focus' : 'Enter fullscreen focus'}</button>
          <label>Text size <span>{settings.size}px</span><input type="range" min="16" max="32" step="1" value={settings.size} onChange={(event) => update({ size: Number(event.target.value) })} /></label>
          <label>Line spacing <span>{settings.spacing.toFixed(1)}</span><input type="range" min="1.3" max="2.2" step="0.1" value={settings.spacing} onChange={(event) => update({ spacing: Number(event.target.value) })} /></label>
          <label>Page margins <span>{settings.margins}px</span><input type="range" min="16" max="64" step="8" value={settings.margins} onChange={(event) => update({ margins: Number(event.target.value) })} /></label>
          <label className="reader-checkbox"><input type="checkbox" checked={settings.spread} onChange={(event) => update({ spread: event.target.checked })} /> Two-page spread when space allows</label>
          <p className="reader-panel-note">Your preferences and reading place stay on this device.</p>
        </>}
      </aside>}
      <div className="reader-stage">
        {book && page === 0 && <ReaderCover title={title} image={coverImage} alt={imageAlt} onNext={() => turn(1)} />}
        <div ref={viewport} className={`reader-viewport ${book && page === 0 ? 'reader-viewport--behind-cover' : ''}`} tabIndex={book && page === 0 ? -1 : 0} aria-hidden={book && page === 0 ? true : undefined} aria-label={book ? 'Reading pages. Use left and right arrow keys to turn pages.' : 'Article text'}
          onTouchStart={(event) => { if (event.touches.length === 1) touch.current = { x: event.touches[0].clientX, y: event.touches[0].clientY, target: event.target }; else touch.current = null; }}
          onTouchEnd={(event) => {
            const start = touch.current; touch.current = null;
            if (!book || !start || !event.changedTouches.length || window.getSelection()?.toString() || (start.target as HTMLElement)?.closest('a, button, input, .manuscript-table-scroll')) return;
            const dx = event.changedTouches[0].clientX - start.x;
            const dy = event.changedTouches[0].clientY - start.y;
            if (Math.abs(dx) > 55 && Math.abs(dx) > Math.abs(dy) * 1.5) turn(pageRef.current + (dx < 0 ? 1 : -1));
          }}>
          <div ref={content} className="reader-flow">{children}</div>
          {book && <span ref={tail} className="reader-tail" aria-hidden="true" />}
        </div>
      </div>
      {ready && !privateReading && <ReadingLibrary slug={slug} title={title} root={content} onJump={point => jump(point)} getPosition={() => { savePosition(); return { ...anchor.current }; }} actions={libraryActions} />}
      {book && <footer className="reader-bottom">
        <div className="reader-page-controls"><button type="button" disabled={page === 0} onClick={() => turn(page - 1)}>← <span>Previous</span></button><p role="status" aria-live="polite">{page === 0 ? 'Cover' : `${columns === 2 ? 'Spread' : 'Page'} ${page} of ${pages - 1}`}<span> · {pages === 1 ? 100 : Math.round(page / (pages - 1) * 100)}%</span></p>{page === pages - 1 ? <button type="button" onClick={finish}>Finish reading ↗</button> : <button type="button" onClick={() => turn(page + 1)}><span>Next</span> →</button>}</div>
        <input aria-label="Reading progress" type="range" min="0" max={Math.max(0, pages - 1)} value={Math.min(page, pages - 1)} onChange={(event) => turn(Number(event.target.value))} />
        <div className="reader-bottom-actions">{!privateReading && <button type="button" onClick={bookmark}>+ Bookmark</button>}<button type="button" aria-pressed={quiet} onClick={() => setQuiet(!quiet)}>{quiet ? 'Show controls' : 'Quiet reading'}</button></div>
      </footer>}
      {book && quiet && !panel && <button type="button" className="reader-reveal" onClick={() => setQuiet(false)}>Show controls</button>}
      <span className="reader-sr-only" role="status">{notice}</span>
      {notice && <p className="reader-focus-message">{notice}<button type="button" onClick={() => setNotice('')} aria-label="Dismiss focus message">×</button></p>}
    </section>
    {!privateReading&&<AdSenseUnit placement="articleEnd"/>}
    </>
  );
}
