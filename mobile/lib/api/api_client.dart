import 'package:dio/dio.dart';

String defaultApiBase() {
  const fromDefine = String.fromEnvironment('API_BASE_URL');
  if (fromDefine.isNotEmpty) return fromDefine.replaceAll(RegExp(r'/$'), '');
  return 'https://stock-sense-vf4s.onrender.com/api/v1';
}

class ApiClient {
  ApiClient({required String baseUrl, this.accessToken, this.demoToken})
    : dio = Dio(
        BaseOptions(
          baseUrl: baseUrl.replaceAll(RegExp(r'/$'), ''),
          connectTimeout: const Duration(seconds: 55),
          receiveTimeout: const Duration(seconds: 55),
          headers: const {
            'Content-Type': 'application/json',
            'X-Requested-With': 'XMLHttpRequest',
            'Accept': 'application/json',
          },
        ),
      );

  final Dio dio;
  String? accessToken;
  String? demoToken;

  void update({String? baseUrl, String? accessToken, String? demoToken}) {
    if (baseUrl != null && baseUrl.isNotEmpty) {
      dio.options.baseUrl = baseUrl.replaceAll(RegExp(r'/$'), '');
    }
    this.accessToken = accessToken;
    this.demoToken = demoToken;
  }

  Future<dynamic> get(String path, {Map<String, dynamic>? query}) {
    return _send(
      () => dio.get(path, queryParameters: query, options: _options()),
    );
  }

  Future<dynamic> post(String path, [Map<String, dynamic>? body]) {
    return _send(() => dio.post(path, data: body, options: _options()));
  }

  Future<dynamic> put(String path, [Map<String, dynamic>? body]) {
    return _send(() => dio.put(path, data: body, options: _options()));
  }

  Future<dynamic> delete(String path) {
    return _send(() => dio.delete(path, options: _options()));
  }

  Options _options() {
    final headers = <String, dynamic>{};
    final token = accessToken?.trim();
    final demo = demoToken?.trim();
    if (token != null && token.isNotEmpty) {
      headers['Authorization'] = 'Bearer $token';
    } else if (demo != null && demo.isNotEmpty) {
      headers['X-Demo-Token'] = demo;
      headers['Authorization'] = 'Bearer $demo';
    }
    return Options(headers: headers);
  }

  Future<dynamic> _send(Future<Response<dynamic>> Function() run) async {
    for (var attempt = 0; attempt < 2; attempt++) {
      try {
        final response = await run();
        final payload = response.data;
        if (payload is Map && payload['success'] == false) {
          throw ApiException(payload['error']?.toString() ?? 'Request failed');
        }
        if (payload is Map && payload.containsKey('data')) {
          return payload['data'];
        }
        return payload;
      } on DioException catch (error) {
        final status = error.response?.statusCode ?? 0;
        final transient = status == 502 ||
            status == 503 ||
            status == 504 ||
            error.type == DioExceptionType.connectionTimeout ||
            error.type == DioExceptionType.receiveTimeout ||
            error.type == DioExceptionType.connectionError;
        if (attempt == 0 && transient) {
          await Future.delayed(const Duration(milliseconds: 2200));
          continue;
        }
        throw ApiException(_messageFor(error));
      }
    }
    throw ApiException('Unable to reach StockSense market server.');
  }

  String _messageFor(DioException error) {
    final status = error.response?.statusCode;
    final data = error.response?.data;
    if (data is Map && data['error'] != null) return data['error'].toString();
    if (status == 502 || status == 503 || status == 504) {
      return 'Market server is waking up. Please wait a few seconds and pull to refresh.';
    }
    if (error.type == DioExceptionType.connectionTimeout ||
        error.type == DioExceptionType.receiveTimeout) {
      return 'Market server is warming up. Please pull to refresh in a moment.';
    }
    if (error.type == DioExceptionType.connectionError) {
      return 'No internet connection or server unreachable. Pull to refresh.';
    }
    if (data is String && data.contains('<html')) {
      return 'Server temporarily unavailable ($status). Please try again shortly.';
    }
    return error.message ?? 'Request failed';
  }
}

class ApiException implements Exception {
  ApiException(this.message);
  final String message;
  @override
  String toString() => message;
}
