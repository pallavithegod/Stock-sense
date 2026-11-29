import { useCallback, useState } from 'react'
import { getSymbolNews } from '../../api/news'
import { useQuery } from '../../query/useQuery'
import { useMarketNewsQuery } from '../../query/sharedQueries'
import { statusFromProvenance } from '../../utils/dataStatus'
import { safeExternalUrl } from '../../utils/url'
import type { NewsArticle } from '../../types/news'
import { SourceTag } from '../SourceTag'

const NO_SENTIMENT = 'The news feed (GNews) returns headlines only. Sentiment, AI insight and impact are not computed yet.'

function publishedTime(article: NewsArticle) {
  const raw = article.normalized_time ?? article.published_at ?? article.published
  if (!raw) return 'Time unknown'
  const date = new Date(String(raw))
  return Number.isNaN(date.getTime()) ? 'Time unknown' : date.toLocaleString()
}

function NewsCard({ article }: { article: NewsArticle }) {
  const href = safeExternalUrl(article.url ?? article.link)
  const score = typeof article.sentiment_score === 'number' ? Math.round((article.sentiment_score + 1) * 50) : null
  const summary = article.description ?? article.summary
  return (
    <div className="news-card" style={{ background: 'rgba(255, 255, 255, 0.05)', padding: '1rem', borderRadius: '8px', border: '1px solid rgba(255, 255, 255, 0.1)' }}>
      <div className="news-header" style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '0.5rem', fontSize: '0.8em', color: 'var(--text-secondary)' }}>
        <span className="source">{article.source || ''}</span>
        <span className="time">{publishedTime(article)}</span>
      </div>
      <h4 style={{ margin: '0 0 0.5rem 0' }}>
        {href ? (
          <a href={href} rel="noreferrer" style={{ color: 'var(--text-primary)', textDecoration: 'none' }} target="_blank">
            {article.title || ''}
          </a>
        ) : (
          <span style={{ color: 'var(--text-primary)' }}>{article.title || ''}</span>
        )}
      </h4>
      {summary ? <p style={{ margin: '0 0 0.5rem', fontSize: '0.85em', color: 'var(--text-secondary)' }}>{String(summary)}</p> : null}
      {score !== null ? (
        <div className="sentiment-bar">
          <div className="fill" style={{ width: `${score}%`, background: score > 60 ? 'var(--electric-green)' : score < 40 ? 'var(--electric-red)' : 'var(--electric-orange)' }} />
        </div>
      ) : null}
      <div className="why-ai">AI Insight: {article.why_it_matters || 'Not available.'}</div>
      <div className="news-footer" style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.8em' }}>
        <span
          className="sentiment-badge"
          style={{ color: article.sentiment === 'positive' ? 'var(--electric-green)' : article.sentiment === 'negative' ? 'var(--electric-red)' : 'var(--text-secondary)' }}
        >
          {(article.sentiment || 'unrated').toUpperCase()}
        </span>
        <span className="relevance">Impact: —</span>
      </div>
    </div>
  )
}

export function NewsTab() {
  const news = useMarketNewsQuery()
  const [symbol, setSymbol] = useState('')
  const [submitted, setSubmitted] = useState('')
  const loadSymbol = useCallback((signal: AbortSignal) => getSymbolNews(submitted, { signal }), [submitted])
  const symbolNews = useQuery({ enabled: Boolean(submitted), key: ['news', 'symbol', submitted], queryFn: loadSymbol, retry: 1, staleMs: 60_000 })

  const articles = news.data?.data.articles ?? []
  const status = articles.length ? statusFromProvenance(news.data?.meta?.provenance) : 'unavailable'
  const symbolArticles = symbolNews.data?.articles ?? []

  return (
    <div className="tab-content active" id="news">
      <h2 style={{ color: 'var(--electric-orange)', marginBottom: '2rem' }}>Market News &amp; Sentiment</h2>
      <div id="newsContent">
        {news.loading ? (
          <div className="loading">Loading news…</div>
        ) : news.error && !news.data ? (
          <p style={{ color: 'var(--electric-red)' }}>News is unavailable right now: {news.error}</p>
        ) : (
          <div className="news-grid" id="newsList" style={{ display: 'grid', gap: '1rem' }}>
            <h3 style={{ color: 'var(--electric-orange)' }}>
              Top Market News
              <SourceTag status={status} />
              <SourceTag detail={NO_SENTIMENT} status="unavailable" />
            </h3>
            {articles.length ? (
              articles.slice(0, 35).map((article, index) => <NewsCard article={article} key={`${article.title}-${index}`} />)
            ) : (
              <p style={{ color: 'var(--text-muted)' }}>No market news is available right now.</p>
            )}
          </div>
        )}

        <div className="tab-section nx-current-section">
          <h3 style={{ color: 'var(--text-secondary)', marginTop: '1.5rem' }}>Stock News</h3>
          <form
            className="search-box"
            onSubmit={(event) => {
              event.preventDefault()
              setSubmitted(symbol.trim().toUpperCase())
            }}
            style={{ maxWidth: '360px', marginBottom: '1rem' }}
          >
            <i aria-hidden="true" className="fas fa-search" />
            <label className="nx-sr-only" htmlFor="news-symbol">
              Stock symbol
            </label>
            <input id="news-symbol" onChange={(event) => setSymbol(event.target.value)} placeholder="INFY, TCS... then Enter" type="text" value={symbol} />
          </form>
          {submitted ? (
            symbolNews.loading ? (
              <div className="loading">Loading {submitted} news…</div>
            ) : symbolNews.error ? (
              <p style={{ color: 'var(--electric-red)' }}>{symbolNews.error}</p>
            ) : symbolArticles.length ? (
              <div style={{ display: 'grid', gap: '1rem' }}>
                {symbolArticles.slice(0, 6).map((article, index) => (
                  <NewsCard article={article} key={`${article.title}-${index}`} />
                ))}
              </div>
            ) : (
              <p style={{ color: 'var(--text-muted)' }}>No news found for {submitted}.</p>
            )
          ) : null}
        </div>
      </div>
    </div>
  )
}
