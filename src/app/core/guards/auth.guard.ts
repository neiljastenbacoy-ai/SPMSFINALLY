import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { AuthService } from '../services/auth.service';

export const authGuard: CanActivateFn = () => {
  const auth = inject(AuthService);
  const router = inject(Router);
  return auth.ready.then(() => {
    if (!auth.isLoggedIn()) return router.createUrlTree(['/welcome']);
    if (auth.emailVerificationRequired()) return router.createUrlTree(['/verify-email']);
    return true;
  });
};
