import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../state/app_state.dart';
import '../theme/app_theme.dart';
import '../widgets/ui.dart';
import 'home_screen.dart';
import 'news_screen.dart';
import 'portfolio_screen.dart';
import 'predictions_screen.dart';
import 'research_screen.dart';
import 'stocks_screen.dart';
import 'you_screen.dart';

class AppShell extends StatefulWidget {
  const AppShell({super.key});

  @override
  State<AppShell> createState() => _AppShellState();
}

class _AppShellState extends State<AppShell> {
  int index = 0;

  final pages = const [
    HomeScreen(),
    StocksScreen(),
    NewsScreen(),
    PortfolioScreen(),
    PredictionsScreen(),
  ];

  static const _titles = [
    'StockSense',
    'Stocks',
    'News Feed',
    'Portfolio',
    'AI Predict',
  ];

  String _greeting() {
    final h = DateTime.now().hour;
    if (h < 12) return 'Good Morning,';
    if (h < 17) return 'Good Afternoon,';
    return 'Good Evening,';
  }

  @override
  Widget build(BuildContext context) {
    final app = context.watch<AppState>();
    final dark = Groww.isDark(context);
    final firstName = (app.userName ?? 'Trader').split(' ').first;

    return Scaffold(
      appBar: AppBar(
        title: Row(
          children: [
            Text(
              _titles[index],
              style: const TextStyle(fontWeight: FontWeight.w800),
            ),
            const SizedBox(width: 8),
            if (index == 0)
              LivePulseBadge(
                label: 'LIVE',
                active: app.globalError == null,
              ),
          ],
        ),
        actions: [
          IconButton(
            tooltip: dark ? 'Switch to Light Theme' : 'Switch to Dark Theme',
            icon: Icon(
              dark ? Icons.light_mode_rounded : Icons.dark_mode_rounded,
            ),
            onPressed: () =>
                app.setThemeMode(dark ? ThemeMode.light : ThemeMode.dark),
          ),
          IconButton(
            tooltip: 'Settings & Profile',
            icon: const Icon(Icons.person_outline_rounded),
            onPressed: () => Navigator.push(
              context,
              MaterialPageRoute(
                builder: (_) => Scaffold(
                  appBar: AppBar(title: const Text('You & Settings')),
                  body: const YouScreen(),
                ),
              ),
            ),
          ),
        ],
      ),
      drawer: Drawer(
        width: 312,
        backgroundColor: Groww.bgOf(context),
        child: SafeArea(
          child: Column(
            children: [
              Expanded(
                child: ListView(
                  padding: const EdgeInsets.fromLTRB(18, 12, 18, 16),
                  children: [
                    // Top-right user avatar with active dot (like reference image)
                    Row(
                      mainAxisAlignment: MainAxisAlignment.spaceBetween,
                      children: [
                        LivePulseBadge(
                          label: '${app.stocks.length} NSE',
                          active: app.stocks.isNotEmpty,
                        ),
                        GestureDetector(
                          onTap: () {
                            Navigator.pop(context);
                            Navigator.push(
                              context,
                              MaterialPageRoute(
                                builder: (_) => Scaffold(
                                  appBar: AppBar(
                                    title: const Text('You & Settings'),
                                  ),
                                  body: const YouScreen(),
                                ),
                              ),
                            );
                          },
                          child: Stack(
                            clipBehavior: Clip.none,
                            children: [
                              LogoAvatar(firstName, size: 42),
                              Positioned(
                                right: -1,
                                top: -1,
                                child: Container(
                                  width: 11,
                                  height: 11,
                                  decoration: BoxDecoration(
                                    color: Groww.red,
                                    shape: BoxShape.circle,
                                    border: Border.all(
                                      color: Groww.bgOf(context),
                                      width: 2,
                                    ),
                                  ),
                                ),
                              ),
                            ],
                          ),
                        ),
                      ],
                    ),
                    const SizedBox(height: 22),
                    // Soft gradient greeting header (like reference image)
                    ShaderMask(
                      shaderCallback: (bounds) => LinearGradient(
                        colors: dark
                            ? const [Color(0xFF5EEAD4), Color(0xFFE2E8F0)]
                            : const [Color(0xFF00B386), Color(0xFF64748B)],
                      ).createShader(bounds),
                      child: Text(
                        '${_greeting()}\n$firstName',
                        style: const TextStyle(
                          fontSize: 28,
                          fontWeight: FontWeight.w600,
                          height: 1.18,
                          color: Colors.white,
                          letterSpacing: -0.5,
                        ),
                      ),
                    ),
                    const SizedBox(height: 22),
                    _PillDrawerItem(
                      emoji: '📊',
                      label: 'Home Dashboard',
                      selected: index == 0,
                      onTap: () {
                        Navigator.pop(context);
                        setState(() => index = 0);
                      },
                    ),
                    _PillDrawerItem(
                      emoji: '📈',
                      label: 'Explore Stocks (${app.stocks.length})',
                      selected: index == 1,
                      onTap: () {
                        Navigator.pop(context);
                        setState(() => index = 1);
                      },
                    ),
                    _PillDrawerItem(
                      emoji: '📰',
                      label: 'Smart News Swipe',
                      selected: index == 2,
                      onTap: () {
                        Navigator.pop(context);
                        setState(() => index = 2);
                      },
                    ),
                    _PillDrawerItem(
                      emoji: '💼',
                      label: 'Portfolio & Tax Lots',
                      selected: index == 3,
                      onTap: () {
                        Navigator.pop(context);
                        setState(() => index = 3);
                      },
                    ),
                    _PillDrawerItem(
                      emoji: '⚡',
                      label: 'AI Predictions',
                      selected: index == 4,
                      onTap: () {
                        Navigator.pop(context);
                        setState(() => index = 4);
                      },
                    ),
                    _PillDrawerItem(
                      emoji: '🔬',
                      label: 'Research Lab',
                      onTap: () {
                        Navigator.pop(context);
                        Navigator.push(
                          context,
                          MaterialPageRoute(
                            builder: (_) => const ResearchScreen(),
                          ),
                        );
                      },
                    ),
                    _PillDrawerItem(
                      emoji: '🔔',
                      label: app.marketReminderEnabled
                          ? '9 AM IST Alert: ON'
                          : '9 AM IST Alert: OFF',
                      onTap: () =>
                          app.setMarketReminder(!app.marketReminderEnabled),
                    ),
                    const SizedBox(height: 8),
                    // Compact Appearance switcher pill
                    Container(
                      padding: const EdgeInsets.all(12),
                      decoration: BoxDecoration(
                        color: Groww.cardOf(context),
                        borderRadius: BorderRadius.circular(24),
                        border: Border.all(
                          color: Groww.lineOf(context).withValues(alpha: 0.7),
                        ),
                      ),
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(
                            'Appearance',
                            style: TextStyle(
                              fontWeight: FontWeight.w700,
                              fontSize: 12,
                              color: Groww.mutedOf(context),
                            ),
                          ),
                          const SizedBox(height: 8),
                          SizedBox(
                            width: double.infinity,
                            child: SegmentedButton<ThemeMode>(
                              showSelectedIcon: false,
                              style: ButtonStyle(
                                visualDensity: VisualDensity.compact,
                                textStyle: WidgetStateProperty.all(
                                  const TextStyle(
                                    fontSize: 12,
                                    fontWeight: FontWeight.w700,
                                  ),
                                ),
                              ),
                              segments: const [
                                ButtonSegment(
                                  value: ThemeMode.light,
                                  label: Text('Light'),
                                ),
                                ButtonSegment(
                                  value: ThemeMode.dark,
                                  label: Text('Dark'),
                                ),
                                ButtonSegment(
                                  value: ThemeMode.system,
                                  label: Text('Auto'),
                                ),
                              ],
                              selected: {app.themeMode},
                              onSelectionChanged: (set) =>
                                  app.setThemeMode(set.first),
                            ),
                          ),
                        ],
                      ),
                    ),
                  ],
                ),
              ),
              // Bottom quick-jump pill (inspired by "Tap to type" orb bar)
              Padding(
                padding: const EdgeInsets.fromLTRB(18, 6, 18, 14),
                child: InkWell(
                  onTap: () {
                    Navigator.pop(context);
                    setState(() => index = 1);
                  },
                  borderRadius: BorderRadius.circular(28),
                  child: Container(
                    padding: const EdgeInsets.symmetric(
                      horizontal: 14,
                      vertical: 12,
                    ),
                    decoration: BoxDecoration(
                      color: Groww.cardOf(context),
                      borderRadius: BorderRadius.circular(28),
                      border: Border.all(color: Groww.lineOf(context)),
                    ),
                    child: Row(
                      children: [
                        Container(
                          width: 26,
                          height: 26,
                          decoration: const BoxDecoration(
                            shape: BoxShape.circle,
                            gradient: SweepGradient(
                              colors: [
                                Color(0xFF00D09C),
                                Color(0xFF38BDF8),
                                Color(0xFFA855F7),
                                Color(0xFFF59E0B),
                                Color(0xFF00D09C),
                              ],
                            ),
                          ),
                        ),
                        const SizedBox(width: 12),
                        Text(
                          'Tap to search stocks...',
                          style: TextStyle(
                            color: Groww.mutedOf(context),
                            fontSize: 14,
                            fontWeight: FontWeight.w500,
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
      ),
      body: SafeArea(
        child: AnimatedSwitcher(
          duration: const Duration(milliseconds: 220),
          child: IndexedStack(
            key: const ValueKey('shell_stack'),
            index: index,
            children: pages,
          ),
        ),
      ),
      bottomNavigationBar: SafeArea(
        child: Container(
          margin: const EdgeInsets.fromLTRB(16, 4, 16, 10),
          padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 8),
          decoration: BoxDecoration(
            color: Groww.cardOf(context),
            borderRadius: BorderRadius.circular(32),
            border: Border.all(color: Groww.lineOf(context)),
            boxShadow: dark
                ? null
                : [
                    BoxShadow(
                      color: Colors.black.withValues(alpha: 0.06),
                      blurRadius: 16,
                      offset: const Offset(0, 6),
                    ),
                  ],
          ),
          child: Row(
            mainAxisAlignment: MainAxisAlignment.spaceBetween,
            children: [
              _NavPillItem(
                icon: Icons.home_outlined,
                activeIcon: Icons.home_rounded,
                label: 'Home',
                selected: index == 0,
                onTap: () => setState(() => index = 0),
              ),
              _NavPillItem(
                icon: Icons.show_chart_rounded,
                activeIcon: Icons.show_chart_rounded,
                label: 'Stocks',
                selected: index == 1,
                onTap: () => setState(() => index = 1),
              ),
              _NavPillItem(
                icon: Icons.newspaper_outlined,
                activeIcon: Icons.newspaper_rounded,
                label: 'News',
                selected: index == 2,
                onTap: () => setState(() => index = 2),
              ),
              _NavPillItem(
                icon: Icons.account_balance_wallet_outlined,
                activeIcon: Icons.account_balance_wallet_rounded,
                label: 'Portfolio',
                selected: index == 3,
                onTap: () => setState(() => index = 3),
              ),
              _NavPillItem(
                icon: Icons.bolt_outlined,
                activeIcon: Icons.bolt_rounded,
                label: 'Predict',
                selected: index == 4,
                onTap: () => setState(() => index = 4),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

class _PillDrawerItem extends StatelessWidget {
  const _PillDrawerItem({
    required this.emoji,
    required this.label,
    required this.onTap,
    this.selected = false,
  });

  final String emoji;
  final String label;
  final VoidCallback onTap;
  final bool selected;

  @override
  Widget build(BuildContext context) {
    final dark = Groww.isDark(context);
    return Padding(
      padding: const EdgeInsets.only(bottom: 10),
      child: Material(
        color: selected
            ? Groww.green.withValues(alpha: 0.14)
            : Groww.cardOf(context),
        borderRadius: BorderRadius.circular(28),
        elevation: dark ? 0 : 1,
        shadowColor: Colors.black.withValues(alpha: 0.06),
        child: InkWell(
          onTap: onTap,
          borderRadius: BorderRadius.circular(28),
          child: Container(
            padding: const EdgeInsets.symmetric(horizontal: 18, vertical: 14),
            decoration: BoxDecoration(
              borderRadius: BorderRadius.circular(28),
              border: Border.all(
                color: selected
                    ? Groww.green.withValues(alpha: 0.5)
                    : Groww.lineOf(context).withValues(alpha: 0.7),
              ),
            ),
            child: Row(
              children: [
                Text(emoji, style: const TextStyle(fontSize: 18)),
                const SizedBox(width: 14),
                Expanded(
                  child: Text(
                    label,
                    style: TextStyle(
                      fontWeight: selected ? FontWeight.w800 : FontWeight.w600,
                      fontSize: 15,
                      color: selected ? Groww.green : Groww.textOf(context),
                    ),
                  ),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}

class _NavPillItem extends StatelessWidget {
  const _NavPillItem({
    required this.icon,
    required this.activeIcon,
    required this.label,
    required this.selected,
    required this.onTap,
  });

  final IconData icon;
  final IconData activeIcon;
  final String label;
  final bool selected;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final dark = Groww.isDark(context);
    final activeBg = dark ? Groww.greenDark : Groww.navy;
    final activeFg = dark ? const Color(0xFF06120E) : Colors.white;

    return GestureDetector(
      onTap: onTap,
      behavior: HitTestBehavior.opaque,
      child: AnimatedContainer(
        duration: const Duration(milliseconds: 220),
        curve: Curves.easeOutCubic,
        padding: EdgeInsets.symmetric(
          horizontal: selected ? 14 : 10,
          vertical: 10,
        ),
        decoration: BoxDecoration(
          color: selected ? activeBg : Colors.transparent,
          borderRadius: BorderRadius.circular(24),
        ),
        child: Row(
          mainAxisSize: MainAxisSize.min,
          children: [
            Icon(
              selected ? activeIcon : icon,
              size: 20,
              color: selected ? activeFg : Groww.mutedOf(context),
            ),
            if (selected) ...[
              const SizedBox(width: 6),
              Text(
                label,
                style: TextStyle(
                  color: activeFg,
                  fontWeight: FontWeight.w700,
                  fontSize: 12,
                ),
              ),
            ],
          ],
        ),
      ),
    );
  }
}
