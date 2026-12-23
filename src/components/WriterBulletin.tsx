"use client";

import { useEffect, useState, type FormEvent } from "react";
import { roundtable } from "@/lib/roundtable-client";

type Poll = { id: string; question: string; options: string[]; closed: boolean; choice: number | null; totals: number[] | null };
type Bulletin = { canVote:boolean; announcements: { id: string; title: string; body: string; created_at: number }[]; polls: Poll[] };

export default function WriterBulletin({ editor }: { editor: boolean }) {
 const [board, setBoard] = useState<Bulletin | null>(null);
 const [message, setMessage] = useState('');
 const [busy, setBusy] = useState(false);
 useEffect(() => {
  let active = true;
  roundtable<Bulletin>('bulletin').then(value => { if (active) setBoard(value); }).catch(error => { if (active) setMessage(error.message); });
  return () => { active = false; };
 }, []);
 useEffect(()=>{if(!board)return;const reveal=()=>{if(!/^#(?:poll|announcement)-[\w-]+$/.test(location.hash))return;const item=document.getElementById(location.hash.slice(1));item?.scrollIntoView({block:'center'});item?.focus({preventScroll:true});};reveal();window.addEventListener('hashchange',reveal);return()=>window.removeEventListener('hashchange',reveal);},[board]);
 async function update(data: Record<string, unknown>) {
  setBusy(true);
  setMessage('');
  try { setBoard(await roundtable<Bulletin>('bulletin', data)); setMessage(data.action==='createPoll'?'Poll published. Everyone has an in-app notification.':data.action==='announce'?'Announcement published. Everyone has an in-app notification.':'Saved.'); return true; }
  catch (error) { setMessage((error as Error).message); return false; }
  finally { setBusy(false); }
 }
 async function create(event: FormEvent<HTMLFormElement>, action: string) {
  event.preventDefault();
  const form = event.currentTarget, values = new FormData(form);
  const data = action === 'announce'
    ? { title: values.get('title'), body: values.get('body') }
    : { question: values.get('question'), options: String(values.get('options')).split(/\r?\n/).map(option => option.trim()).filter(Boolean) };
  if (await update({ action, ...data })) form.reset();
 }
 return <section className="writer-bulletin roundtable-panel">
  <h2>Polls and announcements</h2>
  <p role="status">{message || (!board && 'Loading the bulletin…')}</p>
  {editor && <>
   <p>New polls and announcements notify everyone with a TAMED account.</p>
   <details><summary>Publish an announcement</summary><form onSubmit={event => void create(event, 'announce')}>
    <label>Title<input name="title" required maxLength={140}/></label>
    <label>Announcement<textarea name="body" required maxLength={4000} rows={4}/></label>
    <button className="button" disabled={busy}>Publish announcement</button>
   </form></details>
   <details><summary>Create a poll</summary><form onSubmit={event => void create(event, 'createPoll')}>
    <label>Question<input name="question" required maxLength={280}/></label>
    <label>Two to eight choices, one per line<textarea name="options" required maxLength={1130} rows={5}/></label>
    <button className="button" disabled={busy}>Open poll</button>
   </form></details>
  </>}
  {board?.announcements.map(item => <article id={'announcement-'+item.id} tabIndex={-1} key={item.id}><h3>{item.title}</h3><time dateTime={new Date(item.created_at).toISOString()}>{new Date(item.created_at).toLocaleDateString('en-GB',{timeZone:'Asia/Dhaka'})}</time><p>{item.body}</p></article>)}
  {board?.polls.map(poll => <article id={'poll-'+poll.id} tabIndex={-1} key={poll.id}><h3>{poll.question}</h3>
   {poll.totals ? <><p>{poll.closed ? 'Poll closed' : 'Vote recorded'}</p><ul>{poll.options.map((option, i) => <li key={option}>{option} · {poll.totals?.[i]}{poll.choice === i && ' (your vote)'}</li>)}</ul></> : !board.canVote?<><ul>{poll.options.map(option=><li key={option}>{option}</li>)}</ul><p>Connect your BCWO registration at the top of this page to vote.</p></>:
    <form onSubmit={event => { event.preventDefault(); const value = new FormData(event.currentTarget).get('choice'); if (value !== null) void update({action:'vote',poll:poll.id,choice:Number(value)}); }}>
     <fieldset><legend>Choose one option</legend>{poll.options.map((option, i) => <label className="bulletin-option" key={option}><input type="radio" name="choice" value={i} required disabled={busy}/>{option}</label>)}</fieldset>
     <button className="button" disabled={busy}>Vote</button>
    </form>}
   {editor && !poll.closed && <button className="button" disabled={busy} onClick={() => void update({action:'closePoll',poll:poll.id})}>Close poll</button>}
  </article>)}
  {board && !board.announcements.length && !board.polls.length && <p>No polls or announcements yet.</p>}
 </section>;
}
