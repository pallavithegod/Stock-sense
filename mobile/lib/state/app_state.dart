import 'dart:async';
import 'dart:convert';

import 'package:flutter/foundation.dart';
import 'package:shared_preferences/shared_preferences.dart';

import '../api/api_client.dart';
import '../api/stocksense_api.dart';
import '../models/models.dart';
import '../utils/jsonx.dart';

class AppState extends ChangeNotifier {
  AppState(this._prefs)
    : client = ApiClient(
        baseUrl: _prefs.getString('api_base') ?? defaultApiBase(),
        accessToken: _prefs.getString('access_token'),
        demoToken: _prefs.getString('demo_token'),
      ) {
    api = StockSenseApi(client);
    _loadLocalPrefs();
  }

  final SharedPreferences _prefs;
  final ApiClient client;
  late final StockSenseApi api;

  static const List<String> _defaultWatchlist = [
    'RELIANCE',
    'TCS',
    'HDFCBANK',
    'INFY',
    'ETERNAL',
    'HAL',
  ];

  Set<String> watchlist = {..._defaultWatchlist};
  List<UserPriceAlert> customAlerts = [];

  void _loadLocalPrefs() {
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
    await refreshAll();
    bootstrapping = false;
    notifyListeners();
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
      await Future.wait([
        _safe(() async {
          dashboard = await api.dashboard();
          if (dashboard!.positions.isNotEmpty) {
            holdings = dashboard!.positions;
          }
          if (dashboard!.accountMetrics.isNotEmpty) {
            accountMetrics = dashboard!.accountMetrics;
          }
        }),
        _safe(() async => stocks = await api.stocks()),
        _safe(_loadPortfolio),
        _safe(() async => predictions = await api.predictions()),
        _safe(() async => articles = await api.news()),
        _safe(() async => alerts = await api.alerts()),
        _safe(() async => research = await api.research()),
        _safe(() async => system = await api.systemStatus()),
      ]);
    } catch (error) {
      globalError = error.toString();
    } finally {
      refreshing = false;
      notifyListeners();
    }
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

  Future<T?> _safe<T>(Future<T> Function() run) async {
    try {
      return await run();
    } catch (error) {
      globalError ??= error.toString();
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
