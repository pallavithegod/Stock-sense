import 'package:flutter/material.dart';
import 'package:shimmer/shimmer.dart';

import '../theme/app_theme.dart';
import '../utils/format.dart';

class AppCard extends StatelessWidget {
  const AppCard({super.key, required this.child, this.padding, this.onTap});
  final Widget child;
  final EdgeInsetsGeometry? padding;
  final VoidCallback? onTap;

  @override
  Widget build(BuildContext context) {
    final content = Padding(
      padding: padding ?? const EdgeInsets.all(16),
      child: child,
    );
    return Material(
      color: Groww.card,
      borderRadius: BorderRadius.circular(18),
      clipBehavior: Clip.antiAlias,
      child: InkWell(onTap: onTap, child: content),
    );
  }
}

class SectionLabel extends StatelessWidget {
  const SectionLabel(this.title, {super.key, this.action});
  final String title;
  final Widget? action;

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.fromLTRB(4, 8, 4, 12),
      child: Row(
        children: [
          Expanded(
            child: Text(
              title,
              style: const TextStyle(
                fontSize: 18,
                fontWeight: FontWeight.w700,
                color: Groww.text,
              ),
            ),
          ),
          ?action,
        ],
      ),
    );
  }
}

class PnlText extends StatelessWidget {
  const PnlText(this.value, {super.key, this.percent, this.large = false});
  final num? value;
  final num? percent;
  final bool large;

  @override
  Widget build(BuildContext context) {
    final color = Groww.pnl(value ?? percent);
    return Text(
      [
        if (value != null) signedMoney(value),
        if (percent != null) percent != null ? '(${percentFn(percent)})' : null,
      ].whereType<String>().join(' '),
      style: TextStyle(
        color: color,
        fontWeight: FontWeight.w700,
        fontSize: large ? 18 : 13,
      ),
    );
  }
}

String percentFn(num? value) => percent(value);

class LogoAvatar extends StatelessWidget {
  const LogoAvatar(this.symbol, {super.key, this.size = 42});
  final String symbol;
  final double size;

  @override
  Widget build(BuildContext context) {
    final colors = [
      const Color(0xFF1B5E4A),
      const Color(0xFF0B3D91),
      const Color(0xFF6B3FA0),
      const Color(0xFF9A3412),
      const Color(0xFF0F766E),
      const Color(0xFF1E3A5F),
    ];
    final color = colors[symbol.hashCode.abs() % colors.length];
    return Container(
      width: size,
      height: size,
      alignment: Alignment.center,
      decoration: BoxDecoration(
        color: color,
        borderRadius: BorderRadius.circular(size / 3.2),
      ),
      child: Text(
        symbol.isEmpty ? '?' : symbol[0].toUpperCase(),
        style: TextStyle(
          color: Colors.white,
          fontWeight: FontWeight.w800,
          fontSize: size * 0.42,
        ),
      ),
    );
  }
}

class SignalChip extends StatelessWidget {
  const SignalChip(this.signal, {super.key});
  final String signal;

  @override
  Widget build(BuildContext context) {
    final upper = signal.toUpperCase();
    final buy = upper.contains('BUY');
    final sell = upper.contains('SELL');
    final color = buy
        ? Groww.green
        : (sell ? Groww.red : const Color(0xFF2563EB));
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
      decoration: BoxDecoration(
        color: color.withValues(alpha: 0.12),
        borderRadius: BorderRadius.circular(20),
      ),
      child: Text(
        upper,
        style: TextStyle(
          color: color,
          fontWeight: FontWeight.w800,
          fontSize: 11,
        ),
      ),
    );
  }
}

class EmptyState extends StatelessWidget {
  const EmptyState({
    super.key,
    required this.title,
    required this.detail,
    this.icon = Icons.inbox_outlined,
  });
  final String title;
  final String detail;
  final IconData icon;

  @override
  Widget build(BuildContext context) {
    return AppCard(
      child: Column(
        children: [
          Icon(icon, color: Groww.muted, size: 28),
          const SizedBox(height: 8),
          Text(title, style: const TextStyle(fontWeight: FontWeight.w700)),
          const SizedBox(height: 4),
          Text(
            detail,
            textAlign: TextAlign.center,
            style: const TextStyle(color: Groww.muted, fontSize: 13),
          ),
        ],
      ),
    );
  }
}

class SkeletonList extends StatelessWidget {
  const SkeletonList({super.key, this.count = 4});
  final int count;

  @override
  Widget build(BuildContext context) {
    return Shimmer.fromColors(
      baseColor: const Color(0xFFE7E8EA),
      highlightColor: Colors.white,
      child: Column(
        children: List.generate(
          count,
          (index) => Container(
            height: 72,
            margin: const EdgeInsets.only(bottom: 10),
            decoration: BoxDecoration(
              color: Colors.white,
              borderRadius: BorderRadius.circular(16),
            ),
          ),
        ),
      ),
    );
  }
}

class ErrorBanner extends StatelessWidget {
  const ErrorBanner(this.message, {super.key});
  final String? message;

  @override
  Widget build(BuildContext context) {
    if (message == null || message!.isEmpty) return const SizedBox.shrink();
    return Container(
      width: double.infinity,
      margin: const EdgeInsets.only(bottom: 12),
      padding: const EdgeInsets.all(12),
      decoration: BoxDecoration(
        color: Groww.redSoft,
        borderRadius: BorderRadius.circular(12),
      ),
      child: Text(
        message!,
        style: const TextStyle(color: Color(0xFF9A3412), fontSize: 13),
      ),
    );
  }
}
