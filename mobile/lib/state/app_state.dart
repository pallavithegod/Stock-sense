import 'dart:async';
import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:shared_preferences/shared_preferences.dart';

import '../api/api_client.dart';
import '../api/stocksense_api.dart';
import '../models/models.dart';
import '../services/notification_service.dart';
import '../utils/jsonx.dart';

class AppState extends ChangeNotifier {
  AppState(this._prefs)
    : client = ApiClient(
        baseUrl: _resolveInitialBase(_prefs),
        accessToken: _prefs.getString('access_token'),
        demoToken: _prefs.getString('demo_token'),
      ) {
    api = StockSenseApi(client);
    _loadLocalPrefs();
  }

  static String _resolveInitialBase(SharedPreferences prefs) {
    final saved = prefs.getString('api_base');
    if (saved == null ||
        saved.trim().isEmpty ||
        saved.contains('192.168.') ||
        saved.contains('127.0.0.1') ||
        saved.contains('10.0.2.2')) {
      return defaultApiBase();
    }
    return saved;
  }

  final SharedPreferences _prefs;
  final ApiClient client;
  late final StockSenseApi api;
  Timer? _liveTimer;
  bool _liveBusy = false;

  static const List<String> _defaultWatchlist = [
    'RELIANCE',
    'TCS',
    'HDFCBANK',
    'INFY',
    'ETERNAL',
    'HAL',
  ];

  static const String renderApiBase = 'https://stock-sense-vf4s.onrender.com/api/v1';

  bool hasSeenOnboarding = false;
  bool isLoggedIn = false;
  String? userName;
  String? userEmail;
  String? userPhotoUrl;

  Set<String> watchlist = {..._defaultWatchlist};
  List<UserPriceAlert> customAlerts = [];
  ThemeMode themeMode = ThemeMode.system;
  bool marketReminderEnabled = true;
  int newsLikedCount = 0;
  int newsDislikedCount = 0;
  Map<String, dynamic> volatility = {};
  Map<String, dynamic> modelAccuracy = {};
  Map<String, dynamic> allocation = {};

  void _loadLocalPrefs() {
    hasSeenOnboarding = _prefs.getBool('has_seen_onboarding') ?? false;
    isLoggedIn = _prefs.getBool('is_logged_in') ?? false;
    userName = _prefs.getString('user_name');
    userEmail = _prefs.getString('user_email');
    userPhotoUrl = _prefs.getString('user_photo');
    final savedTheme = _prefs.getString('theme_mode');
    themeMode = switch (savedTheme) {
      'light' => ThemeMode.light,
      'dark' => ThemeMode.dark,
      _ => ThemeMode.system,
    };
    marketReminderEnabled = _prefs.getBool('market_reminder') ?? true;
    final savedWatch = _prefs.getStringList('watchlist');
    if (savedWatch != null && savedWatch.isNotEmpty) {
      watchlist = savedWatch.map((e) => e.toUpperCase()).toSet();
    }
    final rawAlerts = _prefs.getString('custom_alerts');
    if (rawAlerts != null && rawAlerts.isNotEmpty) {
      try {
        final decoded = jsonDecode(rawAlerts);
        if (decoded is List) {
          customAlerts = decoded
              .whereType<Map>()
              .map((e) => UserPriceAlert.fromJson(Map<String, dynamic>.from(e)))
              .toList();
        }
      } catch (_) {}
    }
  }

  Future<void> completeOnboarding() async {
    hasSeenOnboarding = true;
    await _prefs.setBool('has_seen_onboarding', true);
    notifyListeners();
  }

  Future<void> setSignedInUser({
    required String name,
    required String email,
    String? photoUrl,
  }) async {
    isLoggedIn = true;
    userName = name;
    userEmail = email;
    userPhotoUrl = photoUrl;
    await _prefs.setBool('is_logged_in', true);
    await _prefs.setString('user_name', name);
    await _prefs.setString('user_email', email);
    if (photoUrl != null) {
      await _prefs.setString('user_photo', photoUrl);
    }
    notifyListeners();
  }

  Future<void> signOut() async {
    isLoggedIn = false;
    userName = null;
    userEmail = null;
    userPhotoUrl = null;
    await _prefs.setBool('is_logged_in', false);
    await _prefs.remove('user_name');
    await _prefs.remove('user_email');
    await _prefs.remove('user_photo');
    notifyListeners();
  }

  Future<void> setThemeMode(ThemeMode mode) async {
    themeMode = mode;
    final name = switch (mode) {
      ThemeMode.light => 'light',
      ThemeMode.dark => 'dark',
      ThemeMode.system => 'system',
    };
    await _prefs.setString('theme_mode', name);
    notifyListeners();
  }

  Future<void> setMarketReminder(bool enabled) async {
    marketReminderEnabled = enabled;
    await _prefs.setBool('market_reminder', enabled);
    if (enabled) {
      await MarketNotificationService.instance.scheduleMarketOpen9AmIst();
    } else {
      await MarketNotificationService.instance.cancelMarketOpenReminder();
    }
    notifyListeners();
  }

  Future<void> swipeNews(NewsArticle article, {required bool like}) async {
    if (like) {
      newsLikedCount += 1;
    } else {
      newsDislikedCount += 1;
    }
    notifyListeners();
    try {
      await api.sendNewsFeedback(
        title: article.title,
        direction: like ? 'right' : 'left',
        articleId: article.url ?? article.title,
        source: article.source,
        url: article.url,
        symbol: article.symbol,
      );
    } catch (_) {}
  }

  bool isWatched(String symbol) => watchlist.contains(symbol.toUpperCase());

  Future<void> toggleWatchlist(String symbol) async {
    final key = symbol.toUpperCase();
    if (watchlist.contains(key)) {
      watchlist.remove(key);
    } else {
      watchlist.add(key);
    }
    await _prefs.setStringList('watchlist', watchlist.toList()..sort());
    notifyListeners();
  }

  Future<void> addPriceAlert(
    String symbol,
    double targetPrice, {
    required bool above,
  }) async {
    final alert = UserPriceAlert(
      id: '${symbol.toUpperCase()}_${DateTime.now().millisecondsSinceEpoch}',
      symbol: symbol.toUpperCase(),
      targetPrice: targetPrice,
      above: above,
      createdAt: DateTime.now().toIso8601String(),
    );
    customAlerts = [alert, ...customAlerts];
    await _prefs.setString(
      'custom_alerts',
      jsonEncode(customAlerts.map((e) => e.toJson()).toList()),
    );
    notifyListeners();
  }

  Future<void> removePriceAlert(String id) async {
    customAlerts = customAlerts.where((a) => a.id != id).toList();
    await _prefs.setString(
      'custom_alerts',
      jsonEncode(customAlerts.map((e) => e.toJson()).toList()),
    );
    notifyListeners();
  }

  bool bootstrapping = true;
  bool refreshing = false;
  String? globalError;

  DashboardSnapshot? dashboard;
  List<StockQuote> stocks = [];
  List<StockQuote> searchResults = [];
  bool searching = false;
  List<PortfolioPosition> holdings = [];
  Map<String, dynamic> accountMetrics = {};
  List<PortfolioLot> lots = [];
  List<RealizedGain> gains = [];
  Map<String, dynamic> tax = {};
  Map<String, dynamic> insights = {};
  Map<String, dynamic> intelligence = {};
  List<PredictionSignal> predictions = [];
  List<NewsArticle> articles = [];
  List<AlertItem> alerts = [];
  Map<String, dynamic> research = {};
  Map<String, dynamic> system = {};

  String get apiBase => client.dio.options.baseUrl;
  String get accessToken => client.accessToken ?? '';
  String get demoToken => client.demoToken ?? '';

  Future<void> bootstrap() async {
    bootstrapping = true;
    notifyListeners();
    if (marketReminderEnabled) {
      MarketNotificationService.instance
          .scheduleMarketOpen9AmIst()
          .catchError((_) {});
    }
    await refreshAll();
    bootstrapping = false;
    notifyListeners();
    _liveTimer?.cancel();
    _liveTimer = Timer.periodic(const Duration(seconds: 20), (_) {
      refreshLive();
    });
  }

  Future<void> refreshLive() async {
    if (_liveBusy || bootstrapping) return;
    _liveBusy = true;
    try {
      final snap = await api.dashboard();
      dashboard = snap;
      if (snap.positions.isNotEmpty) holdings = snap.positions;
      if (snap.accountMetrics.isNotEmpty) accountMetrics = snap.accountMetrics;
      globalError = null;
      notifyListeners();
    } catch (_) {
      // Keep last good live quotes on transient background tick errors
    } finally {
      _liveBusy = false;
    }
  }

  @override
  void dispose() {
    _liveTimer?.cancel();
    super.dispose();
  }

  Future<void> saveConnection({
    required String baseUrl,
    required String accessToken,
    required String demoToken,
  }) async {
    await _prefs.setString('api_base', baseUrl.trim());
    await _prefs.setString('access_token', accessToken.trim());
    await _prefs.setString('demo_token', demoToken.trim());
    client.update(
      baseUrl: baseUrl.trim(),
      accessToken: accessToken.trim(),
      demoToken: demoToken.trim(),
    );
    notifyListeners();
    await refreshAll();
  }

  Future<void> refreshAll() async {
    refreshing = true;
    globalError = null;
    notifyListeners();
    try {
      await _fetchAllData();
    } catch (error) {
      globalError = error.toString();
    } finally {
      refreshing = false;
      notifyListeners();
    }
  }

  Future<void> _fetchAllData() async {
    await Future.wait([
      _safe(() async {
        dashboard = await api.dashboard();
        if (dashboard!.positions.isNotEmpty) {
          holdings = dashboard!.positions;
        }
        if (dashboard!.accountMetrics.isNotEmpty) {
          accountMetrics = dashboard!.accountMetrics;
        }
      }, reportError: true),
      _safe(() async => stocks = await api.stocks(), reportError: true),
      _safe(_loadPortfolio),
      _safe(() async => predictions = await api.predictions()),
      _safe(() async => articles = await api.news()),
      _safe(() async => alerts = await api.alerts()),
      _safe(() async => research = await api.research()),
      _safe(() async => system = await api.systemStatus()),
      _safe(() async => volatility = await api.volatilityForecasts()),
      _safe(() async => modelAccuracy = await api.modelAccuracy()),
      _safe(() async {
        final fb = await api.newsFeedback(limit: 20);
        newsLikedCount = (fb['see_more_count'] as num?)?.toInt() ?? newsLikedCount;
        newsDislikedCount = (fb['see_less_count'] as num?)?.toInt() ?? newsDislikedCount;
      }),
    ]);
  }

  Future<void> _loadPortfolio() async {
    try {
      final state = await api.portfolioState();
      accountMetrics = asMap(state['account_metrics']);
      final nested = extractRows(state, [
        'positions',
      ]).map(PortfolioPosition.fromJson).toList();
      if (nested.isNotEmpty) {
        holdings = nested;
      } else {
        holdings = await api.positions();
      }
    } catch (_) {
      holdings = await api.positions();
    }
    lots = await api.lots();
    try {
      gains = await api.realizedGains();
    } catch (_) {}
    try {
      tax = await api.taxSummary();
    } catch (_) {}
    try {
      insights = await api.lotInsights();
    } catch (_) {}
    try {
      intelligence = await api.intelligenceSuite();
    } catch (_) {}
  }

  Future<void> searchStocks(String query) async {
    final trimmed = query.trim();
    if (trimmed.length < 2) {
      searchResults = [];
      searching = false;
      notifyListeners();
      return;
    }
    searching = true;
    notifyListeners();
    try {
      searchResults = await api.search(trimmed);
    } catch (error) {
      globalError = error.toString();
      searchResults = [];
    } finally {
      searching = false;
      notifyListeners();
    }
  }

  Future<void> addBuy({
    required String symbol,
    required double quantity,
    required double avgPrice,
    String? purchaseDate,
  }) async {
    await api.createPosition(
      symbol: symbol,
      quantity: quantity,
      avgPrice: avgPrice,
      purchaseDate: purchaseDate,
    );
    await _loadPortfolio();
    notifyListeners();
  }

  Future<Map<String, dynamic>> simulateSell(Map<String, dynamic> body) {
    return api.simulateSell(body);
  }

  Future<void> confirmSell(Map<String, dynamic> body) async {
    await api.recordSell(body);
    await _loadPortfolio();
    notifyListeners();
  }

  Future<T?> _safe<T>(
    Future<T> Function() run, {
    bool reportError = false,
  }) async {
    try {
      return await run();
    } catch (error) {
      if (reportError && dashboard == null && stocks.isEmpty) {
        globalError ??= error.toString();
      }
      return null;
    }
  }

  double get portfolioValue {
    final fromMetrics = asDouble(
      firstValue([
        accountMetrics['total_value'],
        accountMetrics['portfolio_value'],
        accountMetrics['current_value'],
        accountMetrics['market_value'],
      ]),
    );
    if (fromMetrics != null) return fromMetrics;
    return holdings.fold<double>(0, (sum, item) {
      final value =
          item.marketValue ??
          ((item.currentPrice ?? item.avgPrice ?? 0) * (item.quantity ?? 0));
      return sum + value;
    });
  }

  double get investedValue {
    final fromMetrics = asDouble(
      firstValue([
        accountMetrics['invested'],
        accountMetrics['total_invested'],
        accountMetrics['cost'],
      ]),
    );
    if (fromMetrics != null) return fromMetrics;
    return holdings.fold<double>(0, (sum, item) {
      return sum + ((item.avgPrice ?? 0) * (item.quantity ?? 0));
    });
  }

  double get portfolioPnl => portfolioValue - investedValue;
}
