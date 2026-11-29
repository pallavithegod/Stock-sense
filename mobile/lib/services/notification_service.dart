import 'package:flutter/foundation.dart';
import 'package:flutter_local_notifications/flutter_local_notifications.dart';
import 'package:timezone/data/latest.dart' as tz;
import 'package:timezone/timezone.dart' as tz;

class MarketNotificationService {
  MarketNotificationService._();
  static final MarketNotificationService instance = MarketNotificationService._();

  final FlutterLocalNotificationsPlugin _plugin =
      FlutterLocalNotificationsPlugin();
  bool _initialized = false;

  static const int _marketOpenId = 900;
  static const String _channelId = 'stocksense_market_open';
  static const String _channelName = 'Market Open Alerts';

  Future<void> init() async {
    if (kIsWeb || _initialized) return;
    tz.initializeTimeZones();
    tz.setLocalLocation(tz.getLocation('Asia/Kolkata'));

    const android = AndroidInitializationSettings('@mipmap/ic_launcher');
    const ios = DarwinInitializationSettings(
      requestAlertPermission: true,
      requestBadgePermission: true,
      requestSoundPermission: true,
    );
    await _plugin.initialize(
      const InitializationSettings(android: android, iOS: ios),
    );
    _initialized = true;
  }

  Future<void> requestPermissions() async {
    if (kIsWeb) return;
    await init();
    await _plugin
        .resolvePlatformSpecificImplementation<
          AndroidFlutterLocalNotificationsPlugin
        >()
        ?.requestNotificationsPermission();
    await _plugin
        .resolvePlatformSpecificImplementation<
          IOSFlutterLocalNotificationsPlugin
        >()
        ?.requestPermissions(alert: true, badge: true, sound: true);
  }

  Future<void> scheduleMarketOpen9AmIst() async {
    if (kIsWeb) return;
    await init();
    await requestPermissions();

    final ist = tz.getLocation('Asia/Kolkata');
    final now = tz.TZDateTime.now(ist);
    var scheduled = tz.TZDateTime(ist, now.year, now.month, now.day, 9, 0);
    if (scheduled.isBefore(now)) {
      scheduled = scheduled.add(const Duration(days: 1));
    }
    // Skip Saturday (6) and Sunday (7)
    while (scheduled.weekday == DateTime.saturday ||
        scheduled.weekday == DateTime.sunday) {
      scheduled = scheduled.add(const Duration(days: 1));
    }

    await _plugin.zonedSchedule(
      _marketOpenId,
      'NSE/BSE Market Opens at 9:15 AM IST',
      'Pre-open session is live! Check top AI signals, movers & your watchlist.',
      scheduled,
      const NotificationDetails(
        android: AndroidNotificationDetails(
          _channelId,
          _channelName,
          channelDescription: 'Daily 9:00 AM IST market open reminder',
          importance: Importance.high,
          priority: Priority.high,
        ),
        iOS: DarwinNotificationDetails(),
      ),
      androidScheduleMode: AndroidScheduleMode.inexactAllowWhileIdle,
      uiLocalNotificationDateInterpretation:
          UILocalNotificationDateInterpretation.absoluteTime,
      matchDateTimeComponents: DateTimeComponents.time,
    );
  }

  Future<void> cancelMarketOpenReminder() async {
    if (kIsWeb) return;
    await init();
    await _plugin.cancel(_marketOpenId);
  }

  Future<void> showMarketOpenNow({String? highlightSymbol, double? price}) async {
    if (kIsWeb) return;
    await init();
    await requestPermissions();
    final body = highlightSymbol != null && price != null
        ? '$highlightSymbol is trading at ₹${price.toStringAsFixed(2)}. Tap to review AI signals & invest!'
        : 'NSE/BSE pre-open starts at 9:00 AM IST. Check top AI picks, movers & your watchlist!';
    await _plugin.show(
      _marketOpenId + 1,
      'StockSense · Market Open Alert',
      body,
      const NotificationDetails(
        android: AndroidNotificationDetails(
          _channelId,
          _channelName,
          channelDescription: 'Daily 9:00 AM IST market open reminder',
          importance: Importance.high,
          priority: Priority.high,
        ),
        iOS: DarwinNotificationDetails(),
      ),
    );
  }
}
