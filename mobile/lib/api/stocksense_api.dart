import '../models/models.dart';
import '../utils/jsonx.dart';
import 'api_client.dart';

class StockSenseApi {
  StockSenseApi(this.client);
  final ApiClient client;

  Future<DashboardSnapshot> dashboard() async {
    try {
      return DashboardSnapshot.fromJson(await client.get('/dashboard/live'));
    } catch (_) {
      return DashboardSnapshot.fromJson(await client.get('/dashboard'));
    }
  }

  Future<Map<String, dynamic>> systemStatus() async {
    return asMap(await client.get('/system/status'));
  }

  Future<List<StockQuote>> stocks({int limit = 100}) async {
    final payload = await client.get('/stocks', query: {'limit': limit});
    return extractRows(payload, [
      'stocks',
      'data',
      'results',
    ]).map(StockQuote.fromJson).toList();
  }

  Future<List<PricePoint>> stockHistory(String symbol) async {
    final payload = await client.get(
      '/stocks/${Uri.encodeComponent(symbol)}/history',
    );
    return extractRows(payload, [
      'prices',
      'history',
      'data',
    ]).map(PricePoint.fromJson).where((p) => p.close > 0).toList();
  }

  Future<List<StockQuote>> search(String query, {int limit = 30}) async {
    final params = {'q': query, 'limit': limit};
    final primary = await client.get('/search/comprehensive', query: params);
    var rows = extractRows(primary, [
      'results',
      'data',
      'stocks',
    ]).map(StockQuote.fromJson).toList();
    if (rows.isNotEmpty) return rows;
    final fallback = await client.get('/search', query: params);
    return extractRows(fallback, [
      'results',
      'data',
      'stocks',
    ]).map(StockQuote.fromJson).toList();
  }

  Future<StockQuote> stock(String symbol) async {
    return StockQuote.fromJson(
      asMap(await client.get('/stocks/${Uri.encodeComponent(symbol)}')),
    );
  }

  Future<Map<String, dynamic>> portfolioState() async {
    return asMap(await client.get('/portfolio'));
  }

  Future<List<PortfolioPosition>> positions() async {
    final payload = await client.get('/portfolio/positions');
    final rows = extractRows(payload, ['positions', 'data']);
    if (rows.isNotEmpty) return rows.map(PortfolioPosition.fromJson).toList();
    return [];
  }

  Future<void> createPosition({
    required String symbol,
    required double quantity,
    required double avgPrice,
    String? purchaseDate,
  }) async {
    await client.post('/portfolio', {
      'symbol': symbol,
      'quantity': quantity,
      'avg_price': avgPrice,
      if (purchaseDate != null && purchaseDate.isNotEmpty)
        'purchase_date': purchaseDate,
    });
  }

  Future<List<PortfolioLot>> lots({String? symbol}) async {
    final payload = await client.get(
      '/portfolio/lots',
      query: {
        'only_open': 1,
        if (symbol != null && symbol.isNotEmpty) 'symbol': symbol,
      },
    );
    return extractRows(payload, [
      'data',
      'lots',
    ]).map(PortfolioLot.fromJson).toList();
  }

  Future<List<RealizedGain>> realizedGains({String? symbol}) async {
    final payload = await client.get(
      '/portfolio/realized-gains',
      query: {if (symbol != null && symbol.isNotEmpty) 'symbol': symbol},
    );
    return extractRows(payload, [
      'data',
      'gains',
    ]).map(RealizedGain.fromJson).toList();
  }

  Future<Map<String, dynamic>> taxSummary() async {
    return asMap(await client.get('/portfolio/tax-summary'));
  }

  Future<Map<String, dynamic>> lotInsights({String? symbol}) async {
    return asMap(
      await client.get(
        '/portfolio/lot-insights',
        query: {if (symbol != null && symbol.isNotEmpty) 'symbol': symbol},
      ),
    );
  }

  Future<Map<String, dynamic>> intelligenceSuite() async {
    return asMap(await client.get('/portfolio/intelligence-suite'));
  }

  Future<Map<String, dynamic>> simulateSell(Map<String, dynamic> body) async {
    return asMap(await client.post('/portfolio/sell/simulate', body));
  }

  Future<Map<String, dynamic>> recordSell(Map<String, dynamic> body) async {
    return asMap(
      await client.post('/portfolio/sell', {...body, 'method': 'FIFO'}),
    );
  }

  Future<List<PredictionSignal>> predictions() async {
    try {
      final intel = await client.get(
        '/predictions/intelligence',
        query: {'top_n': 100},
      );
      final rows = extractRows(intel, [
        'rows',
        'predictions',
        'stocks',
        'opportunities',
      ]);
      if (rows.isNotEmpty) return rows.map(PredictionSignal.fromJson).toList();
    } catch (_) {}
    final payload = await client.get('/predictions');
    return extractRows(payload, [
      'predictions',
      'rows',
    ]).map(PredictionSignal.fromJson).toList();
  }

  Future<LivePrediction> livePrediction(String symbol) async {
    return LivePrediction.fromJson(
      asMap(
        await client.get('/predictions/live/${Uri.encodeComponent(symbol)}'),
      ),
    );
  }

  Future<List<NewsArticle>> news() async {
    try {
      final market = await client.get('/news/market');
      final articles = extractRows(market, [
        'articles',
      ]).map(NewsArticle.fromJson).toList();
      if (articles.isNotEmpty) return articles;
    } catch (_) {}
    final payload = await client.get('/news');
    return extractRows(payload, [
      'articles',
    ]).map(NewsArticle.fromJson).toList();
  }

  Future<List<NewsArticle>> symbolNews(String symbol) async {
    final payload = await client.get(
      '/news/symbol/${Uri.encodeComponent(symbol)}',
    );
    return extractRows(payload, [
      'articles',
    ]).map(NewsArticle.fromJson).toList();
  }

  Future<List<AlertItem>> alerts() async {
    final payload = await client.get('/alerts');
    return extractRows(payload, ['alerts']).map(AlertItem.fromJson).toList();
  }

  Future<Map<String, dynamic>> research() async {
    return asMap(await client.get('/research'));
  }

  Future<Map<String, dynamic>> emotionalState(String symbol) async {
    return asMap(
      await client.get('/emotional-state/${Uri.encodeComponent(symbol)}'),
    );
  }

  Future<Map<String, dynamic>> futuresAnalysis(String symbol) async {
    return asMap(
      await client.get('/futures-analysis/${Uri.encodeComponent(symbol)}'),
    );
  }

  Future<Map<String, dynamic>> sendNewsFeedback({
    required String title,
    required String direction,
    String? articleId,
    String? source,
    String? url,
    String? symbol,
    String? category,
  }) async {
    return asMap(
      await client.post('/news/feedback', {
        'title': title,
        'direction': direction,
        'article_id': ?articleId,
        'source': ?source,
        'url': ?url,
        'symbol': ?symbol,
        'category': ?category,
      }),
    );
  }

  Future<Map<String, dynamic>> newsFeedback({int limit = 50}) async {
    return asMap(
      await client.get('/news/feedback', query: {'limit': limit}),
    );
  }

  Future<Map<String, dynamic>> volatilityForecasts() async {
    return asMap(await client.get('/forecasts/volatility'));
  }

  Future<Map<String, dynamic>> volatilityScorecard() async {
    return asMap(await client.get('/forecasts/volatility/scorecard'));
  }

  Future<Map<String, dynamic>> modelAccuracy() async {
    return asMap(await client.get('/predictions/model/accuracy'));
  }

  Future<Map<String, dynamic>> learningStats() async {
    return asMap(await client.get('/predictions/learning/stats'));
  }

  Future<Map<String, dynamic>> portfolioAllocation() async {
    return asMap(await client.get('/portfolio/allocation'));
  }

  Future<Map<String, dynamic>> portfolioScorecard() async {
    return asMap(await client.get('/portfolio/scorecard'));
  }

  Future<Map<String, dynamic>> diagnostics() async {
    return asMap(await client.get('/system/diagnostics'));
  }

  Future<void> deletePosition(String symbol) async {
    await client.delete('/portfolio/${Uri.encodeComponent(symbol)}');
  }
}
