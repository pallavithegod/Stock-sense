import type { NewsArticle } from '../types/news'

export function articleUrl(article: NewsArticle): string | undefined {
  const url = article.url ?? article.link
  return typeof url === 'string' && /^https?:\/\//i.test(url) ? url : undefined
}

export function articleSource(article: NewsArticle): string {
  const source = article.source ?? article.publisher
  if (typeof source === 'string') return source
  if (source && typeof source === 'object' && 'name' in source) return String((source as { name: unknown }).name)
  return 'News'
}

export function articleDate(article: NewsArticle): Date | undefined {
  const raw = article.published_at ?? article.normalized_time ?? article.published ?? article.providerPublishTime
  if (raw === undefined || raw === null || raw === '') return undefined
  const date = new Date(typeof raw === 'number' ? raw * 1000 : raw)
  return Number.isNaN(date.getTime()) ? undefined : date
}

/** "5m ago", "3h ago", "2d ago", or an empty string when the time is unknown. */
export function ageLabel(article: NewsArticle, now = Date.now()): string {
  const date = articleDate(article)
  if (!date) return ''
  const minutes = Math.max(0, Math.round((now - date.getTime()) / 60000))
  if (minutes < 60) return `${minutes}m ago`
  if (minutes < 60 * 24) return `${Math.round(minutes / 60)}h ago`
  return `${Math.round(minutes / 1440)}d ago`
}

export type Sentiment = 'positive' | 'negative' | 'neutral' | 'unrated'

export function sentimentOf(article: NewsArticle): Sentiment {
  const label = String(article.sentiment ?? '').toLowerCase()
  if (/pos|bull/.test(label)) return 'positive'
  if (/neg|bear/.test(label)) return 'negative'
  if (label) return 'neutral'
  if (typeof article.sentiment_score === 'number') {
    return article.sentiment_score > 0.15 ? 'positive' : article.sentiment_score < -0.15 ? 'negative' : 'neutral'
  }
  return 'unrated'
}

/** -1..1 score used for the heat cells; 0 when the article is unrated. */
export function sentimentScore(article: NewsArticle): number {
  if (typeof article.sentiment_score === 'number') return Math.max(-1, Math.min(1, article.sentiment_score))
  const label = sentimentOf(article)
  return label === 'positive' ? 0.5 : label === 'negative' ? -0.5 : 0
}

export function articleInsight(article: NewsArticle): string {
  return String(article.why_it_matters ?? article.description ?? article.summary ?? '')
}
