import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:stock_sense/main.dart';

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  testWidgets('StockSense shell renders Groww-style tabs', (tester) async {
    SharedPreferences.setMockInitialValues({
      'has_seen_onboarding': true,
      'is_logged_in': true,
    });
    final prefs = await SharedPreferences.getInstance();

    await tester.pumpWidget(StockSenseApp(prefs: prefs, autoBootstrap: false));
    await tester.pump();

    expect(find.text('StockSense'), findsWidgets);
    expect(find.text('Home'), findsWidgets);
    expect(find.byIcon(Icons.show_chart_rounded), findsWidgets);
    expect(find.byIcon(Icons.newspaper_outlined), findsWidgets);
    expect(find.byIcon(Icons.account_balance_wallet_outlined), findsWidgets);
    expect(find.byIcon(Icons.bolt_outlined), findsWidgets);
  });
}
