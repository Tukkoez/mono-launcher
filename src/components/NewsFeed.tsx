import { useEffect, useState } from "react";
import { api } from "../lib/api";
import { loadNews, type NewsItem } from "../lib/news";
import { useToast } from "./Toasts";
import { Icon } from "./ui";

const dateLabel = (value: string) => {
  const date = new Date(`${value}T12:00:00`);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleDateString("en-US", { month: "short", day: "numeric" });
};

export function NewsFeed() {
  const toast = useToast();
  const [items, setItems] = useState<NewsItem[] | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let alive = true;
    loadNews()
      .then((list) => { if (alive) setItems(list); })
      .catch(() => { if (alive) setFailed(true); });
    return () => { alive = false; };
  }, []);

  const open = async (url?: string) => {
    if (!url) return;
    try {
      await api.openUrl(url);
    } catch (e) {
      toast(e instanceof Error ? e.message : String(e), "error");
    }
  };

  return (
    <section className="news-block">
      <div className="section-head">
        <div>
          <h2>Minecraft news</h2>
          <p className="muted small-text">The latest stories and updates from minecraft.net.</p>
        </div>
        <button className="ghost with-icon" onClick={() => open("https://www.minecraft.net/news")}>
          More news<Icon name="arrowRight" size={15} />
        </button>
      </div>

      {failed ? (
        <button className="news-fallback" onClick={() => open("https://www.minecraft.net/news")}>
          <span className="news-fallback-icon"><Icon name="sparkles" size={18} /></span>
          <span>
            <strong>The news feed is offline</strong>
            <span className="muted small-text">Open minecraft.net to catch up on the latest updates.</span>
          </span>
          <Icon name="arrowRight" size={16} />
        </button>
      ) : (
        <div className="news-grid">
          {items === null
            ? Array.from({ length: 3 }, (_, i) => (
                <div key={i} className="news-card loading" aria-hidden="true">
                  <span className="news-media skeleton" />
                  <span className="news-body">
                    <span className="skeleton skeleton-line" />
                    <span className="skeleton skeleton-line short" />
                  </span>
                </div>
              ))
            : items.map((item) => (
                <button key={item.id} className="news-card" onClick={() => open(item.link)}>
                  <span className="news-media">
                    {item.image ? <img src={item.image} alt="" loading="lazy" referrerPolicy="no-referrer" /> : <span className="news-media-fallback"><Icon name="sparkles" size={22} /></span>}
                  </span>
                  <span className="news-body">
                    <span className="news-meta">
                      <span className="news-kind">{item.kind}</span>
                      <span className="grow" />
                      <span>{dateLabel(item.date)}</span>
                    </span>
                    <strong>{item.title}</strong>
                    {item.summary && <span className="news-summary muted small-text">{item.summary}</span>}
                  </span>
                </button>
              ))}
        </div>
      )}
    </section>
  );
}
