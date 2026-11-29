import 'package:firebase_core/firebase_core.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:provider/provider.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'screens/login_screen.dart';
import 'screens/onboarding_screen.dart';
import 'screens/shell.dart';
import 'state/app_state.dart';
import 'theme/app_theme.dart';

Future<void> main() async {
  WidgetsFlutterBinding.ensureInitialized();
  if (!kIsWeb) {
    try {
      await Firebase.initializeApp();
    } catch (_) {}
  }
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
          home: !app.hasSeenOnboarding
              ? const OnboardingScreen()
              : (app.isLoggedIn ? const AppShell() : const LoginScreen()),
        ),
      ),
    );
  }
}
