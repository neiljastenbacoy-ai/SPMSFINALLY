import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { AuthService, isAllowedEmail } from '../../core/services/auth.service';
import { ThemeService } from '../../core/services/theme.service';
import { ProgramCatalogService } from '../../core/services/program-catalog.service';

type AuthMode = 'login' | 'register';
type RegistrationRole = 'student' | 'adviser';

@Component({
  selector: 'app-login',
  standalone: true,
  imports: [FormsModule, RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './login.component.html'
})
export class LoginComponent {
  readonly theme = inject(ThemeService);
  readonly programCatalog = inject(ProgramCatalogService);

  displayName = '';
  email = '';
  password = '';
  confirmPassword = '';

  error = signal('');
  errorField = signal<string | null>(null);
  notice = signal('');
  loading = signal(false);
  resetLoading = signal(false);
  showPassword = signal(false);
  showConfirmPassword = signal(false);
  capsLock = signal(false);
  isRegistering = signal(false);
  registrationRole = signal<RegistrationRole | null>(null);

  readonly departments = [
    'Information Technology',
    'Technology Communication Management',
    'Electro Mechanical Technology'
  ];
  program = '';
  department = '';
  firstName = '';
  lastName = '';
  studentId = '';
  yearLevel = '';
  employeeId = '';
  specialization = '';

  constructor(
    private readonly auth: AuthService,
    private readonly router: Router,
    private readonly route: ActivatedRoute
  ) {
    if (route.snapshot.queryParamMap.get('mode') === 'register') {
      this.isRegistering.set(true);
    }
    void this.auth.ready.then(() => {
      if (this.auth.isLoggedIn()) {
        void this.router.navigate([this.auth.emailVerificationRequired() ? '/verify-email' : '/dashboard']);
      }
    });
  }

  setMode(mode: AuthMode): void {
    if (this.loading() || this.resetLoading()) return;
    const registering = mode === 'register';
    if (registering === this.isRegistering()) return;
    this.resetFeedback();
    this.password = '';
    this.confirmPassword = '';
    this.showPassword.set(false);
    this.showConfirmPassword.set(false);
    this.isRegistering.set(registering);
    if (!registering) this.registrationRole.set(null);
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { mode: registering ? 'register' : null },
      queryParamsHandling: 'merge',
      replaceUrl: true
    });
  }

  chooseRegistrationRole(role: RegistrationRole): void {
    this.resetFeedback();
    this.registrationRole.set(role);
  }

  backToRoleChooser(): void {
    if (this.loading()) return;
    this.resetFeedback();
    this.registrationRole.set(null);
  }

  clearError(): void {
    if (this.error()) {
      this.error.set('');
      this.errorField.set(null);
    }
  }

  checkCapsLock(event: KeyboardEvent): void {
    if (typeof event.getModifierState === 'function') {
      this.capsLock.set(event.getModifierState('CapsLock'));
    }
  }

  async onSubmit(): Promise<void> {
    if (this.loading() || this.resetLoading()) return;
    this.resetFeedback();

    const registering = this.isRegistering();
    const role = this.registrationRole();

    if (registering) {
      if (!role) {
        this.fail('Choose whether you are registering as an instructor or student.');
        return;
      }
      if (!this.firstName.trim()) {
        this.fail('Enter your first name.', 'login-first-name');
        return;
      }
      if (!this.lastName.trim()) {
        this.fail('Enter your last name.', 'login-last-name');
        return;
      }
      if (role === 'student') {
        if (!this.studentId.trim()) {
          this.fail('Enter your student ID.', 'login-student-id');
          return;
        }
        if (!this.yearLevel) {
          this.fail('Choose your year level.', 'login-year-level');
          return;
        }
        if (!this.program) {
          this.fail('Choose your program.', 'login-program');
          return;
        }
      } else {
        if (!this.employeeId.trim()) {
          this.fail('Enter your employee ID.', 'login-employee-id');
          return;
        }
        if (!this.department.trim()) {
          this.fail('Choose your department.', 'login-department');
          return;
        }
      }
    }

    if (!this.email.trim()) {
      this.fail('Enter your email address.', 'login-email');
      return;
    }
    if (!isAllowedEmail(this.email)) {
      this.fail('Enter a valid email address.', 'login-email');
      return;
    }
    if (!this.password) {
      this.fail(registering ? 'Create a password.' : 'Enter your password.', 'login-password');
      return;
    }
    if (registering && this.password.length < 6) {
      this.fail('Use a password with at least 6 characters.', 'login-password');
      return;
    }
    if (registering && this.password !== this.confirmPassword) {
      this.fail(
        this.confirmPassword ? 'Passwords do not match.' : 'Confirm your password.',
        'login-confirm-password'
      );
      return;
    }

    this.loading.set(true);
    try {
      if (registering) {
        const accountName = `${this.firstName.trim()} ${this.lastName.trim()}`.trim()
          || this.displayName;
        const registrationResult = await this.auth.register(
          accountName,
          this.email,
          this.password,
          role === 'adviser' ? undefined : this.program,
          role as RegistrationRole,
          role === 'adviser' ? this.department : undefined,
          role === 'student' ? this.studentId : undefined,
          role === 'student' ? this.yearLevel : undefined,
          role === 'adviser' ? this.employeeId : undefined,
          undefined,
          role === 'adviser' ? this.specialization : undefined
        );
        if (registrationResult.status === 'pending') {
          const verificationNote = registrationResult.verificationEmailSent
            ? ' We also sent a verification link to your email—open it before signing in.'
            : '';
          this.returnToSignInWithNotice(
            `Adviser application received for ${this.email.trim()}. You can sign in once an administrator approves your account.${verificationNote}`
          );
          return;
        }
      } else {
        await this.auth.login(this.email, this.password);
      }
      await this.router.navigate([this.auth.emailVerificationRequired() ? '/verify-email' : '/dashboard']);
    } catch (error) {
      const code = (error as { code?: string })?.code;
      this.fail(this.firebaseErrorMessage(error), this.fieldForAuthError(code));
    } finally {
      this.loading.set(false);
    }
  }

  async resetPassword(): Promise<void> {
    if (this.loading() || this.resetLoading()) return;
    this.resetFeedback();
    const email = this.email.trim();
    if (!email) {
      this.fail('Enter your email address first, then choose Forgot password.', 'login-email');
      return;
    }
    if (!isAllowedEmail(email)) {
      this.fail('Enter a valid email address.', 'login-email');
      return;
    }
    this.resetLoading.set(true);
    try {
      await this.auth.resetPassword(email);
      this.notice.set(
        `Password reset email sent to ${email}. Check your inbox and follow the link to choose a new password.`
      );
    } catch (error) {
      const code = (error as { code?: string })?.code;
      this.fail(this.firebaseErrorMessage(error), this.fieldForAuthError(code));
    } finally {
      this.resetLoading.set(false);
    }
  }

  private returnToSignInWithNotice(message: string): void {
    this.registrationRole.set(null);
    this.password = '';
    this.confirmPassword = '';
    this.showPassword.set(false);
    this.showConfirmPassword.set(false);
    this.isRegistering.set(false);
    this.notice.set(message);
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { mode: null },
      queryParamsHandling: 'merge',
      replaceUrl: true
    });
  }

  private resetFeedback(): void {
    this.error.set('');
    this.errorField.set(null);
    this.notice.set('');
    this.capsLock.set(false);
  }

  private fail(message: string, fieldId?: string): void {
    this.notice.set('');
    this.error.set(message);
    this.errorField.set(fieldId ?? null);
    if (!fieldId) return;
    setTimeout(() => {
      const field = document.getElementById(fieldId);
      if (!field) return;
      const rect = field.getBoundingClientRect();
      field.focus({ preventScroll: true });
      if (rect.top < 16 || rect.bottom > window.innerHeight - 16) {
        field.scrollIntoView({ block: 'center', behavior: 'smooth' });
      }
    });
  }

  private fieldForAuthError(code: string | undefined): string | undefined {
    if (!code) return undefined;
    if (
      code === 'auth/invalid-credential'
      || code === 'auth/wrong-password'
      || code === 'auth/user-not-found'
      || code === 'auth/weak-password'
    ) {
      return 'login-password';
    }
    if (
      code === 'auth/email-already-in-use'
      || code === 'auth/invalid-email'
      || code === 'spms/invalid-email'
    ) {
      return 'login-email';
    }
    return undefined;
  }

  private firebaseErrorMessage(error: unknown): string {
    const code = (error as { code?: string })?.code;
    if (code === 'spms/invalid-email') return 'Enter a valid email address.';
    if (code === 'spms/account-pending') return 'Your adviser account is awaiting administrator approval.';
    if (code === 'spms/account-rejected') return 'Your adviser account request was not approved. Contact an administrator for assistance.';
    if (code === 'spms/account-disabled') return 'This account has been disabled. Contact an administrator.';
    if (code === 'spms/registration-closed') return 'Student registration is currently closed. Contact an administrator.';
    if (code === 'auth/invalid-credential' || code === 'auth/wrong-password' || code === 'auth/user-not-found') {
      return 'Email or password is incorrect.';
    }
    if (code === 'auth/email-already-in-use') return 'An account already uses this email.';
    if (code === 'auth/weak-password') return 'Use a stronger password with at least 6 characters.';
    if (code === 'auth/invalid-email') return 'Enter a valid email address.';
    if (code === 'auth/operation-not-allowed') return 'Enable Email/Password sign-in in Firebase Authentication.';
    if (code === 'permission-denied' || code === 'firestore/permission-denied') {
      return 'Firebase access was denied. Check Firestore Security Rules.';
    }
    return 'Firebase could not complete the request. Check the Firebase project setup and try again.';
  }
}
