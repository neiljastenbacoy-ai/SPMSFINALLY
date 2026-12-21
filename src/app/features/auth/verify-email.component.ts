import { ChangeDetectionStrategy, Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { AuthService, VERIFICATION_SEND_COOLDOWN_MS } from '../../core/services/auth.service';
import { ThemeService } from '../../core/services/theme.service';

const RESEND_COOLDOWN_SECONDS = Math.ceil(VERIFICATION_SEND_COOLDOWN_MS / 1000);

@Component({
  selector: 'app-verify-email',
  standalone: true,
  imports: [RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './verify-email.component.html',
  styleUrl: './verify-email.styles.scss'
})
export class VerifyEmailComponent {
  readonly auth = inject(AuthService);
  readonly theme = inject(ThemeService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly destroyRef = inject(DestroyRef);

  readonly checking = signal(false);
  readonly sending = signal(false);
  readonly signingOut = signal(false);
  readonly error = signal('');
  readonly notice = signal('');
  readonly hint = signal('');
  readonly cooldown = signal(0);
  readonly autoSendError = computed(() => {
    const code = this.auth.verificationSendError();
    return code ? this.messageFor({ code }, 'send') : '';
  });

  private cooldownTimer: ReturnType<typeof setInterval> | null = null;

  constructor() {
    this.destroyRef.onDestroy(() => this.clearCooldown());
    this.syncCooldownFromService();
    if (this.route.snapshot.queryParamMap.get('verified') === '1') {
      void this.completeVerificationFromLink();
    }
  }

  get email(): string {
    return this.auth.user()?.email ?? '';
  }

  private async completeVerificationFromLink(): Promise<void> {
    if (this.checking() || this.sending() || this.signingOut()) return;
    this.checking.set(true);
    try {
      const verified = await this.auth.refreshEmailVerification();
      if (verified) {
        await this.router.navigate(['/dashboard'], { replaceUrl: true });
      }
    } catch (error) {
      console.warn('Unable to confirm the email verification link automatically.', error);
    } finally {
      this.checking.set(false);
    }
  }

  async checkVerified(): Promise<void> {
    if (this.checking() || this.sending() || this.signingOut()) return;
    this.error.set('');
    this.notice.set('');
    this.hint.set('');
    this.checking.set(true);
    try {
      const verified = await this.auth.refreshEmailVerification();
      if (!verified) {
        this.hint.set('Not verified yet. Open the link in your inbox (check spam/junk too), then check again.');
        return;
      }
      this.notice.set('Email verified! Opening your workspace…');
      await new Promise<void>(resolve => setTimeout(resolve, 450));
      await this.router.navigate(['/dashboard']);
    } catch (error) {
      console.error('Unable to refresh the email verification status.', error);
      this.error.set(this.messageFor(error, 'check'));
    } finally {
      this.checking.set(false);
    }
  }

  async resend(): Promise<void> {
    if (this.sending() || this.checking() || this.signingOut() || this.cooldown() > 0) return;
    this.error.set('');
    this.hint.set('');
    this.notice.set('');
    this.sending.set(true);
    try {
      await this.auth.sendVerificationEmail();
      if (this.auth.emailVerified()) {
        this.notice.set('Your email is already verified. Opening your workspace…');
        await this.router.navigate(['/dashboard']);
        return;
      }
      this.notice.set(`Verification email sent to ${this.email}. Check your inbox (and spam/junk).`);
      this.startCooldown(this.auth.verificationCooldownRemaining());
    } catch (error) {
      console.error('Unable to send the verification email.', error);
      this.error.set(this.messageFor(error, 'send'));
      this.syncCooldownFromService();
    } finally {
      this.sending.set(false);
    }
  }

  async signOut(): Promise<void> {
    if (this.signingOut() || this.checking() || this.sending()) return;
    this.error.set('');
    this.signingOut.set(true);
    try {
      await this.auth.logout();
    } catch (error) {
      console.error('Unable to sign out from the verification screen.', error);
      this.error.set('Could not sign out right now. Check your connection and try again.');
      this.signingOut.set(false);
    }
  }

  private messageFor(error: unknown, action: 'send' | 'check'): string {
    const failure = error as { code?: string; remainingSeconds?: number };
    const code = failure?.code;
    if (code === 'auth/too-many-requests') {
      return 'Too many verification emails were requested. Wait a few minutes before trying again.';
    }
    if (code === 'auth/unauthorized-continue-uri' || code === 'auth/invalid-continue-uri') {
      return 'This site address is not authorized to send verification links. Open the app from its official address or ask an administrator to authorize this domain.';
    }
    if (code === 'spms/verification-cooldown') {
      const seconds = Math.max(1, Math.ceil(Number(failure?.remainingSeconds) || RESEND_COOLDOWN_SECONDS));
      return `Wait ${seconds} seconds before requesting another verification email.`;
    }
    if (code === 'auth/network-request-failed') {
      return 'Network error. Check your connection and try again.';
    }
    if (code === 'spms/not-signed-in') {
      return 'Your session has ended. Sign in again to request a new verification link.';
    }
    if (code === 'auth/quota-exceeded') {
      return 'The verification email limit was reached. Try again later or contact an administrator.';
    }
    return action === 'send'
      ? 'Could not send the verification email right now. Try again in a moment.'
      : 'Could not check your verification status right now. Try again in a moment.';
  }

  private syncCooldownFromService(): void {
    const remaining = this.auth.verificationCooldownRemaining();
    if (remaining > 0) this.startCooldown(remaining);
  }

  private startCooldown(seconds = RESEND_COOLDOWN_SECONDS): void {
    this.clearCooldown();
    const normalized = Math.max(1, Math.ceil(seconds || RESEND_COOLDOWN_SECONDS));
    this.cooldown.set(normalized);
    this.cooldownTimer = setInterval(() => {
      const next = Math.max(0, this.cooldown() - 1);
      this.cooldown.set(next);
      if (next === 0) this.clearCooldown();
    }, 1000);
  }

  private clearCooldown(): void {
    if (this.cooldownTimer !== null) {
      clearInterval(this.cooldownTimer);
      this.cooldownTimer = null;
    }
  }
}
