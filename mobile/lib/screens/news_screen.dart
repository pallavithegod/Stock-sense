import 'dart:math' as math;

import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import 'package:url_launcher/url_launcher.dart';

import '../models/models.dart';
import '../state/app_state.dart';
import '../theme/app_theme.dart';
import '../widgets/ui.dart';

class NewsScreen extends StatefulWidget {
  const NewsScreen({super.key});

  @override
  State<NewsScreen> createState() => _NewsScreenState();
}

class _NewsScreenState extends State<NewsScreen> {
  bool swipeMode = true;
  int deckIndex = 0;
  Offset dragOffset = Offset.zero;
  bool dragging = false;

  void _handleSwipe(AppState app, List<NewsArticle> articles, bool like) {
    if (deckIndex >= articles.length) return;
    final article = articles[deckIndex];
    app.swipeNews(article, like: like);
    setState(() {
      dragOffset = Offset.zero;
      dragging = false;
      deckIndex += 1;
    });
  }

  @override
  Widget build(BuildContext context) {
    final app = context.watch<AppState>();
    final articles = app.articles;

    return Column(
      children: [
        Padding(
          padding: const EdgeInsets.fromLTRB(16, 8, 16, 6),
          child: Row(
            children: [
              Container(
                padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 5),
                decoration: BoxDecoration(
                  color: Groww.green.withValues(alpha: 0.12),
                  borderRadius: BorderRadius.circular(14),
                ),
                child: Text(
                  '👍 ${app.newsLikedCount} See more',
                  style: const TextStyle(
                    color: Groww.green,
                    fontWeight: FontWeight.w800,
                    fontSize: 12,
                  ),
                ),
              ),
              const SizedBox(width: 8),
              Container(
                padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 5),
                decoration: BoxDecoration(
                  color: Groww.red.withValues(alpha: 0.12),
                  borderRadius: BorderRadius.circular(14),
                ),
                child: Text(
                  '👎 ${app.newsDislikedCount} See less',
                  style: const TextStyle(
                    color: Groww.red,
                    fontWeight: FontWeight.w800,
                    fontSize: 12,
                  ),
                ),
              ),
              const Spacer(),
              SegmentedButton<bool>(
                showSelectedIcon: false,
                style: ButtonStyle(
                  visualDensity: VisualDensity.compact,
                  textStyle: WidgetStateProperty.all(
                    const TextStyle(fontSize: 11, fontWeight: FontWeight.w700),
                  ),
                ),
                segments: const [
                  ButtonSegment(value: true, label: Text('Swipe')),
                  ButtonSegment(value: false, label: Text('List')),
                ],
                selected: {swipeMode},
                onSelectionChanged: (set) =>
                    setState(() => swipeMode = set.first),
              ),
            ],
          ),
        ),
        Expanded(
          child: articles.isEmpty
              ? RefreshIndicator(
                  color: Groww.green,
                  onRefresh: app.refreshAll,
                  child: ListView(
                    padding: const EdgeInsets.all(16),
                    children: const [
                      EmptyState(
                        title: 'No market headlines yet',
                        detail:
                            'Pull to refresh when GNews or the backend feed is online.',
                        icon: Icons.newspaper_outlined,
                      ),
                    ],
                  ),
                )
              : swipeMode
                  ? _buildSwipeDeck(context, app, articles)
                  : _buildListView(context, app, articles),
        ),
      ],
    );
  }

  Widget _buildSwipeDeck(
    BuildContext context,
    AppState app,
    List<NewsArticle> articles,
  ) {
    if (deckIndex >= articles.length) {
      return Center(
        child: Padding(
          padding: const EdgeInsets.all(24),
          child: AppCard(
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                const Icon(
                  Icons.check_circle_outline_rounded,
                  color: Groww.green,
                  size: 44,
                ),
                const SizedBox(height: 12),
                const Text(
                  'You caught up on all headlines!',
                  style: TextStyle(fontSize: 17, fontWeight: FontWeight.w800),
                ),
                const SizedBox(height: 6),
                Text(
                  'Saved ${app.newsLikedCount} "See more" and ${app.newsDislikedCount} "See less" preferences to the database.',
                  textAlign: TextAlign.center,
                  style: TextStyle(
                    color: Groww.mutedOf(context),
                    fontSize: 13,
                  ),
                ),
                const SizedBox(height: 16),
                Row(
                  children: [
                    Expanded(
                      child: OutlinedButton(
                        onPressed: () => setState(() => deckIndex = 0),
                        child: const Text('Replay Deck'),
                      ),
                    ),
                    const SizedBox(width: 10),
                    Expanded(
                      child: FilledButton(
                        onPressed: () async {
                          await app.refreshAll();
                          if (mounted) setState(() => deckIndex = 0);
                        },
                        child: const Text('Refresh Feed'),
                      ),
                    ),
                  ],
                ),
              ],
            ),
          ),
        ),
      );
    }

    final current = articles[deckIndex];
    final next = deckIndex + 1 < articles.length ? articles[deckIndex + 1] : null;
    final swipeProgress = (dragOffset.dx / 120).clamp(-1.0, 1.0);
    final angle = (dragOffset.dx / 320) * (math.pi / 12);

    return Padding(
      padding: const EdgeInsets.fromLTRB(16, 8, 16, 16),
      child: Column(
        children: [
          Text(
            'Swipe right to see more · Swipe left to see less (${deckIndex + 1}/${articles.length})',
            style: TextStyle(color: Groww.mutedOf(context), fontSize: 12),
          ),
          const SizedBox(height: 10),
          Expanded(
            child: Stack(
              alignment: Alignment.center,
              children: [
                if (next != null)
                  Transform.scale(
                    scale: 0.95,
                    child: Opacity(
                      opacity: 0.65,
                      child: _NewsDeckCard(article: next),
                    ),
                  ),
                GestureDetector(
                  onPanStart: (_) => setState(() => dragging = true),
                  onPanUpdate: (details) => setState(() {
                    dragOffset += details.delta;
                  }),
                  onPanEnd: (_) {
                    if (dragOffset.dx > 95) {
                      _handleSwipe(app, articles, true);
                    } else if (dragOffset.dx < -95) {
                      _handleSwipe(app, articles, false);
                    } else {
                      setState(() {
                        dragOffset = Offset.zero;
                        dragging = false;
                      });
                    }
                  },
                  child: AnimatedContainer(
                    duration: dragging
                        ? Duration.zero
                        : const Duration(milliseconds: 220),
                    curve: Curves.easeOutCubic,
                    transform: Matrix4.translationValues(
                      dragOffset.dx,
                      dragOffset.dy * 0.25,
                      0,
                    )..rotateZ(angle),
                    child: Stack(
                      children: [
                        _NewsDeckCard(article: current),
                        if (swipeProgress > 0.15)
                          Positioned(
                            top: 24,
                            left: 20,
                            child: Transform.rotate(
                              angle: -0.2,
                              child: Container(
                                padding: const EdgeInsets.symmetric(
                                  horizontal: 14,
                                  vertical: 6,
                                ),
                                decoration: BoxDecoration(
                                  color: Groww.green.withValues(alpha: 0.15),
                                  border: Border.all(
                                    color: Groww.green,
                                    width: 2.5,
                                  ),
                                  borderRadius: BorderRadius.circular(10),
                                ),
                                child: const Text(
                                  'SEE MORE',
                                  style: TextStyle(
                                    color: Groww.green,
                                    fontWeight: FontWeight.w900,
                                    fontSize: 18,
                                  ),
                                ),
                              ),
                            ),
                          ),
                        if (swipeProgress < -0.15)
                          Positioned(
                            top: 24,
                            right: 20,
                            child: Transform.rotate(
                              angle: 0.2,
                              child: Container(
                                padding: const EdgeInsets.symmetric(
                                  horizontal: 14,
                                  vertical: 6,
                                ),
                                decoration: BoxDecoration(
                                  color: Groww.red.withValues(alpha: 0.15),
                                  border: Border.all(
                                    color: Groww.red,
                                    width: 2.5,
                                  ),
                                  borderRadius: BorderRadius.circular(10),
                                ),
                                child: const Text(
                                  'SEE LESS',
                                  style: TextStyle(
                                    color: Groww.red,
                                    fontWeight: FontWeight.w900,
                                    fontSize: 18,
                                  ),
                                ),
                              ),
                            ),
                          ),
                      ],
                    ),
                  ),
                ),
              ],
            ),
          ),
          const SizedBox(height: 14),
          Row(
            mainAxisAlignment: MainAxisAlignment.spaceEvenly,
            children: [
              _ActionCircle(
                icon: Icons.close_rounded,
                color: Groww.red,
                label: 'See Less',
                onTap: () => _handleSwipe(app, articles, false),
              ),
              _ActionCircle(
                icon: Icons.open_in_new_rounded,
                color: const Color(0xFF2563EB),
                label: 'Read',
                onTap: () => _openUrl(current.url),
              ),
              _ActionCircle(
                icon: Icons.thumb_up_rounded,
                color: Groww.green,
                label: 'See More',
                onTap: () => _handleSwipe(app, articles, true),
              ),
            ],
          ),
        ],
      ),
    );
  }

  Widget _buildListView(
    BuildContext context,
    AppState app,
    List<NewsArticle> articles,
  ) {
    return RefreshIndicator(
      color: Groww.green,
      onRefresh: app.refreshAll,
      child: ListView.builder(
        padding: const EdgeInsets.fromLTRB(16, 4, 16, 24),
        itemCount: articles.length,
        itemBuilder: (context, i) {
          final article = articles[i];
          return Padding(
            padding: const EdgeInsets.only(bottom: 10),
            child: AppCard(
              onTap: () => _openUrl(article.url),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Row(
                    children: [
                      Text(
                        article.source ?? 'Market News',
                        style: TextStyle(
                          color: Groww.mutedOf(context),
                          fontSize: 12,
                          fontWeight: FontWeight.w700,
                        ),
                      ),
                      const Spacer(),
                      if (article.sentiment != null)
                        SignalChip(article.sentiment!),
                    ],
                  ),
                  const SizedBox(height: 6),
                  Text(
                    article.title,
                    style: const TextStyle(
                      fontWeight: FontWeight.w800,
                      fontSize: 15,
                    ),
                  ),
                  if (article.summary != null) ...[
                    const SizedBox(height: 6),
                    Text(
                      article.summary!,
                      maxLines: 3,
                      overflow: TextOverflow.ellipsis,
                      style: TextStyle(
                        color: Groww.mutedOf(context),
                        height: 1.4,
                      ),
                    ),
                  ],
                  const SizedBox(height: 8),
                  Row(
                    children: [
                      TextButton.icon(
                        onPressed: () => app.swipeNews(article, like: false),
                        icon: const Icon(
                          Icons.thumb_down_alt_outlined,
                          size: 16,
                          color: Groww.red,
                        ),
                        label: const Text(
                          'See less',
                          style: TextStyle(color: Groww.red, fontSize: 12),
                        ),
                      ),
                      const SizedBox(width: 8),
                      TextButton.icon(
                        onPressed: () => app.swipeNews(article, like: true),
                        icon: const Icon(
                          Icons.thumb_up_alt_outlined,
                          size: 16,
                          color: Groww.green,
                        ),
                        label: const Text(
                          'See more',
                          style: TextStyle(color: Groww.green, fontSize: 12),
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
    );
  }

  Future<void> _openUrl(String? rawUrl) async {
    if (rawUrl == null || rawUrl.trim().isEmpty) return;
    final uri = Uri.tryParse(rawUrl);
    if (uri != null) {
      await launchUrl(uri, mode: LaunchMode.externalApplication);
    }
  }
}

class _NewsDeckCard extends StatelessWidget {
  const _NewsDeckCard({required this.article});
  final NewsArticle article;

  @override
  Widget build(BuildContext context) {
    return SizedBox(
      width: double.infinity,
      height: double.infinity,
      child: AppCard(
        padding: const EdgeInsets.all(22),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              children: [
                Container(
                  padding: const EdgeInsets.symmetric(
                    horizontal: 10,
                    vertical: 5,
                  ),
                  decoration: BoxDecoration(
                    color: Groww.green.withValues(alpha: 0.14),
                    borderRadius: BorderRadius.circular(12),
                  ),
                  child: Text(
                    article.source ?? 'Market',
                    style: const TextStyle(
                      color: Groww.green,
                      fontWeight: FontWeight.w800,
                      fontSize: 12,
                    ),
                  ),
                ),
                const Spacer(),
                if (article.symbol != null) SignalChip(article.symbol!),
              ],
            ),
            const SizedBox(height: 18),
            Text(
              article.title,
              style: const TextStyle(
                fontSize: 21,
                fontWeight: FontWeight.w800,
                height: 1.3,
              ),
            ),
            const SizedBox(height: 14),
            Expanded(
              child: SingleChildScrollView(
                child: Text(
                  article.summary ??
                      'Tap Read below to view the full story from ${article.source ?? 'the publisher'}.',
                  style: TextStyle(
                    color: Groww.mutedOf(context),
                    fontSize: 15,
                    height: 1.55,
                  ),
                ),
              ),
            ),
            const Divider(height: 20),
            Row(
              children: [
                Icon(
                  Icons.swipe_rounded,
                  size: 16,
                  color: Groww.mutedOf(context),
                ),
                const SizedBox(width: 6),
                Expanded(
                  child: Text(
                    article.publishedAt ?? 'Saved to DB for recommendations',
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
          ],
        ),
      ),
    );
  }
}

class _ActionCircle extends StatelessWidget {
  const _ActionCircle({
    required this.icon,
    required this.color,
    required this.label,
    required this.onTap,
  });

  final IconData icon;
  final Color color;
  final String label;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    return Column(
      mainAxisSize: MainAxisSize.min,
      children: [
        InkWell(
          onTap: onTap,
          borderRadius: BorderRadius.circular(32),
          child: Container(
            width: 58,
            height: 58,
            decoration: BoxDecoration(
              color: color.withValues(alpha: 0.14),
              shape: BoxShape.circle,
              border: Border.all(color: color.withValues(alpha: 0.45)),
            ),
            child: Icon(icon, color: color, size: 26),
          ),
        ),
        const SizedBox(height: 4),
        Text(
          label,
          style: TextStyle(
            color: color,
            fontSize: 11,
            fontWeight: FontWeight.w700,
          ),
        ),
      ],
    );
  }
}
