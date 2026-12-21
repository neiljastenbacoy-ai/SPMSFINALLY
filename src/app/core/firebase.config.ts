import { initializeApp } from 'firebase/app';
import { getAuth } from 'firebase/auth';
import { initializeFirestore } from 'firebase/firestore';

const firebaseApp = initializeApp({
  apiKey: 'AIzaSyA5m8W2KQ2cenQKmgw24r0JmdXvEDRTf7s',
  authDomain: 'spms-914c4.firebaseapp.com',
  projectId: 'spms-914c4',
  messagingSenderId: '931168210710',
  appId: '1:931168210710:web:d3558df842a528d54c0a37',
  measurementId: 'G-JLJK0B8SVD'
});

export { firebaseApp };
export const firebaseAuth = getAuth(firebaseApp);
// `ignoreUndefinedProperties` lets optional fields (deadline, adviser, due time)
// be absent without Firestore rejecting the whole write.
export const firestore = initializeFirestore(firebaseApp, { ignoreUndefinedProperties: true });

// Hosts that Firebase Authentication accepts in a verification email's
// `continueUrl`. Custom/deployed origins must also be allowlisted in
// Firebase Console → Authentication → Settings → Authorized domains.
export const authorizedContinueHosts: readonly string[] = [
  'localhost',
  firebaseApp.options.authDomain,
  firebaseApp.options.projectId ? `${firebaseApp.options.projectId}.firebaseapp.com` : undefined,
  firebaseApp.options.projectId ? `${firebaseApp.options.projectId}.web.app` : undefined,
  'spmsfinally.vercel.app'
]
  .filter((host): host is string => typeof host === 'string' && host.length > 0)
  .map(host => host.toLowerCase());
