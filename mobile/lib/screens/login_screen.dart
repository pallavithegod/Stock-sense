import 'package:firebase_auth/firebase_auth.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:google_sign_in/google_sign_in.dart';
import 'package:provider/provider.dart';

import '../state/app_state.dart';
import '../theme/app_theme.dart';
import '../widgets/ui.dart';

class LoginScreen extends StatefulWidget {
  const LoginScreen({super.key});

  @override
  State<LoginScreen> createState() => _LoginScreenState();
}

class _LoginScreenState extends State<LoginScreen> {
  bool loading = false;
  String? error;

  Future<void> _signInWithGoogle() async {
    setState(() {
      loading = true;
      error = null;
    });
    try {
      if (kIsWeb) {
        final cred = await FirebaseAuth.instance.signInWithPopup(
          GoogleAuthProvider(),
        );
        if (!mounted) return;
        await context.read<AppState>().setSignedInUser(
          name: cred.user?.displayName ?? 'Trader',
          email: cred.user?.email ?? '',
          photoUrl: cred.user?.photoURL,
        );
        return;
      }

      final googleUser = await GoogleSignIn().signIn();
      if (googleUser == null) {
        if (mounted) setState(() => loading = false);
        return;
      }
      final googleAuth = await googleUser.authentication;
      final credential = GoogleAuthProvider.credential(
        accessToken: googleAuth.accessToken,
        idToken: googleAuth.idToken,
      );
      final userCred = await FirebaseAuth.instance.signInWithCredential(
        credential,
      );
      if (!mounted) return;
      await context.read<AppState>().setSignedInUser(
        name: userCred.user?.displayName ?? googleUser.displayName ?? 'Trader',
        email: userCred.user?.email ?? googleUser.email,
        photoUrl: userCred.user?.photoURL ?? googleUser.photoUrl,
      );
    } catch (e) {
      if (!mounted) return;
      final msg = e.toString();
      setState(() {
        error = msg.contains('ApiException: 10') || msg.contains('DEVELOPER_ERROR')
            ? 'Google Sign-In needs your Android SHA-1 added in Firebase Console (package: stocksense.v1). Tap "Continue as Guest" below to enter now.'
            : 'Google Sign-In failed: $msg';
        loading = false;
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    final app = context.watch<AppState>();
    final muted = Groww.mutedOf(context);

    return Scaffold(
      body: SafeArea(
        child: Padding(
          padding: const EdgeInsets.all(24),
          child: Column(
            children: [
              const Spacer(),
              Container(
                width: 76,
                height: 76,
                decoration: BoxDecoration(
                  color: Groww.green.withValues(alpha: 0.16),
                  borderRadius: BorderRadius.circular(24),
                ),
                child: const Icon(
                  Icons.trending_up_rounded,
                  color: Groww.green,
                  size: 40,
                ),
              ),
              const SizedBox(height: 20),
              Text(
                'StockSense',
                style: Theme.of(context).textTheme.headlineMedium?.copyWith(
                  fontSize: 32,
                ),
              ),
              const SizedBox(height: 8),
              Text(
                'Live NSE/BSE market intelligence, AI signals & smart news',
                textAlign: TextAlign.center,
                style: TextStyle(color: muted, fontSize: 14, height: 1.4),
              ),
              const SizedBox(height: 28),
              if (error != null) ErrorBanner(error),
              SizedBox(
                width: double.infinity,
                height: 52,
                child: FilledButton.icon(
                  onPressed: loading ? null : _signInWithGoogle,
                  icon: loading
                      ? const SizedBox(
                          width: 18,
                          height: 18,
                          child: CircularProgressIndicator(
                            strokeWidth: 2,
                            color: Colors.white,
                          ),
                        )
                      : const Icon(Icons.login_rounded),
                  label: Text(
                    loading ? 'Signing in...' : 'Continue with Google',
                  ),
                ),
              ),
              const SizedBox(height: 12),
              SizedBox(
                width: double.infinity,
                height: 48,
                child: OutlinedButton(
                  onPressed: loading
                      ? null
                      : () => app.setSignedInUser(
                            name: 'Guest Trader',
                            email: 'guest@stocksense.local',
                          ),
                  child: const Text('Continue as Guest'),
                ),
              ),
              const Spacer(),
              Text(
                'NSE/BSE Paper Trading & Analytics · 9:00 AM IST Alerts',
                style: TextStyle(color: muted, fontSize: 12),
              ),
            ],
          ),
        ),
      ),
    );
  }
}
