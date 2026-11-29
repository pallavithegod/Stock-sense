import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../state/app_state.dart';
import '../theme/app_theme.dart';
import '../utils/format.dart';
import '../widgets/ui.dart';
import 'stock_detail_screen.dart';

class PredictionsScreen extends StatelessWidget {
  const PredictionsScreen({super.key});

  @override
  Widget build(BuildContext context) {
    final app = context.watch<AppState>();
    final rows = app.predictions;
    final withConfidence = rows.where((row) => row.confidence != null).toList();
    final avg = withConfidence.isEmpty
        ? null
        : withConfidence.fold<double>(0, (sum, row) => sum + row.confidence!) /
              withConfidence.length;

    return RefreshIndicator(
      color: Groww.green,
      onRefresh: app.refreshAll,
      child: ListView(
        padding: const EdgeInsets.fromLTRB(16, 8, 16, 28),
        children: [
          Text('Signals', style: TextStyle(color: Groww.mutedOf(context))),
          const Text(
            'Predictions',
            style: TextStyle(fontSize: 28, fontWeight: FontWeight.w800),
          ),
          const SizedBox(height: 12),
          ErrorBanner(app.globalError),
          Row(
            children: [
              Expanded(child: _stat('Tracked', '${rows.length}')),
              const SizedBox(width: 8),
              Expanded(child: _stat('Avg confidence', number(avg))),
            ],
          ),
          if (app.volatility.isNotEmpty || app.modelAccuracy.isNotEmpty) ...[
            const SizedBox(height: 12),
            AppCard(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  const Text(
                    'Volatility & Model Health',
                    style: TextStyle(fontWeight: FontWeight.w800),
                  ),
                  const SizedBox(height: 6),
                  Text(
                    'Volatility status: ${app.volatility['data_quality'] ?? app.volatility['status'] ?? 'active'} · Accuracy: ${app.modelAccuracy['accuracy'] ?? app.modelAccuracy['directional_accuracy'] ?? 'evaluating'}',
                    style: TextStyle(
                      color: Groww.mutedOf(context),
                      fontSize: 12,
                    ),
                  ),
                ],
              ),
            ),
          ],
          const SizedBox(height: 16),
          const SectionLabel('Opportunity radar'),
          if (app.bootstrapping && rows.isEmpty)
            const SkeletonList()
          else if (rows.isEmpty)
            const EmptyState(
              title: 'No live signals',
              detail: 'Forecasts stay hidden until a symbol has enough history and beats the zero-return baseline.',
            )
          else
            ...rows.map(
              (row) => Padding(
                padding: const EdgeInsets.only(bottom: 8),
                child: AppCard(
                  onTap: () => Navigator.push(
                    context,
                    MaterialPageRoute(
                      builder: (_) => StockDetailScreen(symbol: row.symbol),
                    ),
                  ),
                  child: Row(
                    children: [
                      LogoAvatar(row.symbol),
                      const SizedBox(width: 12),
                      Expanded(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text(
                              row.symbol,
                              style: const TextStyle(
                                fontWeight: FontWeight.w800,
                              ),
                            ),
                            Text(
                              [
                                if (row.horizon != null) row.horizon,
                                if (row.risk != null) row.risk,
                                if (row.dataQuality != null)
                                  titleize(row.dataQuality),
                              ].join(' · '),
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
                          SignalChip(row.signal),
                          const SizedBox(height: 6),
                          Text(
                            percent(row.expectedReturn),
                            style: TextStyle(
                              color: Groww.pnl(row.expectedReturn),
                              fontWeight: FontWeight.w700,
                            ),
                          ),
                        ],
                      ),
                    ],
                  ),
                ),
              ),
            ),
        ],
      ),
    );
  }

  Widget _stat(String label, String value) {
    return Builder(
      builder: (context) => AppCard(
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(label, style: TextStyle(color: Groww.mutedOf(context), fontSize: 12)),
            const SizedBox(height: 6),
            Text(
              value,
              style: const TextStyle(fontSize: 22, fontWeight: FontWeight.w800),
            ),
          ],
        ),
      ),
    );
  }
}
