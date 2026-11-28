import 'package:flutter/material.dart';

class Groww {
  static const green = Color(0xFF00B386);
  static const greenSoft = Color(0xFFE6F7F2);
  static const red = Color(0xFFEB5B3C);
  static const redSoft = Color(0xFFFDECEA);
  static const bg = Color(0xFFF6F7F9);
  static const card = Colors.white;
  static const text = Color(0xFF191C21);
  static const muted = Color(0xFF6F7378);
  static const line = Color(0xFFE6E8EB);
  static const chip = Color(0xFFF0F2F4);
  static const navy = Color(0xFF0B0D12);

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
      appBarTheme: const AppBarTheme(
        backgroundColor: Groww.bg,
        foregroundColor: Groww.text,
        elevation: 0,
        centerTitle: false,
        titleTextStyle: TextStyle(
          color: Groww.text,
          fontSize: 22,
          fontWeight: FontWeight.w700,
        ),
      ),
      cardTheme: CardThemeData(
        color: Groww.card,
        elevation: 0,
        margin: EdgeInsets.zero,
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(18)),
      ),
      inputDecorationTheme: InputDecorationTheme(
        filled: true,
        fillColor: Groww.card,
        contentPadding: const EdgeInsets.symmetric(
          horizontal: 16,
          vertical: 14,
        ),
        border: OutlineInputBorder(
          borderRadius: BorderRadius.circular(14),
          borderSide: const BorderSide(color: Groww.line),
        ),
        enabledBorder: OutlineInputBorder(
          borderRadius: BorderRadius.circular(14),
          borderSide: const BorderSide(color: Groww.line),
        ),
        focusedBorder: OutlineInputBorder(
          borderRadius: BorderRadius.circular(14),
          borderSide: const BorderSide(color: Groww.green, width: 1.4),
        ),
      ),
      filledButtonTheme: FilledButtonThemeData(
        style: FilledButton.styleFrom(
          backgroundColor: Groww.green,
          foregroundColor: Colors.white,
          minimumSize: const Size.fromHeight(48),
          shape: RoundedRectangleBorder(
            borderRadius: BorderRadius.circular(12),
          ),
          textStyle: const TextStyle(fontWeight: FontWeight.w700, fontSize: 16),
        ),
      ),
      navigationBarTheme: NavigationBarThemeData(
        backgroundColor: Colors.white,
        indicatorColor: Groww.greenSoft,
        labelTextStyle: WidgetStateProperty.resolveWith((states) {
          final selected = states.contains(WidgetState.selected);
          return TextStyle(
            fontSize: 11,
            fontWeight: selected ? FontWeight.w700 : FontWeight.w500,
            color: selected ? Groww.green : Groww.muted,
          );
        }),
      ),
    );
  }
}
