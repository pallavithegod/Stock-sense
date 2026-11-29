import 'package:fl_chart/fl_chart.dart';
import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../models/models.dart';
import '../state/app_state.dart';
import '../theme/app_theme.dart';
import '../utils/format.dart';
import '../widgets/ui.dart';
import 'news_screen.dart';
import 'research_screen.dart';
import 'stock_detail_screen.dart';
import 'trade_sheet.dart';

class HomeScreen extends StatelessWidget {
  const HomeScreen({super.key});

  @override
  Widget build(BuildContext context) {
    final app = context.watch<AppState>();
    final indices = app.dashboard?.indices ?? [];
    final liveMap = <String, StockQuote>{
      for (final s in app.dashboard?.topStocks ?? const <StockQuote>[])
        s.symbol.toUpperCase(): s,
    };
    final allMerged = app.stocks
        .map((s) => liveMap[s.symbol.toUpperCase()] ?? s)
        .toList();

    final watchlist = allMerged
        .where((s) => app.isWatched(s.symbol))
        .toList();
    final displayWatchlist = watchlist.isNotEmpty
        ? watchlist
        : (app.dashboard?.topStocks.isNotEmpty == true
            ? app.dashboard!.topStocks
            : app.stocks);

    final movers = (app.dashboard?.topStocks.isNotEmpty == true
            ? List<StockQuote>.from(app.dashboard!.topStocks)
            : List<StockQuote>.from(allMerged))
        .where((s) => s.changePercent != null)
        .toList()
      ..sort(
        (a, b) => (b.changePercent ?? 0).compareTo(a.changePercent ?? 0),
      );

    final pnl = app.portfolioPnl;
    final invested = app.investedValue;
    final current = app.portfolioValue;
    final pnlPct = invested == 0 ? null : (pnl / invested) * 100;

    return RefreshIndicator(
      color: Groww.green,
      onRefresh: app.refreshAll,
      child: ListView(
        padding: const EdgeInsets.fromLTRB(16, 8, 16, 28),
        children: [
          Row(
            children: [
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      'NSE · BSE Live',
                      style: TextStyle(color: Groww.mutedOf(context), fontSize: 12),
                    ),
                    const Text(
                      'StockSense',
                      style: TextStyle(fontSize: 28, fontWeight: FontWeight.w800),
                    ),
                  ],
                ),
              ),
              Container(
                padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
                decoration: BoxDecoration(
                  color: Groww.green.withValues(alpha: 0.14),
                  borderRadius: BorderRadius.circular(20),
                ),
                child: Text(
                  '${app.stocks.length} stocks',
                  style: const TextStyle(
                    color: Groww.green,
                    fontWeight: FontWeight.w800,
                    fontSize: 12,
                  ),
                ),
              ),
            ],
          ),
          const SizedBox(height: 14),
          if (app.connectionNote != null)
            Padding(
              padding: const EdgeInsets.only(bottom: 10),
              child: AppCard(
                padding: const EdgeInsets.all(12),
                borderColor: Groww.green,
                child: Text(
                  app.connectionNote!,
                  style: const TextStyle(
                    color: Groww.green,
                    fontSize: 12,
                    fontWeight: FontWeight.w700,
                  ),
                ),
              ),
            ),
          ErrorBanner(app.globalError),
          if (app.globalError != null)
            Padding(
              padding: const EdgeInsets.only(bottom: 12),
              child: OutlinedButton.icon(
                onPressed: () => app.saveConnection(
                  baseUrl: AppState.localApiBase,
                  accessToken: app.accessToken,
                  demoToken: app.demoToken,
                ),
                icon: const Icon(Icons.wifi_rounded, size: 18),
                label: const Text('Connect to Local PC (192.168.0.159:5000)'),
              ),
            ),
          SizedBox(
            height: 96,
            child: ListView.separated(
              scrollDirection: Axis.horizontal,
              itemCount: indices.isEmpty ? 2 : indices.length,
              separatorBuilder: (_, _) => const SizedBox(width: 10),
              itemBuilder: (context, index) {
                if (indices.isEmpty) {
                  return const SizedBox(
                    width: 160,
                    child: AppCard(child: Text('Waiting for indices')),
                  );
                }
                final item = indices[index];
                return SizedBox(
                  width: 168,
                  child: AppCard(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          item.name,
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                          style: const TextStyle(fontWeight: FontWeight.w700),
                        ),
                        const Spacer(),
                        Text(
                          number(item.price),
                          style: const TextStyle(
                            fontWeight: FontWeight.w800,
                            fontSize: 16,
                          ),
                        ),
                        Text(
                          percent(item.changePercent),
                          style: TextStyle(
                            color: Groww.pnl(item.changePercent),
                            fontWeight: FontWeight.w700,
                            fontSize: 12,
                          ),
                        ),
                      ],
                    ),
                  ),
                );
              },
            ),
          ),
          const SizedBox(height: 12),
          Row(
            children: [
              Expanded(
                child: _QuickAction(
                  icon: Icons.newspaper_rounded,
                  label: 'News',
                  onTap: () => Navigator.push(
                    context,
                    MaterialPageRoute(
                      builder: (_) => Scaffold(
                        appBar: AppBar(title: const Text('Market News')),
                        body: const NewsScreen(),
                      ),
                    ),
                  ),
                ),
              ),
              const SizedBox(width: 8),
              Expanded(
                child: _QuickAction(
                  icon: Icons.analytics_outlined,
                  label: 'Research',
                  onTap: () => Navigator.push(
                    context,
                    MaterialPageRoute(builder: (_) => const ResearchScreen()),
                  ),
                ),
              ),
              const SizedBox(width: 8),
              Expanded(
                child: _QuickAction(
                  icon: Icons.star_rounded,
                  label: 'Watch (${app.watchlist.length})',
                  onTap: () {
                    if (displayWatchlist.isNotEmpty) {
                      final first = displayWatchlist.first;
                      Navigator.push(
                        context,
                        MaterialPageRoute(
                          builder: (_) => StockDetailScreen(
                            symbol: first.symbol,
                            seed: first,
                          ),
                        ),
                      );
                    }
                  },
                ),
              ),
              const SizedBox(width: 8),
              Expanded(
                child: _QuickAction(
                  icon: Icons.notifications_active_outlined,
                  label: 'Alerts (${app.alerts.length + app.customAlerts.length})',
                  onTap: () {
                    ScaffoldMessenger.of(context).showSnackBar(
                      SnackBar(
                        content: Text(
                          '${app.customAlerts.length} custom price alerts active. Tap any stock to add one.',
                        ),
                      ),
                    );
                  },
                ),
              ),
            ],
          ),
          const SizedBox(height: 14),
          AppCard(
            padding: const EdgeInsets.all(18),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  'Portfolio',
                  style: TextStyle(
                    color: Groww.mutedOf(context),
                    fontWeight: FontWeight.w600,
                  ),
                ),
                const SizedBox(height: 6),
                Text(
                  money(current),
                  style: const TextStyle(
                    fontSize: 28,
                    fontWeight: FontWeight.w800,
                  ),
                ),
                const SizedBox(height: 4),
                PnlText(pnl, percent: pnlPct, large: true),
                const SizedBox(height: 14),
                ClipRRect(
                  borderRadius: BorderRadius.circular(8),
                  child: SizedBox(
                    height: 46,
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
                            color: Groww.pnl(pnl),
                            barWidth: 2.4,
                            dotData: const FlDotData(show: false),
                            spots: const [
                              FlSpot(0, 1.0),
                              FlSpot(1, 1.05),
                              FlSpot(2, 0.96),
                              FlSpot(3, 1.18),
                              FlSpot(4, 1.22),
                              FlSpot(5, 1.31),
                            ],
                          ),
                        ],
                      ),
                    ),
                  ),
                ),
                const SizedBox(height: 12),
                Row(
                  children: [
                    Expanded(child: _MiniStat('Invested', money(invested))),
                    Expanded(
                      child: _MiniStat('Holdings', '${app.holdings.length}'),
                    ),
                    Expanded(
                      child: _MiniStat(
                        'Alerts',
                        '${app.alerts.length + app.customAlerts.length}',
                      ),
                    ),
                  ],
                ),
              ],
            ),
          ),
          const SizedBox(height: 10),
          Row(
            children: [
              Expanded(
                child: FilledButton(
                  onPressed: () => showTradeSheet(context, mode: 'buy'),
                  child: const Text('Buy'),
                ),
              ),
              const SizedBox(width: 10),
              Expanded(
                child: FilledButton(
                  onPressed: () => showTradeSheet(context, mode: 'sell'),
                  style: FilledButton.styleFrom(backgroundColor: Groww.red),
                  child: const Text('Sell'),
                ),
              ),
            ],
          ),
          if (movers.isNotEmpty) ...[
            const SizedBox(height: 18),
            const SectionLabel('Top movers'),
            SizedBox(
              height: 102,
              child: ListView.separated(
                scrollDirection: Axis.horizontal,
                itemCount: movers.length.clamp(0, 8),
                separatorBuilder: (_, _) => const SizedBox(width: 10),
                itemBuilder: (context, index) {
                  final stock = movers[index];
                  return SizedBox(
                    width: 152,
                    child: AppCard(
                      onTap: () => Navigator.push(
                        context,
                        MaterialPageRoute(
                          builder: (_) => StockDetailScreen(
                            symbol: stock.symbol,
                            seed: stock,
                          ),
                        ),
                      ),
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(
                            stock.ticker,
                            style: const TextStyle(fontWeight: FontWeight.w800),
                          ),
                          Text(
                            stock.sector ?? 'NSE',
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis,
                            style: TextStyle(
                              color: Groww.mutedOf(context),
                              fontSize: 11,
                            ),
                          ),
                          const Spacer(),
                          Text(
                            money(stock.price),
                            style: const TextStyle(fontWeight: FontWeight.w700),
                          ),
                          Text(
                            percent(stock.changePercent),
                            style: TextStyle(
                              color: Groww.pnl(stock.changePercent),
                              fontSize: 12,
                              fontWeight: FontWeight.w800,
                            ),
                          ),
                        ],
                      ),
                    ),
                  );
                },
              ),
            ),
          ],
          const SizedBox(height: 18),
          SectionLabel(
            'Your watchlist',
            action: Text(
              '${displayWatchlist.length} pinned',
              style: TextStyle(color: Groww.mutedOf(context)),
            ),
          ),
          if (app.bootstrapping && displayWatchlist.isEmpty)
            const SkeletonList()
          else if (displayWatchlist.isEmpty)
            const EmptyState(
              title: 'No stocks yet',
              detail: 'Start the Flask API so the NSE/BSE universe can load.',
            )
          else
            ...displayWatchlist
                .take(10)
                .map((stock) => _StockTile(stock: stock)),
          const SizedBox(height: 8),
          SectionLabel(
            'Market news',
            action: TextButton(
              onPressed: () => Navigator.push(
                context,
                MaterialPageRoute(
                  builder: (_) => Scaffold(
                    appBar: AppBar(title: const Text('Market News')),
                    body: const NewsScreen(),
                  ),
                ),
              ),
              child: const Text('See all'),
            ),
          ),
          if (app.articles.isEmpty)
            const EmptyState(
              title: 'News is quiet',
              detail:
                  'Headlines appear when GNews or the cached feed responds.',
              icon: Icons.newspaper_outlined,
            )
          else
            ...app.articles
                .take(3)
                .map(
                  (article) => Padding(
                    padding: const EdgeInsets.only(bottom: 10),
                    child: AppCard(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(
                            article.source ?? 'Market',
                            style: TextStyle(
                              color: Groww.mutedOf(context),
                              fontSize: 12,
                              fontWeight: FontWeight.w600,
                            ),
                          ),
                          const SizedBox(height: 6),
                          Text(
                            article.title,
                            style: const TextStyle(
                              fontWeight: FontWeight.w700,
                              fontSize: 15,
                            ),
                          ),
                          if (article.summary != null) ...[
                            const SizedBox(height: 6),
                            Text(
                              article.summary!,
                              maxLines: 2,
                              overflow: TextOverflow.ellipsis,
                              style: TextStyle(
                                color: Groww.mutedOf(context),
                                height: 1.4,
                              ),
                            ),
                          ],
                        ],
                      ),
                    ),
                  ),
                ),
        ],
      ),
    );
  }
}

class _QuickAction extends StatelessWidget {
  const _QuickAction({
    required this.icon,
    required this.label,
    required this.onTap,
  });

  final IconData icon;
  final String label;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    return AppCard(
      padding: const EdgeInsets.symmetric(vertical: 10, horizontal: 6),
      onTap: onTap,
      child: Column(
        children: [
          Icon(icon, color: Groww.green, size: 20),
          const SizedBox(height: 4),
          Text(
            label,
            maxLines: 1,
            overflow: TextOverflow.ellipsis,
            style: const TextStyle(fontSize: 11, fontWeight: FontWeight.w700),
          ),
        ],
      ),
    );
  }
}

class _MiniStat extends StatelessWidget {
  const _MiniStat(this.label, this.value);
  final String label;
  final String value;

  @override
  Widget build(BuildContext context) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text(label, style: TextStyle(color: Groww.mutedOf(context), fontSize: 12)),
        const SizedBox(height: 2),
        Text(value, style: const TextStyle(fontWeight: FontWeight.w700)),
      ],
    );
  }
}

class _StockTile extends StatelessWidget {
  const _StockTile({required this.stock});
  final StockQuote stock;

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.only(bottom: 8),
      child: AppCard(
        onTap: () => Navigator.push(
          context,
          MaterialPageRoute(
            builder: (_) =>
                StockDetailScreen(symbol: stock.symbol, seed: stock),
          ),
        ),
        child: Row(
          children: [
            LogoAvatar(stock.ticker),
            const SizedBox(width: 12),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    stock.ticker,
                    style: const TextStyle(fontWeight: FontWeight.w800),
                  ),
                  Text(
                    [
                      stock.title,
                      stock.sector,
                    ].whereType<String>().join(' · '),
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: TextStyle(color: Groww.mutedOf(context), fontSize: 12),
                  ),
                ],
              ),
            ),
            Column(
              crossAxisAlignment: CrossAxisAlignment.end,
              children: [
                Text(
                  stock.price != null ? money(stock.price) : 'Tap for live',
                  style: TextStyle(
                    fontWeight: FontWeight.w700,
                    fontSize: stock.price != null ? 14 : 12,
                    color: stock.price != null ? Groww.textOf(context) : Groww.mutedOf(context),
                  ),
                ),
                if (stock.changePercent != null)
                  Text(
                    percent(stock.changePercent),
                    style: TextStyle(
                      color: Groww.pnl(stock.changePercent),
                      fontWeight: FontWeight.w700,
                      fontSize: 12,
                    ),
                  ),
              ],
            ),
          ],
        ),
      ),
    );
  }
}
