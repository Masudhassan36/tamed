"use client";

import { useEffect, useState } from "react";
import { roundtable } from "@/lib/roundtable-client";
import UntamedBadge from "./UntamedBadge";
import DiscussionReplies from "./DiscussionReplies";

export type SharedFeedback = { threadId?:string; text: string; firstName: string; timestamp: number; editor?: number; untamed?: number };

export function PublishedFeedbackList({ reviews }: { reviews?: SharedFeedback[] }) {
  if (!reviews?.length) return null;
  return <section className="article-comments" aria-label="Published feedback">
    <h2>Published feedback</h2>
    <div className="article-comment-list">
      {reviews.map((review, index) => <article key={`${review.timestamp}-${index}`}>
        <div className="discussion-author">
          <strong>{review.firstName}</strong>
          {review.editor ? <UntamedBadge editor /> : review.untamed ? <UntamedBadge /> : null}
        </div>
        <p>{review.text}</p>
        {review.threadId && <DiscussionReplies threadId={review.threadId}/>}
      </article>)}
    </div>
  </section>;
}

export default function ArchivePublishedFeedback({ slug }: { slug: string }) {
  const [reviews, setReviews] = useState<SharedFeedback[]>([]);
  useEffect(() => {
    let active = true;
    function load() {
      roundtable<{ reviews: SharedFeedback[] }>("published-feedback?slug=" + encodeURIComponent(slug))
        .then(result => { if (active) setReviews(result.reviews); })
        .catch(() => { /* Feedback can be unavailable while the article remains readable. */ });
    }
    load();
    window.addEventListener("tamed-feedback-saved", load);
    return () => { active = false; window.removeEventListener("tamed-feedback-saved", load); };
  }, [slug]);
  return <PublishedFeedbackList reviews={reviews} />;
}
