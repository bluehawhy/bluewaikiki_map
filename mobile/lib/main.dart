import 'dart:async';

import 'package:flutter/foundation.dart';
import 'package:flutter/services.dart';
import 'package:material_ui/material_ui.dart';
import 'package:webview_flutter/webview_flutter.dart';

final _map = Uri.https('app.bluewaikiki.top', '/bluewaikiki_map/');

void main() {
  runApp(
    MaterialApp(
      title: '블루와이키키 지도',
      debugShowCheckedModeBanner: false,
      theme: ThemeData(colorSchemeSeed: const Color(0xff1664e8)),
      home: const MapScreen(),
    ),
  );
}

class MapScreen extends StatefulWidget {
  const MapScreen({super.key});

  @override
  State<MapScreen> createState() => _MapScreenState();
}

class _MapScreenState extends State<MapScreen> {
  final _web = WebViewController();
  bool _failed = false;
  bool _handlingBack = false;
  int _progress = 0;

  @override
  void initState() {
    super.initState();
    unawaited(_open());
  }

  NavigationDecision _navigate(NavigationRequest request) {
    final url = Uri.tryParse(request.url)?.normalizePath();
    if (url != null &&
        url.scheme == _map.scheme &&
        url.host == _map.host &&
        url.port == _map.port &&
        url.userInfo.isEmpty &&
        url.path.startsWith(_map.path)) {
      return NavigationDecision.navigate;
    }
    return NavigationDecision.prevent;
  }

  void _error() {
    if (mounted) setState(() => _failed = true);
  }

  Future<void> _open() async {
    setState(() {
      _failed = false;
      _progress = 0;
    });
    try {
      await _web.setJavaScriptMode(JavaScriptMode.unrestricted);
      await _web.setNavigationDelegate(
        NavigationDelegate(
          onNavigationRequest: _navigate,
          onProgress: (value) {
            if (mounted) setState(() => _progress = value);
          },
          onWebResourceError: (error) {
            // A single failed map tile must not replace the entire screen.
            if (error.isForMainFrame == true) _error();
          },
          onHttpError: (error) {
            if (error.request?.uri == _map) _error();
          },
        ),
      );
      if (mounted) await _web.loadRequest(_map);
    } on PlatformException {
      _error();
    }
  }

  Future<void> _back() async {
    if (_handlingBack) return;
    _handlingBack = true;
    try {
      if (!_failed) {
        final handled = await _web.runJavaScriptReturningResult(
          'typeof window.blueMapBack === "function" && window.blueMapBack()',
        );
        if (handled.toString() == 'true') return;
        if (await _web.canGoBack()) {
          await _web.goBack();
          return;
        }
      }
    } on PlatformException {
      // A stopped web process should not trap Android's back button.
    } finally {
      _handlingBack = false;
    }
    if (mounted) await SystemNavigator.pop();
  }

  @override
  Widget build(BuildContext context) {
    return PopScope<void>(
      canPop: defaultTargetPlatform != TargetPlatform.android,
      onPopInvokedWithResult: (popped, result) {
        if (!popped && defaultTargetPlatform == TargetPlatform.android) {
          unawaited(_back());
        }
      },
      child: Scaffold(
        backgroundColor: Colors.white,
        body: SafeArea(
          child: Stack(
            fit: StackFit.expand,
            children: [
              WebViewWidget(controller: _web),
              if (_failed)
                ColoredBox(
                  color: Colors.white,
                  child: Column(
                    mainAxisAlignment: MainAxisAlignment.center,
                    children: [
                      const Text('지도를 불러오지 못했어요.'),
                      const SizedBox(height: 8),
                      const Text('인터넷 연결을 확인해 주세요.'),
                      const SizedBox(height: 20),
                      FilledButton(
                        onPressed: _open,
                        child: const Text('다시 시도'),
                      ),
                    ],
                  ),
                )
              else if (_progress < 100)
                Align(
                  alignment: Alignment.topCenter,
                  child: LinearProgressIndicator(
                    value: _progress == 0 ? null : _progress / 100,
                    semanticsLabel: '지도 불러오는 중',
                  ),
                ),
            ],
          ),
        ),
      ),
    );
  }
}
