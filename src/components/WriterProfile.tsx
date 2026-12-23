"use client";
import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import WriterLogin from './WriterLogin';
import DiscussionReplies from './DiscussionReplies';
import { accountRequest, accountSignedOut } from '@/lib/account-client';
import { penNameCooldownDays } from '@/lib/pen-name';
import type { AccountProfile, Annotation,WriterActivity } from '@/types/account';
import dynamic from 'next/dynamic';
const RoundtableDesk=dynamic(()=>import('./RoundtableDesk'),{loading:()=> <p role="status">Opening your reviews…</p>});
import ScoreSummary from './ScoreSummary';
import RatingBadge from './RatingBadge';
import AuthorRatingGraph from './AuthorRatingGraph';
import UntamedBadge from './UntamedBadge';
import IdentitySwitcher from './IdentitySwitcher';
import RegistrationLink from './RegistrationLink';
import { scoreText } from '@/lib/roundtable-client';
const EditorDesk=dynamic(()=>import('./EditorDesk'),{loading:()=> <p>Opening editor desk…</p>});
const WriterDownloads=dynamic(()=>import('./WriterDownloads'),{loading:()=> <p>Opening your collection…</p>});
const WriterBulletin = dynamic(() => import('./WriterBulletin'));
const ProfileSubmission = dynamic(() => import('./AccountDraftDesk'), { loading: () => <p>Opening your drafts…</p> });
function savedLink(item: Annotation) {
  const suffix = `saved=${encodeURIComponent(item.id)}#${encodeURIComponent(item.start.block)}`;
  return /^[a-f0-9-]{36}$/i.test(item.slug) ? `/read?id=${encodeURIComponent(item.slug)}&${suffix}` : `/article/${item.slug}?${suffix}`;
}

export default function WriterProfile() {
  const sessionVersion=useRef(0);
  const [profile, setProfile] = useState<AccountProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState('');
  const [tab, selectTab] = useState<'overview' | 'writing' | 'library' | 'activity' | 'reviews' | 'submit' | 'settings' | 'editor' | 'downloads' | 'bulletin'>('overview');
  const [penName, setPenName] = useState('');
  const [filter, setFilter] = useState('all');
  const [editing, setEditing] = useState<Annotation | null>(null);
  const [saving, setSaving] = useState(false);
  const [refreshing,setRefreshing]=useState(false);
  const [opened,setOpened]=useState({submit:false,editor:false});
  const setTab=useCallback((value:typeof tab)=>{selectTab(value);if(value==='submit'||value==='editor')setOpened(current=>({...current,[value]:true}));},[]);
  useEffect(() => { let active = true;const version=sessionVersion.current; accountRequest(undefined,{},undefined,0,true).then(value => { if (active&&version===sessionVersion.current) { setProfile(value); if(value.syncing&&!value.restricted){setRefreshing(true);void accountRequest().then(next=>{if(active&&version===sessionVersion.current)setProfile(next);}).catch(()=>{if(active)setMessage('Saved records are shown. A fresh manuscript check is temporarily unavailable.');}).finally(()=>{if(active)setRefreshing(false);});} if (location.hash === '#submit' && value.registered) setTab('submit'); if(location.hash==='#notifications')setTab('activity'); if(/^#(?:poll-|announcement-|bulletin$)/.test(location.hash))setTab('bulletin'); } }).catch(error => { if (active && !error.message.includes('Please sign in')) setMessage(error.message); }).finally(() => { if (active) setLoading(false); }); return () => { active = false; }; }, [setTab]);
  useEffect(() => {
    const clear = () => { sessionVersion.current++; setProfile(null); setEditing(null); setMessage(''); };
    const storage = (event: StorageEvent) => { if (event.key === 'tamed-account-signout') clear(); };
    const restored = (event: PageTransitionEvent) => { if (event.persisted) accountRequest(undefined,{},undefined,0,true).then(setProfile).catch(clear); };
    window.addEventListener('tamed-account-signed-out', clear); window.addEventListener('storage', storage); window.addEventListener('pageshow', restored);
    return () => { window.removeEventListener('tamed-account-signed-out', clear); window.removeEventListener('storage', storage); window.removeEventListener('pageshow', restored); };
  }, []);
  useEffect(()=>{const navigate=()=>{if(/^#(?:poll-|announcement-|bulletin$)/.test(location.hash))setTab('bulletin');else if(location.hash==='#notifications')setTab('activity');};window.addEventListener('hashchange',navigate);return()=>window.removeEventListener('hashchange',navigate);},[setTab]);
  const signedIn=profile!==null&&!profile.restricted;
  useEffect(()=>{if(!signedIn)return;let active=true;const controller=new AbortController();async function refresh(){if(document.hidden)return;try{const response=await fetch('/api/community/notifications',{cache:'no-store',signal:controller.signal});if(response.status===403){const access=await accountRequest(undefined,{},undefined,0,true);if(active&&access.restricted){setProfile(access);setOpened({submit:false,editor:false});}return;}if(!response.ok)return;const result=await response.json() as {activity:WriterActivity[]};if(active)setProfile(current=>current&&({...current,activity:[...new Map([...current.activity.filter(item=>item.type!=='poll'&&item.type!=='announcement'&&item.type!=='reply'&&item.type!=='feedback'&&item.type!=='schedule'&&!item.id.startsWith('comment:')),...result.activity].map(item=>[item.id,item])).values()].sort((a,b)=>b.createdAt.localeCompare(a.createdAt))}));}catch{}}const timer=setInterval(refresh,60000);window.addEventListener('focus',refresh);return()=>{active=false;controller.abort();clearInterval(timer);window.removeEventListener('focus',refresh);};},[signedIn]);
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
  if (loading) return <div className="desk-loading" role="status"><p className="eyebrow">My TAMED</p><h1>Opening your space…</h1><div/><div/><div/></div>;
  if (!profile) return <>{message && <p className="writer-message" role="status">{message}</p>}<WriterLogin onSignedIn={async () => { setProfile(await accountRequest()); setMessage(''); }} /></>;
  if(profile.restricted)return <AccessRecovery profile={profile} onLinked={setProfile} onLogout={logout}/>;
  const published = profile.works.filter(work => work.slug);
  const works = profile.works.filter(work => filter === 'all' || (filter === 'published' ? !!work.slug : !work.slug));
  const unread = profile.activity.filter(item => !profile.lastRead || item.createdAt > profile.lastRead).length;
  return <div className="writer-profile">
    {(profile.linkPending || !profile.registered) && <RegistrationLink email={profile.email} pending={!!profile.linkPending} onLinked={setProfile} />}
    <header className="writer-profile-header"><div><p className="eyebrow">{profile.registered ? 'Your writing desk' : 'Your reading space'}</p><h1>{profile.penName || profile.name}</h1>{profile.editor?<UntamedBadge editor />:profile.untamed?<UntamedBadge />:null}<p>{profile.registrationId || 'Reader'} <span>· {profile.email}</span></p></div><button type="button" className="writer-text-button" onClick={logout}>Sign out</button></header>
    {profile.registered&&<IdentitySwitcher profile={profile} onSwitched={setProfile}/>}
    {!profile.registered && <section className="roundtable-panel"><h2>Your next chapter starts with BCWO</h2><p>You can like, comment and save reading passages. Register with the same email to unlock submissions and anonymous reviewing.</p><a className="button" href="https://www.bcwo.org/">Explore BCWO ↗</a></section>}
    {profile.communityRank?.rank && <p className="community-score">Rank #{profile.communityRank.rank} · {profile.communityRank.points} total points · {scoreText(profile.communityRank.average)} writer average</p>}
    <section className="writer-stats" aria-label="Your writing statistics"><div><strong>{profile.works.length + (profile.communityWorks?.length || 0)}</strong><span>Submitted pieces</span></div><div><strong>{published.length + (profile.communityWorks?.filter(work => work.status === 'accepted').length || 0)}</strong><span>Published</span></div><div><strong>{profile.libraryTotal ?? profile.annotations.length}</strong><span>Saved passages</span></div><div><strong>{profile.likes.reduce((sum, item) => sum + item.count, 0)}</strong><span>Likes on your work</span></div></section>
    {!profile.communityRank?.rank && <section className="writer-ranks" aria-label="Writer ranking">{profile.ranks.length ? profile.ranks.map(rank => <p key={rank.name}><strong>{rank.rank ? `#${rank.rank}` : 'Unranked'}</strong> {rank.name} <span>· {rank.points} ranking points · {rank.average ?? '—'} average</span></p>) : <p>Your rank appears when a rated piece is published.</p>}<Link href="/authors">View all writer rankings ↗</Link></section>}
    <div className="desk-layout"><aside className="desk-sidebar"><p className="eyebrow">MY TAMED</p><nav className="writer-tabs" aria-label="Your account"><button type="button" aria-pressed={tab==='overview'} onClick={()=>setTab('overview')}>Overview</button><button type="button" aria-pressed={tab==='bulletin'} onClick={()=>setTab('bulletin')}>Polls &amp; announcements</button>{profile.editor&&<button type="button" aria-pressed={tab==='editor'} onClick={()=>setTab('editor')}>Editor desk</button>}{profile.registered&&<button type="button" aria-pressed={tab==='downloads'} onClick={()=>setTab('downloads')}>Posters &amp; certificates</button>}<button type="button" aria-pressed={tab === 'writing'} onClick={() => setTab('writing')}>My writing</button>{profile.registered && <><button type="button" aria-pressed={tab === 'submit'} onClick={() => setTab('submit')}>Drafts &amp; submissions</button><button type="button" aria-pressed={tab === 'reviews'} onClick={() => setTab('reviews')}>Pending reviews</button></>}<button type="button" aria-pressed={tab === 'library'} onClick={() => setTab('library')}>Reading library</button><button type="button" aria-pressed={tab === 'activity'} onClick={activityTab}>Notifications{unread > 0 && <span className="writer-unread">{unread}</span>}</button><button type="button" aria-pressed={tab === 'settings'} onClick={() => { setPenName(profile.penName || profile.name); setTab('settings'); }}>Profile settings</button></nav><Link className="desk-journal-link" href="/archive">Explore the journal ↗</Link></aside><section className="desk-content" id="desk-content"><div className="desk-content-heading"><p className="eyebrow">{tab==='submit'?'Drafts & submissions':tab==='activity'?'Notifications':tab==='bulletin'?'Community board':tab==='overview'?'Your next chapter':tab==='writing'?'My writing':tab==='editor'?'Editor desk':tab==='reviews'?'Pending reviews':tab==='settings'?'Profile settings':tab==='downloads'?'Your collection':'Reading library'}</p><button type="button" disabled={refreshing} onClick={async()=>{setRefreshing(true);try{setProfile(await accountRequest());setMessage('Your records are up to date.');}catch(error){setMessage((error as Error).message);}finally{setRefreshing(false);}}}>{refreshing?'Refreshing records…':'Refresh records ↻'}</button></div>
    <p role="status" className="writer-message">{message}</p>
    {tab==='overview'&&<section className="desk-overview"><div className="desk-welcome"><p className="eyebrow">A place for your words</p><h2>Make room for<br/>your next idea.</h2><p>Your writing, conversations and reading—all together in your own corner of TAMED.</p>{profile.registered&&<button className="button" onClick={()=>setTab('submit')}>Open my drafts ↗</button>}</div><div className="desk-shortcuts"><button onClick={()=>setTab('writing')}><span>01 / THE COLLECTION</span><strong>My writing</strong><small>Published pieces and work in progress ↗</small></button><button onClick={activityTab}><span>02 / THE CONVERSATION</span><strong>{unread?unread+' unread updates':'Stay in the conversation'}</strong><small>Feedback, replies and editorial updates ↗</small></button><button onClick={()=>setTab('bulletin')}><span>03 / THE COMMUNITY</span><strong>What’s happening</strong><small>Announcements and polls ↗</small></button></div><section className="desk-recent"><div className="writer-section-heading"><h2>From your desk</h2><button onClick={()=>setTab('writing')}>View all writing ↗</button></div>{[...(profile.communityWorks||[]).map(work=>({id:work.id,title:work.title,status:work.status==='accepted'?'Published':work.scheduledIssue?'Scheduled for issue '+work.scheduledIssue:work.status==='rejected'?'Not selected':'With the editors'})),...profile.works].slice(0,4).map(work=><button className="desk-recent-item" key={work.id} onClick={()=>setTab('writing')}><strong>{work.title}</strong><span>{work.status} ↗</span></button>)}{!profile.works.length&&!profile.communityWorks?.length&&<p className="writer-empty">A blank page is a beginning. Your pieces will appear here as you write.</p>}</section></section>}
    {tab==='bulletin'&&<WriterBulletin editor={!!profile.editor} />}
    {opened.editor&&profile.editor&&<div hidden={tab!=='editor'}><EditorDesk/></div>}
    {tab==='downloads'&&profile.registered&&<WriterDownloads profile={profile}/>}
    {opened.submit && profile.registered && <div hidden={tab!=='submit'}><ProfileSubmission profile={profile} onSubmitted={async () => setProfile(await accountRequest())} /></div>}
    {tab === 'reviews' && profile.registered && <RoundtableDesk />}
    {tab === 'settings' && <section className="roundtable-panel"><h2>Your public name</h2><p>{profile.registered ? 'Registered name' : 'Account name'}: <strong>{profile.name}</strong>. Your registered name cannot be edited here.</p><form onSubmit={async event => { event.preventDefault(); setSaving(true); try { await accountRequest('penName', { penName }); window.dispatchEvent(new Event('tamed-bylines-changed')); setProfile(await accountRequest()); setMessage('Your pen name has been updated.'); } catch (error) { setMessage((error as Error).message); } finally { setSaving(false); } }}><label>Pen name<input value={penName} onChange={event => setPenName(event.target.value)} minLength={2} maxLength={80} required /></label><p>You can change your pen name once every {penNameCooldownDays} days. It updates the byline on your previously published work. Anonymous pieces stay anonymous.</p><button className="button" disabled={saving}>Save pen name</button></form></section>}
    {tab === 'writing' && <>
      {(profile.communityWorks || []).map(work => <article className="roundtable-panel" key={work.id}><p className="eyebrow">{work.status === 'accepted' ? 'Published' : work.status==='rejected'?'Not selected for publication':work.scheduledIssue?'Scheduled for issue '+work.scheduledIssue:'Awaiting an editorial decision'} · {work.count} community ratings</p><h3>{work.status === 'accepted' ? <Link href={'/read?id=' + work.id}>{work.title}</Link> : work.title}</h3><ScoreSummary {...work}/><AuthorRatingGraph pieceId={work.id} />{work.editorialNote&&<p className="editorial-note">Editor’s note: {work.editorialNote}</p>}</article>)}
      <div className="writer-section-heading"><h2>Your words, in every stage</h2><label>Show<select value={filter} onChange={event => setFilter(event.target.value)}><option value="all">All writing</option><option value="published">Published</option><option value="unpublished">Unpublished</option></select></label></div>
      {!works.length && !profile.communityWorks?.length && <p className="writer-empty">No writing to show here yet.{profile.registered && <button onClick={() => setTab('submit')}>Submit a piece ↗</button>}</p>}
      {works.map(work => <article className="writer-work" key={work.id}><div><p className="eyebrow">{work.status}</p><h3>{work.slug ? <Link href={`/article/${work.slug}`}>{work.title}</Link> : work.title}</h3><p>{work.id}{work.byline && ` · Published as ${work.byline}`}</p>{work.hasManuscript && <button type="button" disabled={saving} onClick={() => download(work.id)}>Download my manuscript ↗</button>}</div><div className="writer-work-rating"><RatingBadge slug={work.slug || undefined} rating={work.rating} /></div></article>)}
      <p className="writer-small">Unpublished work is private. Rankings follow the public Authors directory. Older submissions with a different contact email may need an editorial ownership link.</p>
    </>}
    {tab === 'library' && <><h2>Things you wanted to keep</h2>{!profile.annotations.length && <p className="writer-empty">Highlight a passage, add a note, or bookmark your place while reading. It will appear here.</p>}{profile.annotations.map(item => <article className="writer-saved" data-color={item.color} key={item.id}><p className="eyebrow">{item.kind}</p><blockquote>{item.quote || 'A saved reading place'}</blockquote>{item.note && <p className="writer-note-text">{item.note}</p>}<div><Link href={savedLink(item)}>Return to the writing ↗</Link><button type="button" onClick={() => setEditing(item)}>Edit note</button><button type="button" disabled={saving} onClick={() => remove(item.id)}>Remove</button></div></article>)}</>}
    {tab === 'activity' && <>{!!profile.comments?.length && <section><h2>Comments you have left</h2>{profile.comments.map(comment => <blockquote key={comment.id}><p>{comment.text}</p><Link href={comment.href}>Return to the conversation ↗</Link></blockquote>)}</section>}<h2>Your notifications</h2>{profile.likes.map(item => <p className="writer-like-total" key={item.articleId}><strong>♡ {item.count}</strong> {item.title}{item.slug && <Link href={`/article/${item.slug}`}>Read ↗</Link>}</p>)}{!profile.activity.length && <p className="writer-empty">New polls, announcements, feedback and replies will appear here.</p>}{profile.activity.map(item => <article className="writer-activity" key={item.id}><p className="eyebrow">{item.type==='poll'?'New poll':item.type==='announcement'?'New announcement':item.type === 'publication' ? 'Your piece is published' : item.type==='schedule'?'Scheduled for publication':item.type==='reply'?'New reply':item.type==='feedback'?'New feedback':item.type === 'like' ? 'A little appreciation' : 'A new comment'} · <time dateTime={item.createdAt}>{new Date(item.createdAt).toLocaleString()}</time></p><h3>{item.title}</h3><p>{item.text}</p>{item.threadId&&<DiscussionReplies threadId={item.threadId} showRoot/>}<Link onClick={event=>{if(!event.ctrlKey&&!event.metaKey&&(item.type==='poll'||item.type==='announcement'))setTab('bulletin');}} href={item.href || `/article/${item.slug}#reader-discussion`}>{item.type==='poll'?'View poll ↗':item.type==='announcement'?'Read announcement ↗':'Open conversation ↗'}</Link></article>)}<p className="writer-small">Existing comments and current like totals are included. Individual like notifications begin when the account backend is enabled.</p></>}
    {tab === 'library' && profile.libraryCursor != null && <button type="button" disabled={saving} onClick={() => loadMore('library')}>Load more saved passages</button>}
    {tab === 'activity' && profile.activityCursor != null && <button type="button" disabled={saving} onClick={() => loadMore('activity')}>Load older notifications</button>}
    </section></div>
    {editing && <section className="writer-note-editor" aria-label="Edit saved note"><h2>Your note</h2><blockquote>{editing.quote}</blockquote><label>Note<textarea maxLength={2000} value={editing.note} onChange={event => setEditing({ ...editing, note: event.target.value })} /></label><label>Highlight colour<select value={editing.color} onChange={event => setEditing({ ...editing, color: event.target.value as Annotation['color'] })}>{['yellow', 'green', 'blue', 'pink'].map(color => <option key={color}>{color}</option>)}</select></label><button type="button" className="button" disabled={saving} onClick={save}>Save note</button><button type="button" onClick={() => setEditing(null)}>Cancel</button></section>}
  </div>;
}

function AccessRecovery({profile,onLinked,onLogout}:{profile:AccountProfile;onLinked(value:AccountProfile):void;onLogout():void}){
 const [registrationId,setRegistrationId]=useState(''),[busy,setBusy]=useState(false),[message,setMessage]=useState('');
 return <section className="writer-login desk-recovery"><p className="eyebrow">Your account is preserved</p><h1>A pause,<br/>not a goodbye.</h1><p>Season 1 finalist IDs stopped granting private account access on 8 January 2027. Your writing, saved passages and account history remain safely stored. Published work stays in the journal archive.</p><p>If you participate in a future season with <strong>{profile.email}</strong>, your verified registration will reopen this same account with your work intact. Access is currently available to Season {profile.currentSeason||2} participants, authorized team members and editors.</p><form onSubmit={async event=>{event.preventDefault();setBusy(true);setMessage('');try{onLinked(await accountRequest('linkRegistration',{registrationId}));}catch(error){setMessage((error as Error).message);}finally{setBusy(false);}}}><label>Eligible registration ID<input required maxLength={120} autoComplete="username" value={registrationId} onChange={event=>setRegistrationId(event.target.value)}/></label><button className="button" disabled={busy}>{busy?'Checking…':'Reopen my account'}</button></form><p role="status">{message}</p><p><Link href="/archive">Read the journal ↗</Link></p><button className="writer-text-button" onClick={onLogout}>Sign out</button></section>;
}
