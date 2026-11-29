import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:provider/provider.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'screens/shell.dart';
import 'state/app_state.dart';
import 'theme/app_theme.dart';

Future<void> main() async {
  WidgetsFlutterBinding.ensureInitialized();
  final prefs = await SharedPreferences.getInstance();
  await SystemChrome.setPreferredOrientations([
    DeviceOrientation.portraitUp,
    DeviceOrientation.portraitDown,
  ]);
  runApp(StockSenseApp(prefs: prefs));
}

class StockSenseApp extends StatelessWidget {
  const StockSenseApp({
    super.key,
    required this.prefs,
    this.autoBootstrap = true,
  });
  final SharedPreferences prefs;
  final bool autoBootstrap;

  @override
  Widget build(BuildContext context) {
    return ChangeNotifierProvider(
      create: (_) {
        final state = AppState(prefs);
        if (autoBootstrap) {
          state.bootstrap();
        }
        return state;
      },
      child: Consumer<AppState>(
        builder: (context, app, _) => MaterialApp(
          title: 'StockSense',
          debugShowCheckedModeBanner: false,
          theme: AppTheme.light(),
          darkTheme: AppTheme.dark(),
          themeMode: app.themeMode,
          home: const AppShell(),
        ),
      ),
    );
  }
}
