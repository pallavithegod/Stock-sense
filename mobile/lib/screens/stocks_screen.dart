import 'dart:async';

import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../models/models.dart';
import '../state/app_state.dart';
import '../theme/app_theme.dart';
import '../utils/format.dart';
import '../widgets/ui.dart';
import 'stock_detail_screen.dart';

enum _StockSort { alpha, priceDesc, gainers, losers }

class StocksScreen extends StatefulWidget {
  const StocksScreen({super.key});

  @override
  State<StocksScreen> createState() => _StocksScreenState();
}

class _StocksScreenState extends State<StocksScreen> {
  final controller = TextEditingController();
  Timer? _debounce;
  String selectedFilter = 'All';
  _StockSort sortBy = _StockSort.alpha;

  static const _filters = [
    'All',
    'Watchlist',
    'Banks & Finance',
    'IT',
    'Energy & Power',
    'Consumer',
    'Auto',
    'Pharma',
    'Metals & Infra',
    'Telecom & Tech',
  ];

  @override
  void dispose() {
    _debounce?.cancel();
    controller.dispose();
    super.dispose();
  }

  void _onChanged(String value) {
    _debounce?.cancel();
    _debounce = Timer(const Duration(milliseconds: 280), () {
      context.read<AppState>().searchStocks(value);
    });
    setState(() {});
  }

  List<StockQuote> _applyFilterAndSort(AppState app, List<StockQuote> source) {
    final liveBySymbol = <String, StockQuote>{};
    for (final s in app.dashboard?.topStocks ?? const <StockQuote>[]) {
      liveBySymbol[s.symbol.toUpperCase()] = s;
    }

    var list = source.map((s) => liveBySymbol[s.symbol.toUpperCase()] ?? s).toList();

    if (selectedFilter == 'Watchlist') {
      list = list.where((s) => app.isWatched(s.symbol)).toList();
    } else if (selectedFilter != 'All') {
      list = list
          .where((s) => (s.sector ?? '').toLowerCase() == selectedFilter.toLowerCase())
          .toList();
    }

    switch (sortBy) {
      case _StockSort.alpha:
        list.sort((a, b) => a.ticker.compareTo(b.ticker));
      case _StockSort.priceDesc:
        list.sort((a, b) => (b.price ?? -1).compareTo(a.price ?? -1));
      case _StockSort.gainers:
        list.sort(
          (a, b) => (b.changePercent ?? -999).compareTo(a.changePercent ?? -999),
        );
      case _StockSort.losers:
        list.sort(
          (a, b) => (a.changePercent ?? 999).compareTo(b.changePercent ?? 999),
        );
    }
    return list;
  }

  @override
  Widget build(BuildContext context) {
    final app = context.watch<AppState>();
    final querying = controller.text.trim().length >= 2;
    final rawRows = querying ? app.searchResults : app.stocks;
    final rows = _applyFilterAndSort(app, rawRows);

    return Column(
      children: [
        Padding(
          padding: const EdgeInsets.fromLTRB(16, 8, 16, 6),
          child: TextField(
            controller: controller,
            onChanged: _onChanged,
            decoration: InputDecoration(
              hintText: 'Search 80+ NSE stocks (RELIANCE, HAL, ETERNAL...)',
              prefixIcon: const Icon(Icons.search_rounded),
              suffixIcon: controller.text.isNotEmpty
                  ? IconButton(
                      icon: const Icon(Icons.close_rounded, size: 18),
                      onPressed: () {
                        controller.clear();
                        app.searchStocks('');
                        setState(() {});
                      },
                    )
                  : null,
            ),
          ),
        ),
        SizedBox(
          height: 40,
          child: ListView.separated(
            scrollDirection: Axis.horizontal,
            padding: const EdgeInsets.symmetric(horizontal: 16),
            itemCount: _filters.length,
            separatorBuilder: (_, _) => const SizedBox(width: 8),
            itemBuilder: (context, index) {
              final filter = _filters[index];
              final selected = selectedFilter == filter;
              return ChoiceChip(
                label: Text(
                  filter == 'Watchlist'
                      ? '★ Watchlist (${app.watchlist.length})'
                      : filter,
                ),
                selected: selected,
                selectedColor: Groww.green.withValues(alpha: 0.18),
                labelStyle: TextStyle(
                  color: selected ? Groww.green : Groww.textOf(context),
                  fontWeight: FontWeight.w700,
                  fontSize: 12,
                ),
                side: BorderSide(
                  color: selected ? Groww.green : Groww.lineOf(context),
                ),
                onSelected: (_) => setState(() => selectedFilter = filter),
              );
            },
          ),
        ),
        const SizedBox(height: 6),
        Padding(
          padding: const EdgeInsets.symmetric(horizontal: 16),
          child: Row(
            children: [
              Text(
                querying
                    ? '${rows.length} search results'
                    : '${rows.length} NSE stocks',
                style: TextStyle(
                  color: Groww.mutedOf(context),
                  fontSize: 12,
                  fontWeight: FontWeight.w600,
                ),
              ),
              const Spacer(),
              _SortPill(
                label: 'A-Z',
                active: sortBy == _StockSort.alpha,
                onTap: () => setState(() => sortBy = _StockSort.alpha),
              ),
              const SizedBox(width: 6),
              _SortPill(
                label: 'Gainers',
                active: sortBy == _StockSort.gainers,
                onTap: () => setState(() => sortBy = _StockSort.gainers),
              ),
              const SizedBox(width: 6),
              _SortPill(
                label: 'Losers',
                active: sortBy == _StockSort.losers,
                onTap: () => setState(() => sortBy = _StockSort.losers),
              ),
              const SizedBox(width: 6),
              _SortPill(
                label: 'Price',
                active: sortBy == _StockSort.priceDesc,
                onTap: () => setState(() => sortBy = _StockSort.priceDesc),
              ),
            ],
          ),
        ),
        const SizedBox(height: 6),
        Expanded(
          child: RefreshIndicator(
            color: Groww.green,
            onRefresh: app.refreshAll,
            child: ListView(
              padding: const EdgeInsets.fromLTRB(16, 4, 16, 24),
              children: [
                ErrorBanner(app.globalError),
                if (app.searching || (app.bootstrapping && rawRows.isEmpty))
                  const SkeletonList(count: 6)
                else if (rows.isEmpty)
                  EmptyState(
                    title: querying ? 'No matches' : 'No stocks in this filter',
                    detail: querying
                        ? 'Try another NSE/BSE symbol.'
                        : selectedFilter == 'Watchlist'
                            ? 'Tap the star icon on any stock to pin it here.'
                            : 'Pull to refresh or switch to All.',
                    icon: Icons.search_off_rounded,
                  )
                else
                  ...rows.map((stock) => _Row(stock: stock)),
              ],
            ),
          ),
        ),
      ],
    );
  }
}

class _SortPill extends StatelessWidget {
  const _SortPill({
    required this.label,
    required this.active,
    required this.onTap,
  });

  final String label;
  final bool active;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    return GestureDetector(
      onTap: onTap,
      child: Container(
        padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
        decoration: BoxDecoration(
          color: active ? Groww.green.withValues(alpha: 0.16) : Groww.cardOf(context),
          borderRadius: BorderRadius.circular(12),
          border: Border.all(
            color: active ? Groww.green : Groww.lineOf(context),
          ),
        ),
        child: Text(
          label,
          style: TextStyle(
            color: active ? Groww.green : Groww.mutedOf(context),
            fontSize: 11,
            fontWeight: FontWeight.w700,
          ),
        ),
      ),
    );
  }
}

class _Row extends StatelessWidget {
  const _Row({required this.stock});
  final StockQuote stock;

  @override
  Widget build(BuildContext context) {
    final app = context.watch<AppState>();
    final watched = app.isWatched(stock.symbol);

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
                      stock.sector ?? stock.exchange,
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
                  stock.price != null ? money(stock.price) : 'Live on tap',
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
                      fontSize: 12,
                      fontWeight: FontWeight.w700,
                    ),
                  ),
              ],
            ),
            const SizedBox(width: 6),
            IconButton(
              visualDensity: VisualDensity.compact,
              icon: Icon(
                watched ? Icons.star_rounded : Icons.star_outline_rounded,
                color: watched ? const Color(0xFFF59E0B) : Groww.mutedOf(context),
                size: 22,
              ),
              onPressed: () => app.toggleWatchlist(stock.symbol),
            ),
          ],
        ),
      ),
    );
  }
}
