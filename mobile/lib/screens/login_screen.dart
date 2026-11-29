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
            ? 'Google Sign-In needs your Android SHA-1 added in Firebase Console (stocksense.v1). Tap "Continue as Guest" to enter now.'
            : 'Google Sign-In failed: $msg';
        loading = false;
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    final app = context.watch<AppState>();
    final muted = Groww.mutedOf(context);
    final text = Groww.textOf(context);

    return Scaffold(
      body: SafeArea(
        child: Padding(
          padding: const EdgeInsets.fromLTRB(24, 18, 24, 24),
          child: Column(
            children: [
              Row(
                children: [
                  Container(
                    width: 34,
                    height: 34,
                    decoration: BoxDecoration(
                      color: Groww.green.withValues(alpha: 0.16),
                      borderRadius: BorderRadius.circular(10),
                    ),
                    child: const Icon(
                      Icons.trending_up_rounded,
                      color: Groww.green,
                      size: 20,
                    ),
                  ),
                  const SizedBox(width: 8),
                  Text(
                    'StockSense',
                    style: TextStyle(
                      fontWeight: FontWeight.w800,
                      fontSize: 18,
                      color: text,
                    ),
                  ),
                ],
              ),
              const Spacer(),
              Text(
                'Start Your Journey',
                textAlign: TextAlign.center,
                style: TextStyle(
                  fontSize: 28,
                  fontWeight: FontWeight.w900,
                  color: text,
                  letterSpacing: -0.5,
                ),
              ),
              const SizedBox(height: 8),
              Text(
                'Sign in and explore live NSE/BSE markets with ease.',
                textAlign: TextAlign.center,
                style: TextStyle(color: muted, fontSize: 14),
              ),
              const SizedBox(height: 28),
              if (error != null) ErrorBanner(error),
              SizedBox(
                width: double.infinity,
                height: 52,
                child: OutlinedButton(
                  onPressed: loading ? null : _signInWithGoogle,
                  style: OutlinedButton.styleFrom(
                    backgroundColor: Groww.cardOf(context),
                    side: BorderSide(color: Groww.lineOf(context)),
                    shape: const StadiumBorder(),
                  ),
                  child: loading
                      ? const SizedBox(
                          width: 20,
                          height: 20,
                          child: CircularProgressIndicator(strokeWidth: 2),
                        )
                      : Row(
                          mainAxisAlignment: MainAxisAlignment.center,
                          children: [
                            Container(
                              width: 22,
                              height: 22,
                              alignment: Alignment.center,
                              decoration: BoxDecoration(
                                color: Groww.green.withValues(alpha: 0.14),
                                shape: BoxShape.circle,
                              ),
                              child: const Text(
                                'G',
                                style: TextStyle(
                                  color: Groww.green,
                                  fontWeight: FontWeight.w900,
                                  fontSize: 13,
                                ),
                              ),
                            ),
                            const SizedBox(width: 10),
                            Text(
                              'Sign in with Google',
                              style: TextStyle(
                                color: text,
                                fontWeight: FontWeight.w700,
                                fontSize: 15,
                              ),
                            ),
                          ],
                        ),
                ),
              ),
              const SizedBox(height: 12),
              SizedBox(
                width: double.infinity,
                height: 52,
                child: FilledButton(
                  onPressed: loading
                      ? null
                      : () => app.setSignedInUser(
                            name: 'Guest Trader',
                            email: 'guest@stocksense.app',
                          ),
                  style: FilledButton.styleFrom(shape: const StadiumBorder()),
                  child: const Text('Continue as Guest'),
                ),
              ),
              const Spacer(),
              Text(
                'By continuing, you agree to StockSense Terms & Privacy Policy.',
                textAlign: TextAlign.center,
                style: TextStyle(color: muted, fontSize: 11),
              ),
            ],
          ),
        ),
      ),
    );
  }
}
