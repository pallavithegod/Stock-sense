import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../state/app_state.dart';
import '../theme/app_theme.dart';

class OnboardingScreen extends StatefulWidget {
  const OnboardingScreen({super.key});

  @override
  State<OnboardingScreen> createState() => _OnboardingScreenState();
}

class _OnboardingScreenState extends State<OnboardingScreen> {
  final PageController _controller = PageController();
  int _page = 0;

  @override
  void dispose() {
    _controller.dispose();
    super.dispose();
  }

  void _next(AppState app) {
    if (_page < 2) {
      _controller.nextPage(
        duration: const Duration(milliseconds: 350),
        curve: Curves.easeOutCubic,
      );
    } else {
      app.completeOnboarding();
    }
  }

  @override
  Widget build(BuildContext context) {
    final app = context.watch<AppState>();
    final muted = Groww.mutedOf(context);
    final text = Groww.textOf(context);

    return Scaffold(
      body: SafeArea(
        child: Column(
          children: [
            Padding(
              padding: const EdgeInsets.fromLTRB(20, 12, 16, 0),
              child: Row(
                children: [
                  Container(
                    width: 32,
                    height: 32,
                    decoration: BoxDecoration(
                      color: Groww.green.withValues(alpha: 0.16),
                      borderRadius: BorderRadius.circular(10),
                    ),
                    child: const Icon(
                      Icons.trending_up_rounded,
                      color: Groww.green,
                      size: 18,
                    ),
                  ),
                  const SizedBox(width: 8),
                  Text(
                    'StockSense',
                    style: TextStyle(
                      fontWeight: FontWeight.w800,
                      fontSize: 17,
                      color: text,
                    ),
                  ),
                  const Spacer(),
                  TextButton(
                    onPressed: () => app.completeOnboarding(),
                    child: Text('Skip', style: TextStyle(color: muted)),
                  ),
                ],
              ),
            ),
            Expanded(
              child: PageView(
                controller: _controller,
                onPageChanged: (i) => setState(() => _page = i),
                children: [
                  _OnboardPage(
                    accent: Groww.green,
                    title: 'Your Wealth,\nIntelligently Tracked',
                    subtitle:
                        'Monitor your NSE/BSE holdings, FIFO tax lots, and live portfolio returns in one clean dashboard.',
                    visual: _PortfolioVisualCard(),
                  ),
                  _OnboardPage(
                    accent: const Color(0xFF4F46E5),
                    title: 'Live NSE Signals &\nAI Insights',
                    subtitle:
                        'Track 84+ Indian blue-chip stocks with real-time momentum signals, volatility ranges, and 1Y charts.',
                    visual: _SignalsVisualCard(),
                  ),
                  _OnboardPage(
                    accent: const Color(0xFFF97316),
                    title: 'Smart Market News\n& 9 AM IST Alerts',
                    subtitle:
                        'Swipe headlines to personalize your feed and get notified before NSE opens at 9:15 AM IST.',
                    visual: _NewsVisualCard(),
                  ),
                ],
              ),
            ),
            Padding(
              padding: const EdgeInsets.fromLTRB(24, 8, 24, 24),
              child: Column(
                children: [
                  Row(
                    mainAxisAlignment: MainAxisAlignment.center,
                    children: List.generate(3, (i) {
                      final active = i == _page;
                      return AnimatedContainer(
                        duration: const Duration(milliseconds: 220),
                        margin: const EdgeInsets.symmetric(horizontal: 4),
                        width: active ? 22 : 7,
                        height: 7,
                        decoration: BoxDecoration(
                          color: active ? Groww.green : Groww.lineOf(context),
                          borderRadius: BorderRadius.circular(10),
                        ),
                      );
                    }),
                  ),
                  const SizedBox(height: 20),
                  SizedBox(
                    width: double.infinity,
                    height: 54,
                    child: FilledButton(
                      onPressed: () => _next(app),
                      style: FilledButton.styleFrom(
                        shape: const StadiumBorder(),
                      ),
                      child: Text(
                        _page == 2 ? 'Get Started' : 'Continue',
                        style: const TextStyle(
                          fontSize: 16,
                          fontWeight: FontWeight.w800,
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
    );
  }
}

class _OnboardPage extends StatelessWidget {
  const _OnboardPage({
    required this.accent,
    required this.title,
    required this.subtitle,
    required this.visual,
  });

  final Color accent;
  final String title;
  final String subtitle;
  final Widget visual;

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.symmetric(horizontal: 24),
      child: Column(
        children: [
          const Spacer(),
          Container(
            width: double.infinity,
            padding: const EdgeInsets.all(20),
            decoration: BoxDecoration(
              gradient: LinearGradient(
                begin: Alignment.topLeft,
                end: Alignment.bottomRight,
                colors: [
                  accent.withValues(alpha: 0.14),
                  accent.withValues(alpha: 0.04),
                ],
              ),
              borderRadius: BorderRadius.circular(28),
              border: Border.all(color: accent.withValues(alpha: 0.22)),
            ),
            child: visual,
          ),
          const Spacer(),
          Text(
            title,
            textAlign: TextAlign.center,
            style: TextStyle(
              fontSize: 28,
              fontWeight: FontWeight.w900,
              height: 1.18,
              letterSpacing: -0.6,
              color: Groww.textOf(context),
            ),
          ),
          const SizedBox(height: 12),
          Text(
            subtitle,
            textAlign: TextAlign.center,
            style: TextStyle(
              fontSize: 14,
              height: 1.5,
              color: Groww.mutedOf(context),
            ),
          ),
          const SizedBox(height: 16),
        ],
      ),
    );
  }
}

class _PortfolioVisualCard extends StatelessWidget {
  @override
  Widget build(BuildContext context) {
    return Column(
      children: [
        Container(
          padding: const EdgeInsets.all(16),
          decoration: BoxDecoration(
            color: Groww.cardOf(context),
            borderRadius: BorderRadius.circular(20),
          ),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(
                'Portfolio Value',
                style: TextStyle(color: Groww.mutedOf(context), fontSize: 12),
              ),
              const SizedBox(height: 4),
              Row(
                children: [
                  Text(
                    '₹1,24,860',
                    style: TextStyle(
                      fontSize: 26,
                      fontWeight: FontWeight.w900,
                      color: Groww.textOf(context),
                    ),
                  ),
                  const Spacer(),
                  Container(
                    padding: const EdgeInsets.symmetric(
                      horizontal: 10,
                      vertical: 4,
                    ),
                    decoration: BoxDecoration(
                      color: Groww.green.withValues(alpha: 0.16),
                      borderRadius: BorderRadius.circular(20),
                    ),
                    child: const Text(
                      '+14.8%',
                      style: TextStyle(
                        color: Groww.green,
                        fontWeight: FontWeight.w800,
                        fontSize: 12,
                      ),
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
              child: _miniTile(context, 'NIFTY 50', '25,884', '+0.92%', true),
            ),
            const SizedBox(width: 10),
            Expanded(
              child: _miniTile(context, 'SENSEX', '84,328', '+0.81%', true),
            ),
          ],
        ),
      ],
    );
  }

  Widget _miniTile(
    BuildContext context,
    String title,
    String val,
    String chg,
    bool up,
  ) {
    return Container(
      padding: const EdgeInsets.all(12),
      decoration: BoxDecoration(
        color: Groww.cardOf(context),
        borderRadius: BorderRadius.circular(16),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(title, style: TextStyle(color: Groww.mutedOf(context), fontSize: 11)),
          const SizedBox(height: 4),
          Text(
            val,
            style: TextStyle(
              fontWeight: FontWeight.w800,
              color: Groww.textOf(context),
            ),
          ),
          Text(
            chg,
            style: TextStyle(
              color: up ? Groww.green : Groww.red,
              fontWeight: FontWeight.w700,
              fontSize: 11,
            ),
          ),
        ],
      ),
    );
  }
}

class _SignalsVisualCard extends StatelessWidget {
  @override
  Widget build(BuildContext context) {
    final rows = [
      ('RELIANCE', 'Energy & Power', 'BUY', '+4.2%', Groww.green),
      ('HAL', 'Aerospace & Defence', 'BUY', '+6.1%', Groww.green),
      ('TCS', 'IT Services', 'HOLD', '+1.8%', const Color(0xFF4F46E5)),
    ];
    return Column(
      children: rows
          .map(
            (r) => Container(
              margin: const EdgeInsets.only(bottom: 8),
              padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 12),
              decoration: BoxDecoration(
                color: Groww.cardOf(context),
                borderRadius: BorderRadius.circular(16),
              ),
              child: Row(
                children: [
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          r.$1,
                          style: TextStyle(
                            fontWeight: FontWeight.w800,
                            color: Groww.textOf(context),
                          ),
                        ),
                        Text(
                          r.$2,
                          style: TextStyle(
                            color: Groww.mutedOf(context),
                            fontSize: 11,
                          ),
                        ),
                      ],
                    ),
                  ),
                  Container(
                    padding: const EdgeInsets.symmetric(
                      horizontal: 10,
                      vertical: 4,
                    ),
                    decoration: BoxDecoration(
                      color: r.$5.withValues(alpha: 0.14),
                      borderRadius: BorderRadius.circular(12),
                    ),
                    child: Text(
                      '${r.$3} ${r.$4}',
                      style: TextStyle(
                        color: r.$5,
                        fontWeight: FontWeight.w800,
                        fontSize: 11,
                      ),
                    ),
                  ),
                ],
              ),
            ),
          )
          .toList(),
    );
  }
}

class _NewsVisualCard extends StatelessWidget {
  @override
  Widget build(BuildContext context) {
    return Column(
      children: [
        Container(
          padding: const EdgeInsets.all(14),
          decoration: BoxDecoration(
            color: Groww.cardOf(context),
            borderRadius: BorderRadius.circular(18),
          ),
          child: Row(
            children: [
              Container(
                width: 40,
                height: 40,
                decoration: BoxDecoration(
                  color: const Color(0xFFF97316).withValues(alpha: 0.16),
                  borderRadius: BorderRadius.circular(12),
                ),
                child: const Icon(
                  Icons.notifications_active_rounded,
                  color: Color(0xFFF97316),
                ),
              ),
              const SizedBox(width: 12),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      '9:00 AM IST Market Alert',
                      style: TextStyle(
                        fontWeight: FontWeight.w800,
                        color: Groww.textOf(context),
                      ),
                    ),
                    Text(
                      'Pre-open bell reminder Mon–Fri',
                      style: TextStyle(
                        color: Groww.mutedOf(context),
                        fontSize: 12,
                      ),
                    ),
                  ],
                ),
              ),
            ],
          ),
        ),
        const SizedBox(height: 10),
        Container(
          padding: const EdgeInsets.all(14),
          decoration: BoxDecoration(
            color: Groww.cardOf(context),
            borderRadius: BorderRadius.circular(18),
          ),
          child: Row(
            children: [
              const Icon(Icons.swipe_rounded, color: Groww.green),
              const SizedBox(width: 12),
              Expanded(
                child: Text(
                  'Swipe right on headlines you want more of — saved directly to your DB.',
                  style: TextStyle(
                    fontSize: 12,
                    color: Groww.mutedOf(context),
                  ),
                ),
              ),
            ],
          ),
        ),
      ],
    );
  }
}
