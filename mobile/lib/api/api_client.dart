import 'dart:io';

import 'package:dio/dio.dart';
import 'package:flutter/foundation.dart';

String defaultApiBase() {
  const fromDefine = String.fromEnvironment('API_BASE_URL');
  if (fromDefine.isNotEmpty) return fromDefine.replaceAll(RegExp(r'/$'), '');
  if (kIsWeb) {
    final host = Uri.base.host;
    if (host.isNotEmpty && host != 'localhost' && host != '127.0.0.1') {
      return '${Uri.base.scheme}://$host:5000/api/v1';
    }
    return 'http://127.0.0.1:5000/api/v1';
  }
  if (!kIsWeb && Platform.isAndroid) return 'http://192.168.0.159:5000/api/v1';
  return 'http://192.168.0.159:5000/api/v1';
}

class ApiClient {
  ApiClient({required String baseUrl, this.accessToken, this.demoToken})
    : dio = Dio(
        BaseOptions(
          baseUrl: baseUrl.replaceAll(RegExp(r'/$'), ''),
          connectTimeout: const Duration(seconds: 30),
          receiveTimeout: const Duration(seconds: 40),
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
      throw ApiException(_messageFor(error));
    }
  }

  String _messageFor(DioException error) {
    final data = error.response?.data;
    if (data is Map && data['error'] != null) return data['error'].toString();
    if (error.type == DioExceptionType.connectionTimeout ||
        error.type == DioExceptionType.receiveTimeout) {
      return 'The StockSense API took too long to respond.';
    }
    if (error.type == DioExceptionType.connectionError) {
      return 'Cannot reach the StockSense API at ${dio.options.baseUrl}. Start Flask on port 5000, or set a production API URL in You → Settings.';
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
