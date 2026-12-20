import { ChangeDetectionStrategy, Component, computed, effect, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { DataService } from '../../core/services/data.service';
import { AuthService } from '../../core/services/auth.service';
import { ModalDialogDirective } from '../../core/directives/modal-dialog.directive';
import { adviserRequestState, Project, ProjectStatus, Task, TaskStatus, UserRole } from '../../core/models/models';
import { formatTime } from '../../core/utils/date-time';

@Component({
  selector: 'app-projects',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterLink, ModalDialogDirective],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="page-head">
      <div>
        <h1>{{ pageTitle() }}</h1>
      </div>
      @if (canCreate() && !feedbackOnly()) {
        <button class="btn-primary" (click)="openCreate()">+ New Project</button>
      }
    </div>

    @if (feedbackOnly()) {
      <p class="feedback-intro">Read-only adviser comments and revision guidance for your projects. Open a project to see its full feedback history.</p>
    }

    <label class="project-search">
      <span>Find a project</span>
      <input type="search" [ngModel]="searchQuery()" (ngModelChange)="searchQuery.set($event)"
        placeholder="Search project names or descriptions" aria-label="Search projects" />
    </label>

    @if (error()) { <div class="operation-error">{{ error() }}</div> }
    @if (data.projectsError()) { <div class="operation-error" role="alert">{{ data.projectsError() }}</div> }
    @if (requestNotice()) { <div class="operation-notice" role="status">{{ requestNotice() }}</div> }
    @if (requestError() && !viewingId()) { <div class="operation-error" role="alert">{{ requestError() }}</div> }

    @if (showForm()) {
      <dialog appModal class="modal project-form-modal" [modalDismissible]="!saving()"
        (dismissed)="closeForm()" role="dialog" aria-modal="true"
        aria-labelledby="project-form-title">
        <div class="modal-shell">
          <header class="modal-head">
            <div class="modal-heading">
              <h2 id="project-form-title">{{ editingId() ? 'Edit project' : 'Create project' }}</h2>
              <p class="modal-sub">{{ editingId() ? 'Update the brief, deadline, team and progress.' : 'Set up a workspace with a clear brief, deadline and team.' }}</p>
            </div>
            <button class="modal-close" type="button" (click)="closeForm()" [disabled]="saving()" aria-label="Close project form">
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 18 18 6M6 6l12 12" /></svg>
            </button>
          </header>
          <div class="modal-body modal-grid project-form-body">
            @if (error()) { <div class="operation-error">{{ error() }}</div> }
            <label class="project-title-field">Title
              <input [(ngModel)]="form.title" maxlength="250" placeholder="Project title" autofocus />
            </label>
            <label class="project-description-field">Description
              <textarea [(ngModel)]="form.description" maxlength="5000" rows="3" placeholder="What is this project about?"></textarea>
            </label>
            <div class="project-options project-basics">
              <label>Deadline <input type="date" [(ngModel)]="form.deadline" [min]="today" /></label>
              <label>Deadline time <small>(optional)</small><input type="time" [(ngModel)]="form.deadlineTime" /></label>
              <label>Adviser
                <select [(ngModel)]="form.adviserId">
                  <option value="">No adviser</option>
                  @for (adviser of advisers(); track adviser.id) {
                    <option [value]="adviser.id">{{ adviser.name }}</option>
                  }
                </select>
                <small class="field-hint">The adviser receives a request to accept or decline this project.</small>
              </label>
            </div>
            <fieldset class="member-picker">
              <legend>Project members</legend>
              @for (member of eligibleMembers(); track member.id) {
                <label>
                  <input
                    type="checkbox"
                    [checked]="form.memberIds.includes(member.id)"
                    [disabled]="member.id === auth.user()?.id"
                    (change)="toggleMember(member.id, $event)"
                  />
                  <span>{{ member.name }} <small>{{ member.role.replace('_', ' ') }}</small></span>
                </label>
              }
            </fieldset>
            @if (editingId()) {
              <div class="project-options project-status-fields">
                <label>Status
                  <select [(ngModel)]="form.status">
                    <option value="ongoing">In progress</option>
                    <option value="on_hold">On hold</option>
                    <option value="completed">Completed</option>
                  </select>
                </label>
                <label>Progress <input type="range" min="0" max="100" [(ngModel)]="form.progress" /></label>
              </div>
            }
          </div>
          <footer class="modal-actions project-form-actions">
            <button class="btn-ghost" type="button" [disabled]="saving()" (click)="closeForm()">Cancel</button>
            <button class="btn-primary" type="button" [disabled]="saving()" [attr.aria-busy]="saving()"
              (click)="editingId() ? saveEdit() : create()">{{ saving() ? (editingId() ? 'Saving…' : 'Creating…') : (editingId() ? 'Save changes' : 'Create project') }}</button>
          </footer>
        </div>
      </dialog>
    }

    @if (viewing(); as project) {
      <dialog appModal class="modal project-view" (dismissed)="closeView()"
        role="dialog" aria-modal="true" aria-labelledby="project-view-title">
        <div class="modal-shell">
          <header class="modal-head project-view-head">
            <div class="modal-heading view-heading">
              <span class="badge" [class]="project.status">{{ statusLabel(project.status) }}</span>
              <h2 id="project-view-title">{{ project.title }}</h2>
              <p class="modal-sub">{{ project.description || 'No description recorded for this project.' }}</p>
            </div>
            <button class="modal-close" type="button" (click)="closeView()" aria-label="Close project details">
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 18 18 6M6 6l12 12" /></svg>
            </button>
          </header>

          <div class="modal-body modal-grid project-view-body">
            <div class="view-facts">
              <div><span>Progress</span><strong>{{ project.progress }}%</strong></div>
              <div><span>Deadline</span><strong>{{ project.deadline ? formatDate(project.deadline, project.deadlineTime) : 'Not set' }}</strong></div>
              <div><span>Team</span><strong>{{ participantIdsOf(project).length }}</strong></div>
            </div>
            <div class="view-progress"><div class="track"><div class="fill" [style.width.%]="project.progress"></div></div></div>

            @if (requestState(project) === 'pending') {
              <div class="request-banner pending" role="status">
                <div class="request-banner-copy">
                  <strong>{{ canRespond(project) ? 'Project advising request' : 'Awaiting adviser acceptance' }}</strong>
                  <p>
                    @if (canRespond(project)) {
                      {{ personName(project.leaderId) }} invited you to advise this project. Accept to supervise the team, or decline to return the request to the project leader.
                    } @else {
                      {{ personName(project.adviserId || '') }} has been invited to advise this project and has not responded yet.
                    }
                  </p>
                  @if (requestError()) { <p class="request-error" role="alert">{{ requestError() }}</p> }
                </div>
                @if (canRespond(project)) {
                  <div class="request-banner-actions">
                    <button type="button" class="btn-decline" [disabled]="respondingId() === project.id" (click)="respond(project, 'declined')">{{ respondingId() === project.id ? 'Saving…' : 'Decline' }}</button>
                    <button type="button" class="btn-accept" [disabled]="respondingId() === project.id" (click)="respond(project, 'accepted')">Accept</button>
                  </div>
                }
              </div>
            } @else if (requestState(project) === 'declined') {
              <div class="request-banner declined" role="status">
                <div class="request-banner-copy">
                  <strong>Adviser request declined</strong>
                  <p>{{ canManage(project) ? 'The invited adviser declined this project. Edit the project to send a request to another adviser.' : 'The invited adviser declined this project. The project leader can send a request to another adviser.' }}</p>
                </div>
              </div>
            }

            <div class="view-columns">
              <div class="view-team">
                <section class="view-section">
                  <h3>Leadership</h3>
                  <ul class="people">
                    <li>
                      <span class="avatar">{{ initialsOf(project.leaderId) }}</span>
                      <div><strong>{{ personName(project.leaderId) }}</strong><small>Project leader</small></div>
                    </li>
                    <li>
                      @if (project.adviserId) {
                        <span class="avatar">{{ initialsOf(project.adviserId) }}</span>
                        <div><strong>{{ personName(project.adviserId) }}</strong><small>Adviser</small></div>
                      } @else {
                        <span class="avatar avatar-empty">–</span>
                        <div>
                          <strong>No adviser assigned</strong>
                          <small>{{ requestState(project) === 'declined' ? 'Previous adviser request was declined' : 'Ask the project leader to request one' }}</small>
                        </div>
                      }
                    </li>
                  </ul>
                </section>

                <section class="view-section">
                  <h3>Members <span class="section-count">{{ memberIdsOf(project).length }}</span></h3>
                  <ul class="people">
                    @for (id of memberIdsOf(project); track id) {
                      <li>
                        <span class="avatar">{{ initialsOf(id) }}</span>
                        <div>
                          <strong>{{ personName(id) }}{{ id === auth.user()?.id ? ' · you' : '' }}</strong>
                          <small>{{ personRole(id) }}</small>
                        </div>
                      </li>
                    } @empty {
                      <li class="people-empty">No student members have been added yet.</li>
                    }
                  </ul>
                </section>
              </div>

              <section class="view-section tasks-section">
                <h3>{{ auth.hasRole('student') ? 'Your tasks in this project' : 'Tasks on this project' }}</h3>
                @if (canRespond(project)) {
                  <p class="view-note">Accept the advising request to view and supervise this project’s tasks.</p>
                } @else if (projectTasks(project.id).length) {
                  <ul class="view-tasks">
                    @for (task of projectTasks(project.id); track task.id) {
                      <li>
                        <span class="status" [class]="task.status">{{ taskStatusLabel(task.status) }}</span>
                        <a class="task-title" [routerLink]="['/tasks']"
                          [queryParams]="{ projectId: project.id, taskId: task.id }">{{ task.title }}</a>
                        <span class="task-due">{{ formatDate(task.dueDate, task.dueTime) }}</span>
                      </li>
                    }
                  </ul>
                } @else {
                  <p class="view-note">No tasks are assigned to this project yet.</p>
                }
                @if (!canRespond(project)) {
                  <a class="project-flow-link" [routerLink]="['/tasks']"
                    [queryParams]="{ projectId: project.id }">Open all project tasks →</a>
                }
              </section>
            </div>

            @if (project.feedback?.length && !canRespond(project)) {
              <section class="view-section feedback-section">
                <h3>Adviser feedback</h3>
                @for (note of project.feedback; track $index) {
                  <p class="view-note">{{ note }}</p>
                }
              </section>
            }
          </div>

          <footer class="modal-actions">
            @if (!canRespond(project)) {
              <a class="btn-ghost" [routerLink]="['/deadlines']"
                [queryParams]="{ projectId: project.id }">Calendar &amp; Deadlines</a>
              @if (auth.hasRole('student', 'project_leader', 'adviser')) {
                <a class="btn-ghost" [routerLink]="['/files']"
                  [queryParams]="{ projectId: project.id }">Files</a>
                <a class="btn-ghost" [routerLink]="['/contributions']"
                  [queryParams]="{ projectId: project.id }">Contributions</a>
              }
            }
            @if (canManage(project)) {
              <button type="button" class="btn-ghost" (click)="openEdit(project); closeView()">Edit project</button>
            }
            <button type="button" class="btn-primary" (click)="closeView()">Close</button>
          </footer>
        </div>
      </dialog>
    }

    @if (deleteTarget(); as project) {
      <dialog appModal class="modal modal-sm confirm-modal delete-project-modal"
        [modalDismissible]="!deleting()" (dismissed)="cancelDelete()"
        role="dialog" aria-modal="true" aria-labelledby="delete-project-title">
        <div class="modal-shell">
          <header class="modal-head">
            <div class="modal-heading">
              <h2 id="delete-project-title">Delete project</h2>
              <p class="modal-sub">{{ project.title }}</p>
            </div>
            <button class="modal-close" type="button" (click)="cancelDelete()" [disabled]="deleting()" aria-label="Close delete project">
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 18 18 6M6 6l12 12" /></svg>
            </button>
          </header>
          <div class="modal-body">
            <p class="modal-warn">Deleting this project permanently removes its tasks, shared files, comments, and activity history. This cannot be undone.</p>
            @if (deleteError()) { <div class="operation-error" role="alert">{{ deleteError() }}</div> }
          </div>
          <footer class="modal-actions">
            <button type="button" class="btn-ghost cancel" (click)="cancelDelete()" [disabled]="deleting()">Cancel</button>
            <button type="button" class="btn-danger danger" (click)="deleteProject()" [disabled]="deleting()">
              {{ deleting() ? 'Deleting…' : 'Delete project' }}
            </button>
          </footer>
        </div>
      </dialog>
    }

    <div class="project-grid">
      @for (p of visibleProjects(); track p.id) {
        <article class="project-card" role="button" tabindex="0"
          [attr.aria-label]="'View details for ' + p.title"
          (click)="openView(p)"
          (keydown.enter)="openView(p)"
          (keydown.space)="openView(p); $event.preventDefault()">
          <div class="card-top" [style.border-top-color]="p.color">
            <div class="badge-row">
              <span class="badge" [class]="p.status">{{ statusLabel(p.status) }}</span>
              @if (requestState(p) === 'pending') {
                <span class="request-chip pending">{{ canRespond(p) ? 'Awaiting your response' : 'Adviser request pending' }}</span>
              } @else if (requestState(p) === 'declined') {
                <span class="request-chip declined">Adviser declined</span>
              }
            </div>
            <h3>{{ p.title }}</h3>
            <p>{{ p.description }}</p>
          </div>
          <div class="card-meta">
            <div class="progress-row">
              <div class="track"><div class="fill" [style.width.%]="p.progress" [style.background]="p.color"></div></div>
              <span>{{ p.progress }}%</span>
            </div>
            <div class="meta-row">
              <span>{{ participantIdsOf(p).length }} on team</span>
              @if (p.deadline) {
                <span>Due {{ formatDate(p.deadline, p.deadlineTime) }}</span>
              }
            </div>
            @if (p.feedback?.length) {
              <div class="latest-feedback">
                <strong>Latest adviser feedback</strong>
                <p>{{ latestFeedback(p) }}</p>
              </div>
            }
            @if (canRespond(p)) {
              <div class="card-actions request-card-actions">
                <button type="button" class="danger" [disabled]="respondingId() === p.id"
                  (click)="$event.stopPropagation(); respond(p, 'declined')"
                  (keydown.enter)="$event.stopPropagation()" (keydown.space)="$event.stopPropagation()">
                  {{ respondingId() === p.id ? 'Saving…' : 'Decline' }}
                </button>
                <button type="button" class="accept" [disabled]="respondingId() === p.id"
                  (click)="$event.stopPropagation(); respond(p, 'accepted')"
                  (keydown.enter)="$event.stopPropagation()" (keydown.space)="$event.stopPropagation()">
                  Accept
                </button>
              </div>
            }
            @if (canManage(p)) {
              <div class="card-actions">
                <button type="button" (click)="openEdit(p); $event.stopPropagation()">Edit</button>
                <button type="button" class="danger" (click)="askDelete(p); $event.stopPropagation()">Delete</button>
              </div>
            }
            <div class="card-open">
              <span>View team &amp; tasks</span>
              <span aria-hidden="true">→</span>
            </div>
          </div>
        </article>
      } @empty {
        <div class="empty-projects">
          <span class="empty-mark">▣</span>
          <h2>{{ feedbackOnly() ? 'No adviser feedback yet' : auth.hasRole('student') ? 'No project assigned yet' : auth.hasRole('adviser') ? 'No projects assigned to you' : auth.hasRole('admin') ? 'No projects found' : 'Start a project workspace' }}</h2>
          @if (feedbackOnly()) {
            <p>Feedback from your assigned adviser will appear here.</p>
          } @else if (canCreate()) {
            <button class="btn-primary" type="button" (click)="openCreate()">Create a project</button>
          }
        </div>
      }
    </div>
  `,
  styles: [`
    .page-head {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      margin-bottom: 1.5rem;
    }
    .page-head h1 { margin: 0; font-size: 1.5rem; color: var(--text); }
    .page-head p { margin: 0.25rem 0 0; color: var(--muted); font-size: 0.9rem; }
    .feedback-intro { max-width:650px; margin:-.9rem 0 1.1rem; color:var(--muted); font-size:.82rem; line-height:1.55; }
    .project-search { display:grid; gap:.35rem; max-width:440px; margin:0 0 1rem; color:var(--muted); font-size:.72rem; font-weight:600; }
    .project-search input { width:100%; min-height:40px; padding:.5rem .7rem; border:1px solid var(--border); border-radius:8px; background:var(--field); color:var(--text); font:inherit; }
    .operation-notice {
      margin-bottom: 1rem;
      padding: .65rem .8rem;
      border: 1px solid var(--green-border);
      border-radius: 12px;
      background: var(--green-soft);
      color: var(--green);
      font-size: .8rem;
      line-height: 1.45;
    }
    .field-hint { color: var(--muted); font-size: .68rem; font-weight: 500; line-height: 1.4; white-space: normal; }
    .btn-primary {
      padding: 0.65rem 1.2rem;
      background: linear-gradient(135deg, var(--accent), var(--accent));
      color: var(--rail-ink);
      border: none;
      border-radius: 10px;
      font-weight: 600;
      cursor: pointer;
    }
    .btn-ghost {
      padding: 0.65rem 1.2rem;
      background: var(--surface-2);
      border: none;
      border-radius: 10px;
      cursor: pointer;
    }
    .project-grid {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(300px, 1fr));
      gap: 1.1rem;
    }
    .project-card {
      background: var(--surface);
      border-radius: 16px;
      border: 1px solid var(--border);
      overflow: hidden;
      cursor: pointer;
      transition: box-shadow 0.15s, border-color 0.15s, transform 0.15s;
    }
    .project-card:hover { box-shadow: 0 8px 24px rgba(0,0,0,0.06); }
    .project-card:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
    .card-open {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: .5rem;
      margin-top: .8rem;
      padding-top: .6rem;
      border-top: 1px solid var(--border);
      font-family: var(--font-mono);
      font-size: .55rem;
      letter-spacing: .1em;
      text-transform: uppercase;
      color: var(--accent);
    }
    .project-view {
      --modal-width: 940px;
      --modal-max-height: 48rem;
    }
    .view-heading .badge {
      justify-self: start;
      margin: 0 0 .15rem;
      padding: .22rem .6rem;
      border: 1px solid transparent;
    }
    .view-heading h2 { font-size: clamp(1.25rem, 2.2vw, 1.5rem); }
    .view-heading .modal-sub { max-width: 68ch; font-size: .84rem; line-height: 1.5; }
    .project-view-body { gap: .9rem; }
    .view-columns {
      display: grid;
      grid-template-columns: minmax(0, 1.08fr) minmax(0, .92fr);
      align-items: start;
      gap: 1rem;
      min-width: 0;
    }
    .view-team {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      align-content: start;
      gap: .8rem;
      min-width: 0;
    }
    .tasks-section,
    .feedback-section { align-content: start; min-width: 0; }
    .view-facts { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: .55rem; }
    .view-facts div {
      display: grid;
      gap: .12rem;
      padding: .5rem .6rem;
      border: 1px solid var(--border);
      border-radius: 2px;
      background: var(--surface-2);
      min-width: 0;
    }
    .view-facts span {
      font-family: var(--font-mono);
      font-size: .52rem;
      letter-spacing: .12em;
      text-transform: uppercase;
      color: var(--muted);
    }
    .view-facts strong { font-size: .82rem; color: var(--text); }
    .view-progress .track { height: 5px; background: var(--border); border-radius: 999px; overflow: hidden; }
    .view-section { display: grid; align-content: start; gap: .4rem; min-width: 0; }
    .view-section h3 {
      display: flex;
      align-items: center;
      gap: .45rem;
      margin: 0;
      font-family: var(--font-mono);
      font-size: .56rem;
      font-weight: 500;
      letter-spacing: .16em;
      text-transform: uppercase;
      color: var(--muted);
    }
    .section-count {
      padding: 0 .3rem;
      border: 1px solid var(--border);
      border-radius: 2px;
      color: var(--ink-soft);
    }
    .people { list-style: none; margin: 0; padding: 0; display: grid; gap: .3rem; }
    .people li {
      display: flex;
      align-items: center;
      gap: .6rem;
      padding: .4rem .5rem;
      border: 1px solid var(--border);
      border-radius: 2px;
      background: var(--surface);
    }
    .people .avatar { width: 28px; height: 28px; flex: 0 0 28px; font-size: .58rem; }
    .avatar-empty { color: var(--muted) !important; }
    .people strong { display: block; font-size: .8rem; font-weight: 600; color: var(--text); }
    .people small {
      font-family: var(--font-mono);
      font-size: .52rem;
      letter-spacing: .08em;
      text-transform: uppercase;
      color: var(--muted);
    }
    .people-empty { color: var(--muted); font-size: .78rem; border-style: dashed; }
    .view-tasks { list-style: none; margin: 0; padding: 0; display: grid; }
    .view-tasks li {
      display: grid;
      grid-template-columns: minmax(6rem, auto) minmax(0, 1fr) auto;
      align-items: center;
      gap: .55rem;
      padding: .38rem .1rem;
      border-bottom: 1px dotted var(--border);
      font-size: .78rem;
    }
    .view-tasks li:last-child { border-bottom: 0; }
    .task-title { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: var(--text); text-decoration:none; }
    .task-title:hover { color:var(--accent); text-decoration:underline; }
    .project-flow-link { justify-self:start; color:var(--accent); font-size:.72rem; font-weight:700; text-decoration:none; }
    .project-flow-link:hover { text-decoration:underline; text-underline-offset:3px; }
    .task-due { font-family: var(--font-mono); font-size: .58rem; color: var(--muted); white-space: nowrap; }
    .view-note {
      margin: 0;
      padding: .5rem .65rem;
      border-left: 2px solid var(--accent);
      background: var(--surface-2);
      color: var(--ink-soft);
      font-size: .79rem;
      line-height: 1.5;
    }
    .card-top {
      padding: 1.25rem;
      border-top: 4px solid var(--accent);
    }
    .badge {
      font-size: 0.7rem;
      font-weight: 600;
      padding: 0.2rem 0.55rem;
      border-radius: 999px;
      display: inline-block;
      margin-bottom: 0.5rem;
    }
    .badge-row { display:flex; flex-wrap:wrap; align-items:center; gap:.35rem; margin-bottom:.5rem; }
    .badge-row .badge { margin-bottom:0; }
    .badge.ongoing { background: var(--surface-2); color: var(--moss); }
    .badge.on_hold { background: var(--accent-soft); color: var(--ochre); }
    .badge.completed { background: var(--surface-2); color: var(--accent); }
    .badge.overdue { background: var(--danger-soft); color: var(--danger); }
    .request-chip {
      display: inline-flex;
      align-items: center;
      padding: .2rem .55rem;
      border: 1px solid var(--border);
      border-radius: 999px;
      font-family: var(--font-mono);
      font-size: .57rem;
      font-weight: 700;
      letter-spacing: .05em;
      line-height: 1.25;
      text-transform: uppercase;
      white-space: nowrap;
    }
    .request-chip.pending { background: var(--amber-soft); border-color: var(--amber-border); color: var(--amber); }
    .request-chip.declined { background: var(--red-soft); border-color: var(--red-border); color: var(--red); }
    .request-banner {
      display: flex;
      align-items: center;
      justify-content: space-between;
      flex-wrap: wrap;
      gap: .9rem;
      padding: .8rem .9rem;
      border: 1px solid var(--amber-border);
      border-left: 3px solid var(--amber);
      border-radius: 12px;
      background: var(--amber-soft);
    }
    .request-banner.declined { border-color: var(--red-border); border-left-color: var(--red); background: var(--red-soft); }
    .request-banner-copy { display: grid; flex: 1 1 240px; gap: .25rem; min-width: 0; }
    .request-banner-copy strong { color: var(--text); font-size: .82rem; }
    .request-banner-copy p { margin: 0; color: var(--ink-soft); font-size: .76rem; line-height: 1.45; }
    .request-banner-copy .request-error { color: var(--danger); font-weight: 600; }
    .request-banner-actions { display: flex; flex-wrap: wrap; align-items: center; gap: .45rem; }
    .btn-accept, .btn-decline {
      padding: .5rem .9rem;
      border: 1px solid transparent;
      border-radius: 9px;
      font: inherit;
      font-size: .76rem;
      font-weight: 700;
      cursor: pointer;
      transition: background-color .15s ease, border-color .15s ease, transform .15s ease;
    }
    .btn-accept { background: var(--accent); border-color: var(--accent); color: var(--rail-ink); }
    .btn-accept:hover:not(:disabled) { filter: brightness(1.05); transform: translateY(-1px); }
    .btn-decline { background: var(--surface); border-color: var(--border); color: var(--danger); }
    .btn-decline:hover:not(:disabled) { background: var(--red-soft); border-color: var(--red-border); }
    .btn-accept:disabled, .btn-decline:disabled { opacity: .55; cursor: not-allowed; }
    .card-top h3 { margin: 0 0 0.4rem; font-size: 1.05rem; color: var(--text); }
    .card-top p { margin: 0; font-size: 0.85rem; color: var(--muted); line-height: 1.4; }
    .card-meta { padding: 0 1.25rem 1.25rem; }
    .progress-row {
      display: flex;
      align-items: center;
      gap: 0.5rem;
      margin-bottom: 0.75rem;
      font-size: 0.8rem;
      color: var(--muted);
    }
    .track {
      flex: 1;
      height: 8px;
      background: var(--border);
      border-radius: 999px;
      overflow: hidden;
    }
    .fill { height: 100%; border-radius: 999px; }
    .meta-row {
      display: flex;
      justify-content: space-between;
      font-size: 0.8rem;
      color: var(--muted);
    }
    .latest-feedback { margin-top:.75rem; padding:.7rem; border-left:3px solid var(--accent); border-radius:0 9px 9px 0; background:var(--surface-soft,var(--surface-2)); }
    .latest-feedback strong { color:var(--text,var(--text)); font-size:.72rem; }
    .latest-feedback p { margin:.3rem 0 0; color:var(--muted,var(--muted)); font-size:.76rem; line-height:1.45; }
    .empty-projects { display:grid; justify-items:center; grid-column:1/-1; gap:.5rem; padding:3rem 1.25rem; border:1px dashed var(--border); border-radius:16px; background:var(--surface); text-align:center; }
    .empty-mark { display:grid; width:46px; height:46px; place-items:center; border-radius:14px; background:var(--surface-2); color:var(--accent); }
    .empty-projects h2 { margin:.3rem 0 0; color:var(--text,var(--text)); font-size:1rem; }
    .empty-projects p { max-width:440px; margin:0; color:var(--muted,var(--muted)); font-size:.82rem; line-height:1.5; }
    .card-actions { display:flex; justify-content:flex-end; gap:.45rem; margin-top:.75rem; }
    .card-actions button { border:1px solid var(--border); background: var(--surface); color:var(--ink-soft); border-radius:8px; padding:.38rem .65rem; font-size:.75rem; cursor:pointer; }
    .card-actions .danger { color:var(--danger); border-color:var(--danger-soft); }
    .card-actions button:disabled { opacity:.55; cursor:not-allowed; }
    .card-actions .accept { background:var(--accent); border-color:var(--accent); color:var(--rail-ink); font-weight:700; }
    .card-actions .accept:hover { background:var(--btn-hover, var(--accent)); border-color:var(--accent); color:var(--rail-ink); filter:brightness(1.04); }
    .project-form-modal {
      --modal-width: 960px;
      --modal-max-height: 48rem;
    }
    .project-form-body {
      grid-template-columns: minmax(0, 1.15fr) minmax(0, .85fr);
      gap: .8rem 1rem;
    }
    .project-form-body > .operation-error,
    .project-form-body > .project-title-field { grid-column: 1 / -1; }
    .project-form-body > .project-description-field,
    .project-form-body > .member-picker { grid-column: 1; }
    .project-form-body > .project-basics,
    .project-form-body > .project-status-fields { grid-column: 2; }
    .project-title-field input { font-size: .95rem; font-weight: 600; }
    .project-description-field textarea { min-height: 92px; }
    .project-options {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      align-items: start;
      gap: .7rem;
      width: 100%;
      min-width: 0;
    }
    .project-basics label:last-child { grid-column: 1 / -1; }
    .member-picker {
      display: block;
      box-sizing: border-box;
      width: 100%;
      min-width: 0;
      max-height: 11rem;
      margin: 0;
      padding: .55rem .75rem .6rem;
      overflow-x: hidden;
      overflow-y: auto;
      overscroll-behavior: contain;
      scrollbar-width: thin;
      border: 1px solid var(--border);
      border-radius: 12px;
      background: var(--surface-soft);
    }
    .member-picker legend {
      padding: 0 .3rem;
      color: var(--ink-soft);
      font-size: .78rem;
      font-weight: 700;
    }
    .modal .member-picker label {
      display: flex;
      flex-direction: row;
      align-items: center;
      gap: .55rem;
      width: 100%;
      min-height: 1.9rem;
      padding: .28rem .2rem;
      color: var(--ink-soft);
      font-size: .8rem;
      font-weight: 500;
      cursor: pointer;
    }
    .member-picker input[type="checkbox"] {
      flex: 0 0 16px;
      width: 16px;
      height: 16px;
      margin: 0;
      padding: 0;
    }
    .member-picker label > span { min-width: 0; overflow-wrap: anywhere; }
    .member-picker small {
      margin-left: .25rem;
      color: var(--muted);
      font-size: .68rem;
      font-weight: 500;
      text-transform: capitalize;
    }
    .project-status-fields label:last-child input[type="range"] { margin-top: .75rem; }
    .operation-error {
      padding: .65rem .8rem;
      border-radius: 8px;
      font-size: .8rem;
    }
    @media (max-width: 860px) {
      .view-columns { grid-template-columns: 1fr; }
    }
    @media (max-width: 760px) {
      .project-form-body { grid-template-columns: minmax(0, 1fr); }
      .project-form-body > .project-description-field,
      .project-form-body > .project-basics,
      .project-form-body > .member-picker,
      .project-form-body > .project-status-fields { grid-column: 1; }
    }
    @media (max-width: 560px) {
      .view-facts { grid-template-columns: repeat(auto-fit, minmax(140px, 1fr)); }
    }
    @media (max-width: 520px) {
      .project-options { grid-template-columns: 1fr; }
      .view-team { grid-template-columns: 1fr; }
      .view-tasks li { grid-template-columns: auto minmax(0, 1fr); row-gap: .2rem; }
      .task-due { grid-column: 2; }
      .request-banner-actions { width: 100%; }
      .request-banner-actions button { flex: 1; }
    }
  `]
})
export class ProjectsComponent {
  readonly data = inject(DataService);
  readonly auth = inject(AuthService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  showForm = signal(false);
  saving = signal(false);
  editingId = signal<string | null>(null);
  readonly today = new Date().toISOString().slice(0, 10);
  error = signal('');
  readonly requestNotice = signal('');
  readonly requestError = signal('');
  readonly respondingId = signal<string | null>(null);
  form = { title: '', description: '', deadline: '', deadlineTime: '', adviserId: '', memberIds: [] as string[], status: 'ongoing' as ProjectStatus, progress: 0 };
  readonly searchQuery = signal('');
  readonly feedbackOnly = signal(false);
  private readonly pendingProjectId = signal<string | null>(null);
  projects = this.data.projects;
  advisers = computed(() => this.data.team().filter(member => member.role === 'adviser' && member.isActive !== false));
  eligibleMembers = computed(() => this.data.team().filter(member =>
    member.isActive !== false && (member.role === 'student' || member.role === 'project_leader')
  ));
  readonly visibleProjects = computed(() => {
    const user = this.auth.user();
    if (!user) return [];
    const accessibleProjects = this.auth.hasRole('admin')
      ? this.projects()
      : this.auth.hasRole('adviser')
        ? this.projects().filter(project => project.adviserId === user.id)
        : this.auth.hasRole('project_leader')
          ? this.projects().filter(project => project.leaderId === user.id)
          : this.projects().filter(project => project.memberIds.includes(user.id));
    const query = this.searchQuery().trim().toLowerCase();
    const projects = this.feedbackOnly()
      ? accessibleProjects.filter(project => !!project.feedback?.length)
      : accessibleProjects;
    const ordered = this.auth.hasRole('adviser')
      ? projects.slice().sort((a, b) =>
          Number(adviserRequestState(b) === 'pending') - Number(adviserRequestState(a) === 'pending')
        )
      : projects;
    return ordered.filter(project =>
      !query
      || project.title.toLowerCase().includes(query)
      || project.description.toLowerCase().includes(query)
    );
  });

  readonly viewingId = signal<string | null>(null);
  readonly deleteTarget = signal<Project | null>(null);
  readonly deleting = signal(false);
  readonly deleteError = signal('');
  /** Looked up from the live list so the panel reflects edits and deletes. */
  readonly viewing = computed<Project | null>(() => {
    const id = this.viewingId();
    return id ? this.projects().find(project => project.id === id) ?? null : null;
  });

  constructor() {
    this.route.queryParamMap.pipe(takeUntilDestroyed()).subscribe(params => {
      this.searchQuery.set(params.get('q') ?? '');
      this.feedbackOnly.set(params.get('section') === 'feedback' && this.auth.hasRole('project_leader'));
      this.pendingProjectId.set(params.get('projectId'));
    });
    effect(() => {
      const projectId = this.pendingProjectId();
      if (projectId && this.projects().some(project => project.id === projectId)) {
        this.viewingId.set(projectId);
      }
    });
  }

  canCreate(): boolean {
    return this.auth.hasRole('project_leader');
  }

  openView(project: Project): void {
    this.requestError.set('');
    this.viewingId.set(project.id);
  }

  closeView(): void {
    this.requestError.set('');
    this.viewingId.set(null);
    if (this.pendingProjectId()) {
      this.pendingProjectId.set(null);
      void this.router.navigate([], {
        relativeTo: this.route,
        queryParams: { projectId: null },
        queryParamsHandling: 'merge',
        replaceUrl: true
      });
    }
  }

  closeForm(): void {
    if (this.saving()) return;
    this.showForm.set(false);
  }

  /** Members list without the leader and adviser, who are shown under Leadership. */
  memberIdsOf(project: Project): string[] {
    return (project.memberIds ?? []).filter(id => id !== project.leaderId && id !== project.adviserId);
  }

  /** Everyone attached to the project: leader, adviser and student members, deduplicated. */
  participantIdsOf(project: Project): string[] {
    const ids: Array<string | undefined> = [project.leaderId, project.adviserId, ...(project.memberIds ?? [])];
    return [...new Set(ids.filter((id): id is string => !!id))];
  }

  personName(id: string): string {
    return this.data.team().find(member => member.id === id)?.name ?? 'Unknown member';
  }

  personRole(id: string): string {
    const role = this.data.team().find(member => member.id === id)?.role;
    return this.roleLabel(role);
  }

  initialsOf(id: string): string {
    return this.personName(id)
      .split(' ')
      .filter(Boolean)
      .map(part => part[0])
      .slice(0, 2)
      .join('')
      .toUpperCase() || '?';
  }

  roleLabel(role: UserRole | undefined): string {
    if (role === 'project_leader') return 'Project leader';
    if (role === 'adviser') return 'Adviser';
    if (role === 'admin') return 'Administrator';
    return 'Student';
  }

  projectTasks(projectId: string): Task[] {
    return this.data.tasks()
      .filter(task => task.projectId === projectId)
      .slice(0, 8);
  }

  taskStatusLabel(status: TaskStatus): string {
    if (status === 'in_progress') return 'In progress';
    if (status === 'todo') return 'To do';
    return status.charAt(0).toUpperCase() + status.slice(1);
  }

  formatDate(value: string, time?: string): string {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return 'No date';
    const label = new Date(`${value}T00:00:00`).toLocaleDateString('en-US', { month: 'short', day: '2-digit', year: 'numeric' });
    const clock = formatTime(time);
    return clock ? `${label} · ${clock}` : label;
  }

  pageTitle(): string {
    if (this.feedbackOnly()) return 'Adviser Feedback';
    if (this.auth.hasRole('student')) return 'My project';
    if (this.auth.hasRole('adviser')) return 'Assigned projects';
    return 'Projects & members';
  }

  canManage(project: Project): boolean {
    const userId = this.auth.user()?.id;
    return this.auth.hasRole('project_leader') && project.leaderId === userId;
  }

  requestState(project: Project) {
    return adviserRequestState(project);
  }

  canRespond(project: Project): boolean {
    const userId = this.auth.user()?.id;
    return this.auth.hasRole('adviser')
      && !!userId
      && project.adviserId === userId
      && adviserRequestState(project) === 'pending';
  }

  async respond(project: Project, decision: 'accepted' | 'declined'): Promise<void> {
    if (this.respondingId() || !this.canRespond(project)) return;
    this.respondingId.set(project.id);
    this.requestError.set('');
    this.requestNotice.set('');
    try {
      await this.data.respondToProjectRequest(project.id, decision);
      this.requestNotice.set(
        decision === 'accepted'
          ? `You accepted to advise “${project.title}”. It is now one of your assigned projects.`
          : `You declined the request to advise “${project.title}”.`
      );
      if (this.viewingId() === project.id || this.pendingProjectId() === project.id) {
        this.closeView();
      }
    } catch (error) {
      console.error('Adviser request response failed.', error);
      this.requestError.set(
        error instanceof Error && error.message
          ? error.message
          : 'The request could not be updated. Check your connection and try again.'
      );
    } finally {
      this.respondingId.set(null);
    }
  }

  statusLabel(s: ProjectStatus): string {
    if (s === 'on_hold') return 'On hold';
    if (s === 'ongoing') return 'In progress';
    return s.charAt(0).toUpperCase() + s.slice(1);
  }

  latestFeedback(project: Project): string {
    const feedback = project.feedback;
    return feedback?.[feedback.length - 1] ?? '';
  }

  openCreate(): void {
    if (!this.canCreate()) return;
    this.resetForm();
    const userId = this.auth.user()?.id;
    this.form.memberIds = userId ? [userId] : [];
    this.error.set('');
    this.requestError.set('');
    this.requestNotice.set('');
    this.showForm.set(true);
  }

  toggleMember(memberId: string, event: Event): void {
    const selected = (event.target as HTMLInputElement).checked;
    const memberIds = new Set(this.form.memberIds);
    if (selected) memberIds.add(memberId);
    else memberIds.delete(memberId);
    const currentUserId = this.auth.user()?.id;
    if (currentUserId) memberIds.add(currentUserId);
    this.form.memberIds = [...memberIds];
  }

  async create(): Promise<void> {
    if (this.saving()) return;
    if (!this.canCreate()) {
      this.error.set('Only project leaders can create projects.');
      return;
    }
    const user = this.auth.user();
    if (!user || !this.form.title.trim()) {
      this.error.set('Enter a project title before creating it.');
      return;
    }
    if (this.form.deadline && this.form.deadline < this.today) {
      this.error.set('The deadline cannot be in the past.');
      return;
    }
    this.saving.set(true);
    this.error.set('');
    try {
      const adviserId = this.form.adviserId;
      const adviser = this.data.team().find(member => member.id === adviserId);
      await this.data.addProject({
        title: this.form.title.trim(),
        description: this.form.description.trim(),
        leaderId: user.id,
        memberIds: this.form.memberIds,
        adviserId,
        deadline: this.form.deadline || undefined,
        deadlineTime: this.form.deadlineTime || undefined,
        color: 'var(--accent)',
        status: this.form.status,
        progress: Number(this.form.progress)
      });
      this.requestNotice.set(adviser
        ? `Project created. ${adviser.name} received a request to accept or decline.`
        : 'Project created.');
      this.resetForm();
    } catch (error) {
      console.error('Project creation failed.', error);
      this.saving.set(false);
      this.error.set(error instanceof Error && error.message === 'Choose an active adviser for this project.'
        ? error.message
        : 'Project was not created. Check your Firebase connection and permissions.');
    }
  }

  openEdit(project: Project): void {
    this.saving.set(false);
    this.editingId.set(project.id);
    this.error.set('');
    this.requestError.set('');
    this.requestNotice.set('');
    this.form = {
      title: project.title,
      description: project.description,
      deadline: project.deadline ?? '',
      deadlineTime: project.deadlineTime ?? '',
      adviserId: project.adviserId ?? '',
      memberIds: [...project.memberIds],
      status: project.status,
      progress: project.progress
    };
    this.showForm.set(true);
  }

  async saveEdit(): Promise<void> {
    if (this.saving()) return;
    const id = this.editingId();
    if (!id || !this.form.title.trim()) return;
    if (this.form.deadline && this.form.deadline < this.today) {
      this.error.set('The deadline cannot be in the past.');
      return;
    }
    this.saving.set(true);
    this.error.set('');
    try {
      const existing = this.data.projects().find(project => project.id === id);
      const nextAdviserId = this.form.adviserId || '';
      const adviserChanged = nextAdviserId !== (existing?.adviserId ?? '');
      const adviser = this.data.team().find(member => member.id === nextAdviserId);
      await this.data.updateProject(id, {
        title: this.form.title.trim(),
        description: this.form.description.trim(),
        deadline: this.form.deadline || undefined,
        deadlineTime: this.form.deadlineTime || undefined,
        adviserId: nextAdviserId,
        memberIds: this.form.memberIds,
        status: this.form.status,
        progress: Number(this.form.progress)
      });
      this.requestNotice.set(adviserChanged && nextAdviserId
        ? `Project updated. ${adviser?.name ?? 'The adviser'} received a request to accept or decline.`
        : 'Project updated.');
      this.resetForm();
    } catch (error) {
      console.error('Project update failed.', error);
      this.saving.set(false);
      this.error.set(error instanceof Error && error.message === 'Choose an active adviser for this project.'
        ? error.message
        : 'Project was not updated. Check your Firebase connection and permissions.');
    }
  }

  askDelete(project: Project): void {
    if (!this.canManage(project) || this.deleting()) return;
    this.deleteError.set('');
    this.deleteTarget.set(project);
  }

  cancelDelete(): void {
    if (this.deleting()) return;
    this.deleteTarget.set(null);
    this.deleteError.set('');
  }

  async deleteProject(): Promise<void> {
    const project = this.deleteTarget();
    if (!project || this.deleting()) return;
    this.deleting.set(true);
    this.deleteError.set('');
    try {
      await this.data.deleteProject(project.id);
      this.deleteTarget.set(null);
    } catch (error) {
      console.error('Project deletion failed.', error);
      this.deleteError.set(error instanceof Error && error.message.startsWith('Project deleted, but browser-local files')
        ? error.message
        : 'Project was not deleted. Check your Firebase connection and permissions.');
    } finally {
      this.deleting.set(false);
    }
  }

  resetForm(): void {
    this.saving.set(false);
    this.form = { title: '', description: '', deadline: '', deadlineTime: '', adviserId: '', memberIds: [], status: 'ongoing', progress: 0 };
    this.error.set('');
    this.editingId.set(null);
    this.closeForm();
  }
}
