# SPMS — Student Project Management System

Web-based academic project management for students, project leaders, advisers, and administrators.

## Features (from proposal)

- **Account & Authentication** — login, roles (Student, Project Leader, Adviser, Admin), adviser registration approvals, and email verification
- **Project Management** — create/manage projects, members
- **Task Management** — assign, track status, complete tasks
- **Workload Monitoring** — compare assigned load among members
- **Contribution Tracking** — completed tasks, assigned work, files, and recorded project activity
- **Deadline Monitoring** — upcoming deadlines list
- **File Management** — shared Firestore uploads and downloads, with a 5 MiB per-file limit
- **Adviser Monitoring** — progress updates and persisted feedback
- **Administration** — account access, role management, academic settings, registration control, and audit history
- **RBAC** — role-aware routes, data queries, and Firebase security rules

## UI/UX

Responsive SPMS dashboard with project and task summaries, workload, upcoming deadlines, and recent activity.

## Role workflows

- **Student:** open assigned projects and tasks, update task status, check deadlines and contribution records, and upload project files.
- **Project Leader:** create projects, add student members, assign advisers, create dated tasks, and review workload and participation.
- **Instructor / Adviser:** submit a registration application for administrator approval, then open assigned projects, monitor progress, review participation and project files, and leave persistent feedback.
- **Administrator:** manage roles and account access, configure the academic period and registration availability, and review audit records.

## Stack

- Angular 19 (standalone components, signals)
- TypeScript
- Firebase Authentication
- Cloud Firestore
- IndexedDB for accessing and migrating older browser-local uploads
- SCSS

## Firebase setup

1. In Firebase Console, enable Email/Password Authentication and create a Firestore database.
2. Deploy the included Firestore rules from this directory with `firebase deploy --only firestore:rules`.
3. The web app client configuration is in `src/app/core/firebase.config.ts`. Firebase web API keys are public identifiers; secure access with the deployed rules.
4. Student registrations are active immediately. Adviser registrations stay pending and cannot sign in until an administrator approves them from the Admin Overview. To bootstrap the first administrator, create a student account, then set `role` to `admin`, `approvalStatus` to `approved`, and `isActive` to `true` in both `users/{uid}` and `teamDirectory/{uid}` in Firestore.

Projects, tasks, profiles, directory entries, activities, system settings, and audit records are stored in Firestore. Profile photos are resized and stored in the user's Firestore profile. Project file metadata and contents are stored in Firestore, and authorized members of the project can view and download them. Each file is limited to 5 MiB and stored as 512 KiB chunks to stay within Firestore's per-document size limit; uploads and downloads use Firestore quota. Older files saved in a browser's IndexedDB remain available to that account on that browser and can be shared from the File Management page if they are within the size limit. No Firebase Storage bucket is used.

The Firebase CLI must be signed into an account that can access the configured project (`spms-914c4`) before deploying Firestore rules.

## Email verification

- New student and adviser registrations receive a Firebase Authentication verification email automatically; unverified sign-ins resend a link and open the `/verify-email` screen.
- Unverified accounts (including existing accounts created before this flow) stay on `/verify-email`, where they can resend the link, check verification status (`reload` + token refresh), or sign out. Changing the profile email resets verification and returns the user to that screen. Accounts with the `admin` role are exempt from this client-side gate and are not auto-sent verification links, so an unverified administrator can still sign in and approve accounts.
- Verification emails link back to `/verify-email?verified=1` only when the app is opened from a host listed in `authorizedContinueHosts` (`src/app/core/firebase.config.ts`): `localhost`, `<projectId>.firebaseapp.com`, `<projectId>.web.app`, and custom/deployed domains such as `spmsfinally.vercel.app` that are also allowlisted under Firebase Console → Authentication → Settings → Authorized domains. On any other origin the email is sent without a `continueUrl`, so it still delivers; the user opens the link and confirms with the check button on `/verify-email`.
- An email request with an unauthorized `continueUrl` fails with `UNAUTHORIZED_DOMAIN` and still consumes Firebase's per-account send quota, causing an immediate retry to fail with `TOO_MANY_ATTEMPTS_TRY_LATER`. The client therefore checks the host before sending and never retries immediately after a continue-URL error. Sends are rate-limited to one per account per minute (persisted in `localStorage`), so signing in repeatedly or reloading does not trigger Firebase's send limit. If an automatic or manual send fails, the `/verify-email` screen shows the reason and keeps the resend button available once the cooldown ends.
- Verification messages use Firebase Authentication's built-in email service, so they arrive from `noreply@spms-914c4.firebaseapp.com`. If users cannot find them, check spam/junk and make sure the account's email address is valid. For more reliable inbox delivery, configure custom SMTP or a verified custom email domain in Firebase Console → Authentication → Templates → Email address verification.
- Firestore rules intentionally do not require `email_verified` yet, so existing accounts created before this flow can still sign in and verify through the screen. Once active accounts have rolled through verification, add `request.auth.token.email_verified == true` to `signedIn()` and `activeUser()` in `firestore.rules` and deploy the rules to enforce verified email at the database layer.

## Run

```bash
npm install
npm start
```

Open http://localhost:4200 and register or sign in with a Firebase account.

## Structure

```
src/app/
  core/          models, auth, data services, guards
  layout/        shell (sidebar + topbar)
  features/
    auth/        login
    dashboard/   main dashboard (matches UI)
    projects/    project list + create
    tasks/       task table
    workload/    workload cards
    contributions/
    deadlines/
    files/
    adviser/
    admin/
```
