import { useMemo } from 'react'
import { Bar, CardTitle, Loading, PageHeader, SampleTag, Stat } from '../components/ui'
import { SAMPLE_NEWS } from '../data/samples'
import { useIntel } from '../data/useIntel'
import { cx } from '../utils/format'
import { ageLabel, articleInsight, articleSource, articleUrl, sentimentOf, sentimentScore } from '../utils/news'
import type { Sentiment } from '../utils/news'
import type { NewsArticle } from '../types/news'

const TONE: Record<Sentiment, string> = { positive: 'sbadge-b', negative: 'sbadge-s', neutral: 'sbadge-h', unrated: 'sbadge-n' }

function NewsCard({ article, sample }: { article: NewsArticle; sample?: boolean }) {
  const url = articleUrl(article)
  const sentiment = sentimentOf(article)
  const score = sentimentScore(article)
  const insight = articleInsight(article)
  const body = (
    <>
      <div className="news-card-top"><span>{articleSource(article)}</span><span>{sample ? 'Sample' : ageLabel(article)}</span></div>
      <h4>{article.title}{url ? <i aria-hidden="true" className="fa-solid fa-arrow-up-right-from-square news-ext" /> : null}</h4>
      <div className="news-card-sent">
        <span className={cx('sbadge', TONE[sentiment])}>{sentiment.toUpperCase()}</span>
        <Bar tone={score > 0 ? 'green' : score < 0 ? 'red' : 'yellow'} value={Math.abs(score) * 100 || 8} />
      </div>
      {insight ? <p className="news-card-why"><b>Why it matters:</b> {insight}</p> : null}
    </>
  )
  return url ? (
    <a className="news-card news-card--link" href={url} rel="noreferrer noopener" target="_blank">{body}</a>
  ) : (
    <article className="news-card">{body}</article>
  )
}

export function NewsPage() {
  const intel = useIntel()
  const payload = intel.news.data?.data
  const live = payload?.articles ?? []
  const usingSample = !live.length && !intel.news.loading
  const sampleArticles = useMemo<NewsArticle[]>(
    () => SAMPLE_NEWS.map((item) => ({ title: item.title, source: item.source, sentiment: item.sentiment, sentiment_score: item.score, sector: item.sector, why_it_matters: item.why })),
    [],
  )
  const articles = (usingSample ? sampleArticles : live).slice(0, 35)
  const ratedCount = articles.filter((article) => sentimentOf(article) !== 'unrated').length
  const average = ratedCount ? articles.reduce((sum, article) => sum + sentimentScore(article), 0) / ratedCount : 0
  const mood = !ratedCount ? 'UNRATED' : average > 0.1 ? 'POSITIVE' : average < -0.1 ? 'NEGATIVE' : 'NEUTRAL'

  const bySector = useMemo(() => {
    const groups = new Map<string, NewsArticle[]>()
    for (const article of articles) {
      const key = typeof article.sector === 'string' && article.sector ? article.sector : null
      if (key) groups.set(key, [...(groups.get(key) ?? []), article])
    }
    return [...groups.entries()]
  }, [articles])

  return (
    <>
      <PageHeader title="Market News & Sentiment" subtitle="Headlines from the live market feed, with sentiment where the feed provides it." actions={usingSample ? <SampleTag detail="The live feed returned no articles, so sample headlines are shown." /> : undefined} />

      <div className="card">
        <CardTitle icon="fa-gauge">Market Sentiment</CardTitle>
        <div className="stat-grid">
          <Stat label="Sentiment score" value={ratedCount ? `${Math.round(average * 100)}` : 'n/a'} />
          <Stat label="Mood" tone={mood === 'POSITIVE' ? 'pos' : mood === 'NEGATIVE' ? 'neg' : undefined} value={mood} />
          <Stat label="Sources" value={articles.length} />
        </div>
        <div className="heatmap" aria-label="Sentiment heatmap">
          {articles.map((article, index) => {
            const sentiment = sentimentOf(article)
            return <span className={cx('heat-bar', `heat-bar--${sentiment}`)} key={index} style={{ height: `${14 + Math.abs(sentimentScore(article)) * 26}px` }} title={`${article.title} (${sentiment})`} />
          })}
        </div>
        {!ratedCount && articles.length ? <p className="panel-note">The live feed returns headlines without sentiment scores, so articles show as Unrated.</p> : null}
      </div>

      <div className="card">
        <CardTitle icon="fa-newspaper">Top Market News</CardTitle>
        {intel.news.loading && !articles.length ? <Loading>Loading headlines...</Loading> : <div className="news-grid">{articles.map((article, index) => <NewsCard article={article} key={index} sample={usingSample} />)}</div>}
      </div>

      {bySector.length ? (
        <div className="card">
          <CardTitle icon="fa-industry">Sector Intelligence</CardTitle>
          <div className="sector-grid">
            {bySector.map(([sector, list]) => (
              <section key={sector}>
                <h4 className="sector-title">{sector} Sector</h4>
                {list.slice(0, 5).map((article, index) => <NewsCard article={article} key={index} sample={usingSample} />)}
              </section>
            ))}
          </div>
        </div>
      ) : null}
    </>
  )
}
