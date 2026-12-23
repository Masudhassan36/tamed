import { assert, id, json, rows, statement, type Database, type User } from './community-db';
import {editBulletin} from './bulletin-edit';

type Poll = { id: string; question: string; options: string; closed_at: number | null;revision:number;updatedAt:number };
function field(value: unknown, max: number) {
 const text = typeof value === 'string' ? value.trim() : '';
 assert(text && text.length <= max, 'Please fill in all fields within the indicated limits.');
 return text;
}

export async function writerBulletin(db: Database, user: User, data?: Record<string, unknown>) {
 if (data) {
  if (data.action === 'announce') {
   await statement(db, 'INSERT INTO writer_announcements VALUES(?,?,?,?)', id(), field(data.title, 140), field(data.body, 4000), Date.now()).run();
  } else if (data.action === 'createPoll') {
   assert(Array.isArray(data.options) && data.options.length >= 2 && data.options.length <= 8, 'Enter two to eight choices.');
   const options = data.options.map(value => field(value, 140));
   assert(new Set(options.map(value => value.toLowerCase())).size === options.length, 'Each option must be different.');
   await statement(db, 'INSERT INTO writer_polls(id,question,options,created_at) VALUES(?,?,?,?)', id(), field(data.question, 280), JSON.stringify(options), Date.now()).run();
  } else if (['editAnnouncement','editPoll','closePoll'].includes(String(data.action))) {
   await editBulletin(db,user,data);
  } else if (data.action === 'vote') {
   const pollId = field(data.poll, 40), choice = data.choice;
   assert(typeof choice === 'number' && Number.isInteger(choice) && choice >= 0 && choice < 8, 'Choose an option.');
   const revision=data.revision??1;assert(Number.isInteger(revision)&&Number(revision)>0,'Refresh this poll before voting.');
   const result = await statement(db, "INSERT INTO writer_poll_votes(poll_id,user_id,choice) SELECT p.id,?,? FROM writer_polls p LEFT JOIN writer_bulletin_versions v ON v.kind='poll' AND v.id=p.id WHERE p.id=? AND p.closed_at IS NULL AND ? < json_array_length(p.options) AND COALESCE(v.revision,1)=? ON CONFLICT(poll_id,user_id) DO NOTHING", user.id, choice, pollId, choice,revision).run();
   assert(result.meta.changes, 'This poll is closed, the option is invalid, or your vote is already recorded.', 409);
  } else {
   assert(false, 'Unknown bulletin action.');
  }
 }
 const [announcements, polls, votes] = await Promise.all([
  rows<{ id: string; title: string; body: string; created_at: number;revision:number;updatedAt:number }>(db, "SELECT p.id,p.title,p.body,p.created_at,COALESCE(v.revision,1) AS revision,COALESCE(v.updated_at,p.created_at) AS updatedAt FROM writer_announcements p LEFT JOIN writer_bulletin_versions v ON v.kind='announcement' AND v.id=p.id ORDER BY p.created_at DESC LIMIT 30"),
  rows<Poll>(db, "SELECT p.id,p.question,p.options,p.closed_at,COALESCE(v.revision,1) AS revision,COALESCE(v.updated_at,p.created_at) AS updatedAt FROM writer_polls p LEFT JOIN writer_bulletin_versions v ON v.kind='poll' AND v.id=p.id ORDER BY p.closed_at IS NOT NULL,p.created_at DESC LIMIT 30"),
  rows<{ poll_id: string; choice: number; total: number; mine: number }>(db, 'SELECT v.poll_id,v.choice,COUNT(*) AS total,MAX(v.user_id=?) AS mine FROM writer_poll_votes v JOIN (SELECT id FROM writer_polls ORDER BY closed_at IS NOT NULL,created_at DESC LIMIT 30) p ON p.id=v.poll_id GROUP BY v.poll_id,v.choice', user.id),
 ]);
 return json({ canVote:!!user.registration_id, announcements, polls: polls.map(poll => {
  const results = votes.filter(vote => vote.poll_id === poll.id);
  const choice = results.find(vote => vote.mine)?.choice ?? null;
  const options: string[] = JSON.parse(poll.options);
  return { id: poll.id, question: poll.question, options, revision:poll.revision,updatedAt:poll.updatedAt,hasVotes:results.some(item=>item.total>0),closed: poll.closed_at !== null, choice, totals: poll.closed_at !== null || choice !== null ? options.map((_, index) => results.find(vote => vote.choice === index)?.total ?? 0) : null };
 }) });
}
