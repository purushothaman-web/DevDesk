import { useEffect, useState, useCallback } from "react";
import { Link } from "react-router-dom";
import PageShell from "../components/layout/PageShell";
import Card from "../components/ui/Card";
import Button from "../components/ui/Button";
import Badge from "../components/ui/Badge";
import { Input } from "../components/ui/Field";
import { Alert, LoadingRows } from "../components/ui/Feedback";
import client from "../api/client";

const HelpCenter = () => {
  const [query, setQuery] = useState("");
  const [articles, setArticles] = useState([]);
  const [selected, setSelected] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const fetchArticles = useCallback(async (q = "") => {
    setLoading(true);
    setError("");
    try {
      const res = await client.get("/help/articles", { params: q ? { q } : {} });
      const list = res.data.data || [];
      setArticles(list);
      setSelected(list[0] || null);
    } catch (err) {
      setError(err?.response?.data?.message || "Failed to load help articles.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchArticles();
  }, [fetchArticles]);

  const handleSearch = (e) => {
    e.preventDefault();
    fetchArticles(query);
  };

  return (
    <PageShell
      title="Help Center"
      subtitle="Search organization knowledge base articles before opening a ticket."
      className="max-w-5xl mx-auto"
      actions={
        <Link
          to="/tickets"
          className="focus-ring inline-flex min-h-11 items-center rounded-sm bg-(--color-primary-500) px-4 text-sm font-semibold text-white hover:bg-(--color-primary-600)"
        >
          Open Ticket
        </Link>
      }
    >
      <form onSubmit={handleSearch} className="mb-6 flex flex-wrap gap-3">
        <div className="flex-1 min-w-55">
          <Input
            aria-label="Search help articles"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search help articles..."
          />
        </div>
        <Button type="submit">Search</Button>
      </form>

      {error && <Alert tone="danger">{error}</Alert>}

      {loading ? (
        <LoadingRows rows={4} />
      ) : articles.length === 0 ? (
        <Card className="p-8 text-center space-y-4">
          <p className="text-base font-bold text-(--color-text)">No matching articles found</p>
          <p className="text-sm text-(--color-text-soft)">
            Need help from support? Create a ticket and our team will respond.
          </p>
          <Link
            to="/tickets"
            className="focus-ring inline-flex min-h-11 items-center rounded-sm bg-(--color-primary-500) px-5 text-sm font-semibold text-white"
          >
            Create Support Ticket
          </Link>
        </Card>
      ) : (
        <div className="grid grid-cols-1 gap-6 md:grid-cols-12">
          <div className="md:col-span-5 space-y-2">
            {articles.map((a) => (
              <button
                key={a.id}
                type="button"
                onClick={() => setSelected(a)}
                className={`focus-ring w-full rounded-md border p-4 text-left transition-colors ${
                  selected?.id === a.id
                    ? "border-(--color-primary-500) bg-(--color-primary-50)"
                    : "border-(--color-border) bg-(--color-surface) hover:bg-(--color-bg-soft)"
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <p className="font-bold text-sm text-(--color-text)">{a.title}</p>
                  <Badge label={a.status} tone={a.status === "PUBLISHED" ? "success" : "neutral"} size="sm" />
                </div>
              </button>
            ))}
          </div>

          <div className="md:col-span-7">
            {selected ? (
              <Card className="p-6 space-y-4">
                <h2 className="text-xl font-bold text-(--color-text)">{selected.title}</h2>
                <p className="whitespace-pre-wrap text-sm leading-relaxed text-(--color-text-soft)">
                  {selected.body}
                </p>
                <div className="flex flex-wrap gap-3 border-t border-(--color-border) pt-4">
                  <Link
                    to={`/tickets?articleId=${selected.id}`}
                    className="focus-ring inline-flex min-h-11 items-center rounded-sm bg-(--color-primary-500) px-4 text-sm font-semibold text-white hover:bg-(--color-primary-600)"
                  >
                    Still need help? Open Ticket
                  </Link>
                </div>
              </Card>
            ) : null}
          </div>
        </div>
      )}
    </PageShell>
  );
};

export default HelpCenter;
