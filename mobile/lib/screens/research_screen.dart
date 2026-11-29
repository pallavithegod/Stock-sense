import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../models/models.dart';
import '../state/app_state.dart';
import '../theme/app_theme.dart';
import '../utils/format.dart';
import '../utils/jsonx.dart';
import '../widgets/ui.dart';

class ResearchScreen extends StatelessWidget {
  const ResearchScreen({super.key});

  @override
  Widget build(BuildContext context) {
    final app = context.watch<AppState>();
    final payload = app.research;
    final reports = extractRows(payload, [
      'research_reports',
      'researchreports',
    ]).map(ResearchReport.fromJson).toList();
    final insights = extractRows(payload, [
      'ai_insights',
      'aiinsights',
    ]).map(ResearchInsight.fromJson).toList();
    final performance = asMap(payload['model_performance']);
    final stats = asMap(payload['live_stats']);
    final message = asText(payload['message']);

    return Scaffold(
      backgroundColor: Groww.bgOf(context),
      appBar: AppBar(title: const Text('Research')),
      body: RefreshIndicator(
        onRefresh: app.refreshAll,
        child: ListView(
          padding: const EdgeInsets.fromLTRB(16, 8, 16, 28),
          children: [
            if (message != null)
              AppCard(
                child: Text(message, style: const TextStyle(height: 1.45)),
              ),
            const SizedBox(height: 12),
            const SectionLabel('Reports'),
            if (reports.isEmpty)
              const EmptyState(
                title: 'No reports',
                detail: 'Research reports from /research appear here.',
              )
            else
              ...reports.map(
                (report) => Padding(
                  padding: const EdgeInsets.only(bottom: 8),
                  child: AppCard(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          report.title ?? 'Research note',
                          style: const TextStyle(
                            fontWeight: FontWeight.w800,
                            fontSize: 16,
                          ),
                        ),
                        if (report.description != null) ...[
                          const SizedBox(height: 6),
                          Text(
                            report.description!,
                            style: TextStyle(
                              color: Groww.mutedOf(context),
                              height: 1.4,
                            ),
                          ),
                        ],
                        if (report.confidence != null) ...[
                          const SizedBox(height: 8),
                          Text(
                            'Confidence ${number(report.confidence)}',
                            style: const TextStyle(
                              fontWeight: FontWeight.w700,
                              color: Groww.green,
                            ),
                          ),
                        ],
                        ...report.findings.map(
                          (finding) => Padding(
                            padding: const EdgeInsets.only(top: 6),
                            child: Text(
                              '• $finding',
                              style: const TextStyle(height: 1.35),
                            ),
                          ),
                        ),
                      ],
                    ),
                  ),
                ),
              ),
            const SectionLabel('AI insights'),
            if (insights.isEmpty)
              const EmptyState(
                title: 'No insights',
                detail: 'Model insights from the research workspace show here.',
              )
            else
              ...insights.map(
                (insight) => Padding(
                  padding: const EdgeInsets.only(bottom: 8),
                  child: AppCard(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          insight.insight ?? 'Insight',
                          style: const TextStyle(fontWeight: FontWeight.w800),
                        ),
                        if (insight.description != null)
                          Text(
                            insight.description!,
                            style: TextStyle(
                              color: Groww.mutedOf(context),
                              height: 1.4,
                            ),
                          ),
                        const SizedBox(height: 6),
                        Text(
                          [
                            if (insight.timeframe != null) insight.timeframe,
                            if (insight.impact != null) insight.impact,
                          ].join(' · '),
                          style: TextStyle(
                            color: Groww.mutedOf(context),
                            fontSize: 12,
                          ),
                        ),
                      ],
                    ),
                  ),
                ),
              ),
            const SectionLabel('Model performance'),
            AppCard(
              child: Text(
                performance.isEmpty && stats.isEmpty
                    ? 'No model stats yet.'
                    : [...performance.entries, ...stats.entries]
                          .take(12)
                          .map(
                            (entry) => '${titleize(entry.key)}: ${entry.value}',
                          )
                          .join('\n'),
                style: const TextStyle(height: 1.45),
              ),
            ),
          ],
        ),
      ),
    );
  }
}
