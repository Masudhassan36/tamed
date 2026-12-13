"use client";
import { useEffect, useState } from 'react';
import Link from 'next/link';
import WriterLogin from './WriterLogin';
import { accountRequest, accountSignedOut } from '@/lib/account-client';
import type { AccountProfile, Annotation } from '@/types/account';

export default function WriterProfile() {
  const [profile, setProfile] = useState<AccountProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState('');
  const [tab, setTab] = useState<'writing' | 'library' | 'activity'>('writing');
  const [filter, setFilter] = useState('all');
  const [editing, setEditing] = useState<Annotation | null>(null);
  const [saving, setSaving] = useState(false);
  useEffect(() => { let active = true; accountRequest().then(value => { if (active) setProfile(value); }).catch(error => { if (active && !error.message.includes('Please sign in')) setMessage(error.message); }).finally(() => { if (active) setLoading(false); }); return () => { active = false; }; }, []);
  useEffect(() => {
    const clear = () => { setProfile(null); setEditing(null); setMessage(''); };
    const storage = (event: StorageEvent) => { if (event.key === 'tamed-account-signout') clear(); };
    const restored = (event: PageTransitionEvent) => { if (event.persisted) accountRequest().then(setProfile).catch(clear); };
    window.addEventListener('tamed-account-signed-out', clear); window.addEventListener('storage', storage); window.addEventListener('pageshow', restored);
    return () => { window.removeEventListener('tamed-account-signed-out', clear); window.removeEventListener('storage', storage); window.removeEventListener('pageshow', restored); };
  }, []);
  async function logout() { try { await accountRequest('logout'); accountSignedOut(); setProfile(null); setMessage(''); } catch (error) { setMessage((error as Error).message); } }
  async function download(id: string) {
    setSaving(true); setMessage('');
    try {
      const response = await fetch(`/api/account/file?id=${encodeURIComponent(id)}`, { cache: 'no-store', signal: AbortSignal.timeout(60_000) });
      const file = await response.json();
      if (!response.ok || !file.success || file.accountProtocol !== 1 || typeof file.data !== 'string' || file.data.length > 28_000_000) throw new Error(file.error || 'This manuscript is unavailable. Please sign in again or contact the editors.');
      const bytes = Uint8Array.from(atob(file.data), character => character.charCodeAt(0));
      const url = URL.createObjectURL(new Blob([bytes], { type: file.type || 'application/octet-stream' }));
      const link = document.createElement('a'); link.href = url; link.download = file.name || 'manuscript'; link.click();
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
    } catch (error) { setMessage((error as Error).message); } finally { setSaving(false); }
  }
  async function remove(id: string) {
    setSaving(true);
    try { await accountRequest('delete', { id }); setProfile(current => current && ({ ...current, annotations: current.annotations.filter(item => item.id !== id), libraryTotal: Math.max(0, (current.libraryTotal ?? current.annotations.length) - 1), libraryCursor: current.libraryCursor == null ? null : Math.max(0, current.libraryCursor - 1) })); }
    catch (error) { setMessage((error as Error).message); } finally { setSaving(false); }
  }
  async function save() {
    if (!editing) return;
    setSaving(true);
    try { await accountRequest('save', { annotation: editing }); setProfile(current => current && ({ ...current, annotations: current.annotations.map(item => item.id === editing.id ? editing : item) })); setEditing(null); }
    catch (error) { setMessage((error as Error).message); } finally { setSaving(false); }
  }
  async function activityTab() {
    setTab('activity');
    try { await accountRequest('readNotifications'); setProfile(current => current && ({ ...current, lastRead: new Date().toISOString() })); }
    catch (error) { setMessage((error as Error).message); }
  }
  async function loadMore(kind: 'library' | 'activity') {
    if (!profile) return;
    const cursor = kind === 'library' ? profile.libraryCursor : profile.activityCursor;
    if (cursor == null) return;
    setSaving(true);
    try {
      const response = await fetch(`/api/account?${kind}=1&offset=${cursor}`, { cache: 'no-store', signal: AbortSignal.timeout(30_000) });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'More items could not be loaded.');
      setProfile(current => current && (kind === 'library' ? { ...current, annotations: [...new Map([...current.annotations, ...result.annotations].map(item => [item.id, item])).values()], libraryCursor: result.nextCursor }
        : { ...current, activity: [...new Map([...current.activity, ...result.activity].map(item => [item.id, item])).values()], activityCursor: result.nextCursor }));
    } catch (error) { setMessage((error as Error).message); } finally { setSaving(false); }
  }
  if (loading) return <p className="writer-loading" role="status">Opening your writing desk…</p>;
  if (!profile) return <>{message && <p className="writer-message" role="status">{message}</p>}<WriterLogin onSignedIn={async () => { setProfile(await accountRequest()); setMessage(''); }} /></>;
  const published = profile.works.filter(work => work.slug);
  const works = profile.works.filter(work => filter === 'all' || (filter === 'published' ? !!work.slug : !work.slug));
  const unread = profile.activity.filter(item => !profile.lastRead || item.createdAt > profile.lastRead).length;
  return <div className="writer-profile">
    <header className="writer-profile-header"><div><p className="eyebrow">Your writing desk</p><h1>{profile.name}</h1><p>{profile.registrationId} <span>· {profile.email}</span></p></div><button type="button" className="writer-text-button" onClick={logout}>Sign out</button></header>
    <section className="writer-stats" aria-label="Your writing statistics"><div><strong>{profile.works.length}</strong><span>Submitted pieces</span></div><div><strong>{published.length}</strong><span>Published</span></div><div><strong>{profile.libraryTotal ?? profile.annotations.length}</strong><span>Saved passages</span></div><div><strong>{profile.likes.reduce((sum, item) => sum + item.count, 0)}</strong><span>Likes on your work</span></div></section>
    <section className="writer-ranks" aria-label="Writer ranking">{profile.ranks.length ? profile.ranks.map(rank => <p key={rank.name}><strong>{rank.rank ? `#${rank.rank}` : 'Unranked'}</strong> {rank.name} <span>· {rank.points} ranking points · {rank.average ?? '—'} average</span></p>) : <p>Your rank appears when a rated piece is published.</p>}<Link href="/authors">View all writer rankings ↗</Link></section>
    <nav className="writer-tabs" aria-label="Your account"><button type="button" aria-pressed={tab === 'writing'} onClick={() => setTab('writing')}>My writing</button><button type="button" aria-pressed={tab === 'library'} onClick={() => setTab('library')}>Reading library</button><button type="button" aria-pressed={tab === 'activity'} onClick={activityTab}>Notifications{unread > 0 && <span className="writer-unread">{unread}</span>}</button></nav>
    <p role="status" className="writer-message">{message}</p>
    {tab === 'writing' && <>
      <div className="writer-section-heading"><h2>Your words, in every stage</h2><label>Show<select value={filter} onChange={event => setFilter(event.target.value)}><option value="all">All writing</option><option value="published">Published</option><option value="unpublished">Unpublished</option></select></label></div>
      {!works.length && <p className="writer-empty">No writing to show here yet. <Link href="/submit">Submit a piece ↗</Link></p>}
      {works.map(work => <article className="writer-work" key={work.id}><div><p className="eyebrow">{work.status}</p><h3>{work.slug ? <Link href={`/article/${work.slug}`}>{work.title}</Link> : work.title}</h3><p>{work.id}{work.byline && ` · Published as ${work.byline}`}</p>{work.hasManuscript && <button type="button" disabled={saving} onClick={() => download(work.id)}>Download my manuscript ↗</button>}</div><div className="writer-work-rating"><strong>{work.rating ?? '—'}</strong><span>{work.rating ? 'Editorial rating' : 'Not rated yet'}</span></div></article>)}
      <p className="writer-small">Unpublished work and its available rating are private. Rankings follow the public Authors directory. Older submissions with a different contact email may need an editorial ownership link.</p>
    </>}
    {tab === 'library' && <><h2>Things you wanted to keep</h2>{!profile.annotations.length && <p className="writer-empty">Highlight a passage, add a note, or bookmark your place while reading. It will appear here.</p>}{profile.annotations.map(item => <article className="writer-saved" data-color={item.color} key={item.id}><p className="eyebrow">{item.kind}</p><blockquote>{item.quote || 'A saved reading place'}</blockquote>{item.note && <p className="writer-note-text">{item.note}</p>}<div><Link href={`/article/${item.slug}?saved=${encodeURIComponent(item.id)}#${encodeURIComponent(item.start.block)}`}>Return to the writing ↗</Link><button type="button" onClick={() => setEditing(item)}>Edit note</button><button type="button" disabled={saving} onClick={() => remove(item.id)}>Remove</button></div></article>)}</>}
    {tab === 'activity' && <><h2>Conversations around your work</h2>{profile.likes.map(item => <p className="writer-like-total" key={item.articleId}><strong>♡ {item.count}</strong> {item.title}{item.slug && <Link href={`/article/${item.slug}`}>Read ↗</Link>}</p>)}{!profile.activity.length && <p className="writer-empty">New likes and comments on your published pieces will appear here.</p>}{profile.activity.map(item => <article className="writer-activity" key={item.id}><p className="eyebrow">{item.type === 'like' ? 'A little appreciation' : 'A new comment'} · <time dateTime={item.createdAt}>{new Date(item.createdAt).toLocaleString()}</time></p><h3>{item.title}</h3><p>{item.text}</p><Link href={`/article/${item.slug}#reader-discussion`}>Open conversation ↗</Link></article>)}<p className="writer-small">Existing comments and current like totals are included. Individual like notifications begin when the account backend is enabled.</p></>}
    {tab === 'library' && profile.libraryCursor != null && <button type="button" disabled={saving} onClick={() => loadMore('library')}>Load more saved passages</button>}
    {tab === 'activity' && profile.activityCursor != null && <button type="button" disabled={saving} onClick={() => loadMore('activity')}>Load older notifications</button>}
    {editing && <section className="writer-note-editor" aria-label="Edit saved note"><h2>Your note</h2><blockquote>{editing.quote}</blockquote><label>Note<textarea maxLength={2000} value={editing.note} onChange={event => setEditing({ ...editing, note: event.target.value })} /></label><label>Highlight colour<select value={editing.color} onChange={event => setEditing({ ...editing, color: event.target.value as Annotation['color'] })}>{['yellow', 'green', 'blue', 'pink'].map(color => <option key={color}>{color}</option>)}</select></label><button type="button" className="button" disabled={saving} onClick={save}>Save note</button><button type="button" onClick={() => setEditing(null)}>Cancel</button></section>}
  </div>;
}
