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

    final watchlist = allMerged.where((s) => app.isWatched(s.symbol)).toList();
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
          // Top live index pills (inspired by asset selector row)
          SizedBox(
            height: 76,
            child: ListView.separated(
              scrollDirection: Axis.horizontal,
              itemCount: indices.isEmpty ? 2 : indices.length,
              separatorBuilder: (_, _) => const SizedBox(width: 10),
              itemBuilder: (context, index) {
                if (indices.isEmpty) {
                  return SizedBox(
                    width: 170,
                    child: AppCard(
                      padding: const EdgeInsets.all(12),
                      child: Row(
                        children: [
                          const SizedBox(
                            width: 16,
                            height: 16,
                            child: CircularProgressIndicator(strokeWidth: 2),
                          ),
                          const SizedBox(width: 10),
                          Expanded(
                            child: Text(
                              'Loading indices...',
                              maxLines: 1,
                              overflow: TextOverflow.ellipsis,
                              style: TextStyle(
                                color: Groww.mutedOf(context),
                                fontSize: 12,
                              ),
                            ),
                          ),
                        ],
                      ),
                    ),
                  );
                }
                final item = indices[index];
                return SizedBox(
                  width: 172,
                  child: AppCard(
                    padding: const EdgeInsets.symmetric(
                      horizontal: 14,
                      vertical: 10,
                    ),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      mainAxisAlignment: MainAxisAlignment.center,
                      children: [
                        Text(
                          item.name,
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                          style: TextStyle(
                            color: Groww.mutedOf(context),
                            fontSize: 11,
                            fontWeight: FontWeight.w700,
                          ),
                        ),
                        const SizedBox(height: 4),
                        Row(
                          children: [
                            Text(
                              number(item.price),
                              style: const TextStyle(
                                fontWeight: FontWeight.w800,
                                fontSize: 15,
                              ),
                            ),
                            const Spacer(),
                            Text(
                              percent(item.changePercent),
                              style: TextStyle(
                                color: Groww.pnl(item.changePercent),
                                fontWeight: FontWeight.w800,
                                fontSize: 12,
                              ),
                            ),
                          ],
                        ),
                      ],
                    ),
                  ),
                );
              },
            ),
          ),
          const SizedBox(height: 12),
          ErrorBanner(app.globalError),
          // Hero Balance Section (Image 4 style)
          FadeSlideIn(
            child: Padding(
              padding: const EdgeInsets.symmetric(vertical: 8),
              child: Column(
                children: [
                  Text(
                    'Total Portfolio Value',
                    style: TextStyle(
                      color: Groww.mutedOf(context),
                      fontSize: 12,
                      fontWeight: FontWeight.w600,
                    ),
                  ),
                  const SizedBox(height: 6),
                  Text(
                    money(current),
                    style: const TextStyle(
                      fontSize: 40,
                      fontWeight: FontWeight.w900,
                      letterSpacing: -1.2,
                    ),
                  ),
                  const SizedBox(height: 4),
                  PnlText(pnl, percent: pnlPct),
                  const SizedBox(height: 18),
                  Row(
                    mainAxisAlignment: MainAxisAlignment.spaceEvenly,
                    children: [
                      _SquareAction(
                        icon: Icons.south_west_rounded,
                        label: 'Buy',
                        color: Groww.green,
                        onTap: () => showTradeSheet(context, mode: 'buy'),
                      ),
                      _SquareAction(
                        icon: Icons.north_east_rounded,
                        label: 'Sell',
                        color: Groww.red,
                        onTap: () => showTradeSheet(context, mode: 'sell'),
                      ),
                      _SquareAction(
                        icon: Icons.bolt_rounded,
                        label: 'AI Insights',
                        color: const Color(0xFF4F46E5),
                        onTap: () => Navigator.push(
                          context,
                          MaterialPageRoute(
                            builder: (_) => const ResearchScreen(),
                          ),
                        ),
                      ),
                      _SquareAction(
                        icon: Icons.newspaper_rounded,
                        label: 'News',
                        color: const Color(0xFFF97316),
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
                    ],
                  ),
                ],
              ),
            ),
          ),
          const SizedBox(height: 16),
          // 2 side-by-side stat cards (Image 4 style with minimal colors)
          Row(
            children: [
              Expanded(
                child: AppCard(
                  padding: const EdgeInsets.all(14),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        'Invested Capital',
                        style: TextStyle(
                          color: Groww.mutedOf(context),
                          fontSize: 12,
                        ),
                      ),
                      const SizedBox(height: 6),
                      Text(
                        money(invested),
                        style: const TextStyle(
                          fontSize: 20,
                          fontWeight: FontWeight.w800,
                        ),
                      ),
                      const SizedBox(height: 6),
                      Container(
                        padding: const EdgeInsets.symmetric(
                          horizontal: 8,
                          vertical: 3,
                        ),
                        decoration: BoxDecoration(
                          color: Groww.green.withValues(alpha: 0.14),
                          borderRadius: BorderRadius.circular(10),
                        ),
                        child: Text(
                          '${app.holdings.length} holdings',
                          style: const TextStyle(
                            color: Groww.green,
                            fontSize: 11,
                            fontWeight: FontWeight.w800,
                          ),
                        ),
                      ),
                    ],
                  ),
                ),
              ),
              const SizedBox(width: 10),
              Expanded(
                child: AppCard(
                  padding: const EdgeInsets.all(14),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        'AI Signals Ready',
                        style: TextStyle(
                          color: Groww.mutedOf(context),
                          fontSize: 12,
                        ),
                      ),
                      const SizedBox(height: 6),
                      Text(
                        '${app.predictions.length} stocks',
                        style: const TextStyle(
                          fontSize: 20,
                          fontWeight: FontWeight.w800,
                        ),
                      ),
                      const SizedBox(height: 6),
                      Container(
                        padding: const EdgeInsets.symmetric(
                          horizontal: 8,
                          vertical: 3,
                        ),
                        decoration: BoxDecoration(
                          color: const Color(0xFF4F46E5).withValues(alpha: 0.14),
                          borderRadius: BorderRadius.circular(10),
                        ),
                        child: Text(
                          '${app.alerts.length + app.customAlerts.length} alerts',
                          style: const TextStyle(
                            color: Color(0xFF6366F1),
                            fontSize: 11,
                            fontWeight: FontWeight.w800,
                          ),
                        ),
                      ),
                    ],
                  ),
                ),
              ),
            ],
          ),
          const SizedBox(height: 12),
          // Vibrant gradient Trending Stock Hero Card (inspired by reference image)
          if (movers.isNotEmpty)
            InkWell(
              onTap: () => Navigator.push(
                context,
                MaterialPageRoute(
                  builder: (_) => StockDetailScreen(
                    symbol: movers.first.symbol,
                    seed: movers.first,
                  ),
                ),
              ),
              borderRadius: BorderRadius.circular(24),
              child: Container(
                padding: const EdgeInsets.all(18),
                decoration: BoxDecoration(
                  gradient: const LinearGradient(
                    colors: [
                      Color(0xFFEC4899),
                      Color(0xFFF97316),
                    ],
                    begin: Alignment.topLeft,
                    end: Alignment.bottomRight,
                  ),
                  borderRadius: BorderRadius.circular(24),
                  boxShadow: [
                    BoxShadow(
                      color: const Color(0xFFEC4899).withValues(alpha: 0.25),
                      blurRadius: 16,
                      offset: const Offset(0, 8),
                    ),
                  ],
                ),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Row(
                      children: [
                        const Text(
                          'Trending',
                          style: TextStyle(
                            color: Colors.white70,
                            fontSize: 12,
                            fontWeight: FontWeight.w700,
                          ),
                        ),
                        const Spacer(),
                        GestureDetector(
                          onTap: () => Navigator.push(
                            context,
                            MaterialPageRoute(
                              builder: (_) => const ResearchScreen(),
                            ),
                          ),
                          child: const Text(
                            'AI Pulse ›',
                            style: TextStyle(
                              color: Colors.white,
                              fontSize: 12,
                              fontWeight: FontWeight.w800,
                            ),
                          ),
                        ),
                      ],
                    ),
                    const SizedBox(height: 10),
                    Row(
                      children: [
                        Container(
                          width: 38,
                          height: 38,
                          alignment: Alignment.center,
                          decoration: BoxDecoration(
                            color: Colors.white,
                            borderRadius: BorderRadius.circular(12),
                          ),
                          child: Text(
                            movers.first.ticker.substring(0, 1),
                            style: const TextStyle(
                              color: Color(0xFF0F172A),
                              fontWeight: FontWeight.w900,
                              fontSize: 18,
                            ),
                          ),
                        ),
                        const SizedBox(width: 10),
                        Expanded(
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Text(
                                movers.first.ticker,
                                style: const TextStyle(
                                  color: Colors.white,
                                  fontWeight: FontWeight.w800,
                                  fontSize: 16,
                                ),
                              ),
                              Text(
                                movers.first.title,
                                maxLines: 1,
                                overflow: TextOverflow.ellipsis,
                                style: const TextStyle(
                                  color: Colors.white70,
                                  fontSize: 12,
                                ),
                              ),
                            ],
                          ),
                        ),
                        Column(
                          crossAxisAlignment: CrossAxisAlignment.end,
                          children: [
                            Container(
                              padding: const EdgeInsets.symmetric(
                                horizontal: 10,
                                vertical: 4,
                              ),
                              decoration: BoxDecoration(
                                color: Colors.white,
                                borderRadius: BorderRadius.circular(12),
                              ),
                              child: Text(
                                money(movers.first.price),
                                style: const TextStyle(
                                  color: Color(0xFF0F172A),
                                  fontWeight: FontWeight.w900,
                                  fontSize: 12,
                                ),
                              ),
                            ),
                            const SizedBox(height: 4),
                            Text(
                              percent(movers.first.changePercent),
                              style: const TextStyle(
                                color: Colors.white,
                                fontWeight: FontWeight.w800,
                                fontSize: 12,
                              ),
                            ),
                          ],
                        ),
                      ],
                    ),
                    const SizedBox(height: 14),
                    SizedBox(
                      height: 52,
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
                              color: Colors.white,
                              barWidth: 2.5,
                              dotData: const FlDotData(show: false),
                              belowBarData: BarAreaData(
                                show: true,
                                color: Colors.white.withValues(alpha: 0.14),
                              ),
                              spots: const [
                                FlSpot(0, 0.7),
                                FlSpot(1, 1.05),
                                FlSpot(2, 0.85),
                                FlSpot(3, 1.35),
                                FlSpot(4, 1.15),
                                FlSpot(5, 1.65),
                              ],
                            ),
                          ],
                        ),
                      ),
                    ),
                  ],
                ),
              ),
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
          const SizedBox(height: 16),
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
              detail: 'Pull down to refresh live NSE/BSE prices.',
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
              detail: 'Headlines appear when GNews responds.',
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

class _SquareAction extends StatelessWidget {
  const _SquareAction({
    required this.icon,
    required this.label,
    required this.color,
    required this.onTap,
  });

  final IconData icon;
  final String label;
  final Color color;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    return InkWell(
      onTap: onTap,
      borderRadius: BorderRadius.circular(18),
      child: Column(
        children: [
          Container(
            width: 58,
            height: 54,
            decoration: BoxDecoration(
              color: Groww.cardOf(context),
              borderRadius: BorderRadius.circular(16),
              border: Border.all(color: Groww.lineOf(context)),
            ),
            child: Icon(icon, color: color, size: 22),
          ),
          const SizedBox(height: 6),
          Text(
            label,
            style: TextStyle(
              color: Groww.mutedOf(context),
              fontSize: 11,
              fontWeight: FontWeight.w700,
            ),
          ),
        ],
      ),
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
                    style: TextStyle(
                      color: Groww.mutedOf(context),
                      fontSize: 12,
                    ),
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
                    color: stock.price != null
                        ? Groww.textOf(context)
                        : Groww.mutedOf(context),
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
