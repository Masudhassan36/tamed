export default function UntamedBadge({editor=false}:{editor?:boolean}) {
 const label=editor?'Editor':'The Untamed';
 return <span className={'untamed-badge'+(editor?' editor-badge':'')} title={editor?'TAMED editor':'The Untamed — top 10% of ranked writers'} aria-label={editor?'TAMED editor':'The Untamed: top ten percent writer'}><svg width="15" height="15" viewBox="0 0 18 18" aria-hidden="true"><path fill="currentColor" fillRule="evenodd" d="M9 1 18 17H0ZM9 5 3.5 15h11Z"/></svg><span>{label}</span></span>;
}
