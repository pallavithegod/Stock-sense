import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../state/app_state.dart';
import '../theme/app_theme.dart';
import '../utils/format.dart';
import '../utils/jsonx.dart';
import '../widgets/ui.dart';
import 'stock_detail_screen.dart';
import 'trade_sheet.dart';

class PortfolioScreen extends StatelessWidget {
  const PortfolioScreen({super.key});

  @override
  Widget build(BuildContext context) {
    final app = context.watch<AppState>();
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
          Text('Your holdings', style: TextStyle(color: Groww.mutedOf(context))),
          const Text(
            'Portfolio',
            style: TextStyle(fontSize: 28, fontWeight: FontWeight.w800),
          ),
          const SizedBox(height: 12),
          ErrorBanner(app.globalError),
          AppCard(
            padding: const EdgeInsets.all(18),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  'Current value',
                  style: TextStyle(color: Groww.mutedOf(context)),
                ),
                Text(
                  money(current),
                  style: const TextStyle(
                    fontSize: 30,
                    fontWeight: FontWeight.w800,
                  ),
                ),
                PnlText(pnl, percent: pnlPct, large: true),
                const SizedBox(height: 12),
                Row(
                  children: [
                    Expanded(child: _kv('Invested', money(invested))),
                    Expanded(child: _kv('Positions', '${app.holdings.length}')),
                    Expanded(child: _kv('Open lots', '${app.lots.length}')),
                  ],
                ),
              ],
            ),
          ),
          const SizedBox(height: 12),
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
                  style: FilledButton.styleFrom(backgroundColor: Groww.red),
                  onPressed: () => showTradeSheet(context, mode: 'sell'),
                  child: const Text('Sell'),
                ),
              ),
            ],
          ),
          const SizedBox(height: 18),
          const SectionLabel('Holdings'),
          if (app.bootstrapping && app.holdings.isEmpty)
            const SkeletonList()
          else if (app.holdings.isEmpty)
            const EmptyState(
              title: 'No holdings yet',
              detail: 'Record a buy to open a tax lot. Holdings are derived from trades, not edited as aggregates.',
            )
          else
            ...app.holdings.map((item) {
              return Padding(
                padding: const EdgeInsets.only(bottom: 8),
                child: AppCard(
                  onTap: () => Navigator.push(
                    context,
                    MaterialPageRoute(
                      builder: (_) => StockDetailScreen(symbol: item.symbol),
                    ),
                  ),
                  child: Row(
                    children: [
                      LogoAvatar(item.symbol),
                      const SizedBox(width: 12),
                      Expanded(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text(
                              item.symbol,
                              style: const TextStyle(
                                fontWeight: FontWeight.w800,
                              ),
                            ),
                            Text(
                              '${number(item.quantity)} shares · Avg ${money(item.avgPrice)}',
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
                            money(
                              item.marketValue ??
                                  ((item.currentPrice ?? 0) *
                                      (item.quantity ?? 0)),
                            ),
                            style: const TextStyle(fontWeight: FontWeight.w700),
                          ),
                          PnlText(item.pnl, percent: item.pnlPercent),
                        ],
                      ),
                    ],
                  ),
                ),
              );
            }),
          const SectionLabel('Open lots'),
          if (app.lots.isEmpty)
            const EmptyState(
              title: 'No open lots',
              detail: 'FIFO lots appear after a successful buy.',
            )
          else
            ...app.lots
                .take(12)
                .map(
                  (lot) => Padding(
                    padding: const EdgeInsets.only(bottom: 8),
                    child: AppCard(
                      child: Row(
                        children: [
                          Expanded(
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                Text(
                                  lot.symbol ?? 'Lot',
                                  style: const TextStyle(
                                    fontWeight: FontWeight.w800,
                                  ),
                                ),
                                Text(
                                  '${lot.buyDate ?? '--'} · ${lot.status ?? 'open'}',
                                  style: TextStyle(
                                    color: Groww.mutedOf(context),
                                    fontSize: 12,
                                  ),
                                ),
                              ],
                            ),
                          ),
                          Text(
                            '${number(lot.quantity)} @ ${money(lot.buyPrice)}',
                            style: const TextStyle(fontWeight: FontWeight.w600),
                          ),
                        ],
                      ),
                    ),
                  ),
                ),
          const SectionLabel('Realized gains'),
          if (app.gains.isEmpty)
            const EmptyState(
              title: 'No realized gains',
              detail: 'FIFO sells show STCG/LTCG classification here.',
            )
          else
            ...app.gains
                .take(10)
                .map(
                  (gain) => Padding(
                    padding: const EdgeInsets.only(bottom: 8),
                    child: AppCard(
                      child: Row(
                        children: [
                          Expanded(
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                Text(
                                  gain.symbol ?? 'Trade',
                                  style: const TextStyle(
                                    fontWeight: FontWeight.w800,
                                  ),
                                ),
                                Text(
                                  '${gain.gainType ?? 'Gain'} · ${gain.sellDate ?? '--'}',
                                  style: TextStyle(
                                    color: Groww.mutedOf(context),
                                    fontSize: 12,
                                  ),
                                ),
                              ],
                            ),
                          ),
                          PnlText(gain.gain),
                        ],
                      ),
                    ),
                  ),
                ),
          const SectionLabel('Tax summary'),
          AppCard(
            child: Text(
              _pretty(app.tax),
              style: TextStyle(height: 1.45, color: Groww.textOf(context)),
            ),
          ),
        ],
      ),
    );
  }

  Widget _kv(String label, String value) {
    return Builder(
      builder: (context) => Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(label, style: TextStyle(color: Groww.mutedOf(context), fontSize: 12)),
          Text(value, style: const TextStyle(fontWeight: FontWeight.w700)),
        ],
      ),
    );
  }

  String _pretty(Map<String, dynamic> data) {
    if (data.isEmpty) {
      return 'Tax classification appears after realized sells. StockSense classifies STCG/LTCG without calculating tax.';
    }
    return data.entries
        .take(8)
        .map((entry) {
          final value = asDouble(entry.value);
          return '${titleize(entry.key)}: ${value == null ? entry.value : money(value)}';
        })
        .join('\n');
  }
}
