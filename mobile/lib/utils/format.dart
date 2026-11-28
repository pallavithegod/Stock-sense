import 'package:intl/intl.dart';

final _inr = NumberFormat.currency(
  locale: 'en_IN',
  symbol: '₹',
  decimalDigits: 2,
);
final _compactInr = NumberFormat.compactCurrency(
  locale: 'en_IN',
  symbol: '₹',
  decimalDigits: 2,
);
final _plain = NumberFormat.decimalPattern('en_IN');

String money(num? value, {bool compact = false}) {
  if (value == null) return '--';
  return compact ? _compactInr.format(value) : _inr.format(value);
}

String number(num? value, {int digits = 2}) {
  if (value == null) return '--';
  if (value.abs() >= 1000) return _plain.format(value);
  return value.toStringAsFixed(digits);
}

String percent(num? value) {
  if (value == null) return '--';
  final sign = value >= 0 ? '+' : '';
  return '$sign${value.toStringAsFixed(2)}%';
}

String signedMoney(num? value) {
  if (value == null) return '--';
  final sign = value >= 0 ? '+' : '-';
  return '$sign${money(value.abs())}';
}

String titleize(String? value) {
  if (value == null || value.trim().isEmpty) return '--';
  return value
      .replaceAll('_', ' ')
      .split(' ')
      .where((part) => part.isNotEmpty)
      .map(
        (part) => '${part[0].toUpperCase()}${part.substring(1).toLowerCase()}',
      )
      .join(' ');
}

String relativeTime(String? value) {
  if (value == null || value.isEmpty) return 'Recently';
  final parsed = DateTime.tryParse(value);
  if (parsed == null) return value;
  final delta = DateTime.now().toUtc().difference(parsed.toUtc());
  if (delta.inMinutes < 1) return 'Just now';
  if (delta.inMinutes < 60) return '${delta.inMinutes}m ago';
  if (delta.inHours < 24) return '${delta.inHours}h ago';
  if (delta.inDays < 7) return '${delta.inDays}d ago';
  return DateFormat('dd MMM yyyy').format(parsed.toLocal());
}
