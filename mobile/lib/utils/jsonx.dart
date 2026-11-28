dynamic firstValue(Iterable<dynamic> values) {
  for (final value in values) {
    if (value == null) continue;
    if (value is String && value.trim().isEmpty) continue;
    return value;
  }
  return null;
}

Map<String, dynamic> asMap(dynamic value) {
  if (value is Map<String, dynamic>) return value;
  if (value is Map) return Map<String, dynamic>.from(value);
  return {};
}

List<Map<String, dynamic>> asMapList(dynamic value) {
  if (value is List) {
    return value.whereType<Map>().map(asMap).toList();
  }
  if (value is Map) {
    return value.values.whereType<Map>().map(asMap).toList();
  }
  return [];
}

double? asDouble(dynamic value) {
  if (value == null || value == '') return null;
  if (value is num) return value.toDouble();
  return double.tryParse(value.toString());
}

int? asInt(dynamic value) => asDouble(value)?.round();

String? asText(dynamic value) {
  if (value == null) return null;
  final text = value.toString().trim();
  return text.isEmpty ? null : text;
}

dynamic unwrapData(dynamic payload) {
  final map = asMap(payload);
  if (map.containsKey('data')) return map['data'];
  return payload;
}

List<Map<String, dynamic>> extractRows(dynamic payload, List<String> keys) {
  final unwrapped = unwrapData(payload);
  if (unwrapped is List) return asMapList(unwrapped);
  final map = asMap(unwrapped);
  for (final key in keys) {
    if (map[key] is List) return asMapList(map[key]);
  }
  if (payload is Map) {
    for (final key in keys) {
      if (payload[key] is List) return asMapList(payload[key]);
    }
  }
  return [];
}

dynamic lookup(Map<String, dynamic> map, List<String> keys) {
  for (final key in keys) {
    if (map.containsKey(key) && map[key] != null && '${map[key]}'.isNotEmpty) {
      return map[key];
    }
  }
  return null;
}
