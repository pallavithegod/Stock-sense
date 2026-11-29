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
    expect(find.text('Stocks'), findsWidgets);
    expect(find.text('Portfolio'), findsWidgets);
    expect(find.text('Predict'), findsWidgets);
    expect(find.text('News'), findsWidgets);
  });
}
