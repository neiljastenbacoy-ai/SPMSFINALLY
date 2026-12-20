import { Component, effect, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { DataService, MIN_ADMIN_PROMOTION_REASON } from '../../core/services/data.service';
import { AuthService } from '../../core/services/auth.service';
import { ProgramCatalogService } from '../../core/services/program-catalog.service';
import { ModalDialogDirective } from '../../core/directives/modal-dialog.directive';
import { ProjectStatus, SystemSettings, TaskStatus, User, UserRole } from '../../core/models/models';

type AdminSection = 'accounts' | 'programs' | 'settings' | 'audit' | 'reports';
type AccountGroup = 'students' | 'instructors' | 'administrators' | 'all';

@Component({
  selector: 'app-admin',
  standalone: true,
  imports: [CommonModule, FormsModule, ModalDialogDirective],
  template: `
    <header class="page-head">
      <div>
        <p class="eyebrow">{{ section() === 'reports' ? 'WORKSPACE INSIGHTS' : 'ADMIN MANAGEMENT' }}</p>
        <h1>{{ sectionTitle() }}</h1>
      </div>
      <span class="admin-chip">Administrator</span>
    </header>

    @if (message()) {
      <div class="notice" [class.error]="messageIsError()" role="status">{{ message() }}</div>
    }

    @if (memberFilter()) {
      <div class="context-filter">
        <span>Showing account {{ memberName(memberFilter()) }}</span>
        <button type="button" (click)="clearMemberFilter()">Show all accounts</button>
      </div>
    }

    @if (section() === 'accounts') {
      <section class="section-card">
        <div class="section-head">
          <div>
            <h2>User accounts</h2>
          </div>
          <div class="filters">
            <input type="search" [(ngModel)]="search" placeholder="Search name or email" aria-label="Search users" />
          </div>
        </div>

        <div class="account-type-tabs" role="group" aria-label="Filter accounts by type">
          <button type="button" [class.active]="accountGroup() === 'students'" [attr.aria-pressed]="accountGroup() === 'students'" (click)="accountGroup.set('students')">
            Students <span>{{ accountCount('students') }}</span>
          </button>
          <button type="button" [class.active]="accountGroup() === 'instructors'" [attr.aria-pressed]="accountGroup() === 'instructors'" (click)="accountGroup.set('instructors')">
            Instructors <span>{{ accountCount('instructors') }}</span>
          </button>
          <button type="button" [class.active]="accountGroup() === 'administrators'" [attr.aria-pressed]="accountGroup() === 'administrators'" (click)="accountGroup.set('administrators')">
            Administrators <span>{{ accountCount('administrators') }}</span>
          </button>
          <button type="button" [class.active]="accountGroup() === 'all'" [attr.aria-pressed]="accountGroup() === 'all'" (click)="accountGroup.set('all')">
            All accounts <span>{{ accountCount('all') }}</span>
          </button>
        </div>

        <div class="table-wrap">
          <table>
            <thead>
              <tr><th>User</th><th>Email</th><th>Role</th><th>Access</th><th>Control</th></tr>
            </thead>
            <tbody>
              @for (user of filteredTeam(); track user.id) {
                <tr>
                  <td>
                    <div class="user-cell">
                      @if (user.photoUrl) { <img class="avatar" [src]="user.photoUrl" alt="" /> }
                      @else { <span class="avatar initials">{{ initials(user.name) }}</span> }
                      <span><strong>{{ user.name }}</strong><small>{{ user.id === auth.user()?.id ? 'You' : user.studentId || user.employeeId || 'SPMS account' }}</small></span>
                    </div>
                  </td>
                  <td class="muted">{{ user.email }}</td>
                  <td>
                    <select class="role-select" [ngModel]="roleValue(user)" [attr.data-role-user]="user.id"
                      [disabled]="savingUserId() === user.id || user.id === auth.user()?.id || user.approvalStatus === 'pending' || user.approvalStatus === 'rejected'"
                      (ngModelChange)="requestRole(user, $event)">
                      <option value="student">Student</option>
                      <option value="project_leader">Project Leader</option>
                      <option value="adviser">Instructor / Adviser</option>
                      <option value="admin" [disabled]="user.id === auth.user()?.id">Administrator</option>
                    </select>
                  </td>
                  <td><span class="state"
                    [class.disabled]="user.isActive === false && user.approvalStatus !== 'pending'"
                    [class.pending]="user.approvalStatus === 'pending'">
                    {{ user.approvalStatus === 'pending' ? 'Pending approval' : user.approvalStatus === 'rejected' ? 'Request rejected' : user.isActive === false ? 'Disabled' : 'Active' }}
                  </span></td>
                  <td>
                    <div class="account-actions">
                      <button class="access-button" type="button" (click)="openEdit(user)">Edit</button>
                      <button class="access-button" type="button"
                        [disabled]="savingUserId() === user.id || user.id === auth.user()?.id || user.approvalStatus === 'pending'"
                        (click)="setActive(user.id, user.isActive === false)">
                        {{ user.approvalStatus === 'pending' ? 'Review on dashboard' : user.isActive === false ? 'Enable' : 'Disable' }}
                      </button>
                    </div>
                  </td>
                </tr>
              } @empty {
                <tr><td class="empty" colspan="5">No users match this search.</td></tr>
              }
            </tbody>
          </table>
        </div>
      </section>
    }

    @if (section() === 'programs') {
      <section class="section-card">
        <div class="section-head">
          <div>
            <h2>Program management</h2>
            <p>Add programs available to student accounts.</p>
          </div>
        </div>
        <form class="program-form" (ngSubmit)="addProgram()">
          <label for="new-program">Program name</label>
          <div>
            <input id="new-program" name="newProgram" [(ngModel)]="newProgram" maxlength="100" placeholder="Enter a program name" required />
            <button type="submit" [disabled]="savingPrograms()">{{ savingPrograms() ? 'Saving…' : 'Add program' }}</button>
          </div>
        </form>
        <p class="program-note">Programs assigned to student accounts cannot be removed.</p>
        <ul class="program-list">
          @for (program of programCatalog.programs(); track program) {
            <li>
              <span><strong>{{ program }}</strong><small>{{ programUserCount(program) }} student accounts</small></span>
              <button type="button" class="access-button" (click)="removeProgram(program)"
                [disabled]="savingPrograms() || programCatalog.programs().length <= 1 || programUserCount(program) > 0">
                Remove
              </button>
            </li>
          } @empty {
            <li class="empty">No programs configured.</li>
          }
        </ul>
      </section>
    }

    @if (section() === 'settings') {
      <section class="section-card settings-card">
        <div class="section-head">
          <div>
            <h2>General settings</h2>
          </div>
        </div>
        <form (ngSubmit)="saveSettings()" class="settings-form">
          <label>
            Academic year
            <input name="academicYear" [(ngModel)]="settingsForm.academicYear" maxlength="40" placeholder="2026–2027" required />
          </label>
          <label>
            Current semester
            <select name="semester" [(ngModel)]="settingsForm.semester" required>
              <option value="">Select a semester</option>
              <option value="First Semester">First Semester</option>
              <option value="Second Semester">Second Semester</option>
              <option value="Summer">Summer</option>
            </select>
          </label>
          <label class="toggle-row">
            <span><strong>Student registration</strong><small>Allow new student accounts to register.</small></span>
            <input type="checkbox" name="registrationOpen" [(ngModel)]="settingsForm.registrationOpen" />
          </label>
          <div class="settings-footer">
            <span>Changes are recorded in the audit log.</span>
            <button type="submit" [disabled]="savingSettings()">Save settings</button>
          </div>
        </form>
      </section>
    }

    @if (section() === 'reports') {
      <section class="section-card">
        <div class="section-head">
          <div>
            <h2>Reports &amp; analytics</h2>
            <p>Current project, task, and account totals.</p>
          </div>
        </div>
        <div class="report-grid">
          <article><span>Total projects</span><strong>{{ data.projects().length }}</strong></article>
          <article><span>Projects in progress</span><strong>{{ projectCount('ongoing') }}</strong></article>
          <article><span>Tasks completed</span><strong>{{ taskCount('completed') }}</strong></article>
          <article><span>Student accounts</span><strong>{{ accountCount('students') }}</strong></article>
        </div>
        <div class="report-breakdown">
          <section>
            <h3>Project status</h3>
            <p><span>In progress</span><strong>{{ projectCount('ongoing') }}</strong></p>
            <p><span>On hold</span><strong>{{ projectCount('on_hold') }}</strong></p>
            <p><span>Completed</span><strong>{{ projectCount('completed') }}</strong></p>
            <p><span>Overdue</span><strong>{{ projectCount('overdue') }}</strong></p>
          </section>
          <section>
            <h3>Task status</h3>
            <p><span>To do</span><strong>{{ taskCount('todo') }}</strong></p>
            <p><span>In progress</span><strong>{{ taskCount('in_progress') }}</strong></p>
            <p><span>Completed</span><strong>{{ taskCount('completed') }}</strong></p>
            <p><span>Overdue</span><strong>{{ taskCount('overdue') }}</strong></p>
          </section>
        </div>
      </section>
    }

    @if (section() === 'audit') {
      <section class="section-card">
        <div class="section-head">
          <div>
            <h2>Audit history</h2>
          </div>
          <span class="retention">Latest {{ data.auditLogs().length }} records</span>
        </div>
        <div class="audit-list">
          @for (record of data.auditLogs(); track record.id) {
            <article class="audit-row">
              <span class="audit-icon">↗</span>
              <div class="audit-copy">
                <strong>{{ record.details }}</strong>
                <span>{{ actionLabel(record.action) }}{{ record.targetName ? ' · ' + record.targetName : '' }}</span>
              </div>
              <div class="audit-meta"><strong>{{ record.actorName }}</strong><time>{{ formatDate(record.createdAt) }}</time></div>
            </article>
          } @empty {
            <div class="empty-state"><strong>No audit events</strong></div>
          }
        </div>
      </section>
      <section class="section-card project-audit">
        <div class="section-head">
          <div><h2>Recent project activity</h2></div>
        </div>
        <div class="audit-list">
          @for (activity of recentActivities(); track activity.id) {
            <article class="audit-row">
              <span class="audit-icon">•</span>
              <div class="audit-copy"><strong>{{ activity.message }}</strong><span>{{ activityLabel(activity.type) }}</span></div>
              <div class="audit-meta"><time>{{ formatDate(activity.createdAt) }}</time></div>
            </article>
          } @empty {
            <div class="empty-state"><strong>No project activity yet</strong><span>Task status and file actions will be listed here.</span></div>
          }
        </div>
      </section>
    }

    @if (accountModal()) {
      <dialog appModal class="modal modal-sm account-modal" [modalDismissible]="!savingAccount()"
        (dismissed)="closeAccountModal()" role="dialog" aria-modal="true" aria-labelledby="account-modal-title">
        <form class="modal-shell" (ngSubmit)="saveAccount()">
          <header class="modal-head">
            <div class="modal-heading">
              <h2 id="account-modal-title">Edit account</h2>
              <p class="modal-sub">Update profile details. Change the account role in the Role column.</p>
            </div>
            <button class="modal-close" type="button" (click)="closeAccountModal()" [disabled]="savingAccount()" aria-label="Close edit account">
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 18 18 6M6 6l12 12" /></svg>
            </button>
          </header>
          <div class="modal-body account-body">
            <label>Full name
              <input [(ngModel)]="accountForm.name" name="accountName" maxlength="120" autocomplete="name" required autofocus [disabled]="savingAccount()" />
            </label>
            <div class="modal-readonly">
              <span>Email</span>
              <strong>{{ accountForm.email }}</strong>
            </div>
            @if (accountForm.role === 'student' || accountForm.role === 'project_leader') {
              <label>Student ID
                <input [(ngModel)]="accountForm.studentId" name="accountStudentId" maxlength="40" [disabled]="savingAccount()" />
              </label>
              <label>Program
                <select [(ngModel)]="accountForm.program" name="accountProgram" [disabled]="savingAccount()">
                  <option value="">Select a program</option>
                  @for (program of programCatalog.programs(); track program) {
                    <option [value]="program">{{ program }}</option>
                  }
                </select>
              </label>
            }
            @if (confirmError()) { <div class="notice error" role="alert">{{ confirmError() }}</div> }
          </div>
          <footer class="modal-actions">
            <button type="button" class="btn-ghost cancel" (click)="closeAccountModal()" [disabled]="savingAccount()">Cancel</button>
            <button type="submit" class="btn-primary save" [disabled]="savingAccount()">{{ savingAccount() ? 'Saving…' : 'Save changes' }}</button>
          </footer>
        </form>
      </dialog>
    }

    @if (pendingRole(); as pending) {
      <dialog appModal class="modal grant-modal" [modalDismissible]="savingUserId() !== pending.user.id"
        (dismissed)="cancelAdminGrant()" role="dialog" aria-modal="true" aria-labelledby="grant-title">
        <form class="modal-shell" (ngSubmit)="confirmAdminGrant()">
          <header class="modal-head">
            <div class="modal-heading">
              <h2 id="grant-title">Grant administrator access</h2>
              <p class="modal-sub">{{ pending.user.name }} · {{ pending.user.email }}</p>
            </div>
            <button class="modal-close" type="button" (click)="cancelAdminGrant()" [disabled]="savingUserId() === pending.user.id" aria-label="Close grant administrator access">
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 18 18 6M6 6l12 12" /></svg>
            </button>
          </header>
          <div class="modal-body grant-body">
            <p class="modal-warn">Administrators can change every role, disable any account, and read the full audit log. This is not reversible by anyone but another administrator.</p>
            <label>Justification
              <textarea [(ngModel)]="roleReason" name="roleReason" rows="3" maxlength="500" autofocus [disabled]="savingUserId() === pending.user.id" placeholder="Why does this person need administrator access?"></textarea>
            </label>
            <label>Type <code>{{ confirmWord }}</code> to confirm
              <input [(ngModel)]="confirmPhrase" name="confirmPhrase" autocomplete="off" spellcheck="false" [disabled]="savingUserId() === pending.user.id" />
            </label>
            @if (confirmError()) { <div class="notice error" role="alert">{{ confirmError() }}</div> }
          </div>
          <footer class="modal-actions">
            <button type="button" class="btn-ghost cancel" [disabled]="savingUserId() === pending.user.id" (click)="cancelAdminGrant()">Cancel</button>
            <button type="submit" class="btn-danger danger" [disabled]="savingUserId() === pending.user.id">
              {{ savingUserId() === pending.user.id ? 'Granting…' : 'Grant access' }}
            </button>
          </footer>
        </form>
      </dialog>
    }
  `,
  styles: [`
    :host { display:block; --admin-surface:var(--surface); --admin-text:var(--text); --admin-muted:var(--muted); --admin-border:var(--border); }
    .page-head,.section-head { display:flex; align-items:flex-start; justify-content:space-between; gap:1rem; }
    .page-head { margin-bottom:1.35rem; }
    .eyebrow { margin:0 0 .4rem; color:var(--accent); font-size:.68rem; font-weight:800; letter-spacing:.14em; }
    h1 { margin:0; color:var(--admin-text); font-size:clamp(1.6rem,2.4vw,2rem); letter-spacing:-.04em; }
    .page-head > div > p:last-child,.section-head p { margin:.35rem 0 0; color:var(--admin-muted); font-size:.88rem; }
    .admin-chip,.retention { border:1px solid var(--admin-border); border-radius:999px; padding:.45rem .7rem; color:var(--admin-muted); font-size:.76rem; font-weight:700; white-space:nowrap; }
    .tabs { display:flex; gap:.3rem; padding:.3rem; margin-bottom:1rem; overflow-x:auto; background:var(--admin-surface); border:1px solid var(--admin-border); border-radius:12px; }
    .tabs button { border:0; border-radius:9px; background:transparent; color:var(--admin-muted); padding:.62rem .85rem; font-weight:700; white-space:nowrap; cursor:pointer; }
    .tabs button.active { background:var(--hover,var(--surface-2)); color:var(--admin-text); }
    .tabs span { margin-left:.25rem; color:var(--accent); }
    .account-type-tabs { display:flex; gap:.3rem; margin:.8rem 1rem; padding:.3rem; overflow-x:auto; background:var(--surface-2); border:1px solid var(--admin-border); border-radius:11px; }
    .account-type-tabs button { border:0; border-radius:8px; background:transparent; color:var(--admin-muted); padding:.55rem .75rem; font:inherit; font-size:.76rem; font-weight:700; white-space:nowrap; cursor:pointer; }
    .account-type-tabs button.active { background:var(--admin-surface); color:var(--accent); box-shadow:var(--shadow); }
    .account-type-tabs button span { margin-left:.25rem; color:var(--accent); font-family:var(--font-mono); font-size:.68rem; }
    .notice { margin-bottom:.9rem; padding:.75rem .9rem; border:1px solid var(--border); border-radius:10px; background:var(--surface-2); color:var(--moss); font-size:.82rem; }
    .notice.error { border-color:var(--danger-soft); background:var(--danger-soft); color:var(--danger); }
    .context-filter { display:flex; align-items:center; gap:.65rem; margin:-.3rem 0 1rem; padding:.65rem .8rem; border:1px solid var(--admin-border); border-radius:8px; background:var(--surface-2); color:var(--admin-text); font-size:.78rem; }
    .context-filter button { margin-left:auto; border:0; padding:0; background:transparent; color:var(--accent); font:inherit; font-weight:700; cursor:pointer; }
    .section-card { overflow:hidden; border:1px solid var(--admin-border); border-radius:16px; background:var(--admin-surface); box-shadow:var(--shadow,0 8px 24px rgba(15,23,42,.04)); }
    .section-head { align-items:center; padding:1.15rem 1.25rem; border-bottom:1px solid var(--admin-border); }
    h2 { margin:0; color:var(--admin-text); font-size:1rem; letter-spacing:-.02em; }
    .filters { display:flex; gap:.55rem; }
    .filters .create-button { min-height:40px; border:0; border-radius:9px; background:var(--accent); color:var(--rail-ink); padding:.5rem .75rem; font:inherit; font-size:.78rem; font-weight:800; cursor:pointer; white-space:nowrap; }
    .account-actions { display:flex; gap:.4rem; }
    .filters input,.filters select,.role-select,.settings-form input:not([type=checkbox]),.settings-form select { min-height:40px; border:1px solid var(--admin-border); border-radius:9px; background:var(--input); color:var(--admin-text); padding:.5rem .7rem; font:inherit; font-size:.8rem; }
    .filters input { width:min(250px,35vw); }
    .table-wrap { overflow:auto; }
    table { width:100%; border-collapse:collapse; text-align:left; }
    th { padding:.75rem 1rem; background:var(--surface-soft,var(--surface-2)); color:var(--admin-muted); font-size:.68rem; letter-spacing:.08em; text-transform:uppercase; }
    td { padding:.78rem 1rem; border-top:1px solid var(--admin-border); color:var(--admin-text); font-size:.82rem; white-space:nowrap; }
    .user-cell { display:flex; align-items:center; gap:.65rem; }
    .user-cell > span:last-child { display:flex; flex-direction:column; gap:.18rem; }
    .user-cell strong { color:var(--admin-text); }
    .user-cell small { color:var(--admin-muted); font-size:.68rem; }
    .avatar { display:grid; width:34px; height:34px; place-items:center; border-radius:50%; object-fit:cover; background:var(--rail); color:var(--rail-ink); font-size:.72rem; font-weight:800; }
    .role-select { min-width:154px; }
    .state { display:inline-flex; align-items:center; gap:.35rem; color:var(--moss); font-size:.74rem; font-weight:700; }
    .state::before { width:7px; height:7px; border-radius:50%; background:currentColor; content:''; }
    .state.disabled { color:var(--danger); }
    .state.pending { color:#b7791f; }
    .access-button { border:1px solid var(--admin-border); border-radius:8px; background:transparent; color:var(--admin-text); padding:.4rem .65rem; font:inherit; font-size:.75rem; font-weight:700; cursor:pointer; }
    .access-button:hover:not(:disabled) { border-color:var(--accent); color:var(--accent); }
    .program-form { display:grid; gap:.45rem; padding:1.15rem 1.25rem .4rem; }
    .program-form label { color:var(--admin-text); font-size:.78rem; font-weight:700; }
    .program-form > div { display:flex; gap:.55rem; }
    .program-form input { flex:1; min-width:0; min-height:40px; border:1px solid var(--admin-border); border-radius:9px; background:var(--input); color:var(--admin-text); padding:.5rem .7rem; font:inherit; font-size:.8rem; }
    .program-form button { min-height:40px; border:0; border-radius:9px; background:var(--accent); color:var(--rail-ink); padding:.5rem .8rem; font:inherit; font-size:.78rem; font-weight:800; cursor:pointer; }
    .program-note { margin:.25rem 1.25rem .75rem; color:var(--admin-muted); font-size:.74rem; }
    .program-list { list-style:none; margin:0; padding:0 1.25rem 1.1rem; }
    .program-list li { display:flex; align-items:center; justify-content:space-between; gap:1rem; padding:.75rem 0; border-top:1px solid var(--admin-border); }
    .program-list li > span { display:grid; gap:.2rem; }
    .program-list strong { color:var(--admin-text); font-size:.82rem; }
    .program-list small { color:var(--admin-muted); font-size:.7rem; }
    .report-grid { display:grid; grid-template-columns:repeat(auto-fit,minmax(150px,1fr)); gap:.7rem; padding:1.15rem 1.25rem; }
    .report-grid article { display:grid; gap:.4rem; padding:.9rem; border:1px solid var(--admin-border); border-radius:10px; background:var(--surface-2); }
    .report-grid span,.report-breakdown p span { color:var(--admin-muted); font-size:.72rem; }
    .report-grid strong { color:var(--admin-text); font-size:1.45rem; }
    .report-breakdown { display:grid; grid-template-columns:repeat(auto-fit,minmax(220px,1fr)); gap:1rem; padding:0 1.25rem 1.25rem; }
    .report-breakdown section { padding:.9rem; border:1px solid var(--admin-border); border-radius:10px; }
    .report-breakdown h3 { margin:0 0 .45rem; color:var(--admin-text); font-size:.82rem; }
    .report-breakdown p { display:flex; justify-content:space-between; gap:1rem; margin:.4rem 0 0; }
    .report-breakdown p strong { color:var(--admin-text); font-size:.76rem; }
    button:disabled { opacity:.5; cursor:not-allowed; }
    .empty { padding:2rem; text-align:center; color:var(--admin-muted); }
    .settings-form { display:grid; max-width:700px; gap:1.1rem; padding:1.25rem; }
    .settings-form > label { display:grid; gap:.4rem; color:var(--admin-text); font-size:.8rem; font-weight:700; }
    .toggle-row { display:flex!important; align-items:center; justify-content:space-between; padding:.9rem 0; border-top:1px solid var(--admin-border); border-bottom:1px solid var(--admin-border); }
    .toggle-row span { display:grid; gap:.2rem; }
    .toggle-row small { color:var(--admin-muted); font-size:.75rem; font-weight:400; }
    .toggle-row input { width:18px; height:18px; accent-color:var(--accent); }
    .settings-footer { display:flex; align-items:center; justify-content:space-between; gap:1rem; }
    .settings-footer span { color:var(--admin-muted); font-size:.74rem; }
    .settings-footer button { border:0; border-radius:9px; background:var(--btn); color:var(--rail-ink); padding:.65rem .9rem; font:inherit; font-size:.8rem; font-weight:800; cursor:pointer; }
    .audit-list { padding:0 1.2rem; }
    .project-audit { margin-top:1rem; }
    .audit-row { display:grid; grid-template-columns:auto 1fr auto; align-items:center; gap:.8rem; padding:.9rem 0; border-bottom:1px solid var(--admin-border); }
    .audit-row:last-child { border-bottom:0; }
    .audit-icon { display:grid; width:34px; height:34px; place-items:center; border-radius:10px; background:var(--surface-soft,var(--surface-2)); color:var(--accent); font-weight:800; }
    .audit-copy,.audit-meta { display:flex; flex-direction:column; gap:.23rem; }
    .audit-copy strong,.audit-meta strong { color:var(--admin-text); font-size:.8rem; }
    .audit-copy span,.audit-meta time { color:var(--admin-muted); font-size:.72rem; }
    .audit-meta { align-items:flex-end; }
    .empty-state { display:grid; gap:.35rem; padding:2.5rem 1rem; text-align:center; color:var(--admin-muted); font-size:.82rem; }
    .empty-state strong { color:var(--admin-text); }
    @media(max-width:720px) {
      .section-head { align-items:stretch; flex-direction:column; }
      .filters { flex-direction:column; }
      .filters input { width:100%; }
      .audit-row { grid-template-columns:auto 1fr; }
      .audit-meta { grid-column:2; align-items:flex-start; }
      .settings-footer { align-items:flex-start; flex-direction:column; }
    }
  `]
})
export class AdminComponent {
  readonly data = inject(DataService);
  readonly auth = inject(AuthService);
  readonly programCatalog = inject(ProgramCatalogService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  readonly section = signal<AdminSection>('accounts');
  readonly accountGroup = signal<AccountGroup>('students');
  readonly message = signal('');
  readonly messageIsError = signal(false);
  readonly savingUserId = signal<string | null>(null);
  readonly savingSettings = signal(false);
  readonly savingPrograms = signal(false);
  readonly pendingRole = signal<{ user: User; role: UserRole } | null>(null);
  readonly confirmError = signal('');
  /** Unconfirmed select values, keyed by user id, so the UI can show a chosen
   *  role before it is saved and snap back cleanly when a change is cancelled. */
  private readonly roleDraft = signal<Partial<Record<string, UserRole>>>({});
  readonly memberFilter = signal('');
  readonly accountModal = signal(false);
  readonly editingUserId = signal<string | null>(null);
  readonly savingAccount = signal(false);
  readonly confirmWord = 'GRANT ADMIN';
  readonly team = this.data.team;
  search = '';
  newProgram = '';
  roleReason = '';
  confirmPhrase = '';
  accountForm = {
    name: '',
    email: '',
    role: 'student' as UserRole,
    studentId: '',
    program: ''
  };
  settingsForm: SystemSettings = { academicYear: '', semester: '', registrationOpen: true, programs: [...this.programCatalog.programs()] };

  constructor() {
    effect(() => Object.assign(this.settingsForm, this.data.systemSettings()));
    // Once the stored role catches up with a pending choice, drop the draft.
    effect(() => {
      const team = this.team();
      const draft = this.roleDraft();
      const ids = Object.keys(draft) as string[];
      if (!ids.length) return;
      const settled = ids.filter(id => {
        const stored = team.find(user => user.id === id)?.role;
        return !stored || stored === draft[id];
      });
      if (!settled.length) return;
      this.roleDraft.update(current => {
        const next = { ...current };
        for (const id of settled) delete next[id];
        return next;
      });
    });
    this.route.queryParamMap.pipe(takeUntilDestroyed()).subscribe(params => {
      this.memberFilter.set(params.get('memberId') ?? '');
      this.search = params.get('q') ?? '';
      const requestedSection = params.get('section');
      if (requestedSection) {
        this.section.set(this.isAdminSection(requestedSection) ? requestedSection : 'accounts');
      }
      const requestedGroup = params.get('group');
      if (requestedGroup) {
        this.accountGroup.set(this.isAccountGroup(requestedGroup) ? requestedGroup : 'students');
      }
    });
  }

  private isAdminSection(value: string): value is AdminSection {
    return ['accounts', 'programs', 'settings', 'audit', 'reports'].includes(value);
  }

  private isAccountGroup(value: string): value is AccountGroup {
    return ['students', 'instructors', 'administrators', 'all'].includes(value);
  }

  sectionTitle(): string {
    switch (this.section()) {
      case 'accounts': return 'User Management';
      case 'programs': return 'Academic Management';
      case 'settings': return 'System Settings';
      case 'audit': return 'Activity Logs';
      case 'reports': return 'Reports & Analytics';
    }
    return 'Management';
  }

  filteredTeam() {
    const query = this.search.trim().toLowerCase();
    return this.team().filter(user =>
      (!this.memberFilter() || user.id === this.memberFilter())
      && (!!this.memberFilter() || this.isInAccountGroup(user, this.accountGroup()))
      && (!query || user.name.toLowerCase().includes(query) || user.email.toLowerCase().includes(query))
    );
  }

  accountCount(group: AccountGroup): number {
    return this.team().filter(user => this.isInAccountGroup(user, group)).length;
  }

  projectCount(status: ProjectStatus): number {
    return this.data.projects().filter(project => project.status === status).length;
  }

  taskCount(status: TaskStatus): number {
    return this.data.tasks().filter(task => task.status === status).length;
  }

  private isInAccountGroup(user: User, group: AccountGroup): boolean {
    if (group === 'all') return true;
    if (group === 'students') return user.role === 'student' || user.role === 'project_leader';
    if (group === 'instructors') return user.role === 'adviser';
    return user.role === 'admin';
  }

  memberName(userId: string): string {
    return this.team().find(user => user.id === userId)?.name ?? 'selected user';
  }

  clearMemberFilter(): void {
    this.memberFilter.set('');
    this.search = '';
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { memberId: null, q: null },
      queryParamsHandling: 'merge',
      replaceUrl: true
    });
  }

  recentActivities() {
    return this.data.activities().slice()
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .slice(0, 25);
  }

  initials(name: string): string {
    return name.split(' ').filter(Boolean).map(part => part[0]).slice(0, 2).join('').toUpperCase();
  }

  async updateRole(userId: string, role: UserRole, reason?: string): Promise<boolean> {
    this.setRoleDraft(userId, role);
    this.savingUserId.set(userId);
    this.clearMessage();
    try {
      await this.data.updateTeamMemberRole(userId, role, reason ? { reason } : {});
      const name = this.team().find(user => user.id === userId)?.name ?? 'The user';
      this.message.set(
        role === 'admin'
          ? `${name} is now an administrator. The justification is recorded in the audit log.`
          : 'User role updated and recorded in the audit log.'
      );
      return true;
    } catch (error) {
      this.setRoleDraft(userId, null);
      console.error('User role update failed.', error);
      this.showError(this.errorMessage(error));
      return false;
    } finally {
      this.savingUserId.set(null);
    }
  }

  /** Shows the stored role unless the select has an unconfirmed draft. */
  roleValue(user: User): UserRole {
    return this.roleDraft()[user.id] ?? user.role;
  }

  private setRoleDraft(userId: string, role: UserRole | null): void {
    this.roleDraft.update(draft => {
      const next = { ...draft };
      if (role) next[userId] = role;
      else delete next[userId];
      return next;
    });
  }

  requestRole(user: User, role: UserRole): void {
    if (role === user.role) return;
    this.clearMessage();
    this.setRoleDraft(user.id, role);
    if (role === 'admin') {
      this.roleReason = '';
      this.confirmPhrase = '';
      this.confirmError.set('');
      this.pendingRole.set({ user, role });
      return;
    }
    void this.updateRole(user.id, role);
  }

  cancelAdminGrant(): void {
    const pending = this.pendingRole();
    if (pending && this.savingUserId() === pending.user.id) return;
    if (pending) this.setRoleDraft(pending.user.id, null);
    this.pendingRole.set(null);
    this.roleReason = '';
    this.confirmPhrase = '';
    this.confirmError.set('');
  }

  async confirmAdminGrant(): Promise<void> {
    const pending = this.pendingRole();
    if (!pending || this.savingUserId() === pending.user.id) return;

    const reason = this.roleReason.trim();
    if (reason.length < MIN_ADMIN_PROMOTION_REASON) {
      this.confirmError.set(
        `Write a justification of at least ${MIN_ADMIN_PROMOTION_REASON} characters.`
      );
      return;
    }
    if (this.confirmPhrase.trim().toUpperCase() !== this.confirmWord) {
      this.confirmError.set(`Type ${this.confirmWord} exactly to confirm.`);
      return;
    }

    this.confirmError.set('');
    const saved = await this.updateRole(pending.user.id, pending.role, reason);
    if (saved) {
      this.pendingRole.set(null);
      this.roleReason = '';
      this.confirmPhrase = '';
    } else {
      this.setRoleDraft(pending.user.id, null);
    }
  }

  async setActive(userId: string, isActive: boolean): Promise<void> {
    this.savingUserId.set(userId);
    this.clearMessage();
    try {
      await this.data.setUserActive(userId, isActive);
      this.message.set(`Account ${isActive ? 'enabled' : 'disabled'} and recorded in the audit log.`);
    } catch (error) {
      console.error('User access update failed.', error);
      this.showError(this.errorMessage(error));
    } finally {
      this.savingUserId.set(null);
    }
  }

  async saveSettings(): Promise<void> {
    this.clearMessage();
    const changes: SystemSettings = {
      academicYear: this.settingsForm.academicYear.trim(),
      semester: this.settingsForm.semester,
      registrationOpen: this.settingsForm.registrationOpen,
      programs: this.programCatalog.programs()
    };
    if (!changes.academicYear || !changes.semester) {
      this.showError('Enter an academic year and select a semester.');
      return;
    }
    this.savingSettings.set(true);
    try {
      await this.data.updateSystemSettings(changes);
      this.message.set('General settings saved and recorded in the audit log.');
    } catch (error) {
      console.error('General settings could not be saved.', error);
      this.showError(this.errorMessage(error));
    } finally {
      this.savingSettings.set(false);
    }
  }

  programUserCount(program: string): number {
    return this.team().filter(user =>
      (user.role === 'student' || user.role === 'project_leader') && user.program === program
    ).length;
  }

  async addProgram(): Promise<void> {
    const name = this.newProgram.trim();
    if (!name) return;
    if (name.length > 100) {
      this.showError('Program names must be 100 characters or fewer.');
      return;
    }
    if (this.programCatalog.programs().some(program => program.toLocaleLowerCase() === name.toLocaleLowerCase())) {
      this.showError('That program already exists.');
      return;
    }

    this.clearMessage();
    this.savingPrograms.set(true);
    try {
      await this.data.updateProgramCatalog([...this.programCatalog.programs(), name]);
      this.newProgram = '';
      this.message.set('Program added and recorded in the audit log.');
    } catch (error) {
      console.error('Program could not be added.', error);
      this.showError(this.errorMessage(error));
    } finally {
      this.savingPrograms.set(false);
    }
  }

  async removeProgram(program: string): Promise<void> {
    if (this.programCatalog.programs().length <= 1) {
      this.showError('Keep at least one academic program.');
      return;
    }
    if (this.programUserCount(program) > 0) {
      this.showError('This program is assigned to student accounts and cannot be removed.');
      return;
    }

    this.clearMessage();
    this.savingPrograms.set(true);
    try {
      await this.data.updateProgramCatalog(this.programCatalog.programs().filter(item => item !== program));
      this.message.set('Program removed and recorded in the audit log.');
    } catch (error) {
      console.error('Program could not be removed.', error);
      this.showError(this.errorMessage(error));
    } finally {
      this.savingPrograms.set(false);
    }
  }

  /** `project.feedback_added` → `Project feedback added`. */
  actionLabel(action: string): string {
    const words = action.replace(/[._]/g, ' ').trim();
    return words.charAt(0).toUpperCase() + words.slice(1);
  }

  activityLabel(type: string): string {
    const words = type.replace(/_/g, ' ').trim();
    return words.charAt(0).toUpperCase() + words.slice(1);
  }

  formatDate(value: string): string {
    return new Date(value).toLocaleString(undefined, {
      year: 'numeric', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit'
    });
  }

  openEdit(user: User): void {
    this.editingUserId.set(user.id);
    this.accountForm = {
      name: user.name,
      email: user.email,
      role: user.role,
      studentId: user.studentId ?? '',
      program: user.program ?? ''
    };
    this.confirmError.set('');
    this.accountModal.set(true);
  }

  closeAccountModal(): void {
    if (this.savingAccount()) return;
    this.accountModal.set(false);
    this.editingUserId.set(null);
    this.confirmError.set('');
  }

  async saveAccount(): Promise<void> {
    if (this.savingAccount()) return;
    this.confirmError.set('');
    this.savingAccount.set(true);
    try {
      const userId = this.editingUserId();
      if (!userId) throw new Error('Choose an account to edit.');
      const user = this.team().find(item => item.id === userId);
      if (!user) throw new Error('User is no longer available.');
      await this.data.updateManagedUserProfile(user.id, {
        name: this.accountForm.name,
        email: user.email,
        role: user.role,
        studentId: this.accountForm.studentId,
        program: this.accountForm.program
      });
      this.message.set('Account profile updated and recorded in the audit log.');
      this.messageIsError.set(false);
      this.savingAccount.set(false);
      this.closeAccountModal();
    } catch (error) {
      console.error('Account save failed.', error);
      this.confirmError.set(this.errorMessage(error));
    } finally {
      this.savingAccount.set(false);
    }
  }

  private clearMessage(): void {
    this.message.set('');
    this.messageIsError.set(false);
  }

  private showError(message: string): void {
    this.message.set(message);
    this.messageIsError.set(true);
  }

  private errorMessage(error: unknown): string {
    const message = error instanceof Error ? error.message : '';
    if (message.includes('at least one active administrator')) return message;
    if (message.includes('your own account')) return message;
    if (message.includes('administrator access')) return message;
    if (message.includes('written justification')) return message;
    if (message.includes('Enable the account')) return message;
    return 'The change was not saved. Check Firebase permissions and connectivity.';
  }
}
