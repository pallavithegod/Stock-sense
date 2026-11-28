import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import 'package:url_launcher/url_launcher.dart';

import '../state/app_state.dart';
import '../theme/app_theme.dart';
import '../utils/format.dart';
import '../widgets/ui.dart';

class NewsScreen extends StatelessWidget {
  const NewsScreen({super.key});

  @override
  Widget build(BuildContext context) {
    final app = context.watch<AppState>();
    final canPop = Navigator.of(context).canPop();
    return Scaffold(
      backgroundColor: Groww.bg,
      appBar: canPop ? AppBar(title: const Text('News')) : null,
      body: DefaultTabController(
        length: 2,
        child: Column(
          children: [
            if (!canPop)
              const Padding(
                padding: EdgeInsets.fromLTRB(16, 8, 16, 0),
                child: Align(
                  alignment: Alignment.centerLeft,
                  child: Text(
                    'News',
                    style: TextStyle(fontSize: 28, fontWeight: FontWeight.w800),
                  ),
                ),
              ),
            const TabBar(
              labelColor: Groww.green,
              unselectedLabelColor: Groww.muted,
              indicatorColor: Groww.green,
              tabs: [
                Tab(text: 'Feed'),
                Tab(text: 'Alerts'),
              ],
            ),
            Expanded(
              child: TabBarView(
                children: [
                  RefreshIndicator(
                    onRefresh: app.refreshAll,
                    child: ListView(
                      padding: const EdgeInsets.fromLTRB(16, 12, 16, 24),
                      children: [
                        ErrorBanner(app.globalError),
                        if (app.articles.isEmpty)
                          const EmptyState(
                            title: 'No headlines',
                            detail: 'Market news loads from /news/market with a /news fallback.',
                            icon: Icons.newspaper_outlined,
                          )
                        else
                          ...app.articles.map(
                            (article) => Padding(
                              padding: const EdgeInsets.only(bottom: 10),
                              child: AppCard(
                                onTap: article.url == null
                                    ? null
                                    : () async {
                                        final uri = Uri.tryParse(article.url!);
                                        if (uri != null) {
                                          await launchUrl(
                                            uri,
                                            mode:
                                                LaunchMode.externalApplication,
                                          );
                                        }
                                      },
                                child: Column(
                                  crossAxisAlignment: CrossAxisAlignment.start,
                                  children: [
                                    Row(
                                      children: [
                                        Text(
                                          article.source ?? 'Market',
                                          style: const TextStyle(
                                            color: Groww.muted,
                                            fontSize: 12,
                                            fontWeight: FontWeight.w700,
                                          ),
                                        ),
                                        const Spacer(),
                                        Text(
                                          relativeTime(article.publishedAt),
                                          style: const TextStyle(
                                            color: Groww.muted,
                                            fontSize: 12,
                                          ),
                                        ),
                                      ],
                                    ),
                                    const SizedBox(height: 8),
                                    Text(
                                      article.title,
                                      style: const TextStyle(
                                        fontWeight: FontWeight.w800,
                                        fontSize: 16,
                                        height: 1.3,
                                      ),
                                    ),
                                    if (article.summary != null) ...[
                                      const SizedBox(height: 6),
                                      Text(
                                        article.summary!,
                                        maxLines: 3,
                                        overflow: TextOverflow.ellipsis,
                                        style: const TextStyle(
                                          color: Groww.muted,
                                          height: 1.4,
                                        ),
                                      ),
                                    ],
                                    if (article.whyItMatters != null) ...[
                                      const SizedBox(height: 8),
                                      Container(
                                        width: double.infinity,
                                        padding: const EdgeInsets.all(10),
                                        decoration: BoxDecoration(
                                          color: Groww.greenSoft,
                                          borderRadius: BorderRadius.circular(
                                            10,
                                          ),
                                        ),
                                        child: Text(
                                          article.whyItMatters!,
                                          style: const TextStyle(
                                            fontSize: 12,
                                            height: 1.4,
                                          ),
                                        ),
                                      ),
                                    ],
                                    if (article.sentiment != null) ...[
                                      const SizedBox(height: 8),
                                      SignalChip(article.sentiment!),
                                    ],
                                  ],
                                ),
                              ),
                            ),
                          ),
                      ],
                    ),
                  ),
                  RefreshIndicator(
                    onRefresh: app.refreshAll,
                    child: ListView(
                      padding: const EdgeInsets.fromLTRB(16, 12, 16, 24),
                      children: [
                        if (app.alerts.isEmpty)
                          const EmptyState(
                            title: 'No alerts',
                            detail: 'Price and signal alerts from /alerts show up here.',
                          )
                        else
                          ...app.alerts.map(
                            (alert) => Padding(
                              padding: const EdgeInsets.only(bottom: 8),
                              child: AppCard(
                                child: Row(
                                  children: [
                                    Icon(
                                      alert.triggered
                                          ? Icons.notifications_active_rounded
                                          : Icons.notifications_outlined,
                                      color: alert.triggered
                                          ? Groww.red
                                          : Groww.muted,
                                    ),
                                    const SizedBox(width: 12),
                                    Expanded(
                                      child: Column(
                                        crossAxisAlignment:
                                            CrossAxisAlignment.start,
                                        children: [
                                          Text(
                                            alert.symbol ?? 'Alert',
                                            style: const TextStyle(
                                              fontWeight: FontWeight.w800,
                                            ),
                                          ),
                                          Text(
                                            alert.message ??
                                                alert.condition ??
                                                'Watching',
                                            style: const TextStyle(
                                              color: Groww.muted,
                                              fontSize: 12,
                                            ),
                                          ),
                                        ],
                                      ),
                                    ),
                                    Text(
                                      alert.triggered
                                          ? 'Triggered'
                                          : 'Watching',
                                      style: TextStyle(
                                        color: alert.triggered
                                            ? Groww.red
                                            : Groww.muted,
                                        fontWeight: FontWeight.w700,
                                      ),
                                    ),
                                  ],
                                ),
                              ),
                            ),
                          ),
                      ],
                    ),
                  ),
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }
}
