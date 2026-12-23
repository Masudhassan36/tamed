"use client";
import type {ArticleCardData} from '@/lib/articles';
import {useJournalArticles,usePublishedWriting} from '@/lib/use-published-writing';
import ArticleCard from './ArticleCard';
import SectionTitle from './SectionTitle';

export function CurrentIssue({initial}:{initial:number}){
 const pieces=usePublishedWriting();return <>Issue {Math.max(initial,...pieces.map(piece=>piece.issue||0))}</>;
}
export function LatestIssue({articles}:{articles:ArticleCardData[]}){
 const journal=useJournalArticles(articles),issue=Math.max(0,...journal.map(article=>article.issue));
 return <section className="editorial-section page-width" id="latest"><SectionTitle eyebrow="02 / Latest issue" title={'Issue '+issue} number="02"/><div className="article-grid">{journal.filter(article=>article.issue===issue).map(article=><ArticleCard key={article.slug} article={article}/>)}</div></section>;
}
export function LatestPublications({articles}:{articles:ArticleCardData[]}){
 const journal=useJournalArticles(articles);return <div className="article-grid">{journal.slice(0,3).map(article=><ArticleCard key={article.slug} article={article}/>)}</div>;
}
export function IssueIndex({articles}:{articles:ArticleCardData[]}){
 const journal=useJournalArticles(articles),issues=[...new Set(journal.map(article=>article.issue))].sort((a,b)=>b-a);
 return <div className="issue-list">{issues.map(issue=><a className="issue-row" href={issue===2?'/issue-2':'#issue-'+issue} key={issue}><span>Issue {issue}</span><span>{journal.filter(article=>article.issue===issue).length} works</span></a>)}</div>;
}
