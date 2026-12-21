import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { AuthService } from '../services/auth.service';

export const emailVerificationGuard: CanActivateFn = () => {
  const auth = inject(AuthService);
  const router = inject(Router);

  return auth.ready.then(() => {
    if (!auth.isLoggedIn()) return router.createUrlTree(['/login']);
    if (!auth.emailVerificationRequired()) return router.createUrlTree(['/dashboard']);
    return true;
  });
};
