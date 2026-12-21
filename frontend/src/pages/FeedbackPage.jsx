import { useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import AuthShell from "../components/layout/AuthShell";
import Button from "../components/ui/Button";
import { Alert } from "../components/ui/Feedback";
import client from "../api/client";

const RATINGS = [
  { value: 1, label: "1 · Poor" },
  { value: 2, label: "2 · Fair" },
  { value: 3, label: "3 · Good" },
  { value: 4, label: "4 · Very Good" },
  { value: 5, label: "5 · Excellent" },
];

const FeedbackPage = () => {
  const { token } = useParams();
  const [loading, setLoading] = useState(true);
  const [invite, setInvite] = useState(null);
  const [error, setError] = useState("");
  const [rating, setRating] = useState(null);
  const [comment, setComment] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [receipt, setReceipt] = useState(null);

  useEffect(() => {
    client
      .get(`/feedback/${token}`)
      .then((res) => {
        const d = res.data.data;
        if (d.submitted) {
          setReceipt({ receiptId: d.receiptId, rating: d.rating });
        } else {
          setInvite(d);
        }
      })
      .catch(() => {
        setError("This feedback link has already been used, expired, or is no longer valid.");
      })
      .finally(() => setLoading(false));
  }, [token]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!rating) return;
    setSubmitting(true);
    setError("");
    try {
      const res = await client.post(`/feedback/${token}`, { rating, comment });
      setReceipt(res.data.data);
    } catch (err) {
      setError(err?.response?.data?.message || "Feedback link is invalid or expired.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AuthShell
      title="Resolution Feedback"
      subtitle={invite?.ticketTitle ? `Ticket: ${invite.ticketTitle}` : "Share feedback on your support experience."}
    >
      {loading ? (
        <p className="text-sm text-(--color-text-soft)">Loading feedback form...</p>
      ) : error ? (
        <Alert tone="warning">{error}</Alert>
      ) : receipt ? (
        <div className="rounded-md border border-(--color-success-border) bg-(--color-success-bg) p-5 text-center space-y-2">
          <p className="text-base font-bold text-(--color-success-text)">Thank you for your feedback</p>
          <p className="text-xs font-mono tabular-nums text-(--color-text-soft)">
            Receipt: {receipt.receiptId} · Rating: {receipt.rating}/5
          </p>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="space-y-5">
          <div role="radiogroup" aria-label="Support rating" className="grid grid-cols-1 gap-2">
            {RATINGS.map((r) => (
              <button
                key={r.value}
                type="button"
                role="radio"
                aria-checked={rating === r.value}
                onClick={() => setRating(r.value)}
                className={`focus-ring min-h-11 rounded-sm border px-4 text-left text-sm font-bold transition-colors ${
                  rating === r.value
                    ? "border-(--color-primary-500) bg-(--color-primary-500) text-white"
                    : "border-(--color-border) bg-(--color-surface-muted) text-(--color-text)"
                }`}
              >
                {r.label}
              </button>
            ))}
          </div>
          <textarea
            aria-label="Optional comment"
            value={comment}
            onChange={(e) => setComment(e.target.value)}
            placeholder="Optional comment..."
            className="w-full min-h-22 rounded-md border border-(--color-border) bg-(--color-surface-muted) p-3 text-sm"
          />
          <Button type="submit" className="w-full" size="lg" loading={submitting} disabled={!rating}>
            Submit Feedback
          </Button>
        </form>
      )}
    </AuthShell>
  );
};

export default FeedbackPage;
