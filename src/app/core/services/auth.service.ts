import { Injectable, computed, signal } from '@angular/core';
import { Router } from '@angular/router';
import {
  createUserWithEmailAndPassword,
  deleteUser,
  onAuthStateChanged,
  reload,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signOut,
  updateEmail,
  updateProfile,
  type User as FirebaseAuthUser
} from 'firebase/auth';
import { doc, getDoc, onSnapshot, setDoc, updateDoc, writeBatch, type Unsubscribe } from 'firebase/firestore';
import { authorizedContinueHosts, firebaseAuth, firestore } from '../firebase.config';
import { AccountApprovalStatus, User, UserRole } from '../models/models';

type EditableProfile = Pick<User, 'name' | 'email' | 'studentId' | 'yearLevel' | 'program' | 'employeeId' | 'department' | 'academicPosition' | 'specialization' | 'phone' | 'bio' | 'photoUrl'>;

export const isAllowedEmail = (email: string): boolean =>
  /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());

const isAuthorizedContinueOrigin = (origin: string): boolean => {
  try {
    const url = new URL(origin);
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return false;
    return authorizedContinueHosts.includes(url.hostname.toLowerCase());
  } catch {
    return false;
  }
};

export const VERIFICATION_SEND_COOLDOWN_MS = 60_000;
const verificationSentStorageKey = (uid: string): string => `ustp_verification_sent_${uid}`;

const requireAllowedEmail = (email: string): void => {
  if (!isAllowedEmail(email)) {
    throw Object.assign(new Error('Enter a valid email address.'), {
      code: 'spms/invalid-email'
    });
  }
};

const isUserRole = (role: unknown): role is UserRole =>
  role === 'student' || role === 'project_leader' || role === 'adviser' || role === 'admin';

const isAccountApprovalStatus = (status: unknown): status is AccountApprovalStatus =>
  status === 'pending' || status === 'approved' || status === 'rejected';

@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly _user = signal<User | null>(null);
  private readonly _initialized = signal(false);
  private readonly _emailVerified = signal(false);
  private readonly _verificationEmailSent = signal(false);
  private readonly _verificationSentAt = signal(0);
  private readonly _verificationSendError = signal<string | null>(null);
  private profileUnsubscribe: Unsubscribe | null = null;
  private registrationBarrier: Promise<void> | null = null;
  private resolveReady!: () => void;
  readonly user = this._user.asReadonly();
  readonly isLoggedIn = computed(() => !!this._user());
  readonly role = computed(() => this._user()?.role ?? null);
  readonly emailVerified = this._emailVerified.asReadonly();
  readonly verificationEmailSent = this._verificationEmailSent.asReadonly();
  readonly verificationSendError = this._verificationSendError.asReadonly();
  readonly emailVerificationRequired = computed(
    () => !!this._user() && this._user()?.role !== 'admin' && !this._emailVerified()
  );
  readonly initialized = this._initialized.asReadonly();
  readonly ready = new Promise<void>(resolve => {
    this.resolveReady = resolve;
  });

  constructor(private readonly router: Router) {
    onAuthStateChanged(firebaseAuth, firebaseUser => {
      const registration = this.registrationBarrier;
      if (registration) {
        void registration.then(() => this.handleAuthState(firebaseUser));
        return;
      }
      void this.handleAuthState(firebaseUser);
    });
  }

  private async handleAuthState(firebaseUser: FirebaseAuthUser | null): Promise<void> {
    this.profileUnsubscribe?.();
    this.profileUnsubscribe = null;
    try {
      if (!firebaseUser) {
        this._user.set(null);
        this._emailVerified.set(false);
        this._verificationEmailSent.set(false);
        this._verificationSentAt.set(0);
        this._verificationSendError.set(null);
        return;
      }
      if (firebaseAuth.currentUser?.uid !== firebaseUser.uid) return;
      this._emailVerified.set(firebaseUser.emailVerified);
      if (!isAllowedEmail(firebaseUser.email ?? '')) {
        this._user.set(null);
        this._emailVerified.set(false);
        this._verificationSentAt.set(0);
        this._verificationSendError.set(null);
        await signOut(firebaseAuth);
        return;
      }
      const profile = await this.loadProfile(firebaseUser.uid, firebaseUser.email, firebaseUser.displayName);
      if (firebaseAuth.currentUser?.uid !== firebaseUser.uid) return;
      this._emailVerified.set(firebaseUser.emailVerified);
      if (this.accountCannotSignIn(profile)) {
        this._user.set(null);
        this._emailVerified.set(false);
        this._verificationSentAt.set(0);
        this._verificationSendError.set(null);
        await signOut(firebaseAuth);
        return;
      }
      this._user.set(profile);
      this.loadVerificationSentAt(profile.id);
      this.profileUnsubscribe = onSnapshot(
        doc(firestore, 'users', firebaseUser.uid),
        snapshot => {
          if (snapshot.exists() && firebaseAuth.currentUser?.uid === firebaseUser.uid) {
            const updatedProfile = this.mapProfile(
              firebaseUser.uid,
              snapshot.data() as Partial<User>,
              firebaseUser.email,
              firebaseUser.displayName
            );
            if (this.accountCannotSignIn(updatedProfile)) {
              this._user.set(null);
              void signOut(firebaseAuth);
              void this.router.navigate(['/login']);
              return;
            }
            this._user.set(updatedProfile);
          }
        },
        error => console.error('Unable to watch the signed-in user profile.', error)
      );
    } catch (error) {
      this._user.set(null);
      this._emailVerified.set(false);
      this._verificationSentAt.set(0);
      this._verificationSendError.set(null);
      console.error('Unable to load the signed-in user profile from Firestore.', error);
    } finally {
      this._initialized.set(true);
      this.resolveReady();
    }
  }

  async login(email: string, password: string): Promise<void> {
    requireAllowedEmail(email);
    this._verificationEmailSent.set(false);
    this._verificationSendError.set(null);
    const credential = await signInWithEmailAndPassword(firebaseAuth, email.trim(), password);
    this._emailVerified.set(credential.user.emailVerified);
    const profile = await this.loadProfile(
      credential.user.uid,
      credential.user.email,
      credential.user.displayName
    );
    if (this.accountCannotSignIn(profile)) {
      await signOut(firebaseAuth);
      this._emailVerified.set(false);
      if (profile.approvalStatus === 'pending') {
        throw Object.assign(new Error('This adviser account is awaiting administrator approval.'), {
          code: 'spms/account-pending'
        });
      }
      if (profile.approvalStatus === 'rejected') {
        throw Object.assign(new Error('This adviser account request was not approved.'), {
          code: 'spms/account-rejected'
        });
      }
      throw Object.assign(new Error('This account has been disabled by an administrator.'), {
        code: 'spms/account-disabled'
      });
    }
    this._user.set(profile);
    this.loadVerificationSentAt(profile.id);
    if (!credential.user.emailVerified && profile.role !== 'admin') {
      await this.sendVerificationEmailBestEffort();
    }
  }

  async register(
    name: string,
    email: string,
    password: string,
    program?: string,
    role: 'student' | 'adviser' = 'student',
    department?: string,
    studentId?: string,
    yearLevel?: string,
    employeeId?: string,
    academicPosition?: string,
    specialization?: string
  ): Promise<{ status: 'active' | 'pending'; verificationEmailSent: boolean }> {
    requireAllowedEmail(email);
    this._verificationEmailSent.set(false);
    this._verificationSentAt.set(0);
    this._verificationSendError.set(null);
    this._emailVerified.set(false);
    const settings = await getDoc(doc(firestore, 'systemSettings', 'general'));
    if (role === 'student' && settings.exists() && settings.data()['registrationOpen'] === false) {
      throw Object.assign(new Error('Student registration is currently closed.'), {
        code: 'spms/registration-closed'
      });
    }
    const availablePrograms: unknown = settings.data()?.['programs'];
    if (role === 'student' && Array.isArray(availablePrograms)) {
      if (!program || !availablePrograms.some(item => typeof item === 'string' && item === program.trim())) {
        throw new Error('Choose a program currently available for registration.');
      }
    }
    let releaseRegistration!: () => void;
    const registration = new Promise<void>(resolve => { releaseRegistration = resolve; });
    this.registrationBarrier = registration;
    let createdUser: FirebaseAuthUser | null = null;
    let profileCreated = false;
    try {
      const credential = await createUserWithEmailAndPassword(firebaseAuth, email.trim(), password);
      createdUser = credential.user;
      const cleanName = name.trim();
      await updateProfile(credential.user, { displayName: cleanName });
      const user: User = {
        id: credential.user.uid,
        name: cleanName,
        email: credential.user.email ?? email.trim(),
        role,
        avatar: this.initials(cleanName),
        createdAt: new Date().toISOString(),
        isActive: role === 'student',
        approvalStatus: role === 'adviser' ? 'pending' : 'approved',
        program: role === 'student' ? (program ?? '') : undefined,
        department: role === 'adviser' ? (department?.trim() ?? '') : undefined,
        studentId: role === 'student' ? (studentId?.trim() || undefined) : undefined,
        yearLevel: role === 'student' ? (yearLevel?.trim() || undefined) : undefined,
        employeeId: role === 'adviser' ? (employeeId?.trim() || undefined) : undefined,
        academicPosition: role === 'adviser' ? (academicPosition?.trim() || undefined) : undefined,
        specialization: role === 'adviser' ? (specialization?.trim() || undefined) : undefined
      };
      const batch = writeBatch(firestore);
      batch.set(doc(firestore, 'users', user.id), user);
      batch.set(doc(firestore, 'teamDirectory', user.id), this.toDirectoryEntry(user));
      await batch.commit();
      profileCreated = true;
      this._emailVerified.set(credential.user.emailVerified);
      await this.sendVerificationEmailBestEffort();
      const verificationEmailSent = this._verificationEmailSent();

      if (role === 'adviser') {
        this._user.set(null);
        await signOut(firebaseAuth);
        return { status: 'pending', verificationEmailSent };
      }

      this._user.set(user);
      return { status: 'active', verificationEmailSent };
    } catch (error) {
      this._user.set(null);
      if (createdUser && !profileCreated && firebaseAuth.currentUser?.uid === createdUser.uid) {
        try {
          await deleteUser(createdUser);
        } catch (cleanupError) {
          console.error('Unable to remove the incomplete Firebase account after registration failed.', cleanupError);
          await signOut(firebaseAuth);
        }
      }
      throw error;
    } finally {
      this.registrationBarrier = null;
      releaseRegistration();
    }
  }

  async updateManagedUserProfile(
    userId: string,
    changes: Pick<User, 'name' | 'email' | 'role'> &
      Partial<Pick<User, 'studentId' | 'department' | 'program' | 'phone'>>
  ): Promise<void> {
    requireAllowedEmail(changes.email);
    const updated = {
      ...changes,
      name: changes.name.trim(),
      email: changes.email.trim()
    };
    await Promise.all([
      updateDoc(doc(firestore, 'users', userId), updated),
      setDoc(doc(firestore, 'teamDirectory', userId), {
        ...updated
      }, { merge: true })
    ]);
  }

  async resetPassword(email: string): Promise<void> {
    requireAllowedEmail(email);
    await sendPasswordResetEmail(firebaseAuth, email.trim());
  }

  verificationCooldownRemaining(): number {
    const sentAt = this._verificationSentAt();
    if (!sentAt) return 0;
    const remainingMs = sentAt + VERIFICATION_SEND_COOLDOWN_MS - Date.now();
    return remainingMs > 0 ? Math.ceil(remainingMs / 1000) : 0;
  }

  async sendVerificationEmail(): Promise<void> {
    const firebaseUser = firebaseAuth.currentUser;
    if (!firebaseUser) {
      throw Object.assign(new Error('Sign in again to send a verification email.'), {
        code: 'spms/not-signed-in'
      });
    }
    if (firebaseUser.emailVerified) {
      this._emailVerified.set(true);
      this._verificationEmailSent.set(false);
      this._verificationSendError.set(null);
      return;
    }
    const remaining = this.verificationCooldownRemaining();
    if (remaining > 0) {
      throw Object.assign(
        new Error(`Wait ${remaining} seconds before requesting another verification email.`),
        { code: 'spms/verification-cooldown', remainingSeconds: remaining }
      );
    }
    await this.sendVerificationMessage(firebaseUser);
    this.recordVerificationSent(firebaseUser.uid);
    this._verificationEmailSent.set(true);
  }

  async refreshEmailVerification(): Promise<boolean> {
    const firebaseUser = firebaseAuth.currentUser;
    if (!firebaseUser) return false;
    await reload(firebaseUser);
    const verified = firebaseAuth.currentUser?.emailVerified ?? firebaseUser.emailVerified;
    this._emailVerified.set(verified);
    if (verified) {
      this._verificationEmailSent.set(false);
      this._verificationSendError.set(null);
      this.clearVerificationSent(firebaseUser.uid);
      try {
        await firebaseUser.getIdToken(true);
      } catch (error) {
        console.warn('Unable to refresh the sign-in token after email verification.', error);
      }
    }
    return verified;
  }

  async logout(): Promise<void> {
    await signOut(firebaseAuth);
    this._user.set(null);
    this._emailVerified.set(false);
    this._verificationEmailSent.set(false);
    this._verificationSentAt.set(0);
    this._verificationSendError.set(null);
    await this.router.navigate(['/login']);
  }

  async updateProfile(changes: Partial<EditableProfile>): Promise<void> {
    const current = this._user();
    const firebaseUser = firebaseAuth.currentUser;
    if (!current || !firebaseUser) throw new Error('You must be signed in to update your profile.');

    const patch: Partial<EditableProfile> = { ...changes };
    const emailChanged = !!patch.email && patch.email !== firebaseUser.email;
    if (patch.email !== undefined) requireAllowedEmail(patch.email);
    if (emailChanged) {
      await updateEmail(firebaseUser, patch.email!.trim());
      this._emailVerified.set(firebaseUser.emailVerified);
      this.clearVerificationSent(firebaseUser.uid);
      this._verificationEmailSent.set(false);
      if (!firebaseUser.emailVerified) {
        await this.sendVerificationEmailBestEffort(true);
      }
    }

    if (patch.name) {
      await updateProfile(firebaseUser, { displayName: patch.name.trim() });
    }

    const profilePatch = Object.fromEntries(
      Object.entries(patch).map(([key, value]) => [key, value ?? ''])
    );
    const updatedUser = { ...current, ...patch };
    await Promise.all([
      updateDoc(doc(firestore, 'users', current.id), profilePatch),
      setDoc(doc(firestore, 'teamDirectory', current.id), this.toDirectoryEntry(updatedUser), { merge: true })
    ]);
    this._emailVerified.set(firebaseUser.emailVerified);
    this._user.set(updatedUser);
  }

  hasRole(...roles: UserRole[]): boolean {
    const currentRole = this.role();
    return currentRole ? roles.includes(currentRole) : false;
  }

  private async sendVerificationEmailBestEffort(force = false): Promise<void> {
    const firebaseUser = firebaseAuth.currentUser;
    if (!firebaseUser || firebaseUser.emailVerified) return;
    if (!force && this.verificationCooldownRemaining() > 0) {
      this._verificationEmailSent.set(true);
      return;
    }
    try {
      await this.sendVerificationMessage(firebaseUser);
      this.recordVerificationSent(firebaseUser.uid);
      this._verificationEmailSent.set(true);
    } catch (error) {
      this._verificationEmailSent.set(false);
      this._verificationSendError.set((error as { code?: string })?.code ?? 'auth/internal-error');
      console.error('Unable to send the email verification message.', error);
    }
  }

  private loadVerificationSentAt(uid: string): void {
    let stored = 0;
    try {
      const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(verificationSentStorageKey(uid)) : null;
      const parsed = raw ? Number(raw) : 0;
      if (Number.isFinite(parsed) && parsed > 0) stored = parsed;
    } catch {
      stored = 0;
    }
    this._verificationSentAt.set(stored);
    this._verificationEmailSent.set(!!stored && stored + VERIFICATION_SEND_COOLDOWN_MS > Date.now());
  }

  private recordVerificationSent(uid: string): void {
    const now = Date.now();
    this._verificationSentAt.set(now);
    this._verificationSendError.set(null);
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(verificationSentStorageKey(uid), String(now));
      }
    } catch {
      // Storage can be unavailable in private browsing; cooldown still applies in memory.
    }
  }

  private clearVerificationSent(uid: string): void {
    this._verificationSentAt.set(0);
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.removeItem(verificationSentStorageKey(uid));
      }
    } catch {
      // Ignore storage failures.
    }
  }

  private async sendVerificationMessage(firebaseUser: FirebaseAuthUser): Promise<void> {
    const origin = typeof window !== 'undefined' ? window.location.origin : '';
    if (isAuthorizedContinueOrigin(origin)) {
      // Only an allowlisted origin may be used in continueUrl. Sending an
      // unlisted origin fails with UNAUTHORIZED_DOMAIN and still consumes
      // Firebase's one-per-minute send quota, which would make any immediate
      // retry fail with TOO_MANY_ATTEMPTS_TRY_LATER.
      await sendEmailVerification(firebaseUser, {
        url: `${origin}/verify-email?verified=1`
      });
      return;
    }
    await sendEmailVerification(firebaseUser);
  }

  private async loadProfile(uid: string, email: string | null, displayName: string | null): Promise<User> {
    const userRef = doc(firestore, 'users', uid);
    const snapshot = await getDoc(userRef);
    if (snapshot.exists()) {
      return this.mapProfile(uid, snapshot.data() as Partial<User>, email, displayName);
    }

    const user: User = {
      id: uid,
      name: displayName ?? email?.split('@')[0] ?? 'SPMS User',
      email: email ?? '',
      role: 'student',
      createdAt: new Date().toISOString(),
      isActive: true,
      approvalStatus: 'approved'
    };
    await Promise.all([
      setDoc(userRef, user),
      setDoc(doc(firestore, 'teamDirectory', uid), this.toDirectoryEntry(user))
    ]);
    return user;
  }

  private mapProfile(
    uid: string,
    profile: Partial<User>,
    email: string | null,
    displayName: string | null
  ): User {
    const name = profile.name ?? displayName ?? email?.split('@')[0] ?? 'SPMS User';
    return {
      id: uid,
      name,
      email: profile.email ?? email ?? '',
      role: isUserRole(profile.role) ? profile.role : 'student',
      isActive: profile.isActive !== false,
      approvalStatus: isAccountApprovalStatus(profile.approvalStatus) ? profile.approvalStatus : undefined,
      avatar: profile.avatar ?? this.initials(name),
      studentId: profile.studentId,
      department: profile.department,
      yearLevel: profile.yearLevel,
      employeeId: profile.employeeId,
      academicPosition: profile.academicPosition,
      specialization: profile.specialization,
      phone: profile.phone,
      bio: profile.bio,
      photoUrl: profile.photoUrl,
      program: profile.program,
      createdAt: profile.createdAt
    };
  }

  private toDirectoryEntry(user: User): Pick<User, 'id' | 'name' | 'email' | 'role' | 'avatar' | 'photoUrl' | 'isActive' | 'approvalStatus' | 'program' | 'studentId' | 'yearLevel' | 'department' | 'employeeId' | 'academicPosition' | 'specialization' | 'createdAt'> {
    const entry: Pick<User, 'id' | 'name' | 'email' | 'role' | 'avatar' | 'photoUrl' | 'isActive' | 'approvalStatus' | 'program' | 'studentId' | 'yearLevel' | 'department' | 'employeeId' | 'academicPosition' | 'specialization' | 'createdAt'> = {
      id: user.id,
      name: user.name,
      email: user.email,
      role: user.role,
      isActive: user.isActive !== false,
      approvalStatus: user.approvalStatus ?? 'approved',
      program: user.program ?? '',
      studentId: user.studentId ?? '',
      yearLevel: user.yearLevel ?? '',
      department: user.department ?? '',
      employeeId: user.employeeId ?? '',
      academicPosition: user.academicPosition ?? '',
      specialization: user.specialization ?? ''
    };
    if (user.avatar) entry.avatar = user.avatar;
    if (user.createdAt) entry.createdAt = user.createdAt;
    entry.photoUrl = user.photoUrl ?? '';
    return entry;
  }

  private accountCannotSignIn(user: User): boolean {
    return user.isActive === false
      || user.approvalStatus === 'pending'
      || user.approvalStatus === 'rejected';
  }

  private initials(name: string): string {
    return name.split(' ').filter(Boolean).map(part => part[0]).slice(0, 2).join('').toUpperCase();
  }
}
