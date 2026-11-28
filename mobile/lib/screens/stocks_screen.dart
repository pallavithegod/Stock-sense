import 'dart:async';

import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../models/models.dart';
import '../state/app_state.dart';
import '../theme/app_theme.dart';
import '../utils/format.dart';
import '../widgets/ui.dart';
import 'stock_detail_screen.dart';

class StocksScreen extends StatefulWidget {
  const StocksScreen({super.key});

  @override
  State<StocksScreen> createState() => _StocksScreenState();
}

class _StocksScreenState extends State<StocksScreen> {
  final controller = TextEditingController();
  Timer? _debounce;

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

  @override
  Widget build(BuildContext context) {
    final app = context.watch<AppState>();
    final querying = controller.text.trim().length >= 2;
    final rows = querying ? app.searchResults : app.stocks;

    return Column(
      children: [
        Padding(
          padding: const EdgeInsets.fromLTRB(16, 8, 16, 8),
          child: TextField(
            controller: controller,
            onChanged: _onChanged,
            decoration: const InputDecoration(
              hintText: 'Search RELIANCE, TCS, INFY...',
              prefixIcon: Icon(Icons.search_rounded),
            ),
          ),
        ),
        Expanded(
          child: RefreshIndicator(
            color: Groww.green,
            onRefresh: app.refreshAll,
            child: ListView(
              padding: const EdgeInsets.fromLTRB(16, 0, 16, 24),
              children: [
                ErrorBanner(app.globalError),
                SectionLabel(querying ? 'Search results' : 'Popular stocks'),
                if (app.searching || (app.bootstrapping && rows.isEmpty))
                  const SkeletonList(count: 6)
                else if (rows.isEmpty)
                  EmptyState(
                    title: querying ? 'No matches' : 'Universe unavailable',
                    detail: querying
                        ? 'Try another NSE/BSE symbol.'
                        : 'Start the backend to load the stock universe.',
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

class _Row extends StatelessWidget {
  const _Row({required this.stock});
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
                      stock.exchange,
                      stock.sector,
                    ].whereType<String>().join(' · '),
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: const TextStyle(color: Groww.muted, fontSize: 12),
                  ),
                ],
              ),
            ),
            Column(
              crossAxisAlignment: CrossAxisAlignment.end,
              children: [
                Text(
                  money(stock.price),
                  style: const TextStyle(fontWeight: FontWeight.w700),
                ),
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
          ],
        ),
      ),
    );
  }
}
