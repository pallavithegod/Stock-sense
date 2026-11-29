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

  @override
  Widget build(BuildContext context) {
    final app = context.watch<AppState>();
    final dark = Groww.isDark(context);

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
        child: SafeArea(
          child: ListView(
            padding: const EdgeInsets.fromLTRB(14, 12, 14, 24),
            children: [
              AppCard(
                padding: const EdgeInsets.all(14),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Row(
                      children: [
                        Container(
                          width: 40,
                          height: 40,
                          decoration: BoxDecoration(
                            color: Groww.green.withValues(alpha: 0.16),
                            borderRadius: BorderRadius.circular(12),
                          ),
                          child: const Icon(
                            Icons.trending_up_rounded,
                            color: Groww.green,
                          ),
                        ),
                        const SizedBox(width: 12),
                        Expanded(
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              const Text(
                                'StockSense',
                                style: TextStyle(
                                  fontWeight: FontWeight.w800,
                                  fontSize: 17,
                                ),
                              ),
                              Text(
                                'NSE · BSE · AI Quant',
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
                    const SizedBox(height: 10),
                    Row(
                      children: [
                        LivePulseBadge(
                          label: '${app.stocks.length} Stocks',
                          active: app.stocks.isNotEmpty,
                        ),
                        const SizedBox(width: 8),
                        LivePulseBadge(
                          label: 'Watchlist ${app.watchlist.length}',
                          active: true,
                        ),
                      ],
                    ),
                  ],
                ),
              ),
              const SizedBox(height: 12),
              _DrawerTile(
                icon: Icons.home_rounded,
                label: 'Home Dashboard',
                selected: index == 0,
                onTap: () {
                  Navigator.pop(context);
                  setState(() => index = 0);
                },
              ),
              _DrawerTile(
                icon: Icons.auto_graph_rounded,
                label: 'Explore Stocks (${app.stocks.length})',
                selected: index == 1,
                onTap: () {
                  Navigator.pop(context);
                  setState(() => index = 1);
                },
              ),
              _DrawerTile(
                icon: Icons.style_rounded,
                label: 'Smart News Swipe',
                selected: index == 2,
                onTap: () {
                  Navigator.pop(context);
                  setState(() => index = 2);
                },
              ),
              _DrawerTile(
                icon: Icons.account_balance_wallet_rounded,
                label: 'Portfolio & Analytics',
                selected: index == 3,
                onTap: () {
                  Navigator.pop(context);
                  setState(() => index = 3);
                },
              ),
              _DrawerTile(
                icon: Icons.bolt_rounded,
                label: 'AI Predictions & Volatility',
                selected: index == 4,
                onTap: () {
                  Navigator.pop(context);
                  setState(() => index = 4);
                },
              ),
              const Divider(height: 24),
              _DrawerTile(
                icon: Icons.analytics_outlined,
                label: 'Research Lab',
                onTap: () {
                  Navigator.pop(context);
                  Navigator.push(
                    context,
                    MaterialPageRoute(builder: (_) => const ResearchScreen()),
                  );
                },
              ),
              _DrawerTile(
                icon: Icons.settings_outlined,
                label: 'Settings, Diagnostics & Alerts',
                onTap: () {
                  Navigator.pop(context);
                  Navigator.push(
                    context,
                    MaterialPageRoute(
                      builder: (_) => Scaffold(
                        appBar: AppBar(title: const Text('You & Settings')),
                        body: const YouScreen(),
                      ),
                    ),
                  );
                },
              ),
              const Divider(height: 24),
              SwitchListTile(
                dense: true,
                secondary: const Icon(
                  Icons.notifications_active_outlined,
                  color: Groww.green,
                ),
                title: const Text(
                  '9:00 AM IST Market Alert',
                  style: TextStyle(fontWeight: FontWeight.w700, fontSize: 13),
                ),
                subtitle: const Text(
                  'Mon–Fri pre-open reminder',
                  style: TextStyle(fontSize: 11),
                ),
                value: app.marketReminderEnabled,
                onChanged: (v) => app.setMarketReminder(v),
              ),
              Padding(
                padding: const EdgeInsets.fromLTRB(16, 8, 16, 4),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Row(
                      children: [
                        Icon(
                          dark ? Icons.dark_mode_rounded : Icons.light_mode_rounded,
                          color: Groww.green,
                          size: 20,
                        ),
                        const SizedBox(width: 12),
                        const Text(
                          'Appearance',
                          style: TextStyle(fontWeight: FontWeight.w700, fontSize: 13),
                        ),
                      ],
                    ),
                    const SizedBox(height: 10),
                    SizedBox(
                      width: double.infinity,
                      child: SegmentedButton<ThemeMode>(
                        showSelectedIcon: false,
                        style: ButtonStyle(
                          visualDensity: VisualDensity.compact,
                          textStyle: WidgetStateProperty.all(
                            const TextStyle(fontSize: 12, fontWeight: FontWeight.w700),
                          ),
                        ),
                        segments: const [
                          ButtonSegment(value: ThemeMode.light, label: Text('Light')),
                          ButtonSegment(value: ThemeMode.dark, label: Text('Dark')),
                          ButtonSegment(value: ThemeMode.system, label: Text('Auto')),
                        ],
                        selected: {app.themeMode},
                        onSelectionChanged: (set) => app.setThemeMode(set.first),
                      ),
                    ),
                  ],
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
      bottomNavigationBar: NavigationBar(
        selectedIndex: index,
        onDestinationSelected: (value) => setState(() => index = value),
        destinations: const [
          NavigationDestination(
            icon: Icon(Icons.home_outlined),
            selectedIcon: Icon(Icons.home_rounded, color: Groww.green),
            label: 'Home',
          ),
          NavigationDestination(
            icon: Icon(Icons.auto_graph_outlined),
            selectedIcon: Icon(Icons.auto_graph_rounded, color: Groww.green),
            label: 'Stocks',
          ),
          NavigationDestination(
            icon: Icon(Icons.style_outlined),
            selectedIcon: Icon(Icons.style_rounded, color: Groww.green),
            label: 'News',
          ),
          NavigationDestination(
            icon: Icon(Icons.account_balance_wallet_outlined),
            selectedIcon: Icon(
              Icons.account_balance_wallet_rounded,
              color: Groww.green,
            ),
            label: 'Portfolio',
          ),
          NavigationDestination(
            icon: Icon(Icons.bolt_outlined),
            selectedIcon: Icon(Icons.bolt_rounded, color: Groww.green),
            label: 'Predict',
          ),
        ],
      ),
    );
  }
}

class _DrawerTile extends StatelessWidget {
  const _DrawerTile({
    required this.icon,
    required this.label,
    required this.onTap,
    this.selected = false,
  });

  final IconData icon;
  final String label;
  final VoidCallback onTap;
  final bool selected;

  @override
  Widget build(BuildContext context) {
    return ListTile(
      dense: true,
      selected: selected,
      selectedTileColor: Groww.green.withValues(alpha: 0.12),
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
      leading: Icon(
        icon,
        color: selected ? Groww.green : Groww.mutedOf(context),
      ),
      title: Text(
        label,
        style: TextStyle(
          fontWeight: selected ? FontWeight.w800 : FontWeight.w600,
          color: selected ? Groww.green : Groww.textOf(context),
        ),
      ),
      onTap: onTap,
    );
  }
}
