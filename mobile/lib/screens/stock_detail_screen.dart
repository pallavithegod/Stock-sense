import 'package:fl_chart/fl_chart.dart';
import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../models/models.dart';
import '../state/app_state.dart';
import '../theme/app_theme.dart';
import '../utils/format.dart';
import '../widgets/ui.dart';
import 'trade_sheet.dart';

class StockDetailScreen extends StatefulWidget {
  const StockDetailScreen({super.key, required this.symbol, this.seed});
  final String symbol;
  final StockQuote? seed;

  @override
  State<StockDetailScreen> createState() => _StockDetailScreenState();
}

class _StockDetailScreenState extends State<StockDetailScreen> {
  StockQuote? quote;
  LivePrediction? prediction;
  List<NewsArticle> news = [];
  Map<String, dynamic>? emotion;
  Map<String, dynamic>? futures;
  String? error;
  bool loading = true;

  @override
  void initState() {
    super.initState();
    quote = widget.seed;
    _load();
  }

  Future<void> _load() async {
    final api = context.read<AppState>().api;
    setState(() {
      loading = true;
      error = null;
    });
    try {
      final results = await Future.wait([
        api.stock(widget.symbol),
        api.livePrediction(widget.symbol),
        api.symbolNews(widget.symbol),
        api.emotionalState(widget.symbol),
        api.futuresAnalysis(widget.symbol),
      ]);
      if (!mounted) return;
      setState(() {
        quote = results[0] as StockQuote;
        prediction = results[1] as LivePrediction;
        news = results[2] as List<NewsArticle>;
        emotion = results[3] as Map<String, dynamic>;
        futures = results[4] as Map<String, dynamic>;
        loading = false;
      });
    } catch (err) {
      if (!mounted) return;
      setState(() {
        error = err.toString();
        loading = false;
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    final stock = quote;
    final up = (stock?.changePercent ?? 0) >= 0;
    return Scaffold(
      backgroundColor: Groww.bg,
      appBar: AppBar(
        title: Text(stock?.ticker ?? widget.symbol),
        actions: [
          IconButton(onPressed: _load, icon: const Icon(Icons.refresh_rounded)),
        ],
      ),
      bottomNavigationBar: SafeArea(
        child: Padding(
          padding: const EdgeInsets.fromLTRB(16, 8, 16, 12),
          child: Row(
            children: [
              Expanded(
                child: FilledButton(
                  onPressed: () => showTradeSheet(
                    context,
                    mode: 'buy',
                    symbol: widget.symbol,
                    price: stock?.price,
                  ),
                  child: const Text('Buy'),
                ),
              ),
              const SizedBox(width: 10),
              Expanded(
                child: FilledButton(
                  style: FilledButton.styleFrom(backgroundColor: Groww.red),
                  onPressed: () => showTradeSheet(
                    context,
                    mode: 'sell',
                    symbol: widget.symbol,
                    price: stock?.price,
                  ),
                  child: const Text('Sell'),
                ),
              ),
            ],
          ),
        ),
      ),
      body: RefreshIndicator(
        onRefresh: _load,
        child: ListView(
          padding: const EdgeInsets.fromLTRB(16, 8, 16, 24),
          children: [
            ErrorBanner(error),
            Text(
              stock?.title ?? widget.symbol,
              style: const TextStyle(color: Groww.muted),
            ),
            const SizedBox(height: 6),
            Text(
              money(stock?.price),
              style: const TextStyle(fontSize: 32, fontWeight: FontWeight.w800),
            ),
            Text(
              '${percent(stock?.changePercent)}  ${stock?.exchange ?? ''}',
              style: TextStyle(
                color: Groww.pnl(stock?.changePercent),
                fontWeight: FontWeight.w700,
              ),
            ),
            const SizedBox(height: 16),
            SizedBox(
              height: 180,
              child: AppCard(
                child: LineChart(
                  LineChartData(
                    minY: 0,
                    maxY: 2,
                    gridData: const FlGridData(show: false),
                    titlesData: const FlTitlesData(show: false),
                    borderData: FlBorderData(show: false),
                    lineBarsData: [
                      LineChartBarData(
                        isCurved: true,
                        color: up ? Groww.green : Groww.red,
                        barWidth: 2.6,
                        belowBarData: BarAreaData(
                          show: true,
                          color: (up ? Groww.green : Groww.red).withValues(
                            alpha: 0.12,
                          ),
                        ),
                        dotData: const FlDotData(show: false),
                        spots: _spots(prediction, up),
                      ),
                    ],
                  ),
                ),
              ),
            ),
            const SizedBox(height: 16),
            const SectionLabel('Live prediction horizons'),
            if (loading)
              const SkeletonList(count: 2)
            else if (prediction == null || prediction!.horizons.isEmpty)
              const EmptyState(
                title: 'No forecast yet',
                detail: 'The experimental forecast stays hidden until it clears the backend gate.',
              )
            else ...[
              Wrap(
                spacing: 8,
                runSpacing: 8,
                children: [
                  if (prediction!.momentum != null)
                    SignalChip(prediction!.momentum!),
                  if (prediction!.volatility != null)
                    SignalChip(prediction!.volatility!),
                ],
              ),
              const SizedBox(height: 10),
              ...prediction!.horizons.map(
                (item) => Padding(
                  padding: const EdgeInsets.only(bottom: 8),
                  child: AppCard(
                    child: Row(
                      children: [
                        Expanded(
                          child: Text(
                            item.label.toUpperCase(),
                            style: const TextStyle(fontWeight: FontWeight.w800),
                          ),
                        ),
                        Text(
                          money(item.target),
                          style: const TextStyle(fontWeight: FontWeight.w700),
                        ),
                        const SizedBox(width: 10),
                        Text(
                          percent(item.returnPercent),
                          style: TextStyle(
                            color: Groww.pnl(item.returnPercent),
                            fontWeight: FontWeight.w700,
                          ),
                        ),
                      ],
                    ),
                  ),
                ),
              ),
            ],
            const SectionLabel('Research on this symbol'),
            AppCard(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    'Emotional state',
                    style: Theme.of(context).textTheme.titleMedium,
                  ),
                  const SizedBox(height: 6),
                  Text(
                    _shortMap(emotion),
                    style: const TextStyle(color: Groww.muted, height: 1.4),
                  ),
                  const Divider(height: 24),
                  Text(
                    'Futures analysis',
                    style: Theme.of(context).textTheme.titleMedium,
                  ),
                  const SizedBox(height: 6),
                  Text(
                    _shortMap(futures),
                    style: const TextStyle(color: Groww.muted, height: 1.4),
                  ),
                ],
              ),
            ),
            const SizedBox(height: 12),
            const SectionLabel('Symbol news'),
            if (news.isEmpty)
              const EmptyState(
                title: 'No symbol articles',
                detail: 'Symbol coverage appears when the news provider returns data.',
              )
            else
              ...news.map(
                (article) => Padding(
                  padding: const EdgeInsets.only(bottom: 8),
                  child: AppCard(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          article.title,
                          style: const TextStyle(fontWeight: FontWeight.w700),
                        ),
                        if (article.summary != null) ...[
                          const SizedBox(height: 6),
                          Text(
                            article.summary!,
                            maxLines: 3,
                            overflow: TextOverflow.ellipsis,
                            style: const TextStyle(color: Groww.muted),
                          ),
                        ],
                      ],
                    ),
                  ),
                ),
              ),
          ],
        ),
      ),
    );
  }

  List<FlSpot> _spots(LivePrediction? prediction, bool up) {
    if (prediction == null || prediction.horizons.isEmpty) {
      return [
        const FlSpot(0, 1),
        FlSpot(1, up ? 1.1 : 0.9),
        FlSpot(2, up ? 1.18 : 0.84),
        FlSpot(3, up ? 1.12 : 0.88),
        FlSpot(4, up ? 1.3 : 0.76),
      ];
    }
    return [
      for (var i = 0; i < prediction.horizons.length; i++)
        FlSpot(
          i.toDouble(),
          1 + ((prediction.horizons[i].returnPercent ?? 0) / 100),
        ),
    ];
  }

  String _shortMap(Map<String, dynamic>? data) {
    if (data == null || data.isEmpty) {
      return 'No research payload yet for this symbol.';
    }
    final keys = [
      'message',
      'state',
      'summary',
      'sentiment',
      'label',
      'status',
    ];
    for (final key in keys) {
      if (data[key] != null && '${data[key]}'.trim().isNotEmpty) {
        return data[key].toString();
      }
    }
    return data.entries
        .take(4)
        .map((entry) => '${titleize(entry.key)}: ${entry.value}')
        .join('\n');
  }
}
