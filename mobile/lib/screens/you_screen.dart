import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../api/api_client.dart';
import '../services/notification_service.dart';
import '../state/app_state.dart';
import '../theme/app_theme.dart';
import '../utils/format.dart';
import '../utils/jsonx.dart';
import '../widgets/ui.dart';
import 'news_screen.dart';
import 'research_screen.dart';

class YouScreen extends StatelessWidget {
  const YouScreen({super.key});

  @override
  Widget build(BuildContext context) {
    final app = context.watch<AppState>();
    final status = asText(app.system['status']) ?? 'unknown';
    return ListView(
      padding: const EdgeInsets.fromLTRB(16, 8, 16, 28),
      children: [
        Text('Account', style: TextStyle(color: Groww.mutedOf(context))),
        const Text(
          'You',
          style: TextStyle(fontSize: 28, fontWeight: FontWeight.w800),
        ),
        const SizedBox(height: 14),
        AppCard(
          child: Row(
            children: [
              LogoAvatar((app.userName ?? 'S').substring(0, 1), size: 52),
              const SizedBox(width: 12),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      app.userName ?? 'StockSense desk',
                      style: const TextStyle(
                        fontWeight: FontWeight.w800,
                        fontSize: 16,
                      ),
                    ),
                    Text(
                      app.userEmail ?? 'API ${app.apiBase}',
                      maxLines: 2,
                      overflow: TextOverflow.ellipsis,
                      style: TextStyle(
                        color: Groww.mutedOf(context),
                        fontSize: 12,
                      ),
                    ),
                  ],
                ),
              ),
              TextButton(
                onPressed: () => app.signOut(),
                child: const Text('Sign out'),
              ),
            ],
          ),
        ),
        const SizedBox(height: 12),
        AppCard(
          onTap: () => Navigator.push(
            context,
            MaterialPageRoute(
              builder: (_) => Scaffold(
                appBar: AppBar(title: const Text('Market News')),
                body: const NewsScreen(),
              ),
            ),
          ),
          child: Row(
            children: [
              const Icon(Icons.style_outlined, color: Groww.green),
              const SizedBox(width: 12),
              Expanded(
                child: Text(
                  'News Swipe (${app.newsLikedCount} liked · ${app.newsDislikedCount} skipped)',
                  style: TextStyle(fontWeight: FontWeight.w700),
                ),
              ),
              Icon(Icons.chevron_right_rounded, color: Groww.mutedOf(context)),
            ],
          ),
        ),
        const SizedBox(height: 12),
        const SectionLabel('Market Alerts & Theme'),
        AppCard(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              SwitchListTile(
                contentPadding: EdgeInsets.zero,
                title: const Text(
                  '9:00 AM IST Market Open Reminder',
                  style: TextStyle(fontWeight: FontWeight.w700),
                ),
                subtitle: Text(
                  'Mon–Fri NSE/BSE pre-open alert to review stocks & invest',
                  style: TextStyle(color: Groww.mutedOf(context), fontSize: 12),
                ),
                value: app.marketReminderEnabled,
                onChanged: (v) => app.setMarketReminder(v),
              ),
              const SizedBox(height: 6),
              OutlinedButton.icon(
                onPressed: () {
                  final top = app.dashboard?.topStocks.isNotEmpty == true
                      ? app.dashboard!.topStocks.first
                      : null;
                  MarketNotificationService.instance.showMarketOpenNow(
                    highlightSymbol: top?.ticker,
                    price: top?.price,
                  );
                  ScaffoldMessenger.of(context).showSnackBar(
                    const SnackBar(
                      content: Text('Test 9:00 AM IST market alert sent!'),
                    ),
                  );
                },
                icon: const Icon(Icons.notifications_active_outlined, size: 18),
                label: const Text('Send Test Market Alert Now'),
              ),
              const Divider(height: 22),
              const Text(
                'Appearance',
                style: TextStyle(fontWeight: FontWeight.w700),
              ),
              const SizedBox(height: 8),
              SizedBox(
                width: double.infinity,
                child: SegmentedButton<ThemeMode>(
                  segments: const [
                    ButtonSegment(
                      value: ThemeMode.light,
                      icon: Icon(Icons.light_mode_outlined, size: 16),
                      label: Text('Light'),
                    ),
                    ButtonSegment(
                      value: ThemeMode.dark,
                      icon: Icon(Icons.dark_mode_outlined, size: 16),
                      label: Text('Dark'),
                    ),
                    ButtonSegment(
                      value: ThemeMode.system,
                      icon: Icon(Icons.phone_android_outlined, size: 16),
                      label: Text('System'),
                    ),
                  ],
                  selected: {app.themeMode},
                  onSelectionChanged: (set) => app.setThemeMode(set.first),
                ),
              ),
            ],
          ),
        ),
        if (app.customAlerts.isNotEmpty) ...[
          const SizedBox(height: 12),
          const SectionLabel('Your price alerts'),
          ...app.customAlerts.map(
            (a) => Padding(
              padding: const EdgeInsets.only(bottom: 8),
              child: AppCard(
                child: Row(
                  children: [
                    LogoAvatar(a.symbol, size: 36),
                    const SizedBox(width: 12),
                    Expanded(
                      child: Text(
                        '${a.symbol} ${a.above ? '≥' : '≤'} ${money(a.targetPrice)}',
                        style: const TextStyle(fontWeight: FontWeight.w700),
                      ),
                    ),
                    IconButton(
                      icon: const Icon(Icons.delete_outline, color: Groww.red),
                      onPressed: () => app.removePriceAlert(a.id),
                    ),
                  ],
                ),
              ),
            ),
          ),
        ],
        const SizedBox(height: 8),
        AppCard(
          onTap: () => Navigator.push(
            context,
            MaterialPageRoute(builder: (_) => const ResearchScreen()),
          ),
          child: Row(
            children: [
              const Icon(Icons.science_outlined, color: Groww.green),
              const SizedBox(width: 12),
              const Expanded(
                child: Text(
                  'Research lab',
                  style: TextStyle(fontWeight: FontWeight.w700),
                ),
              ),
              Icon(Icons.chevron_right_rounded, color: Groww.mutedOf(context)),
            ],
          ),
        ),
        const SizedBox(height: 8),
        AppCard(
          onTap: () => Navigator.push(
            context,
            MaterialPageRoute(builder: (_) => const SettingsScreen()),
          ),
          child: Row(
            children: [
              const Icon(Icons.settings_outlined, color: Groww.green),
              const SizedBox(width: 12),
              const Expanded(
                child: Text(
                  'API & tokens',
                  style: TextStyle(fontWeight: FontWeight.w700),
                ),
              ),
              Icon(Icons.chevron_right_rounded, color: Groww.mutedOf(context)),
            ],
          ),
        ),
        const SizedBox(height: 16),
        const SectionLabel('System status'),
        AppCard(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Row(
                children: [
                  Container(
                    width: 10,
                    height: 10,
                    decoration: BoxDecoration(
                      color: status == 'ok' || status == 'healthy'
                          ? Groww.green
                          : Groww.red,
                      shape: BoxShape.circle,
                    ),
                  ),
                  const SizedBox(width: 8),
                  Text(
                    titleize(status),
                    style: const TextStyle(fontWeight: FontWeight.w800),
                  ),
                ],
              ),
              const SizedBox(height: 8),
              Text(
                'Version ${asText(app.system['version']) ?? '--'}\nThis app uses the same Flask /api/v1 contracts as the website. Portfolio mutations stay on the existing buy/sell endpoints.',
                style: TextStyle(color: Groww.mutedOf(context), height: 1.45),
              ),
            ],
          ),
        ),
      ],
    );
  }
}

class SettingsScreen extends StatefulWidget {
  const SettingsScreen({super.key});

  @override
  State<SettingsScreen> createState() => _SettingsScreenState();
}

class _SettingsScreenState extends State<SettingsScreen> {
  late final TextEditingController base;
  late final TextEditingController access;
  late final TextEditingController demo;
  String? message;

  @override
  void initState() {
    super.initState();
    final app = context.read<AppState>();
    base = TextEditingController(text: app.apiBase);
    access = TextEditingController(text: app.accessToken);
    demo = TextEditingController(text: app.demoToken);
  }

  @override
  void dispose() {
    base.dispose();
    access.dispose();
    demo.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: Text('API & tokens')),
      backgroundColor: Groww.bgOf(context),
      body: ListView(
        padding: const EdgeInsets.all(16),
        children: [
          Text(
            'Tap a preset below to switch between your Render cloud backend and your Local PC Wi-Fi backend (192.168.0.159:5000).',
            style: TextStyle(color: Groww.mutedOf(context), height: 1.45),
          ),
          const SizedBox(height: 12),
          Row(
            children: [
              Expanded(
                child: OutlinedButton(
                  onPressed: () async {
                    base.text = AppState.renderApiBase;
                    await context.read<AppState>().saveConnection(
                      baseUrl: AppState.renderApiBase,
                      accessToken: access.text,
                      demoToken: demo.text,
                    );
                    if (mounted) {
                      setState(() => message = 'Switched to Render Cloud!');
                    }
                  },
                  child: const Text('Use Render Cloud'),
                ),
              ),
              const SizedBox(width: 10),
              Expanded(
                child: OutlinedButton(
                  onPressed: () async {
                    base.text = AppState.localApiBase;
                    await context.read<AppState>().saveConnection(
                      baseUrl: AppState.localApiBase,
                      accessToken: access.text,
                      demoToken: demo.text,
                    );
                    if (mounted) {
                      setState(() => message = 'Switched to Local PC Wi-Fi!');
                    }
                  },
                  child: const Text('Use Local PC'),
                ),
              ),
            ],
          ),
          const SizedBox(height: 16),
          TextField(
            controller: base,
            decoration: const InputDecoration(labelText: 'API base URL'),
          ),
          const SizedBox(height: 10),
          TextField(
            controller: access,
            decoration: const InputDecoration(
              labelText: 'Supabase access token (optional)',
            ),
          ),
          const SizedBox(height: 10),
          TextField(
            controller: demo,
            decoration: const InputDecoration(
              labelText: 'Demo write token (optional)',
            ),
          ),
          const SizedBox(height: 16),
          if (message != null)
            Text(
              message!,
              style: const TextStyle(
                color: Groww.green,
                fontWeight: FontWeight.w600,
              ),
            ),
          FilledButton(
            onPressed: () async {
              await context.read<AppState>().saveConnection(
                baseUrl: base.text.trim().isEmpty
                    ? defaultApiBase()
                    : base.text.trim(),
                accessToken: access.text,
                demoToken: demo.text,
              );
              setState(() => message = 'Saved. Refreshing market data...');
            },
            child: const Text('Save and reconnect'),
          ),
        ],
      ),
    );
  }
}
