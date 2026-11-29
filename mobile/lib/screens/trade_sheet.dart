import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../state/app_state.dart';
import '../theme/app_theme.dart';
import '../utils/format.dart';
import '../utils/jsonx.dart';
import '../widgets/ui.dart';

Future<void> showTradeSheet(
  BuildContext context, {
  required String mode,
  String? symbol,
  double? price,
}) {
  return showModalBottomSheet(
    context: context,
    isScrollControlled: true,
    backgroundColor: Groww.cardOf(context),
    shape: const RoundedRectangleBorder(
      borderRadius: BorderRadius.vertical(top: Radius.circular(24)),
    ),
    builder: (_) => TradeSheet(mode: mode, symbol: symbol, price: price),
  );
}

class TradeSheet extends StatefulWidget {
  const TradeSheet({super.key, required this.mode, this.symbol, this.price});
  final String mode;
  final String? symbol;
  final double? price;

  @override
  State<TradeSheet> createState() => _TradeSheetState();
}

class _TradeSheetState extends State<TradeSheet> {
  late final TextEditingController symbol;
  late final TextEditingController qty;
  late final TextEditingController price;
  final fees = TextEditingController(text: '0');
  String? error;
  String? message;
  Map<String, dynamic>? simulation;
  bool busy = false;

  bool get isBuy => widget.mode == 'buy';

  @override
  void initState() {
    super.initState();
    symbol = TextEditingController(text: widget.symbol ?? '');
    qty = TextEditingController();
    price = TextEditingController(
      text: widget.price == null ? '' : widget.price!.toStringAsFixed(2),
    );
  }

  @override
  void dispose() {
    symbol.dispose();
    qty.dispose();
    price.dispose();
    fees.dispose();
    super.dispose();
  }

  Future<void> _submit({required bool record}) async {
    final app = context.read<AppState>();
    setState(() {
      busy = true;
      error = null;
      message = null;
    });
    try {
      final quantity = double.parse(qty.text.trim());
      final px = double.parse(price.text.trim());
      if (isBuy) {
        await app.addBuy(
          symbol: symbol.text.trim().toUpperCase(),
          quantity: quantity,
          avgPrice: px,
        );
        if (mounted) Navigator.pop(context);
      } else {
        final body = {
          'symbol': symbol.text.trim().toUpperCase(),
          'quantity': quantity,
          'sell_price': px,
          'fees': double.tryParse(fees.text.trim()) ?? 0,
          'methods': ['FIFO', 'LIFO', 'HIFO'],
          'method': 'FIFO',
        };
        if (record) {
          await app.confirmSell(body);
          if (mounted) Navigator.pop(context);
        } else {
          final result = await app.simulateSell(body);
          setState(() {
            simulation = result;
            message = 'Simulation ready. Review FIFO/LIFO/HIFO then confirm the FIFO sell.';
          });
        }
      }
    } catch (err) {
      setState(() => error = err.toString());
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final bottom = MediaQuery.viewInsetsOf(context).bottom;
    return Padding(
      padding: EdgeInsets.fromLTRB(20, 16, 20, 20 + bottom),
      child: SingleChildScrollView(
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Center(
              child: Container(
                width: 42,
                height: 4,
                decoration: BoxDecoration(
                  color: Groww.lineOf(context),
                  borderRadius: BorderRadius.circular(20),
                ),
              ),
            ),
            const SizedBox(height: 16),
            Text(
              isBuy ? 'Buy' : 'Sell',
              style: const TextStyle(fontSize: 24, fontWeight: FontWeight.w800),
            ),
            Text(
              isBuy
                  ? 'Adds an open tax lot from a recorded buy.'
                  : 'Simulate tax lots, then record a FIFO sell.',
              style: TextStyle(color: Groww.mutedOf(context)),
            ),
            const SizedBox(height: 16),
            TextField(
              controller: symbol,
              textCapitalization: TextCapitalization.characters,
              decoration: const InputDecoration(labelText: 'Symbol'),
            ),
            const SizedBox(height: 10),
            TextField(
              controller: qty,
              keyboardType: const TextInputType.numberWithOptions(
                decimal: true,
              ),
              decoration: const InputDecoration(labelText: 'Quantity'),
            ),
            const SizedBox(height: 10),
            TextField(
              controller: price,
              keyboardType: const TextInputType.numberWithOptions(
                decimal: true,
              ),
              decoration: InputDecoration(
                labelText: isBuy ? 'Buy price' : 'Sell price',
              ),
            ),
            if (!isBuy) ...[
              const SizedBox(height: 10),
              TextField(
                controller: fees,
                keyboardType: const TextInputType.numberWithOptions(
                  decimal: true,
                ),
                decoration: const InputDecoration(labelText: 'Fees'),
              ),
            ],
            const SizedBox(height: 12),
            ErrorBanner(error),
            if (message != null)
              Text(
                message!,
                style: const TextStyle(
                  color: Groww.green,
                  fontWeight: FontWeight.w600,
                ),
              ),
            if (simulation != null) _SimulationView(simulation!),
            const SizedBox(height: 12),
            if (isBuy)
              FilledButton(
                onPressed: busy ? null : () => _submit(record: true),
                child: Text(busy ? 'Saving...' : 'Add buy'),
              )
            else ...[
              OutlinedButton(
                onPressed: busy ? null : () => _submit(record: false),
                style: OutlinedButton.styleFrom(
                  minimumSize: const Size.fromHeight(48),
                  foregroundColor: Groww.red,
                ),
                child: const Text('Simulate sell'),
              ),
              const SizedBox(height: 8),
              FilledButton(
                onPressed: busy ? null : () => _submit(record: true),
                style: FilledButton.styleFrom(backgroundColor: Groww.red),
                child: Text(busy ? 'Saving...' : 'Confirm FIFO sell'),
              ),
            ],
          ],
        ),
      ),
    );
  }
}

class _SimulationView extends StatelessWidget {
  const _SimulationView(this.data);
  final Map<String, dynamic> data;

  @override
  Widget build(BuildContext context) {
    final methods = asMap(
      data['methods'].runtimeType == Map ? data['methods'] : data,
    );
    final entries = methods.entries
        .where((entry) => entry.value is Map)
        .toList();
    if (entries.isEmpty) {
      return Padding(
        padding: const EdgeInsets.only(top: 8),
        child: Text(
          data.toString(),
          style: TextStyle(fontSize: 12, color: Groww.mutedOf(context)),
        ),
      );
    }
    return Column(
      children: entries.map((entry) {
        final row = asMap(entry.value);
        return ListTile(
          dense: true,
          contentPadding: EdgeInsets.zero,
          title: Text(
            entry.key,
            style: const TextStyle(fontWeight: FontWeight.w700),
          ),
          subtitle: Text(
            'Gain ${money(asDouble(firstValue([row['realized_gain'], row['gain'], row['pnl']])))}',
          ),
        );
      }).toList(),
    );
  }
}
