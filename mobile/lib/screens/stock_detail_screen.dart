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
  List<PricePoint> history = [];
  List<NewsArticle> news = [];
  Map<String, dynamic>? emotion;
  Map<String, dynamic>? futures;
  String? error;
  bool loading = true;
  String range = '3M';

  static const _ranges = ['1W', '1M', '3M', '6M', '1Y'];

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
        api.livePrediction(widget.symbol).catchError((_) => LivePrediction(symbol: widget.symbol, horizons: const [])),
        api.stockHistory(widget.symbol).catchError((_) => <PricePoint>[]),
        api.symbolNews(widget.symbol).catchError((_) => <NewsArticle>[]),
        api.emotionalState(widget.symbol).catchError((_) => <String, dynamic>{}),
        api.futuresAnalysis(widget.symbol).catchError((_) => <String, dynamic>{}),
      ]);
      if (!mounted) return;
      setState(() {
        quote = results[0] as StockQuote;
        prediction = results[1] as LivePrediction;
        history = results[2] as List<PricePoint>;
        news = results[3] as List<NewsArticle>;
        emotion = results[4] as Map<String, dynamic>;
        futures = results[5] as Map<String, dynamic>;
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

  List<PricePoint> get _filteredHistory {
    if (history.isEmpty) return const [];
    final count = switch (range) {
      '1W' => 7,
      '1M' => 22,
      '3M' => 66,
      '6M' => 132,
      _ => history.length,
    };
    if (history.length <= count) return history;
    return history.sublist(history.length - count);
  }

  Future<void> _showAlertDialog() async {
    final currentPrice = quote?.price ??
        (_filteredHistory.isNotEmpty ? _filteredHistory.last.close : null);
    final controller = TextEditingController(
      text: currentPrice != null ? currentPrice.toStringAsFixed(2) : '',
    );
    var above = true;
    await showDialog<void>(
      context: context,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setDialogState) => AlertDialog(
          backgroundColor: Groww.cardOf(context),
          title: Text('Set Price Alert · ${widget.symbol}'),
          content: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              Row(
                children: [
                  Expanded(
                    child: ChoiceChip(
                      label: const Text('Above ≥'),
                      selected: above,
                      onSelected: (_) => setDialogState(() => above = true),
                    ),
                  ),
                  const SizedBox(width: 8),
                  Expanded(
                    child: ChoiceChip(
                      label: const Text('Below ≤'),
                      selected: !above,
                      onSelected: (_) => setDialogState(() => above = false),
                    ),
                  ),
                ],
              ),
              const SizedBox(height: 12),
              TextField(
                controller: controller,
                keyboardType: const TextInputType.numberWithOptions(decimal: true),
                decoration: const InputDecoration(
                  labelText: 'Target Price (₹)',
                  prefixText: '₹ ',
                ),
              ),
            ],
          ),
          actions: [
            TextButton(
              onPressed: () => Navigator.pop(ctx),
              child: const Text('Cancel'),
            ),
            FilledButton(
              onPressed: () async {
                final val = double.tryParse(controller.text.trim());
                if (val == null || val <= 0) return;
                await context.read<AppState>().addPriceAlert(
                  widget.symbol,
                  val,
                  above: above,
                );
                if (ctx.mounted) Navigator.pop(ctx);
                if (mounted) {
                  ScaffoldMessenger.of(context).showSnackBar(
                    SnackBar(
                      content: Text(
                        'Alert set for ${widget.symbol} ${above ? '≥' : '≤'} ${money(val)}',
                      ),
                    ),
                  );
                }
              },
              child: const Text('Save Alert'),
            ),
          ],
        ),
      ),
    );
    controller.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final app = context.watch<AppState>();
    final stock = quote;
    final watched = app.isWatched(widget.symbol);
    final symbolAlerts = app.customAlerts
        .where((a) => a.symbol == widget.symbol.toUpperCase())
        .toList();

    final pts = _filteredHistory;
    final spots = _spots(pts, prediction, (stock?.changePercent ?? 0) >= 0);
    final periodFirst = pts.isNotEmpty ? pts.first.close : null;
    final periodLast = pts.isNotEmpty ? pts.last.close : stock?.price;
    final periodReturnPct = (periodFirst != null && periodFirst > 0 && periodLast != null)
        ? ((periodLast - periodFirst) / periodFirst) * 100
        : stock?.changePercent;
    final up = (periodReturnPct ?? 0) >= 0;

    final periodHigh = pts.isEmpty
        ? null
        : pts.map((p) => p.high ?? p.close).reduce((a, b) => a > b ? a : b);
    final periodLow = pts.isEmpty
        ? null
        : pts.map((p) => p.low ?? p.close).reduce((a, b) => a < b ? a : b);

    return Scaffold(
      backgroundColor: Groww.bgOf(context),
      appBar: AppBar(
        title: Text(stock?.ticker ?? widget.symbol),
        actions: [
          IconButton(
            tooltip: watched ? 'Remove from Watchlist' : 'Add to Watchlist',
            onPressed: () => app.toggleWatchlist(widget.symbol),
            icon: Icon(
              watched ? Icons.star_rounded : Icons.star_outline_rounded,
              color: watched ? const Color(0xFFF59E0B) : null,
            ),
          ),
          IconButton(
            tooltip: 'Set Price Alert',
            onPressed: _showAlertDialog,
            icon: const Icon(Icons.notifications_active_outlined),
          ),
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
                    price: stock?.price ?? periodLast,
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
                    price: stock?.price ?? periodLast,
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
            Row(
              children: [
                Expanded(
                  child: Text(
                    stock?.title ?? widget.symbol,
                    style: TextStyle(color: Groww.mutedOf(context)),
                  ),
                ),
                if (stock?.sector != null)
                  Container(
                    padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
                    decoration: BoxDecoration(
                      color: Groww.cardOf(context),
                      borderRadius: BorderRadius.circular(10),
                      border: Border.all(color: Groww.lineOf(context)),
                    ),
                    child: Text(
                      stock!.sector!,
                      style: TextStyle(
                        color: Groww.mutedOf(context),
                        fontSize: 11,
                        fontWeight: FontWeight.w600,
                      ),
                    ),
                  ),
              ],
            ),
            const SizedBox(height: 6),
            Text(
              money(stock?.price ?? periodLast),
              style: const TextStyle(fontSize: 32, fontWeight: FontWeight.w800),
            ),
            Text(
              '${percent(periodReturnPct)}  ${pts.isNotEmpty ? '($range)' : ''}  ${stock?.exchange ?? 'NSE'}',
              style: TextStyle(
                color: Groww.pnl(periodReturnPct),
                fontWeight: FontWeight.w700,
              ),
            ),
            const SizedBox(height: 14),
            AppCard(
              padding: const EdgeInsets.fromLTRB(12, 16, 12, 12),
              child: Column(
                children: [
                  SizedBox(
                    height: 185,
                    child: LineChart(
                      LineChartData(
                        gridData: const FlGridData(show: false),
                        titlesData: const FlTitlesData(show: false),
                        borderData: FlBorderData(show: false),
                        lineTouchData: LineTouchData(
                          touchTooltipData: LineTouchTooltipData(
                            getTooltipItems: (touchedSpots) {
                              return touchedSpots.map((spot) {
                                final idx = spot.x.toInt();
                                final label = (pts.isNotEmpty && idx >= 0 && idx < pts.length)
                                    ? '${pts[idx].date}\n${money(spot.y)}'
                                    : money(spot.y);
                                return LineTooltipItem(
                                  label,
                                  const TextStyle(
                                    color: Colors.white,
                                    fontWeight: FontWeight.w700,
                                    fontSize: 12,
                                  ),
                                );
                              }).toList();
                            },
                          ),
                        ),
                        lineBarsData: [
                          LineChartBarData(
                            isCurved: true,
                            color: up ? Groww.green : Groww.red,
                            barWidth: 2.4,
                            belowBarData: BarAreaData(
                              show: true,
                              color: (up ? Groww.green : Groww.red).withValues(
                                alpha: 0.12,
                              ),
                            ),
                            dotData: const FlDotData(show: false),
                            spots: spots,
                          ),
                        ],
                      ),
                    ),
                  ),
                  const SizedBox(height: 12),
                  Row(
                    mainAxisAlignment: MainAxisAlignment.spaceEvenly,
                    children: _ranges.map((r) {
                      final active = range == r;
                      return GestureDetector(
                        onTap: () => setState(() => range = r),
                        child: Container(
                          padding: const EdgeInsets.symmetric(
                            horizontal: 12,
                            vertical: 6,
                          ),
                          decoration: BoxDecoration(
                            color: active
                                ? Groww.green.withValues(alpha: 0.16)
                                : Colors.transparent,
                            borderRadius: BorderRadius.circular(14),
                          ),
                          child: Text(
                            r,
                            style: TextStyle(
                              color: active ? Groww.green : Groww.mutedOf(context),
                              fontWeight: FontWeight.w800,
                              fontSize: 12,
                            ),
                          ),
                        ),
                      );
                    }).toList(),
                  ),
                  if (periodHigh != null && periodLow != null) ...[
                    const Divider(height: 20),
                    Row(
                      mainAxisAlignment: MainAxisAlignment.spaceAround,
                      children: [
                        _StatCol('$range Low', money(periodLow)),
                        _StatCol('$range High', money(periodHigh)),
                        _StatCol(
                          '$range Return',
                          percent(periodReturnPct),
                          color: Groww.pnl(periodReturnPct),
                        ),
                      ],
                    ),
                  ],
                ],
              ),
            ),
            if (symbolAlerts.isNotEmpty) ...[
              const SizedBox(height: 12),
              const SectionLabel('Your price alerts'),
              Wrap(
                spacing: 8,
                runSpacing: 8,
                children: symbolAlerts
                    .map(
                      (a) => Chip(
                        label: Text(
                          '${a.above ? '≥' : '≤'} ${money(a.targetPrice)}',
                          style: const TextStyle(fontWeight: FontWeight.w700),
                        ),
                        onDeleted: () => app.removePriceAlert(a.id),
                      ),
                    )
                    .toList(),
              ),
            ],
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
                    style: TextStyle(color: Groww.mutedOf(context), height: 1.4),
                  ),
                  const Divider(height: 24),
                  Text(
                    'Futures analysis',
                    style: Theme.of(context).textTheme.titleMedium,
                  ),
                  const SizedBox(height: 6),
                  Text(
                    _shortMap(futures),
                    style: TextStyle(color: Groww.mutedOf(context), height: 1.4),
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
                            style: TextStyle(color: Groww.mutedOf(context)),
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

  List<FlSpot> _spots(
    List<PricePoint> pts,
    LivePrediction? prediction,
    bool up,
  ) {
    if (pts.isNotEmpty) {
      return [
        for (var i = 0; i < pts.length; i++) FlSpot(i.toDouble(), pts[i].close),
      ];
    }
    if (prediction != null && prediction.horizons.isNotEmpty) {
      return [
        for (var i = 0; i < prediction.horizons.length; i++)
          FlSpot(
            i.toDouble(),
            1 + ((prediction.horizons[i].returnPercent ?? 0) / 100),
          ),
      ];
    }
    return [
      const FlSpot(0, 1),
      FlSpot(1, up ? 1.1 : 0.9),
      FlSpot(2, up ? 1.18 : 0.84),
      FlSpot(3, up ? 1.12 : 0.88),
      FlSpot(4, up ? 1.3 : 0.76),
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

class _StatCol extends StatelessWidget {
  const _StatCol(this.label, this.value, {this.color});
  final String label;
  final String value;
  final Color? color;

  @override
  Widget build(BuildContext context) {
    return Column(
      children: [
        Text(label, style: TextStyle(color: Groww.mutedOf(context), fontSize: 11)),
        const SizedBox(height: 3),
        Text(
          value,
          style: TextStyle(
            fontWeight: FontWeight.w800,
            fontSize: 13,
            color: color ?? Groww.textOf(context),
          ),
        ),
      ],
    );
  }
}
