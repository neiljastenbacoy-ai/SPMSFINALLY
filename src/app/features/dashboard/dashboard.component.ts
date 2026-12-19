import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { AuthService } from '../../core/services/auth.service';
import { DataService } from '../../core/services/data.service';
import { adviserRequestState, type Project, type Task, type User } from '../../core/models/models';
import { formatTime } from '../../core/utils/date-time';

@Component({
  selector: 'app-dashboard',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (isAdmin()) {
      <section class="admin-dashboard">
        <header class="admin-dashboard-head">
          <div>
            <span>ACCOUNT CONTROL</span>
            <h1>Admin Overview</h1>
          </div>
          <div class="admin-period">
            <span>Academic period</span>
            <strong>{{ academicPeriod() }}</strong>
          </div>
        </header>

        <div class="admin-widget-grid">
          <a class="admin-widget" [routerLink]="['/admin']" [queryParams]="{ section: 'accounts', group: 'all' }">
            <span class="admin-widget-icon" aria-hidden="true">♙</span>
            <span class="admin-widget-copy"><strong>Total Users</strong><small>All accounts</small></span>
            <b>{{ data.team().length }}</b>
          </a>
          <a class="admin-widget" routerLink="/projects">
            <span class="admin-widget-icon" aria-hidden="true">▣</span>
            <span class="admin-widget-copy"><strong>Total Projects</strong><small>All registered projects</small></span>
            <b>{{ data.projects().length }}</b>
          </a>
          <a class="admin-widget" routerLink="/tasks">
            <span class="admin-widget-icon" aria-hidden="true">☑</span>
            <span class="admin-widget-copy"><strong>Completed Tasks</strong><small>Verified tasks</small></span>
            <b>{{ completedTaskCount() }}</b>
          </a>
          <a class="admin-widget" routerLink="/tasks">
            <span class="admin-widget-icon" aria-hidden="true">◷</span>
            <span class="admin-widget-copy"><strong>Pending Tasks</strong><small>Unfinished tasks</small></span>
            <b>{{ pendingTaskCount() }}</b>
          </a>
          <a class="admin-widget" [routerLink]="['/admin']" [queryParams]="{ section: 'accounts', group: 'all' }">
            <span class="admin-widget-icon" aria-hidden="true">♧</span>
            <span class="admin-widget-copy"><strong>Pending Accounts</strong><small>Adviser applications awaiting review</small></span>
            <b>{{ pendingAdviserApprovals().length }}</b>
          </a>
          <a class="admin-widget" routerLink="/projects">
            <span class="admin-widget-icon" aria-hidden="true">⚠</span>
            <span class="admin-widget-copy"><strong>Overdue Projects</strong><small>Past deadlines</small></span>
            <b>{{ overdueProjectCount() }}</b>
          </a>
        </div>

        <div class="admin-overview-grid">
          <section class="admin-overview-panel">
            <header><div><h2>Recent system activities</h2><p>Latest administrative events</p></div><a [routerLink]="['/admin']" [queryParams]="{ section: 'audit' }">View logs →</a></header>
            <ul>
              @for (event of recentSystemActivities(); track event.id) {
                <li><span class="overview-mark">↗</span><div><strong>{{ event.details }}</strong><small>{{ event.actorName }} · {{ formatDate(event.createdAt) }}</small></div></li>
              } @empty {
                <li class="overview-empty">No system activity recorded yet.</li>
              }
            </ul>
          </section>

          <section class="admin-overview-panel">
            <header><div><h2>Recently registered users</h2><p>Newest accounts first</p></div><a [routerLink]="['/admin']" [queryParams]="{ section: 'accounts', group: 'all' }">View users →</a></header>
            <ul>
              @for (member of recentlyRegisteredUsers(); track member.id) {
                <li><span class="overview-avatar">{{ initials(member.name) }}</span><div><strong>{{ member.name }}</strong><small>{{ member.role.replace('_', ' ') }} · {{ registeredOn(member) }}</small></div></li>
              } @empty {
                <li class="overview-empty">Registration dates are not available for existing accounts.</li>
              }
            </ul>
          </section>

          <section class="admin-overview-panel">
            <header><div><h2>Projects requiring attention</h2><p>Overdue or currently on hold</p></div><a routerLink="/projects">View projects →</a></header>
            <ul>
              @for (project of projectsRequiringAttention(); track project.id) {
                <li><span class="overview-mark alert">!</span><div><strong>{{ project.title }}</strong><small>{{ projectAttentionLabel(project) }}{{ project.deadline ? ' · Due ' + formatDate(project.deadline) : '' }}</small></div></li>
              } @empty {
                <li class="overview-empty">No projects currently need attention.</li>
              }
            </ul>
          </section>

          <section class="admin-overview-panel">
            <header><div><h2>Upcoming deadlines</h2><p>Soonest first</p></div><a routerLink="/deadlines">View calendar →</a></header>
            <ul>
              @for (deadline of nextDeadlines(); track deadline.id) {
                <li><span class="overview-mark">{{ deadline.type === 'task' ? 'T' : 'D' }}</span><div><strong>{{ deadline.title }}</strong><small>{{ deadline.projectTitle }} · {{ formatDate(deadline.dueDate) }}</small></div></li>
              } @empty {
                <li class="overview-empty">No upcoming deadlines.</li>
              }
            </ul>
          </section>

          <section class="admin-overview-panel">
            <header>
              <div><h2>Pending adviser account approvals</h2><p>{{ pendingAdviserApprovals().length }} awaiting review</p></div>
              <a [routerLink]="['/admin']" [queryParams]="{ section: 'accounts', group: 'instructors' }">View instructors →</a>
            </header>
            @if (approvalError()) {
              <p class="approval-feedback error" role="alert">{{ approvalError() }}</p>
            }
            @if (approvalNotice()) {
              <p class="approval-feedback" role="status">{{ approvalNotice() }}</p>
            }
            <ul>
              @for (applicant of pendingAdviserApprovals(); track applicant.id) {
                <li class="approval-row">
                  <span class="overview-avatar">{{ initials(applicant.name) }}</span>
                  <div class="approval-details">
                    <strong>{{ applicant.name }}</strong>
                    <small>{{ applicant.email }} · {{ applicant.department || 'Department not provided' }}</small>
                    <small>{{ applicant.employeeId || 'No employee ID' }} · {{ applicant.academicPosition || 'Position not provided' }}</small>
                  </div>
                  <div class="approval-actions">
                    <button type="button" class="approval-action reject"
                      [disabled]="!!savingApprovalId()"
                      (click)="reviewAdviserRegistration(applicant, 'rejected')">
                      {{ savingApprovalId() === applicant.id ? 'Saving…' : 'Reject' }}
                    </button>
                    <button type="button" class="approval-action approve"
                      [disabled]="!!savingApprovalId()"
                      (click)="reviewAdviserRegistration(applicant, 'approved')">
                      {{ savingApprovalId() === applicant.id ? 'Saving…' : 'Approve' }}
                    </button>
                  </div>
                </li>
              } @empty {
                <li class="overview-empty">No adviser accounts are waiting for approval.</li>
              }
            </ul>
          </section>
        </div>
      </section>
    } @else if (isAdviser()) {
      <section class="adviser-dashboard">
        <header class="adviser-dashboard-head">
          <div>
            <span>ACADEMIC SUPERVISION</span>
            <h1>Adviser Overview</h1>
            <p>Progress and submissions across your assigned projects.</p>
          </div>
          <div class="adviser-period">
            <span>Academic period</span>
            <strong>{{ academicPeriod() }}</strong>
          </div>
        </header>

        <div class="adviser-metrics">
          <a class="adviser-metric" routerLink="/projects">
            <span>Assigned projects</span><strong>{{ adviserProjects().length }}</strong>
            @if (adviserProjectRequests().length) {
              <small class="adviser-metric-note">{{ adviserProjectRequests().length }} request{{ adviserProjectRequests().length === 1 ? '' : 's' }} awaiting response</small>
            }
          </a>
          <a class="adviser-metric emphasis" routerLink="/tasks" [queryParams]="{ review: 'pending' }">
            <span>Pending task reviews</span><strong>{{ adviserPendingReviewCount() }}</strong>
          </a>
          <a class="adviser-metric" routerLink="/contributions">
            <span>Active students</span><strong>{{ adviserActiveStudentCount() }}</strong>
          </a>
          <a class="adviser-metric" routerLink="/deadlines">
            <span>Upcoming deadlines</span><strong>{{ adviserUpcomingDeadlines().length }}</strong>
          </a>
        </div>

        @if (requestError()) { <p class="adviser-request-feedback error" role="alert">{{ requestError() }}</p> }
        @if (requestNotice()) { <p class="adviser-request-feedback" role="status">{{ requestNotice() }}</p> }
        <div class="adviser-panels">
          @if (adviserProjectRequests().length) {
            <section class="adviser-panel requests-panel">
              <header>
                <div><h2>Project advising requests</h2><p>Accept or decline projects assigned to you by project leaders</p></div>
                <a routerLink="/projects">Open projects →</a>
              </header>
              <ul>
                @for (project of adviserProjectRequests(); track project.id) {
                  <li class="request-row">
                    <div class="request-copy">
                      <strong>{{ project.title }}</strong>
                      <small>{{ adviserMemberName(project.leaderId) }} · {{ project.memberIds.length }} member{{ project.memberIds.length === 1 ? '' : 's' }}{{ project.deadline ? ' · Due ' + formatDate(project.deadline) : '' }}</small>
                      @if (project.description) { <p>{{ project.description }}</p> }
                    </div>
                    <div class="request-actions">
                      <button type="button" class="request-decline" [disabled]="respondingRequestId() === project.id" (click)="respondToProjectRequest(project, 'declined')">
                        {{ respondingRequestId() === project.id ? 'Saving…' : 'Decline' }}
                      </button>
                      <button type="button" class="request-accept" [disabled]="respondingRequestId() === project.id" (click)="respondToProjectRequest(project, 'accepted')">Accept</button>
                    </div>
                  </li>
                }
              </ul>
            </section>
          }
          <section class="adviser-panel">
            <header>
              <div><h2>Assigned projects</h2><p>Current progress and task workload</p></div>
              <a routerLink="/adviser" [queryParams]="{ section: 'monitoring' }">Monitor →</a>
            </header>
            <ul>
              @for (project of adviserProjects().slice(0, 5); track project.id) {
                <li>
                  <a [routerLink]="['/projects']" [queryParams]="{ projectId: project.id }">
                    <span class="adviser-row-copy">
                      <strong>{{ project.title }}</strong>
                      <small>{{ adviserProjectTaskCount(project.id) }} tasks · {{ project.progress }}% complete</small>
                    </span>
                    <span class="adviser-progress" aria-hidden="true"><i [style.width.%]="project.progress"></i></span>
                  </a>
                </li>
              } @empty {
                <li class="adviser-empty">No projects are assigned to your adviser account.</li>
              }
            </ul>
          </section>

          <section class="adviser-panel">
            <header>
              <div><h2>Recent submissions</h2><p>Latest student task submissions</p></div>
              <a routerLink="/tasks" [queryParams]="{ review: 'pending' }">Review queue →</a>
            </header>
            <ul>
              @for (task of adviserRecentSubmissions(); track task.id) {
                <li>
                  <a [routerLink]="['/tasks']" [queryParams]="adviserSubmissionParams(task)">
                    <span class="adviser-row-copy">
                      <strong>{{ task.title }}</strong>
                      <small>{{ adviserMemberName(task.assigneeId) }} · {{ adviserProjectTitle(task.projectId) }} · {{ formatDate(task.submittedAt ?? task.createdAt) }}</small>
                    </span>
                    <span class="adviser-status" [class]="task.submissionStatus">{{ task.submissionStatus?.replace('_', ' ') }}</span>
                  </a>
                </li>
              } @empty {
                <li class="adviser-empty">No task submissions have been received yet.</li>
              }
            </ul>
          </section>

          <section class="adviser-panel">
            <header>
              <div><h2>Upcoming deadlines</h2><p>Deadlines for assigned projects</p></div>
              <a routerLink="/deadlines">Calendar →</a>
            </header>
            <ul>
              @for (deadline of adviserUpcomingDeadlines().slice(0, 5); track deadline.id) {
                <li>
                  <a [routerLink]="['/deadlines']" [queryParams]="deadline.type === 'task' ? { projectId: deadline.projectId, taskId: deadline.id } : { projectId: deadline.projectId }">
                    <span class="adviser-row-copy">
                      <strong>{{ deadline.title }}</strong>
                      <small>{{ deadline.projectTitle }} · {{ formatDate(deadline.dueDate) }}{{ deadline.dueTime ? ' · ' + clock(deadline.dueTime) : '' }}</small>
                    </span>
                    <span class="adviser-deadline-kind">{{ deadline.type }}</span>
                  </a>
                </li>
              } @empty {
                <li class="adviser-empty">No upcoming deadlines in your assigned projects.</li>
              }
            </ul>
          </section>
        </div>
      </section>
    } @else if (isStudent()) {
      <section class="student-dashboard adviser-dashboard">
        <header class="adviser-dashboard-head">
          <div>
            <span>STUDENT WORKSPACE</span>
            <h1>Welcome back, {{ firstName() }}!</h1>
            <p>Here's your academic project overview.</p>
          </div>
          <div class="adviser-period">
            <span>Academic period</span>
            <strong>{{ academicPeriod() }}</strong>
          </div>
        </header>

        <div class="adviser-metrics">
          <a class="adviser-metric student-metric" routerLink="/tasks">
            <span class="student-metric-icon">☑</span>
            <strong>{{ studentTaskStats().total | number:'2.0-0' }}</strong>
            <small>My Tasks</small>
          </a>
          <a class="adviser-metric student-metric" routerLink="/tasks" [queryParams]="{ status: 'completed' }">
            <span class="student-metric-icon">✓</span>
            <strong>{{ studentTaskStats().completed | number:'2.0-0' }}</strong>
            <small>Completed</small>
          </a>
          <a class="adviser-metric student-metric" routerLink="/tasks" [queryParams]="{ status: 'pending' }">
            <span class="student-metric-icon">◷</span>
            <strong>{{ studentTaskStats().pending | number:'2.0-0' }}</strong>
            <small>Pending</small>
          </a>
          <a class="adviser-metric student-metric" routerLink="/tasks" [queryParams]="{ status: 'overdue' }">
            <span class="student-metric-icon">!</span>
            <strong>{{ studentTaskStats().overdue | number:'2.0-0' }}</strong>
            <small>Overdue</small>
          </a>
        </div>

        <div class="adviser-panels">
          <section class="adviser-panel">
            <header>
              <div><h2>My Recent Tasks</h2><p>Your latest assigned work and current status.</p></div>
              <a routerLink="/tasks">View all →</a>
            </header>
            <ul>
              @for (task of recentStudentTasks(); track task.id) {
                <li>
                  <a [routerLink]="['/tasks']" [queryParams]="{ taskId: task.id }">
                    <span class="adviser-row-copy">
                      <strong>{{ task.title }}</strong>
                      <small>{{ projectTitle(task.projectId) }} · {{ task.dueDate ? 'Due ' + formatDate(task.dueDate) : 'No deadline' }}</small>
                    </span>
                    <span class="adviser-status" [class]="studentTaskStatusClass(task)">{{ studentTaskStatus(task) }}</span>
                  </a>
                </li>
              } @empty {
                <li class="adviser-empty">No tasks have been assigned to you yet.</li>
              }
            </ul>
          </section>

          <section class="adviser-panel">
            <header>
              <div><h2>My Submissions</h2><p>Track adviser review decisions and revision requests.</p></div>
              <a routerLink="/tasks" [queryParams]="{ submission: 'mine' }">View all →</a>
            </header>
            <ul>
              @for (task of recentStudentSubmissions(); track task.id) {
                <li>
                  <a [routerLink]="['/tasks']" [queryParams]="{ taskId: task.id, submission: 'mine' }">
                    <span class="adviser-row-copy">
                      <strong>{{ task.title }}</strong>
                      <small>{{ projectTitle(task.projectId) }} · {{ task.submittedAt ? formatDate(task.submittedAt) : 'Submission recorded' }}</small>
                    </span>
                    <span class="adviser-status" [class]="studentTaskStatusClass(task)">{{ studentSubmissionStatus(task) }}</span>
                  </a>
                </li>
              } @empty {
                <li class="adviser-empty">Your submitted work and adviser decisions will appear here.</li>
              }
            </ul>
          </section>
        </div>
      </section>
    } @else {
    <section class="hero">
      <div class="hero-text">
        <span class="hero-kicker"><i aria-hidden="true"></i>{{ roleLabel() }} workspace</span>
        <h1>{{ greeting() }},<br /><em>{{ firstName() }}.</em></h1>
        <a [routerLink]="primaryRoute()" class="btn-cta">
          {{ primaryAction() }} <span class="cta-arrow" aria-hidden="true">→</span>
        </a>
      </div>

      <aside class="hero-context">
        <span>Academic period</span>
        <strong>{{ academicPeriod() }}</strong>
        <small>Live record from your SPMS workspace</small>
        <div class="stamp">
          <b>{{ stats().totalProjects }}</b>
          <span>Projects<br />on file</span>
        </div>
      </aside>
    </section>

    <div class="stats">
      <a class="stat card-blue" [routerLink]="projectsRoute()" aria-label="Open projects">
        <span class="stat-index">01</span>
        <div class="stat-value">{{ stats().totalProjects }}</div>
        <div class="stat-label">{{ isAdmin() ? 'Total projects' : isStudent() ? 'Assigned projects' : isAdviser() ? 'Assigned projects' : 'Led projects' }}</div>
        <span class="stat-rule" aria-hidden="true"></span>
      </a>
      <a class="stat card-green" [routerLink]="taskRoute()" aria-label="Open completed tasks">
        <span class="stat-index">02</span>
        <div class="stat-value">{{ isAdmin() ? stats().teamMembers : stats().completedTasks }}</div>
        <div class="stat-label">{{ isAdmin() ? 'Total users' : 'Tasks completed' }}</div>
        <span class="stat-rule" aria-hidden="true"></span>
      </a>
      <a class="stat card-orange" [routerLink]="taskRoute()" aria-label="Open open tasks">
        <span class="stat-index">03</span>
        <div class="stat-value">{{ isAdmin() ? adminStudentCount() : stats().pendingTasks }}</div>
        <div class="stat-label">{{ isAdmin() ? 'Registered students' : 'Open tasks' }}</div>
        <span class="stat-rule" aria-hidden="true"></span>
      </a>
      <a class="stat card-purple" [routerLink]="peopleRoute()" aria-label="Open members">
        <span class="stat-index">04</span>
        <div class="stat-value">{{ isAdmin() ? adminAdviserCount() : stats().teamMembers }}</div>
        <div class="stat-label">{{ isAdmin() ? 'Adviser accounts' : 'Project members' }}</div>
        <span class="stat-rule" aria-hidden="true"></span>
      </a>
    </div>

    <div class="grid-3">
      <div class="panel">
        <div class="panel-head">
          <div><h3>Project status</h3><span class="panel-subtitle">Portfolio snapshot</span></div>
          <a routerLink="/projects" class="link">View projects →</a>
        </div>
        <div class="status-summary">
          @for (item of projectStatusCounts(); track item.status) {
            <div class="status-line">
              <div><span class="status-indicator" [class]="item.status"></span><span>{{ item.label }}</span><strong>{{ item.count }}</strong></div>
              <div class="status-track"><span [class]="item.status" [style.width.%]="item.percent"></span></div>
            </div>
          }
        </div>
      </div>

      <div class="panel">
        <div class="panel-head">
          <div><h3>{{ isStudent() ? 'My work' : isAdviser() ? 'Student participation' : isAdmin() ? 'Account access' : 'Team workload' }}</h3><span class="panel-subtitle">{{ isStudent() ? 'Your assigned task progress' : isAdviser() ? 'Teams in your assigned projects' : isAdmin() ? 'Accounts by access role' : 'Open tasks by member' }}</span></div>
          <a [routerLink]="isAdmin() ? '/admin' : isAdviser() || isStudent() ? '/contributions' : '/workload'" class="link">View details →</a>
        </div>
        <div class="donut-wrap">
          <div class="donut">
            <div class="donut-center">
              <strong>{{ isAdmin() ? data.team().length : isStudent() ? stats().completedTasks : data.workload().length }}</strong>
              <span>{{ isAdmin() ? 'Accounts' : isStudent() ? 'Done' : 'Members' }}</span>
            </div>
          </div>
          <ul class="workload-list">
            @for (w of teamSummary(); track w.user.id) {
              <li>
                <span class="dot" [style.background]="colors[$index % colors.length]"></span>
                <span class="w-name">{{ w.user.name }}</span>
                <strong>{{ w.value }}</strong>
              </li>
            } @empty {
              <li class="empty-summary">No assigned activity yet.</li>
            }
          </ul>
        </div>
      </div>

      <div class="panel">
        <div class="panel-head">
          <div><h3>Upcoming deadlines</h3><span class="panel-subtitle">Soonest first</span></div>
          <a routerLink="/deadlines" class="link">View all →</a>
        </div>
        <ul class="deadline-list">
          @for (d of nextDeadlines(); track d.id) {
            <li>
              <a routerLink="/deadlines"
                [queryParams]="d.type === 'task' ? { projectId: d.projectId, taskId: d.id } : { projectId: d.projectId }"
                class="hit">
                <div class="d-icon" [class]="d.type">DUE</div>
                <div class="d-body">
                  <strong>{{ d.title }}</strong>
                  <span>{{ d.projectTitle }}</span>
                </div>
                <span class="d-when">
                  <span class="d-date" [class]="dateClass(d.dueDate)">{{ formatDate(d.dueDate) }}</span>
                  @if (d.dueTime) { <span class="d-time">{{ clock(d.dueTime) }}</span> }
                </span>
              </a>
            </li>
          } @empty {
            <li class="empty-summary">No deadlines in your assigned work.</li>
          }
        </ul>
      </div>
    </div>

    <div class="grid-3 bottom">
      <div class="panel">
        <div class="panel-head">
          <div><h3>My projects</h3><span class="panel-subtitle">Progress by project</span></div>
          <select class="select-sm" [ngModel]="projectStatusFilter()" (ngModelChange)="projectStatusFilter.set($event)" aria-label="Filter projects by status">
            <option value="all">All status</option>
            <option value="ongoing">In progress</option>
            <option value="completed">Completed</option>
            <option value="on_hold">On hold</option>
            <option value="overdue">Overdue</option>
          </select>
        </div>
        <ul class="project-list">
          @for (p of filteredProjects(); track p.id) {
            <li>
              <a routerLink="/projects" [queryParams]="{ projectId: p.id }" class="hit project-hit">
                <div class="p-icon" [style.color]="p.color">◆</div>
                <div class="p-body">
                  <strong>{{ p.title }}</strong>
                  <span class="status" [class]="p.status">{{ statusLabel(p.status) }}</span>
                </div>
                <div class="p-progress">
                  <div class="track"><div class="fill" [style.width.%]="p.progress" [style.background]="p.color"></div></div>
                  <span>{{ p.progress }}%</span>
                </div>
                <div class="p-avatars"><span class="av">+{{ p.memberIds.length }}</span></div>
              </a>
            </li>
          } @empty {
            <li class="empty-summary">No projects are assigned to your account yet.</li>
          }
        </ul>
      </div>

      <div class="panel">
        <div class="panel-head">
          <div><h3>Recent activity</h3><span class="panel-subtitle">Latest recorded events</span></div>
          @if (isAdmin()) {
            <a routerLink="/admin" class="link">View audit →</a>
          } @else {
            <a routerLink="/projects" class="link">View projects →</a>
          }
        </div>
        <ul class="activity-list">
          @for (a of recentActivities(); track a.id) {
            <li>
              <a [routerLink]="activityRoute(a.projectId)" [queryParams]="a.projectId ? { projectId: a.projectId } : null"
                class="hit activity-hit">
                <span class="a-dot" [class]="a.type"></span>
                <div class="a-body">
                  <p>{{ a.message }}</p>
                  <time>{{ relativeTime(a.createdAt) }}</time>
                </div>
              </a>
            </li>
          } @empty {
            <li class="empty-summary">No recent activity</li>
          }
        </ul>
      </div>

    </div>
    }
  `,
  styles: [`
    .adviser-dashboard { display:grid; gap:1rem; }
    .adviser-dashboard-head {
      position:relative;
      display:flex;
      align-items:flex-end;
      justify-content:space-between;
      gap:1rem;
      min-height:130px;
      padding:1.35rem 1.6rem;
      overflow:hidden;
      border:1px solid var(--border);
      border-radius:var(--radius-lg);
      background:var(--surface);
      box-shadow:var(--shadow);
    }
    .adviser-dashboard-head > div:first-child > span,.adviser-dashboard-head .adviser-period > span { color:var(--muted); font:600 .58rem var(--font-mono); letter-spacing:.14em; text-transform:uppercase; }
    .adviser-dashboard-head h1 { margin:.3rem 0 0; color:var(--text); font-size:clamp(1.55rem,3vw,2.1rem); }
    .adviser-dashboard-head p { margin:.35rem 0 0; color:var(--muted); font-size:.78rem; }
    .adviser-period { display:grid; gap:.3rem; text-align:right; }
    .adviser-period strong { color:var(--text); font-size:.82rem; font-weight:600; }
    .adviser-metrics { display:grid; grid-template-columns:repeat(4,minmax(0,1fr)); gap:.7rem; }
    .adviser-metric { display:grid; gap:.6rem; padding:.9rem; border:1px solid var(--border); border-radius:var(--radius-md); background:var(--surface); color:var(--ink-soft); text-decoration:none; transition:border-color .15s ease,transform .15s ease; }
    .adviser-metric:hover { border-color:var(--accent); transform:translateY(-2px); }
    .adviser-metric span { color:var(--muted); font-size:.68rem; font-weight:600; }
    .adviser-metric strong { color:var(--ink); font:700 1.65rem var(--font-mono); }
    .adviser-metric.emphasis { border-color:var(--accent); background:var(--accent-soft); }
    .adviser-panels { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:.8rem; }
    .adviser-panel { min-width:0; overflow:hidden; border:1px solid var(--border); border-radius:var(--radius-md); background:var(--surface); }
    .adviser-panel > header { display:flex; align-items:center; justify-content:space-between; gap:.7rem; padding:.9rem 1rem .75rem; border-bottom:1px solid var(--border); }
    .adviser-panel h2 { margin:0; color:var(--ink); font-size:.84rem; }
    .adviser-panel header p { margin:.2rem 0 0; color:var(--muted); font-size:.64rem; }
    .adviser-panel header a { flex:0 0 auto; color:var(--accent); font-size:.65rem; font-weight:700; text-decoration:none; }
    .adviser-panel header a:hover { text-decoration:underline; }
    .adviser-panel ul { display:grid; margin:0; padding:.3rem 1rem; list-style:none; }
    .adviser-panel li + li { border-top:1px solid var(--border); }
    .adviser-panel li > a { display:grid; grid-template-columns:minmax(0,1fr) auto; align-items:center; gap:.7rem; padding:.65rem 0; color:inherit; text-decoration:none; }
    .adviser-panel li > a:hover .adviser-row-copy strong { color:var(--accent); }
    .adviser-row-copy { display:grid; min-width:0; gap:.18rem; }
    .adviser-row-copy strong,.adviser-row-copy small { overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
    .adviser-row-copy strong { color:var(--ink-soft); font-size:.72rem; font-weight:600; }
    .adviser-row-copy small { color:var(--muted); font-size:.61rem; }
    .adviser-progress { grid-column:1/-1; height:5px; overflow:hidden; border-radius:99px; background:var(--border); }
    .adviser-progress i { display:block; height:100%; border-radius:99px; background:var(--accent); }
    .adviser-status,.adviser-deadline-kind { max-width:9rem; padding:.24rem .45rem; border:1px solid var(--border); border-radius:99px; color:var(--muted); font:600 .55rem var(--font-mono); text-transform:capitalize; }
    .adviser-status.pending { border-color:#b45309; color:#b45309; }
    .adviser-status.approved { border-color:var(--accent); color:var(--accent); }
    .adviser-status.rejected { border-color:var(--danger); color:var(--danger); }
    .adviser-status.revision_requested { border-color:#b45309; color:#b45309; }
    .adviser-empty { padding:1rem 0; color:var(--muted); font-size:.68rem; }
    .student-dashboard { display:grid; gap:1rem; }
    .student-metric { grid-template-columns:2rem minmax(0,1fr); grid-template-rows:auto auto; }
    .student-metric-icon { grid-row:1 / 3; color:var(--accent); }
    .student-metric small { color:var(--muted); font-size:.65rem; }
    .adviser-status.overdue { border-color:var(--danger); color:var(--danger); }
    .admin-dashboard { display: flex; flex-direction: column; gap: 1.15rem; }
    .admin-dashboard-head { display: flex; align-items: flex-end; justify-content: space-between; gap: 1rem; }
    .admin-dashboard-head > div:first-child > span,
    .admin-period > span {
      color: var(--muted);
      font: 600 .58rem var(--font-mono);
      letter-spacing: .16em;
      text-transform: uppercase;
    }
    .admin-dashboard-head h1 { margin: .32rem 0 0; color: var(--ink); font-size: clamp(1.55rem, 3vw, 2.2rem); }
    .admin-period { display: flex; flex-direction: column; gap: .28rem; text-align: right; }
    .admin-period strong { color: var(--ink-soft); font-size: .83rem; font-weight: 600; }
    .admin-widget-grid { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: .75rem; }
    .admin-widget {
      display: grid;
      grid-template-columns: 2.25rem minmax(0, 1fr) auto;
      align-items: center;
      gap: .75rem;
      min-width: 0;
      padding: .95rem;
      border: 1px solid var(--border);
      border-radius: 4px;
      background: var(--surface);
      color: var(--ink);
      text-decoration: none;
      transition: border-color .15s ease, transform .15s ease, box-shadow .15s ease;
    }
    .admin-widget:hover { border-color: var(--accent); transform: translateY(-2px); box-shadow: 0 8px 20px -16px var(--ink); }
    .admin-widget:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
    .admin-widget-icon {
      display: grid;
      place-items: center;
      width: 2.25rem;
      height: 2.25rem;
      border-radius: 4px;
      background: var(--accent-soft);
      color: var(--accent);
      font-size: 1.05rem;
    }
    .admin-widget-copy { display: flex; flex-direction: column; min-width: 0; gap: .18rem; }
    .admin-widget-copy strong { overflow: hidden; color: var(--ink-soft); font-size: .72rem; text-overflow: ellipsis; white-space: nowrap; }
    .admin-widget-copy small { overflow: hidden; color: var(--muted); font-size: .61rem; text-overflow: ellipsis; white-space: nowrap; }
    .admin-widget > b { color: var(--ink); font: 700 1.45rem var(--font-mono); }
    .admin-overview-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: .85rem; }
    .admin-overview-panel { min-width: 0; overflow: hidden; border: 1px solid var(--border); border-radius: 4px; background: var(--surface); }
    .admin-overview-panel > header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: .75rem;
      padding: .95rem 1rem .75rem;
      border-bottom: 1px solid var(--border);
    }
    .admin-overview-panel h2 { margin: 0; color: var(--ink); font-size: .84rem; font-weight: 650; }
    .admin-overview-panel header p { margin: .22rem 0 0; color: var(--muted); font-size: .64rem; }
    .admin-overview-panel header a { flex: 0 0 auto; color: var(--accent); font-size: .64rem; font-weight: 600; text-decoration: none; }
    .admin-overview-panel header a:hover { text-decoration: underline; }
    .admin-overview-panel ul { display: flex; flex-direction: column; margin: 0; padding: .35rem 1rem; list-style: none; }
    .admin-overview-panel li:not(.overview-empty) { display: flex; align-items: center; gap: .65rem; min-width: 0; padding: .62rem 0; }
    .admin-overview-panel li + li { border-top: 1px solid var(--border); }
    .admin-overview-panel li > div { display: flex; flex-direction: column; gap: .18rem; min-width: 0; }
    .admin-overview-panel li strong { overflow: hidden; color: var(--ink-soft); font-size: .71rem; font-weight: 600; text-overflow: ellipsis; white-space: nowrap; }
    .admin-overview-panel li small { overflow: hidden; color: var(--muted); font-size: .61rem; text-overflow: ellipsis; text-transform: capitalize; white-space: nowrap; }
    .overview-mark,
    .overview-avatar {
      display: grid;
      flex: 0 0 1.8rem;
      place-items: center;
      width: 1.8rem;
      height: 1.8rem;
      border-radius: 50%;
      background: var(--accent-soft);
      color: var(--accent);
      font: 600 .62rem var(--font-mono);
    }
    .overview-mark.alert { background: color-mix(in srgb, #d97706 14%, var(--surface)); color: #b45309; }
    .overview-empty { padding: 1rem 0; color: var(--muted); font-size: .68rem; }

    /* ------------------------------------------------------------- hero */
    .hero {
      position: relative;
      display: grid;
      grid-template-columns: minmax(0, 1.5fr) minmax(220px, .55fr);
      gap: 1rem;
      min-height: 196px;
      margin-bottom: 1rem;
      padding: 1.6rem 1.75rem;
      overflow: hidden;
      border-radius: var(--radius-lg);
      border: 1px solid var(--blue-border);
      background:
        radial-gradient(520px 240px at 100% 0%, var(--blue-soft), transparent 70%),
        linear-gradient(135deg, var(--surface) 0%, var(--surface-soft) 100%);
      box-shadow: var(--shadow);
    }

    .hero::after {
      content: '';
      position: absolute;
      right: -70px;
      bottom: -110px;
      width: 260px;
      height: 260px;
      border-radius: 50%;
      border: 26px solid var(--blue-soft);
      opacity: .8;
      pointer-events: none;
    }

    .hero-text {
      position: relative;
      z-index: 1;
      display: flex;
      flex-direction: column;
      align-items: flex-start;
      justify-content: center;
      gap: .55rem;
      max-width: 46rem;
    }

    .hero-kicker {
      display: inline-flex;
      align-items: center;
      gap: .5rem;
      font-family: var(--font-mono);
      font-size: .58rem;
      font-weight: 500;
      letter-spacing: .2em;
      text-transform: uppercase;
      color: var(--accent);
    }

    .hero-kicker i {
      width: 6px;
      height: 6px;
      background: var(--accent);
      border-radius: 50%;
      box-shadow: 0 0 0 3px rgba(70, 136, 211, .24);
    }

    .hero-text h1 {
      font-family: var(--font-display);
      font-size: clamp(2rem, 3.4vw, 2.9rem);
      font-weight: 800;
      line-height: .98;
      letter-spacing: -.045em;
      color: var(--text);
    }

    .hero-text h1 em {
      font-style: normal;
      font-weight: 800;
      color: var(--accent);
    }

    .hero-text p {
      max-width: 42ch;
      color: var(--muted);
      font-size: .88rem;
      line-height: 1.55;
    }

    .btn-cta {
      display: inline-flex;
      align-items: center;
      gap: .5rem;
      margin-top: .55rem;
      padding: .58rem 1.05rem;
      border-radius: var(--radius-md);
      background: var(--btn-gradient, var(--accent));
      color: #ffffff;
      font-size: .82rem;
      font-weight: 700;
      letter-spacing: .01em;
      box-shadow: 0 10px 22px -14px color-mix(in srgb, var(--accent) 85%, transparent);
      transition: background .16s ease, transform .16s ease, box-shadow .16s ease;
    }

    .btn-cta:hover {
      transform: translateY(-2px);
      box-shadow: 0 16px 28px -14px color-mix(in srgb, var(--accent) 90%, transparent);
    }

    .cta-arrow { font-size: .95rem; transition: transform .16s ease; }
    .btn-cta:hover .cta-arrow { transform: translateX(3px); }

    .hero-context {
      position: relative;
      z-index: 1;
      align-self: stretch;
      display: flex;
      flex-direction: column;
      gap: .3rem;
      padding: 1.05rem 1.1rem;
      border: 1px solid var(--border);
      border-radius: var(--radius-md);
      background: var(--surface-soft);
    }

    .hero-context > span {
      font-family: var(--font-mono);
      font-size: .54rem;
      letter-spacing: .2em;
      text-transform: uppercase;
      color: var(--muted);
    }

    .hero-context > strong {
      font-family: var(--font-display);
      font-size: 1.15rem;
      font-weight: 400;
      letter-spacing: -.02em;
      color: var(--text);
      line-height: 1.15;
    }

    .hero-context > small {
      font-size: .72rem;
      line-height: 1.4;
      color: var(--muted);
    }

    .stamp {
      display: flex;
      align-items: center;
      gap: .6rem;
      margin-top: auto;
      padding-top: .7rem;
      border-top: 1px solid var(--border);
    }

    .stamp b {
      font-family: var(--font-display);
      font-size: 1.9rem;
      font-weight: 800;
      line-height: 1;
      color: var(--accent);
    }

    .stamp span {
      font-family: var(--font-mono);
      font-size: .53rem;
      letter-spacing: .13em;
      line-height: 1.5;
      text-transform: uppercase;
      color: var(--muted);
    }

    /* ------------------------------------------------------------ stats */
    .stats {
      display: grid;
      grid-template-columns: repeat(4, 1fr);
      gap: .75rem;
      margin-bottom: 1rem;
    }

    .stat {
      position: relative;
      display: block;
      padding: 1rem 1.05rem .9rem;
      border: 1px solid var(--border);
      border-radius: var(--radius-md);
      background: var(--surface);
      transition: border-color .18s ease, transform .18s ease;
    }

    .stat:hover { border-color: var(--line-strong); transform: translateY(-2px); }

    .stat-index {
      display: block;
      font-family: var(--font-mono);
      font-size: .55rem;
      font-weight: 600;
      letter-spacing: .16em;
      color: var(--accent);
      margin-bottom: .7rem;
    }

    .stat-value {
      font-family: var(--font-display);
      font-size: 2.25rem;
      font-weight: 800;
      line-height: .9;
      letter-spacing: -.045em;
      color: var(--accent);
      font-variant-numeric: tabular-nums;
    }

    .stat-label {
      margin-top: .45rem;
      font-size: .74rem;
      font-weight: 600;
      letter-spacing: .01em;
      color: var(--muted);
    }

    .stat-rule {
      position: absolute;
      left: 1.05rem;
      right: 1.05rem;
      bottom: 0;
      height: 2px;
      background: var(--accent);
      transform: scaleX(.28);
      transform-origin: left;
      transition: transform .3s cubic-bezier(.3, .8, .2, 1);
    }

    .stat:hover .stat-rule { transform: scaleX(1); }

    /* ------------------------------------------------------------ layout */
    .grid-3 {
      display: grid;
      grid-template-columns: 1.35fr 1fr 1fr;
      gap: 1rem;
      margin-bottom: 1rem;
    }

    .grid-3.bottom { grid-template-columns: 1.25fr 1.05fr .85fr; }

    .panel {
      display: flex;
      flex-direction: column;
      padding: 1.05rem 1.15rem 1.15rem;
      border: 1px solid var(--border);
      border-radius: 4px;
      background: var(--surface);
    }

    .grid-3 > .panel { min-height: 100%; }

    /* ------------------------------------------------------- project status */
    .status-summary { display: grid; gap: .95rem; padding: .35rem 0 .2rem; }

    .status-line > div:first-child {
      display: flex;
      align-items: center;
      gap: .45rem;
      font-size: .78rem;
      color: var(--ink-soft);
    }

    .status-line strong {
      margin-left: auto;
      font-family: var(--font-mono);
      font-size: .72rem;
      font-weight: 500;
      color: var(--text);
    }

    .status-indicator { width: 7px; height: 7px; border-radius: 50%; background: var(--green); }
    .status-indicator.on_hold { background: var(--ochre); }
    .status-indicator.completed { background: var(--teal); }
    .status-indicator.overdue { background: var(--red); }

    .status-track { height: 4px; margin-top: .45rem; border-radius: 999px; background: var(--surface-2); overflow: hidden; }
    .status-track span { display: block; height: 100%; border-radius: 999px; background: var(--green); }
    .status-track span.on_hold { background: var(--amber); }
    .status-track span.completed { background: var(--teal); }
    .status-track span.overdue { background: var(--red); }

    /* --------------------------------------------------------- workload */
    .donut-wrap { display: flex; align-items: center; gap: 1rem; flex: 1; }

    .donut {
      position: relative;
      width: 104px;
      height: 104px;
      flex: 0 0 104px;
      display: grid;
      place-items: center;
      border-radius: 50%;
      background: var(--surface-2);
      box-shadow: inset 0 0 0 1px var(--border);
    }

    .donut::before {
      content: '';
      position: absolute;
      inset: 7px;
      border-radius: 50%;
      background: var(--surface);
      box-shadow: inset 0 0 0 1px var(--border);
    }

    .donut::after {
      content: '';
      position: absolute;
      inset: 0;
      border-radius: 50%;
      border: 1px dashed var(--line-strong);
      opacity: .55;
    }

    .donut-center {
      position: relative;
      z-index: 1;
      display: flex;
      flex-direction: column;
      align-items: center;
      line-height: 1.05;
    }

    .donut-center strong {
      font-family: var(--font-display);
      font-size: 1.6rem;
      font-weight: 400;
      letter-spacing: -.04em;
      color: var(--text);
    }

    .donut-center span {
      font-family: var(--font-mono);
      font-size: .5rem;
      letter-spacing: .14em;
      text-transform: uppercase;
      color: var(--muted);
    }

    .workload-list { list-style: none; margin: 0; padding: 0; flex: 1; min-width: 0; }

    .workload-list li {
      display: flex;
      align-items: center;
      gap: .45rem;
      padding: .32rem 0;
      border-bottom: 1px dotted var(--border);
      font-size: .76rem;
      color: var(--ink-soft);
    }

    .workload-list li:last-child { border-bottom: 0; }
    .w-name { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }

    .workload-list strong {
      margin-left: auto;
      font-family: var(--font-mono);
      font-size: .64rem;
      font-weight: 500;
      color: var(--text);
      white-space: nowrap;
    }

    .empty-summary { padding: .9rem 0; color: var(--muted); font-size: .78rem; }

    /* --------------------------------------------------------- deadlines */
    .deadline-list, .project-list, .activity-list { list-style: none; margin: 0; padding: 0; flex: 1; }

    .deadline-list li,
    .project-list li,
    .activity-list li { border-bottom: 1px solid var(--border); }

    .deadline-list li:last-child,
    .project-list li:last-child,
    .activity-list li:last-child { border-bottom: 0; }

    .hit {
      display: flex;
      align-items: center;
      gap: .7rem;
      padding: .62rem .45rem;
      margin: 0 -.45rem;
      border-radius: 2px;
      transition: background-color .14s ease, box-shadow .14s ease;
    }

    .hit:hover { background: var(--hover); box-shadow: inset 2px 0 0 var(--accent); }
    .hit:focus-visible { outline: 2px solid var(--accent); outline-offset: 1px; }

    .d-icon {
      width: 34px;
      height: 34px;
      flex: 0 0 34px;
      display: grid;
      place-items: center;
      border: 1px solid var(--border);
      border-radius: 2px;
      background: var(--surface-2);
      color: var(--accent);
      font-family: var(--font-mono);
      font-size: .5rem;
      font-weight: 500;
      letter-spacing: .06em;
    }

    .d-body { flex: 1; min-width: 0; }

    .d-body strong {
      display: block;
      font-size: .8rem;
      font-weight: 600;
      color: var(--text);
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    .d-body span { font-size: .7rem; color: var(--muted); }

    .d-when {
      display: grid;
      justify-items: end;
      gap: .05rem;
      flex: 0 0 auto;
    }

    .d-date {
      font-family: var(--font-mono);
      font-size: .58rem;
      letter-spacing: .04em;
      color: var(--muted);
      white-space: nowrap;
    }

    .d-time {
      font-family: var(--font-mono);
      font-size: .56rem;
      letter-spacing: .06em;
      color: var(--ink-soft);
      white-space: nowrap;
    }

    .d-date.soon { color: var(--danger); }
    .d-date.mid { color: var(--ochre); }
    .d-date.later { color: var(--muted); }

    /* ---------------------------------------------------------- projects */
    .project-hit {
      display: grid;
      grid-template-columns: auto 1fr auto auto;
      align-items: center;
      gap: .7rem;
      padding: .65rem .45rem;
      margin: 0 -.45rem;
    }

    .p-icon {
      width: 30px;
      height: 30px;
      display: grid;
      place-items: center;
      border: 1px solid var(--border);
      border-radius: 2px;
      background: var(--surface-2);
      font-size: .7rem;
    }

    .p-body { min-width: 0; }

    .p-body strong {
      display: block;
      font-size: .8rem;
      font-weight: 600;
      color: var(--text);
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    .status {
      display: inline-block;
      margin-top: .2rem;
      font-family: var(--font-mono);
      font-size: .52rem;
      letter-spacing: .1em;
      text-transform: uppercase;
      color: var(--muted);
    }

    .status.ongoing { color: var(--moss); }
    .status.on_hold { color: var(--ochre); }
    .status.completed { color: var(--rail); }
    .status.overdue { color: var(--danger); }

    :host-context([data-theme='dark']) .status.completed { color: var(--ochre); }

    .p-progress {
      display: flex;
      align-items: center;
      gap: .4rem;
      min-width: 86px;
      font-family: var(--font-mono);
      font-size: .58rem;
      color: var(--muted);
    }

    .track { width: 52px; height: 3px; background: var(--surface-2); border-radius: 999px; overflow: hidden; }
    .fill { height: 100%; }

    .p-avatars .av {
      display: grid;
      place-items: center;
      min-width: 26px;
      height: 22px;
      padding: 0 .3rem;
      border: 1px solid var(--border);
      border-radius: 2px;
      background: var(--surface-2);
      color: var(--muted);
      font-family: var(--font-mono);
      font-size: .55rem;
    }

    /* ---------------------------------------------------------- activity */
    .activity-hit {
      display: flex;
      align-items: flex-start;
      gap: .65rem;
      padding: .6rem .45rem;
      margin: 0 -.45rem;
    }

    .a-dot { margin-top: .4rem; background: var(--moss); }
    .a-dot.task_assigned { background: var(--rail); }
    .a-dot.file_uploaded { background: var(--ochre); }
    .a-dot.file_downloaded { background: var(--moss); }
    .a-dot.comment { background: var(--accent-2); }
    .a-dot.status_update { background: var(--accent); }

    .a-body p { font-size: .78rem; line-height: 1.4; color: var(--ink-soft); }

    .a-body time {
      display: block;
      margin-top: .15rem;
      font-family: var(--font-mono);
      font-size: .55rem;
      letter-spacing: .08em;
      text-transform: uppercase;
      color: var(--muted);
    }

    /* ------------------------------------------------------------- promo */
    .promo {
      position: relative;
      display: flex;
      flex-direction: column;
      justify-content: center;
      gap: .5rem;
      padding: 1.35rem;
      overflow: hidden;
      border-radius: 4px;
      border: 1px solid rgba(0, 0, 0, .25);
      background:
        linear-gradient(150deg, var(--rail) 0%, var(--rail-deep) 100%);
      color: var(--rail-ink);
    }

    .promo-step {
      font-family: var(--font-mono);
      font-size: .55rem;
      font-weight: 500;
      letter-spacing: .2em;
      text-transform: uppercase;
      color: var(--accent-2);
    }

    .promo h3 {
      font-family: var(--font-display);
      font-size: 1.05rem;
      font-weight: 400;
      line-height: 1.2;
      letter-spacing: -.025em;
      color: var(--rail-ink);
    }

    .flow-list {
      list-style: none;
      margin: .2rem 0 0;
      padding: 0;
    }

    .flow-list li + li a { border-top: 1px solid rgba(244, 237, 220, .13); }

    .flow-list a {
      display: grid;
      grid-template-columns: 1.4rem minmax(0, 1fr) auto;
      align-items: center;
      gap: .6rem;
      padding: .48rem .3rem;
      border-radius: 2px;
      color: var(--rail-ink);
      transition: background-color .14s ease;
    }

    .flow-list a:hover { background: rgba(244, 237, 220, .08); }

    .flow-num {
      display: grid;
      place-items: center;
      width: 1.4rem;
      height: 1.4rem;
      border: 1px solid rgba(227, 187, 133, .42);
      border-radius: 2px;
      font-family: var(--font-mono);
      font-size: .55rem;
      color: var(--accent-2);
    }

    .flow-copy {
      display: flex;
      flex-direction: column;
      gap: .04rem;
      min-width: 0;
    }

    .flow-copy strong {
      font-size: .75rem;
      font-weight: 600;
      color: var(--rail-ink);
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    .flow-copy small {
      font-family: var(--font-mono);
      font-size: .52rem;
      letter-spacing: .07em;
      text-transform: uppercase;
      color: var(--rail-muted);
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    .flow-arrow { color: var(--accent-2); font-size: .8rem; opacity: .7; }
    .flow-list a:hover .flow-arrow { opacity: 1; }

    /* --------------------------------------------------------- responsive */
    @media (max-width: 1180px) {
      .grid-3,
      .grid-3.bottom { grid-template-columns: 1fr 1fr; }
      .grid-3.bottom > .promo { grid-column: span 2; }
      .admin-widget-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
    }

    @media (max-width: 1000px) {
      .hero { grid-template-columns: 1fr; padding: 1.4rem; }
      .hero-context { display: none; }
    }

    @media (max-width: 900px) {
      .stats { grid-template-columns: repeat(2, 1fr); }
      .grid-3,
      .grid-3.bottom { grid-template-columns: 1fr; }
      .grid-3.bottom > .promo { grid-column: auto; }
      .hero-text h1 { font-size: 1.9rem; }
    }

    @media (max-width: 560px) {
      .stats { grid-template-columns: 1fr; }
      .donut-wrap { flex-direction: column; align-items: flex-start; }
      .workload-list { width: 100%; }
      .admin-dashboard-head { align-items: flex-start; flex-direction: column; }
      .admin-period { text-align: left; }
      .adviser-dashboard-head { align-items:flex-start; flex-direction:column; }
      .adviser-period { text-align:left; }
      .adviser-metrics { grid-template-columns:repeat(2,minmax(0,1fr)); }
      .adviser-panels { grid-template-columns:1fr; }
      .requests-panel .request-actions { width: 100%; }
      .requests-panel .request-actions button { flex: 1; }
      .admin-widget-grid,
      .admin-overview-grid { grid-template-columns: 1fr; }
    }
  `]
})
export class DashboardComponent {
  private readonly auth = inject(AuthService);
  readonly data = inject(DataService);
  colors = ['#102d4c', '#153c65', '#184c7a', '#1b5e9b', '#2b74b3', '#6ba1e2', '#a7c6ed'];
  isStudent = computed(() => this.auth.hasRole('student'));
  isLeader = computed(() => this.auth.hasRole('project_leader'));
  isAdviser = computed(() => this.auth.hasRole('adviser'));
  isAdmin = computed(() => this.auth.hasRole('admin'));
  stats = this.data.stats;
  readonly studentTasks = computed(() => {
    const userId = this.auth.user()?.id;
    return userId ? this.data.tasks().filter(task => task.assigneeId === userId) : [];
  });
  readonly studentTaskStats = computed(() => {
    const tasks = this.studentTasks();
    const today = new Date().toISOString().slice(0, 10);
    const isOverdue = (task: Task) =>
      task.status === 'overdue' || (task.status !== 'completed' && task.dueDate < today);
    const completed = tasks.filter(task => task.status === 'completed').length;
    const overdue = tasks.filter(isOverdue).length;
    return {
      total: tasks.length,
      completed,
      overdue,
      pending: tasks.length - completed - overdue
    };
  });
  readonly recentStudentTasks = computed(() =>
    this.studentTasks()
      .slice()
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .slice(0, 5)
  );
  readonly recentStudentSubmissions = computed(() =>
    this.studentTasks()
      .filter(task => !!task.submissionStatus || !!task.submittedAt)
      .slice()
      .sort((a, b) => (b.submittedAt ?? b.createdAt).localeCompare(a.submittedAt ?? a.createdAt))
      .slice(0, 4)
  );
  workload = this.data.workload;
  deadlines = this.data.deadlines;
  activities = this.data.activities;
  /** The dashboard shows the nearest dates only; the Deadlines page holds the full list. */
  readonly nextDeadlines = computed(() => this.deadlines().slice(0, 6));
  readonly recentSystemActivities = computed(() =>
    this.data.auditLogs().slice().sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 5)
  );
  readonly pendingAdviserApprovals = computed(() =>
    this.data.team()
      .filter(user => user.role === 'adviser' && user.approvalStatus === 'pending')
      .slice()
      .sort((a, b) => (a.createdAt ?? '').localeCompare(b.createdAt ?? ''))
  );
  readonly savingApprovalId = signal<string | null>(null);
  readonly approvalError = signal('');
  readonly approvalNotice = signal('');
  readonly respondingRequestId = signal<string | null>(null);
  readonly requestError = signal('');
  readonly requestNotice = signal('');
  readonly adviserProjectRequests = computed(() => {
    const adviserId = this.auth.user()?.id;
    return adviserId
      ? this.data.projects().filter(project => project.adviserId === adviserId && adviserRequestState(project) === 'pending')
      : [];
  });
  readonly adviserProjects = computed(() => {
    const adviserId = this.auth.user()?.id;
    return adviserId
      ? this.data.projects().filter(project => project.adviserId === adviserId && adviserRequestState(project) === 'accepted')
      : [];
  });
  readonly adviserTasks = computed(() => {
    const projectIds = new Set(this.adviserProjects().map(project => project.id));
    return this.data.tasks().filter(task => projectIds.has(task.projectId));
  });
  readonly adviserPendingReviewCount = computed(() =>
    this.adviserTasks().filter(task => task.submissionStatus === 'pending').length
  );
  readonly adviserActiveStudentCount = computed(() => {
    const assignedStudents = new Set(this.adviserProjects().flatMap(project => [
      ...project.memberIds,
      project.leaderId
    ]));
    return this.data.team().filter(user =>
      user.role === 'student' && user.isActive !== false && assignedStudents.has(user.id)
    ).length;
  });
  readonly adviserUpcomingDeadlines = computed(() => {
    const projectIds = new Set(this.adviserProjects().map(project => project.id));
    const today = new Date().toISOString().slice(0, 10);
    return this.data.deadlines()
      .filter(deadline => projectIds.has(deadline.projectId) && deadline.dueDate >= today)
      .slice()
      .sort((a, b) => a.dueDate.localeCompare(b.dueDate) || (a.dueTime ?? '').localeCompare(b.dueTime ?? ''));
  });
  readonly adviserRecentSubmissions = computed(() =>
    this.adviserTasks()
      .filter(task => !!task.submittedAt)
      .slice()
      .sort((a, b) => (b.submittedAt ?? '').localeCompare(a.submittedAt ?? ''))
      .slice(0, 5)
  );
  readonly recentlyRegisteredUsers = computed(() =>
    this.data.team().filter(user => !!user.createdAt)
      .slice()
      .sort((a, b) => (b.createdAt ?? '').localeCompare(a.createdAt ?? ''))
      .slice(0, 5)
  );
  readonly overdueProjectCount = computed(() => {
    const today = new Date().toISOString().slice(0, 10);
    return this.data.projects().filter(project =>
      project.status === 'overdue' ||
      (project.status !== 'completed' && project.status !== 'on_hold' && !!project.deadline && project.deadline < today)
    ).length;
  });
  readonly projectsRequiringAttention = computed(() => {
    const today = new Date().toISOString().slice(0, 10);
    return this.data.projects()
      .filter(project =>
        project.status === 'overdue' ||
        project.status === 'on_hold' ||
        (project.status !== 'completed' && !!project.deadline && project.deadline < today)
      )
      .slice()
      .sort((a, b) => (a.deadline ?? '9999-12-31').localeCompare(b.deadline ?? '9999-12-31'))
      .slice(0, 5);
  });
  readonly projectStatusFilter = signal<'all' | Project['status']>('all');

  readonly myProjects = computed(() => {
    const uid = this.auth.user()?.id;
    if (this.isAdmin() || !uid) return this.data.projects();
    return this.data.getProjectsByUser(uid);
  });

  readonly filteredProjects = computed(() => {
    const status = this.projectStatusFilter();
    const projects = this.myProjects();
    return status === 'all' ? projects : projects.filter(project => project.status === status);
  });

  readonly recentActivities = computed(() =>
    this.activities().slice()
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .slice(0, 5)
  );

  readonly completedTaskCount = computed(() =>
    this.data.tasks().filter(task => task.status === 'completed').length
  );

  readonly pendingTaskCount = computed(() =>
    this.data.tasks().filter(task => task.status !== 'completed').length
  );

  async respondToProjectRequest(project: Project, decision: 'accepted' | 'declined'): Promise<void> {
    if (this.respondingRequestId()) return;
    this.respondingRequestId.set(project.id);
    this.requestError.set('');
    this.requestNotice.set('');
    try {
      await this.data.respondToProjectRequest(project.id, decision);
      this.requestNotice.set(
        decision === 'accepted'
          ? `You accepted to advise “${project.title}”. It now appears under your assigned projects.`
          : `You declined the request to advise “${project.title}”.`
      );
    } catch (error) {
      console.error('Adviser request response failed.', error);
      this.requestError.set(
        error instanceof Error && error.message
          ? error.message
          : 'Unable to respond to this project request. Check your connection and try again.'
      );
    } finally {
      this.respondingRequestId.set(null);
    }
  }

  async reviewAdviserRegistration(
    applicant: User,
    decision: 'approved' | 'rejected'
  ): Promise<void> {
    if (this.savingApprovalId()) return;
    this.savingApprovalId.set(applicant.id);
    this.approvalError.set('');
    this.approvalNotice.set('');
    try {
      await this.data.reviewAdviserRegistration(applicant.id, decision);
      this.approvalNotice.set(
        `${applicant.name}’s adviser application was ${decision}.`
      );
    } catch (error) {
      console.error('Adviser registration review failed.', error);
      this.approvalError.set(
        error instanceof Error ? error.message : 'Unable to update this adviser application.'
      );
    } finally {
      this.savingApprovalId.set(null);
    }
  }

  projectAttentionLabel(project: Project): string {
    if (project.status === 'on_hold') return 'On hold';
    if (project.status === 'overdue' || (!!project.deadline && project.deadline < new Date().toISOString().slice(0, 10))) {
      return 'Overdue';
    }
    return 'Needs attention';
  }

  initials(name: string): string {
    return name.trim().split(/\s+/).slice(0, 2).map(part => part.charAt(0)).join('').toUpperCase() || '?';
  }

  registeredOn(user: User): string {
    return user.createdAt ? this.formatDate(user.createdAt) : 'Date not recorded';
  }

  firstName = computed(() => {
    const n = this.auth.user()?.name ?? 'there';
    return n.split(' ')[0];
  });

  greeting(): string {
    const hour = new Date().getHours();
    return hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';
  }

  roleLabel(): string {
    if (this.isAdmin()) return 'Administrator';
    if (this.isAdviser()) return 'Instructor / Adviser';
    if (this.isLeader()) return 'Project Leader';
    return 'Student';
  }

  primaryRoute(): string {
    if (this.isAdmin()) return '/admin';
    if (this.isAdviser()) return '/adviser';
    if (this.isLeader()) return '/projects';
    return '/tasks';
  }

  primaryAction(): string {
    if (this.isAdmin()) return 'Manage SPMS';
    if (this.isAdviser()) return 'Review assigned projects';
    if (this.isLeader()) return 'Manage my projects';
    return 'Continue my tasks';
  }

  projectsRoute(): string {
    return '/projects';
  }

  taskRoute(): string {
    return '/tasks';
  }

  peopleRoute(): string {
    if (this.isAdmin()) return '/admin';
    if (this.isLeader()) return '/workload';
    return '/contributions';
  }

  activityRoute(projectId?: string): string {
    if (projectId) return this.isAdviser() ? '/adviser' : '/projects';
    if (this.isAdmin()) return '/admin';
    if (this.isAdviser()) return '/adviser';
    return '/projects';
  }

  academicPeriod(): string {
    const settings = this.data.systemSettings();
    return [settings.semester, settings.academicYear].filter(Boolean).join(' · ') || 'Not configured';
  }

  projectTitle(projectId: string): string {
    return this.data.projects().find(project => project.id === projectId)?.title ?? 'Project';
  }

  studentTaskStatus(task: Task): string {
    if (task.submissionStatus) return this.studentSubmissionStatus(task);
    return this.statusLabel(task.status);
  }

  studentTaskStatusClass(task: Task): string {
    if (task.submissionStatus) return task.submissionStatus;
    if (task.status !== 'completed' && (task.status === 'overdue' || task.dueDate < new Date().toISOString().slice(0, 10))) {
      return 'overdue';
    }
    return task.status;
  }

  studentSubmissionStatus(task: Task): string {
    switch (task.submissionStatus) {
      case 'pending': return 'Pending review';
      case 'approved': return 'Approved';
      case 'revision_requested': return 'Needs revision';
      case 'rejected': return 'Rejected';
      default: return 'Submitted';
    }
  }

  readonly adminStudentCount = computed(() =>
    this.data.team().filter(user => user.role === 'student').length
  );

  readonly adminAdviserCount = computed(() =>
    this.data.team().filter(user => user.role === 'adviser').length
  );

  adviserProjectTaskCount(projectId: string): number {
    return this.adviserTasks().filter(task => task.projectId === projectId).length;
  }

  adviserProjectTitle(projectId: string): string {
    return this.adviserProjects().find(project => project.id === projectId)?.title ?? 'Project';
  }

  adviserMemberName(userId: string): string {
    return this.data.team().find(user => user.id === userId)?.name ?? 'Student';
  }

  adviserSubmissionParams(task: { projectId: string; id: string; submissionStatus?: string }): Record<string, string> {
    return {
      projectId: task.projectId,
      taskId: task.id,
      ...(task.submissionStatus === 'pending' ? { review: 'pending' } : {})
    };
  }

  readonly projectStatusCounts = computed<Array<{ status: string; label: string; count: number; percent: number }>>(() => {
    const projects = this.myProjects();
    const today = new Date().toISOString().slice(0, 10);
    const statuses = [
      { status: 'ongoing', label: 'In progress' },
      { status: 'on_hold', label: 'On hold' },
      { status: 'completed', label: 'Completed' },
      { status: 'overdue', label: 'Overdue' }
    ];
    return statuses.map(item => {
      const count = projects.filter(project => {
        const status = project.status === 'completed'
          ? 'completed'
          : project.status === 'on_hold'
            ? 'on_hold'
            : project.status === 'overdue' || (!!project.deadline && project.deadline < today)
              ? 'overdue'
              : 'ongoing';
        return status === item.status;
      }).length;
      return {
        ...item,
        count,
        percent: projects.length ? Math.round((count / projects.length) * 100) : 0
      };
    });
  });

  readonly teamSummary = computed<Array<{ user: { id: string; name: string; role: string }; value: string }>>(() => {
    if (this.isAdmin()) {
      return this.data.team().slice(0, 5).map(user => ({
        user,
        value: user.role.replace('_', ' ')
      }));
    }
    if (this.isLeader()) {
      return this.workload().slice(0, 5).map(item => ({
        user: item.user,
        value: `${item.assigned} open`
      }));
    }
    return this.data.contributions().slice(0, 5).map(item => ({
      user: item.user,
      value: `${item.completedTasks}/${item.assignedTasks} done`
    }));
  });

  statusLabel(s: string): string {
    if (s === 'on_hold') return 'On hold';
    if (s === 'ongoing') return 'In progress';
    return s.charAt(0).toUpperCase() + s.slice(1);
  }

  formatDate(iso: string): string {
    const d = new Date(iso);
    return d.toLocaleDateString('en-US', { month: 'short', day: '2-digit', year: 'numeric' });
  }

  dateClass(iso: string): string {
    const days = (new Date(iso).getTime() - Date.now()) / 86400000;
    if (days < 7) return 'soon';
    if (days < 14) return 'mid';
    return 'later';
  }

  clock(value?: string): string {
    return formatTime(value);
  }

  relativeTime(iso: string): string {
    const mins = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
    if (mins < 1) return 'Just now';
    if (mins < 60) return mins + 'm ago';
    const hrs = Math.round(mins / 60);
    if (hrs < 24) return hrs + 'h ago';
    return Math.round(hrs / 24) + 'd ago';
  }
}
