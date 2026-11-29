import 'package:flutter/material.dart';

class Groww {
  static const green = Color(0xFF00B386);
  static const greenDark = Color(0xFF00D09C);
  static const greenSoft = Color(0xFFE6F7F2);
  static const red = Color(0xFFEB5B3C);
  static const redSoft = Color(0xFFFDECEA);
  static const bg = Color(0xFFF6F7F9);
  static const bgDark = Color(0xFF0B0E14);
  static const card = Colors.white;
  static const cardDark = Color(0xFF141923);
  static const text = Color(0xFF191C21);
  static const textDark = Color(0xFFF1F5F9);
  static const muted = Color(0xFF6F7378);
  static const mutedDark = Color(0xFF94A3B8);
  static const line = Color(0xFFE6E8EB);
  static const lineDark = Color(0xFF232A38);
  static const chip = Color(0xFFF0F2F4);
  static const chipDark = Color(0xFF1D2432);
  static const navy = Color(0xFF0B0D12);

  static bool isDark(BuildContext context) =>
      Theme.of(context).brightness == Brightness.dark;

  static Color bgOf(BuildContext context) => isDark(context) ? bgDark : bg;
  static Color cardOf(BuildContext context) => isDark(context) ? cardDark : card;
  static Color textOf(BuildContext context) => isDark(context) ? textDark : text;
  static Color mutedOf(BuildContext context) =>
      isDark(context) ? mutedDark : muted;
  static Color lineOf(BuildContext context) => isDark(context) ? lineDark : line;
  static Color chipOf(BuildContext context) => isDark(context) ? chipDark : chip;

  static Color pnl(num? value) {
    if (value == null) return muted;
    return value >= 0 ? green : red;
  }
}

class AppTheme {
  static ThemeData light() {
    final scheme = ColorScheme.fromSeed(
      seedColor: Groww.green,
      brightness: Brightness.light,
      primary: Groww.green,
      surface: Groww.card,
    );
    return ThemeData(
      useMaterial3: true,
      colorScheme: scheme,
      scaffoldBackgroundColor: Groww.bg,
      cardColor: Groww.card,
      dividerColor: Groww.line,
      appBarTheme: const AppBarTheme(
        backgroundColor: Groww.bg,
        foregroundColor: Groww.text,
        elevation: 0,
        scrolledUnderElevation: 0,
        centerTitle: false,
      ),
      drawerTheme: const DrawerThemeData(
        backgroundColor: Groww.card,
      ),
      navigationBarTheme: NavigationBarThemeData(
        backgroundColor: Groww.card,
        indicatorColor: Groww.greenSoft,
        labelTextStyle: WidgetStateProperty.all(
          const TextStyle(fontSize: 12, fontWeight: FontWeight.w600),
        ),
      ),
      filledButtonTheme: FilledButtonThemeData(
        style: FilledButton.styleFrom(
          backgroundColor: Groww.green,
          foregroundColor: Colors.white,
          minimumSize: const Size.fromHeight(48),
          shape: RoundedRectangleBorder(
            borderRadius: BorderRadius.circular(14),
          ),
          textStyle: const TextStyle(fontWeight: FontWeight.w700, fontSize: 15),
        ),
      ),
      inputDecorationTheme: InputDecorationTheme(
        filled: true,
        fillColor: Groww.chip,
        border: OutlineInputBorder(
          borderRadius: BorderRadius.circular(14),
          borderSide: BorderSide.none,
        ),
        contentPadding: const EdgeInsets.symmetric(
          horizontal: 14,
          vertical: 14,
        ),
      ),
      textTheme: const TextTheme(
        headlineMedium: TextStyle(
          fontWeight: FontWeight.w800,
          color: Groww.text,
          letterSpacing: -0.5,
        ),
        titleLarge: TextStyle(fontWeight: FontWeight.w700, color: Groww.text),
        titleMedium: TextStyle(fontWeight: FontWeight.w700, color: Groww.text),
        bodyMedium: TextStyle(color: Groww.text),
      ),
    );
  }

  static ThemeData dark() {
    final scheme = ColorScheme.fromSeed(
      seedColor: Groww.greenDark,
      brightness: Brightness.dark,
      primary: Groww.greenDark,
      surface: Groww.cardDark,
    );
    return ThemeData(
      useMaterial3: true,
      colorScheme: scheme,
      scaffoldBackgroundColor: Groww.bgDark,
      cardColor: Groww.cardDark,
      dividerColor: Groww.lineDark,
      appBarTheme: const AppBarTheme(
        backgroundColor: Groww.bgDark,
        foregroundColor: Groww.textDark,
        elevation: 0,
        scrolledUnderElevation: 0,
        centerTitle: false,
      ),
      drawerTheme: const DrawerThemeData(
        backgroundColor: Groww.cardDark,
      ),
      navigationBarTheme: NavigationBarThemeData(
        backgroundColor: Groww.cardDark,
        indicatorColor: Groww.greenDark.withValues(alpha: 0.18),
        labelTextStyle: WidgetStateProperty.all(
          const TextStyle(fontSize: 12, fontWeight: FontWeight.w600),
        ),
      ),
      filledButtonTheme: FilledButtonThemeData(
        style: FilledButton.styleFrom(
          backgroundColor: Groww.greenDark,
          foregroundColor: const Color(0xFF06120E),
          minimumSize: const Size.fromHeight(48),
          shape: RoundedRectangleBorder(
            borderRadius: BorderRadius.circular(14),
          ),
          textStyle: const TextStyle(fontWeight: FontWeight.w700, fontSize: 15),
        ),
      ),
      inputDecorationTheme: InputDecorationTheme(
        filled: true,
        fillColor: Groww.chipDark,
        border: OutlineInputBorder(
          borderRadius: BorderRadius.circular(14),
          borderSide: BorderSide.none,
        ),
        contentPadding: const EdgeInsets.symmetric(
          horizontal: 14,
          vertical: 14,
        ),
      ),
      textTheme: const TextTheme(
        headlineMedium: TextStyle(
          fontWeight: FontWeight.w800,
          color: Groww.textDark,
          letterSpacing: -0.5,
        ),
        titleLarge: TextStyle(fontWeight: FontWeight.w700, color: Groww.textDark),
        titleMedium: TextStyle(fontWeight: FontWeight.w700, color: Groww.textDark),
        bodyMedium: TextStyle(color: Groww.textDark),
      ),
    );
  }
}
