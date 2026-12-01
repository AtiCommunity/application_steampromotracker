import type { Feedback } from "./useServerAction.ts";

export function FeedbackLine({ feedback }: { feedback: Feedback | null }) {
  if (!feedback) return null;
  return feedback.error
    ? <p className="notice notice-error" role="alert">{feedback.text}</p>
    : <p className="notice" role="status">{feedback.text}</p>;
}
