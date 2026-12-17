import { Component, ElementRef, inject, signal, ViewChild } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { DataService, MAX_SHARED_FILE_BYTES } from '../../core/services/data.service';
import { AuthService } from '../../core/services/auth.service';
import { FileItem, Task, TaskStatus, TaskSubmissionStatus, User, UserRole } from '../../core/models/models';
import { dueSortKey, formatTime, isValidTime } from '../../core/utils/date-time';

/** Sort order for the task list: high first, then medium, then low. */
const PRIORITY_RANK: Record<Task['priority'], number> = { high: 0, medium: 1, low: 2 };

@Component({
  selector: 'app-tasks',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterLink],
  template: `
    <div class="page-head">
      <div>
        <h1>{{ taskPageTitle() }}</h1>
      </div>
      @if (canManageTasks()) {
        <button class="add-btn" type="button" (click)="openCreate()">
          + New task
        </button>
      }
    </div>

    @let rows = filteredTasks();

    <div class="toolbar">
      <label class="search-field">
        <span class="search-icon" aria-hidden="true">⌕</span>
        <input type="search" [(ngModel)]="search" placeholder="Search tasks or projects" aria-label="Search tasks or projects" />
      </label>
      <select [(ngModel)]="statusFilter" aria-label="Filter tasks by status">
        <option value="all">All statuses</option>
        <option value="pending">Pending</option>
        <option value="todo">To do</option>
        <option value="in_progress">In progress</option>
        <option value="completed">Completed</option>
        <option value="overdue">Overdue</option>
      </select>
      @if (auth.hasRole('adviser')) {
        <button type="button" class="review-filter" [class.active]="pendingReviewsOnly()" (click)="togglePendingReviews()">
          {{ pendingReviewsOnly() ? 'Showing pending reviews' : 'Pending reviews' }}
        </button>
      }
      @if (auth.hasRole('student')) {
        <button type="button" class="review-filter" [class.active]="submissionsOnly()" (click)="toggleMySubmissions()">
          {{ submissionsOnly() ? 'Showing My Submissions' : 'My Submissions' }} · {{ submittedTaskCount() }}
        </button>
      }
      <span class="count">{{ rows.length }} {{ rows.length === 1 ? 'task' : 'tasks' }}</span>
      <span class="sort-note">Sorted by priority, then deadline</span>
    </div>
    @if (projectFilter() || taskFilter() || feedbackOnly() || submissionsOnly() || statusFilter !== 'all') {
      <div class="context-filter">
        <span>
          {{ feedbackOnly() ? 'Showing adviser feedback' : submissionsOnly() ? 'Showing submitted tasks' : statusFilter !== 'all' ? 'Showing ' + statusFilter.replace('_', ' ') + ' tasks' : taskFilter() ? 'Showing the linked task' : 'Showing tasks for ' + projectTitle(projectFilter()) }}
        </span>
        @if (projectFilter()) {
          <a [routerLink]="['/projects']" [queryParams]="{ projectId: projectFilter() }">Open project</a>
        }
        <button type="button" (click)="clearRouteContext()">Show all tasks</button>
      </div>
    }
    @if (actionError()) { <div class="action-error">{{ actionError() }}</div> }

    @if (showForm()) {
      <dialog #taskCreateDialog class="modal task-create-modal" role="dialog" aria-modal="true"
        (click)="closeCreateOnBackdrop($event, taskCreateDialog)"
        (cancel)="closeCreateOnCancel($event)"
        aria-labelledby="task-create-title">
          <h2 id="task-create-title">Create task</h2>
          @if (actionError()) { <div class="action-error">{{ actionError() }}</div> }
          <label class="task-title-field"
            >Task title
            <input
              [(ngModel)]="form.title"
              placeholder="What needs to be done?"
          /></label>
          <label
            >Project
            <select [(ngModel)]="form.projectId" (ngModelChange)="selectProject($event)">
              <option value="">Select a project</option>
              @for (project of data.projects(); track project.id) {
                <option [value]="project.id">{{ project.title }}</option>
              }
            </select>
          </label>
          <label
            >Assignee
            <select [(ngModel)]="form.assigneeId">
              <option value="">Select a team member</option>
              @for (member of teamForSelectedProject(); track member.id) {
                <option [value]="member.id">{{ member.name }}</option>
              }
            </select>
          </label>
          <label
            >Priority
            <select [(ngModel)]="form.priority">
              <option value="low">Low</option>
              <option value="medium">Medium</option>
              <option value="high">High</option>
            </select>
          </label>
          <label
            >Due date <input type="date" [(ngModel)]="form.dueDate"
              [min]="tomorrow"
          /></label>
          <label>Due time <small>(optional)</small>
            <input type="time" [(ngModel)]="form.dueTime" />
          </label>
          <div class="modal-actions">
            <button type="button" class="cancel" (click)="closeCreate()">
              Cancel
            </button>
            <button type="button" class="save" (click)="create()">
              Create task
            </button>
          </div>
      </dialog>
    }

    @if (adjustTask(); as task) {
      <div class="modal-backdrop" (click)="closeAdjust()">
        <div class="modal" (click)="$event.stopPropagation()">
          <h2>Adjust task</h2>
          <p class="modal-sub">{{ task.title }} · {{ projectTitle(task.projectId) }}</p>
          <label>Priority
            <select [(ngModel)]="adjustForm.priority">
              <option value="low">Low</option>
              <option value="medium">Medium</option>
              <option value="high">High</option>
            </select>
          </label>
          <label>Due date
            <input type="date" [(ngModel)]="adjustForm.dueDate" [min]="tomorrow" />
          </label>
          @if (canManageTasks()) {
            <label>Due time <small>(optional)</small>
              <input type="time" [(ngModel)]="adjustForm.dueTime" />
            </label>
          }
          @if (adjustError()) { <div class="action-error">{{ adjustError() }}</div> }
          <div class="modal-actions">
            <button type="button" class="cancel" (click)="closeAdjust()">Cancel</button>
            <button type="button" class="save" (click)="saveAdjust()">Save changes</button>
          </div>
        </div>
      </div>
    }

    @if (reviewTask(); as task) {
      <div class="modal-backdrop" (click)="closeReview()">
        <div class="modal review-modal" (click)="$event.stopPropagation()">
          <h2>Task feedback</h2>
          <p class="modal-sub">{{ task.title }} · due {{ formatDue(task.dueDate, task.dueTime) }}</p>
          <div class="comment-list">
            @for (comment of commentsFor(task.id); track comment.id) {
              <article class="comment">
                <header>
                  <strong>{{ comment.authorName }}</strong>
                  <span>{{ roleLabel(comment.authorRole) }} · {{ shortTime(comment.createdAt) }}</span>
                </header>
                <p>{{ comment.body }}</p>
              </article>
            } @empty {
              <p class="comment-empty">No feedback on this task yet.</p>
            }
          </div>
            @if (task.reviewComment) {
              <div class="review-decision">
                <strong>Adviser decision: {{ task.submissionStatus?.replace('_', ' ') }}</strong>
                <p>{{ task.reviewComment }}</p>
              </div>
            }
            @if (task.submissionStatus === 'pending' && auth.hasRole('adviser')) {
              <section class="submission-review">
                <h3>Submitted work</h3>
                @if (submissionFile(task); as file) {
                  <button type="button" class="submission-download" (click)="downloadSubmission(task)">
                    Download {{ file.name }}
                  </button>
                } @else {
                  <p class="comment-empty">The submitted file is not available.</p>
                }
                @if (task.submittedAt) { <small>Submitted {{ shortTime(task.submittedAt) }}</small> }
                <label>Review comment
                  <textarea [(ngModel)]="commentDraft" maxlength="2000"
                    placeholder="Explain your decision or give revision guidance..."></textarea>
                </label>
                @if (submissionError()) { <div class="action-error">{{ submissionError() }}</div> }
              </section>
            } @else if (canReviewTask(task)) {
            @if (reviewOpen(task)) {
              <textarea
                [(ngModel)]="commentDraft"
                maxlength="2000"
                placeholder="Leave guidance for this task..."
              ></textarea>
              @if (commentError()) { <div class="action-error">{{ commentError() }}</div> }
            } @else {
              <p class="closed-note">Review closed — this task is past its due date.</p>
            }
          }
          <div class="modal-actions">
            <button type="button" class="cancel" (click)="closeReview()">Close</button>
            @if (task.submissionStatus === 'pending' && auth.hasRole('adviser')) {
              <button type="button" class="cancel danger-action" [disabled]="reviewingSubmission()" (click)="reviewSubmission(task.id, 'rejected')">Reject</button>
              <button type="button" class="cancel" [disabled]="reviewingSubmission()" (click)="reviewSubmission(task.id, 'revision_requested')">Request revision</button>
              <button type="button" class="save" [disabled]="reviewingSubmission()" (click)="reviewSubmission(task.id, 'approved')">
                {{ reviewingSubmission() ? 'Saving…' : 'Approve' }}
              </button>
            } @else if (canReviewTask(task) && reviewOpen(task)) {
              <button type="button" class="save" (click)="submitComment(task.id)">Post comment</button>
            }
          </div>
        </div>
      </div>
    }

    @if (submissionTask(); as task) {
      <div class="modal-backdrop" (click)="closeSubmission()">
        <div class="modal submission-modal" (click)="$event.stopPropagation()">
          <h2>Submit for adviser review</h2>
          <p class="modal-sub">{{ task.title }} · {{ projectTitle(task.projectId) }}</p>
          <p class="submission-guidance">Attach the finished work. Your adviser will approve it, request revisions, or reject it with feedback.</p>
          <label>Submission file
            <input type="file" (change)="selectSubmissionFile($event)" />
          </label>
          @if (submissionFileToUpload(); as file) {
            <p class="selected-file">{{ file.name }} · {{ fileSize(file.size) }}</p>
          }
          @if (submissionError()) { <div class="action-error">{{ submissionError() }}</div> }
          <div class="modal-actions">
            <button type="button" class="cancel" (click)="closeSubmission()">Cancel</button>
            <button type="button" class="save" [disabled]="!submissionFileToUpload() || submittingTask()"
              (click)="submitForReview(task)">
              {{ submittingTask() ? 'Submitting…' : 'Submit for review' }}
            </button>
          </div>
        </div>
      </div>
    }

    <div class="task-table">
      <div class="thead" aria-hidden="true">
        <span>Task</span>
        <span>Project</span>
        <span>Priority</span>
        <span>Deadline</span>
        <span>Status</span>
        <span class="th-actions">Actions</span>
      </div>
      @for (t of rows; track t.id) {
        <div class="trow" [class.done]="t.status === 'completed'">
          <span class="title" data-label="Task">{{ t.title }}</span>
          <a class="muted project-link" data-label="Project"
            [routerLink]="['/projects']" [queryParams]="{ projectId: t.projectId }">
            {{ projectTitle(t.projectId) }}
          </a>
          <span class="prio" [class]="t.priority" data-label="Priority">
            <span class="prio-dot" aria-hidden="true"></span>{{ priorityLabel(t.priority) }}
          </span>
          @if (t.status !== 'completed') {
            <a class="due due-link" [class.late]="isOverdue(t)" [attr.datetime]="t.dueDate + (t.dueTime ? 'T' + t.dueTime : '')"
              [routerLink]="['/deadlines']" [queryParams]="{ projectId: t.projectId, taskId: t.id }"
              data-label="Deadline">{{ formatDue(t.dueDate, t.dueTime) }}</a>
          } @else {
            <time class="due" [attr.datetime]="t.dueDate + (t.dueTime ? 'T' + t.dueTime : '')"
              data-label="Deadline">{{ formatDue(t.dueDate, t.dueTime) }}</time>
          }
          <span class="status" [class]="taskStatusClass(t)" data-label="Status">{{ taskDisplayLabel(t) }}</span>
          <div class="actions" data-label="Actions">
            @if (canActOnTask(t)) {
              @if (auth.hasRole('student')) {
                @if (t.status === 'todo' || (t.status !== 'in_progress' && isOverdue(t))) {
                  <button type="button" (click)="start(t.id)">Start</button>
                }
                @if (t.status === 'in_progress' && t.submissionStatus === 'pending') {
                  <span class="submission-waiting">Awaiting adviser</span>
                } @else if (t.status === 'in_progress' && t.submissionStatus !== 'approved') {
                  <button type="button" (click)="openSubmission(t)">
                    {{ t.submissionStatus === 'revision_requested' || t.submissionStatus === 'rejected' ? 'Resubmit' : 'Submit' }}
                  </button>
                }
              } @else if (t.status !== 'completed') {
                @if (t.status === 'todo' || isOverdue(t)) {
                  <button type="button" (click)="start(t.id)">Start</button>
                }
                @if (t.status === 'in_progress') {
                  <button type="button" (click)="complete(t.id)">Complete</button>
                }
              }
              <button type="button" class="ghost" (click)="openAdjust(t)">Adjust</button>
            }
            @if (canViewTask(t)) {
              <button type="button" class="ghost" (click)="openReview(t)">
                {{ canReviewTask(t) ? t.submissionStatus === 'pending' ? 'Review submission' : 'Review' : 'Feedback' }}
                ({{ commentCount(t.id) }})
              </button>
            }
          </div>
        </div>
      }
      @empty {
        <div class="empty-row">
          {{ feedbackOnly() ? 'No adviser feedback is available yet.' : submissionsOnly() ? 'You have not submitted any tasks yet.' : search || statusFilter !== 'all' ? 'No tasks match the current filters.' : 'No tasks available.' }}
        </div>
      }
    </div>
  `,
  styles: [
    `
      .page-head {
        display: flex;
        justify-content: space-between;
        align-items: flex-start;
        margin-bottom: 1.25rem;
      }
      .page-head h1 {
        margin: 0;
        font-size: 1.5rem;
        color: var(--text);
      }
      .page-head p {
        margin: 0.25rem 0 0;
        color: var(--muted);
        font-size: 0.9rem;
      }
      .add-btn,
      .save {
        border: 0;
        border-radius: 9px;
        background: var(--accent);
        color: var(--rail-ink);
        padding: 0.55rem 0.85rem;
        font-weight: 700;
        cursor: pointer;
      }
      .action-error {
        margin-bottom: 0.75rem;
        padding: 0.65rem 0.8rem;
        border-radius: 8px;
        background: var(--danger-soft);
        color: var(--danger);
        font-size: 0.8rem;
      }
      .toolbar {
        display: flex;
        align-items: center;
        gap: 0.6rem;
        margin-bottom: 0.9rem;
        flex-wrap: wrap;
      }
      .context-filter {
        display: flex;
        align-items: center;
        flex-wrap: wrap;
        gap: .65rem;
        margin: -.25rem 0 .85rem;
        padding: .65rem .8rem;
        border: 1px solid var(--border);
        border-radius: 8px;
        background: var(--surface-2);
        color: var(--ink-soft);
        font-size: .78rem;
      }
      .context-filter a,
      .context-filter button {
        border: 0;
        padding: 0;
        background: transparent;
        color: var(--accent);
        font: inherit;
        font-weight: 700;
        cursor: pointer;
      }
      .context-filter button { margin-left: auto; }
      .project-link { text-decoration: none; }
      .project-link:hover { color: var(--accent); text-decoration: underline; }
      .search-field {
        position: relative;
        flex: 1 1 16rem;
        min-width: 0;
      }
      .search-icon {
        position: absolute;
        left: 0.7rem;
        top: 50%;
        transform: translateY(-50%);
        color: var(--muted);
        font-size: 0.95rem;
        pointer-events: none;
      }
      .toolbar input,
      .toolbar select {
        height: 38px;
        border: 1px solid var(--border);
        border-radius: 3px;
        background: var(--field);
        color: var(--text);
        padding: 0 0.7rem;
        font-size: 0.82rem;
      }
      .search-field input { width: 100%; padding-left: 2.05rem; }
      .toolbar select { flex: 0 0 auto; min-width: 9.5rem; }
      .count {
        flex: 0 0 auto;
        padding: 0.3rem 0.5rem;
        border: 1px solid var(--border);
        border-radius: 2px;
        font-family: var(--font-mono);
        font-size: 0.58rem;
        letter-spacing: 0.08em;
        text-transform: uppercase;
        color: var(--muted);
        white-space: nowrap;
      }
      .sort-note {
        flex: 0 0 auto;
        font-family: var(--font-mono);
        font-size: 0.55rem;
        letter-spacing: 0.08em;
        text-transform: uppercase;
        color: var(--muted);
        white-space: nowrap;
      }
      .review-filter {
        min-height: 38px;
        padding: 0 .75rem;
        border: 1px solid var(--border);
        border-radius: 3px;
        background: var(--surface);
        color: var(--ink-soft);
        font-size: .75rem;
        font-weight: 600;
        cursor: pointer;
      }
      .review-filter.active { border-color: var(--accent); background: var(--accent-soft); color: var(--accent); }
      .modal-backdrop {
        position: fixed;
        inset: 0;
        z-index: 60;
        background: rgba(15, 23, 42, 0.48);
        display: grid;
        place-items: center;
      }
      .modal {
        width: min(460px, 92vw);
        background: var(--surface);
        border-radius: 16px;
        padding: 1.35rem;
        display: flex;
        flex-direction: column;
        gap: 0.75rem;
        box-shadow: 0 20px 60px rgba(15, 23, 42, 0.24);
      }
      .task-create-modal {
        display:grid;
        grid-template-columns:repeat(2,minmax(0,1fr));
        align-content:start;
        gap:.65rem 1rem;
        width:min(900px,calc(100vw - 2rem));
        max-height:calc(100dvh - 2rem);
        margin:auto;
        border:0;
        overflow-y:auto;
      }
      .task-create-modal::backdrop {
        background:rgba(15,23,42,.55);
        backdrop-filter:blur(3px);
      }
      .task-create-modal > h2,
      .task-create-modal > .action-error,
      .task-create-modal > .task-title-field,
      .task-create-modal > .modal-actions { grid-column:1 / -1; }
      .modal h2 {
        margin: 0 0 0.25rem;
      }
      .modal label {
        display: flex;
        flex-direction: column;
        gap: 0.3rem;
        color: var(--ink-soft);
        font-size: 0.82rem;
        font-weight: 700;
      }
      .modal input,
      .modal select {
        height: 42px;
        border: 1px solid var(--border);
        border-radius: 9px;
        padding: 0.5rem 0.65rem;
      }
      .modal-actions {
        display: flex;
        justify-content: flex-end;
        gap: 0.5rem;
        margin-top: 0.25rem;
      }
      .modal-actions button {
        border-radius: 8px;
        padding: 0.55rem 0.8rem;
        cursor: pointer;
      }
      .modal-actions button:disabled { opacity: .55; cursor: not-allowed; }
      .cancel {
        border: 1px solid var(--border);
        background: var(--surface);
        color: var(--ink-soft);
      }
      .danger-action { border-color: var(--danger-soft); color: var(--danger); }
      .submission-modal { max-height: min(36rem, calc(100dvh - 2rem)); overflow-y: auto; }
      .submission-guidance,.selected-file { margin: 0; color: var(--muted); font-size: .78rem; line-height: 1.5; }
      .selected-file { padding: .5rem .65rem; border: 1px solid var(--border); border-radius: 7px; color: var(--ink-soft); overflow-wrap: anywhere; }
      .submission-waiting { align-self: center; color: var(--muted); font: 600 .55rem var(--font-mono); text-transform: uppercase; }
      .task-table {
        background: var(--surface);
        border-radius: 16px;
        border: 1px solid var(--border);
        overflow: hidden;
      }
      .task-table {
        background: transparent;
        border: 0;
        border-radius: 0;
        overflow: visible;
      }
      .thead,
      .trow {
        display: grid;
        grid-template-columns: minmax(0, 1.9fr) minmax(0, 1.2fr) minmax(5rem, 0.7fr) minmax(5.6rem, 0.8fr) minmax(7rem, 0.85fr) minmax(9rem, auto);
        gap: 1.1rem;
        padding: 0.72rem 1.05rem;
        align-items: center;
        font-size: 0.82rem;
      }

      .th-actions { text-align: right; }
      .thead {
        background: var(--surface-2);
        border-bottom: 1px solid var(--border);
        color: var(--muted);
        font-weight: 600;
        font-size: 0.62rem;
        font-family: var(--font-mono);
        text-transform: uppercase;
        letter-spacing: 0.12em;
        padding: 0.6rem 1.05rem;
      }
      .trow {
        background: var(--surface);
        border-bottom: 1px solid var(--border);
        border-radius: 7px;
        padding: 0.72rem 1.05rem;
        box-shadow: var(--shadow);
      }
      .trow:last-child { border-bottom: 0; }
      .title {
        min-width: 0;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
        font-weight: 600;
        color: var(--text);
        font-family: var(--body);
        font-size: 0.86rem;
        line-height: 1.4;
      }

      .trow.done .title {
        color: var(--muted);
        text-decoration: line-through;
        text-decoration-color: var(--muted);
        text-decoration-thickness: 1.5px;
      }

      .due {
        font-family: var(--font-mono);
        font-size: 0.62rem;
        letter-spacing: 0.04em;
        color: var(--muted);
        white-space: nowrap;
        line-height: 1.45;
      }

      .due.late { color: var(--danger); font-weight: 600; }
      .due-link { text-decoration:none; }
      .due-link:hover { color:var(--accent); text-decoration:underline; }
      .muted {
        color: var(--muted);
        font-size: 0.78rem;
        line-height: 1.4;
      }
      .prio {
        display: inline-flex;
        align-items: center;
        gap: 0.4rem;
        width: fit-content;
        font-family: var(--font-mono);
        font-size: 0.58rem;
        font-weight: 600;
        letter-spacing: 0.12em;
        text-transform: uppercase;
        color: var(--ink-soft);
        border-width: 1px;
        border-radius: 999px;
        padding: 0.26rem 0.6rem;
        line-height: 1;
      }
      .prio-dot {
        width: 6px;
        height: 6px;
        border-radius: 50%;
        background: var(--line-strong);
        flex: 0 0 6px;
        margin: 0;
      }
      .prio.high { color: var(--danger); border-color: var(--danger); }
      .prio.high .prio-dot { background: var(--danger); }
      .prio.medium { color: var(--ochre); border-color: var(--ochre); }
      .prio.medium .prio-dot { background: var(--ochre); }
      .prio.low { color: var(--muted); border-color: var(--border); }
      .prio.low .prio-dot { background: var(--line-strong); }
      .status {
        font-size: 0.6rem;
        font-weight: 700;
        padding: 0.28rem 0.62rem;
        border-radius: 999px;
        border: 1px solid var(--border);
        position: relative;
        font-family: var(--font-mono);
        letter-spacing: 0.08em;
        text-transform: uppercase;
        color: var(--ink-soft);
        background: var(--surface);
        line-height: 1.5;
        display: inline-flex;
        justify-content: center;
        text-align: center;
      }
      .status.todo { border-color: var(--border); color: var(--muted); }
      .status.in_progress { border-color: var(--accent); color: var(--accent); }
      .status.completed { border-color: var(--accent); color: var(--moss); }
      .status.overdue { border-color: var(--danger); color: var(--danger); }
      .status.pending { border-color: #b45309; color: #b45309; }
      .status.approved { border-color: var(--accent); color: var(--moss); }
      .status.revision_requested { border-color: #b45309; color: #b45309; }
      .status.rejected { border-color: var(--danger); color: var(--danger); }
      .empty-row { padding:2.5rem 1rem; color:var(--muted); text-align:center; font-size:.82rem; }
      .actions {
        display: flex;
        flex-wrap: wrap;
        justify-content: flex-end;
        gap: 0.4rem;
      }
      .actions button {
        padding: 0.32rem 0.6rem;
        border-radius: 999px;
        border: 1px solid var(--border);
        background: var(--surface);
        color: var(--ink-soft);
        font-size: 0.64rem;
        font-weight: 600;
        font-family: var(--font-mono);
        letter-spacing: 0.06em;
        text-transform: uppercase;
        cursor: pointer;
        transition: background .14s ease, color .14s ease, border-color .14s ease;
        min-height: 28px;
        text-align: center;
        line-height: 1.3;
      }
      .actions button:hover { background: var(--hover); border-color: var(--accent); color: var(--accent); }
      .actions button.ghost {
        background: transparent;
        border: 1px solid var(--border);
        color: var(--ink-soft);
        text-align: center;
      }
      .actions button.ghost:hover { border-color:var(--accent); color:var(--accent); }
      
      .modal-sub { margin:-.35rem 0 0; color:var(--muted); font-size:.78rem; }
      .review-modal { width:min(520px, 94vw); }
      .comment-list {
        display:flex; flex-direction:column; gap:.55rem;
        max-height:280px; overflow-y:auto; padding-right:.15rem;
      }
      .comment { padding:.6rem .7rem; border:1px solid var(--border); border-radius:10px; background:var(--surface-2); }
      .comment header { display:flex; align-items:baseline; justify-content:space-between; gap:.5rem; }
      .comment header strong { font-size:.78rem; color:var(--text); }
      .comment header span { font-size:.68rem; color:var(--muted); text-transform:capitalize; }
      .comment p { margin:.3rem 0 0; font-size:.8rem; color:var(--ink-soft); line-height:1.45; white-space:pre-wrap; }
      .comment-empty { margin:0; padding:.85rem 0; color:var(--muted); font-size:.8rem; text-align:center; }
      .closed-note { margin:0; padding:.6rem .7rem; border-radius:8px; background:var(--danger-soft); color:var(--danger); font-size:.78rem; }
      .review-modal textarea {
        width:100%; min-height:76px; resize:vertical;
        border:1px solid var(--border); border-radius:9px; padding:.55rem .65rem;
        font:inherit; font-size:.82rem; color:var(--ink-soft);
      }
      .submission-review { display:grid; gap:.55rem; }
      .submission-review h3 { margin:0; color:var(--ink-soft); font-size:.82rem; }
      .submission-review small { color:var(--muted); font-size:.7rem; }
      .submission-download { justify-self:start; border:1px solid var(--border); border-radius:7px; padding:.5rem .7rem; background:var(--surface-2); color:var(--accent); font-size:.78rem; font-weight:700; cursor:pointer; }
      .submission-download:hover { border-color:var(--accent); }
      .review-decision { padding:.65rem .75rem; border-left:3px solid var(--accent); background:var(--surface-2); }
      .review-decision strong { color:var(--ink-soft); font-size:.75rem; text-transform:capitalize; }
      .review-decision p { margin:.25rem 0 0; color:var(--muted); font-size:.78rem; white-space:pre-wrap; }

      /* Narrow screens: each task becomes a small labelled card instead of a
         cramped six-column row. No horizontal scrolling. */
      @media (max-width: 820px) {
        .task-create-modal {
          width:min(620px,calc(100vw - 1rem));
          max-height:calc(100dvh - 1rem);
          grid-template-columns:1fr;
          gap:.65rem;
          padding:1rem;
        }
        .task-create-modal > h2,
        .task-create-modal > .action-error,
        .task-create-modal > .task-title-field,
        .task-create-modal > .modal-actions { grid-column:1; }
        .toolbar { flex-direction: column; align-items: stretch; }
        .toolbar select { width: 100%; min-width: 0; }
        .sort-note { display: none; }
        .count { align-self: flex-start; }
        .thead { display: none; }
        .trow {
          grid-template-columns: 1fr;
          gap: .32rem;
          padding: .9rem 1rem;
          align-items: start;
        }
        .trow > [data-label] {
          display: grid;          align-items: center;
          grid-template-columns: 5rem 1fr;
          gap: 0.55rem;
        }
        .trow > [data-label]::before {
          content: attr(data-label);
          font-family: var(--font-mono);
          font-size: .56rem;
          letter-spacing: .14em;
          text-transform: uppercase;
          color: var(--muted);
          align-self: end;
          padding-bottom: 0.18rem;
          text-align: left;
        }
        .trow .title {
          grid-column: 2;
          display: block;
          font-size: .9rem;
          white-space: normal;
          overflow: visible;
          text-align: left;
        }
      .trow .muted {
        grid-column: 2;
        font-size: .82rem;
        line-height: 1.4;
        color: var(--muted);
        text-align: left;
      }
        .trow .prio {
          grid-column: 2;
          justify-self: start;
          text-align: left;
        }
      .trow .due {
        grid-column: 2;
        font-family: var(--font-mono);
        font-size: .66rem;
        letter-spacing: .03em;
        color: var(--muted);
        white-space: nowrap;
        line-height: 1.5;
        text-align: left;
      }
      .trow .status {
        grid-column: 2;
        justify-self: start;
      }
      .trow .actions {
        grid-column: 2;
        justify-content: flex-start;
        align-items: center;
      }
        .trow .title::before,
        .trow .muted::before,
        .trow .prio::before,
        .trow .due::before,
        .trow .status::before,
        .trow .actions::before { display: none; }
      }
    `,
  ],
})
export class TasksComponent {
  readonly data = inject(DataService);
  readonly auth = inject(AuthService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  tasks = this.data.tasks;
  showForm = signal(false);
  private taskCreateElement?: HTMLDialogElement;

  @ViewChild('taskCreateDialog')
  set taskCreateDialog(dialog: ElementRef<HTMLDialogElement> | undefined) {
    this.taskCreateElement = dialog?.nativeElement;
    if (this.taskCreateElement && !this.taskCreateElement.open) {
      this.taskCreateElement.showModal();
    }
  }

  search = '';
  statusFilter = 'all';
  readonly projectFilter = signal('');
  readonly taskFilter = signal('');
  readonly pendingReviewsOnly = signal(false);
  readonly feedbackOnly = signal(false);
  readonly submissionsOnly = signal(false);
  readonly actionError = signal('');
  /** Earliest selectable day in the picker: tomorrow. Today is not an option. */  readonly today = new Date().toISOString().slice(0, 10);
  readonly tomorrow = (() => {
    const next = new Date();
    next.setDate(next.getDate() + 1);
    return next.toISOString().slice(0, 10);
  })();




















































































    readonly adjustTask = signal<Task | null>(null);
  readonly adjustError = signal('');
  readonly reviewTask = signal<Task | null>(null);
  readonly commentError = signal('');
  readonly submissionTask = signal<Task | null>(null);
  readonly submissionFileToUpload = signal<File | null>(null);
  readonly submissionError = signal('');
  readonly submittingTask = signal(false);
  readonly reviewingSubmission = signal(false);
  adjustForm: Pick<Task, 'priority' | 'dueDate'> & { dueTime?: string } = { priority: 'medium', dueDate: '', dueTime: '' };
  commentDraft = '';
  form = {
    title: '',
    projectId: '',
    assigneeId: '',
    priority: 'medium' as 'low' | 'medium' | 'high',
    dueDate: '',
    dueTime: '',
  };

  constructor() {
    this.route.queryParamMap.pipe(takeUntilDestroyed()).subscribe(params => {
      this.projectFilter.set(params.get('projectId') ?? '');
      this.taskFilter.set(params.get('taskId') ?? '');
      this.search = params.get('q') ?? '';
      this.pendingReviewsOnly.set(params.get('review') === 'pending');
      this.feedbackOnly.set(params.get('feedback') === 'true');
      this.submissionsOnly.set(params.get('submission') === 'mine');
      const status = params.get('status') ?? 'all';
      this.statusFilter = ['all', 'pending', 'todo', 'in_progress', 'completed', 'overdue'].includes(status)
        ? status
        : 'all';
    });
  }

  filteredTasks(): Task[] {
    const query = this.search.trim().toLowerCase();
    const user = this.auth.user();
    const today = new Date().toISOString().slice(0, 10);
    const roleVisibleTasks = this.tasks().filter((task) => {
      if (!user) return false;
      if (this.auth.hasRole('admin')) return true;
      if (this.auth.hasRole('project_leader')) {
        return (
          this.data.projects().find((project) => project.id === task.projectId)
            ?.leaderId === user.id
        );
      }
      if (this.auth.hasRole('adviser')) {
        return (
          this.data.projects().find((project) => project.id === task.projectId)
            ?.adviserId === user.id
        );
      }
      return task.assigneeId === user.id;
    });

    return roleVisibleTasks
      .filter((task) => {
        const overdue = task.status === 'overdue' ||
          (task.status !== 'completed' && task.dueDate < today);
          const matchesStatus = this.statusFilter === 'all'
            || (this.statusFilter === 'overdue' ? overdue
              : this.statusFilter === 'pending' ? task.status !== 'completed' && !overdue
                : task.status === this.statusFilter);
        const matchesQuery =
          !query ||
          task.title.toLowerCase().includes(query) ||
          this.projectTitle(task.projectId).toLowerCase().includes(query);
        const matchesProject = !this.projectFilter() || task.projectId === this.projectFilter();
        const matchesTask = !this.taskFilter() || task.id === this.taskFilter();
        const matchesReview = !this.pendingReviewsOnly() || task.submissionStatus === 'pending';
        const matchesFeedback = !this.auth.hasRole('student') || !this.feedbackOnly() || this.hasAdviserFeedback(task);
        const matchesSubmission = !this.auth.hasRole('student') || !this.submissionsOnly()
          || !!task.submissionStatus || !!task.submittedAt;
        return matchesStatus && matchesQuery && matchesProject && matchesTask && matchesReview
          && matchesFeedback && matchesSubmission;
      })
      // Reading order: highest priority first, then the nearest deadline,
      // then alphabetical so equal rows never shuffle between renders.
      .sort((a, b) =>
        PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority]
        || dueSortKey(a.dueDate || '9999-12-31', a.dueTime)
          .localeCompare(dueSortKey(b.dueDate || '9999-12-31', b.dueTime))
        || a.title.localeCompare(b.title)
      );
  }

  clearRouteContext(): void {
    this.projectFilter.set('');
    this.taskFilter.set('');
    this.pendingReviewsOnly.set(false);
    this.feedbackOnly.set(false);
    this.submissionsOnly.set(false);
    this.statusFilter = 'all';
    this.search = '';
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { q: null, projectId: null, taskId: null, review: null, feedback: null, submission: null, status: null },
      queryParamsHandling: 'merge',
      replaceUrl: true
    });
  }

  togglePendingReviews(): void {
    const showPending = !this.pendingReviewsOnly();
    this.pendingReviewsOnly.set(showPending);
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { review: showPending ? 'pending' : null },
      queryParamsHandling: 'merge',
      replaceUrl: true
    });
  }

  toggleMySubmissions(): void {
    const showSubmissions = !this.submissionsOnly();
    this.submissionsOnly.set(showSubmissions);
    this.feedbackOnly.set(false);
    this.statusFilter = 'all';
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { submission: showSubmissions ? 'mine' : null, feedback: null, status: null },
      queryParamsHandling: 'merge',
      replaceUrl: true
    });
  }

  taskPageTitle(): string {
    if (this.auth.hasRole('student')) {
      if (this.feedbackOnly()) return 'Adviser feedback';
      if (this.submissionsOnly()) return 'My submissions';
      return 'My tasks';
    }
    if (this.auth.hasRole('adviser')) return 'Task reviews';
    if (this.auth.hasRole('admin')) return 'All tasks';
    return 'Project tasks';
  }

  submittedTaskCount(): number {
    const userId = this.auth.user()?.id;
    return this.tasks().filter(task =>
      task.assigneeId === userId && (!!task.submissionStatus || !!task.submittedAt)
    ).length;
  }

  hasAdviserFeedback(task: Task): boolean {
    const adviserId = this.data.projects().find(project => project.id === task.projectId)?.adviserId;
    if (!adviserId) return false;
    return (task.reviewedBy === adviserId && !!task.reviewComment?.trim())
      || this.data.taskComments().some(comment =>
        comment.taskId === task.id && comment.authorId === adviserId && comment.authorRole === 'adviser'
      );
  }

  canManageTasks(): boolean {
    return this.auth.hasRole('project_leader');
  }

  /** Latest selectable day for a new task: its project's deadline, if one is set. */
  selectedProjectDeadline(): string {
    const project = this.data.projects().find(item => item.id === this.form.projectId);
    return project?.deadline && /^\d{4}-\d{2}-\d{2}$/.test(project.deadline) ? project.deadline : '';
  }

  /** Latest selectable day for an adjusted task: its project's deadline, if one is set. */
  projectDeadline(projectId?: string): string {
    const project = this.data.projects().find(item => item.id === projectId);
    return project?.deadline && /^\d{4}-\d{2}-\d{2}$/.test(project.deadline) ? project.deadline : '';
  }

  openCreate(): void {
    this.actionError.set('');
    const projectId = this.projectFilter();
    this.form = { title: '', projectId, assigneeId: '', priority: 'medium', dueDate: '', dueTime: '' };
    if (projectId) this.selectProject(projectId);
    this.showForm.set(true);
  }

  closeCreate(): void {
    if (this.taskCreateElement?.open) {
      this.taskCreateElement.close();
    }
    this.showForm.set(false);
  }

  closeCreateOnBackdrop(event: MouseEvent, dialog: HTMLDialogElement): void {
    // Ignore bubbled clicks from controls inside the dialog (keyboard activation
    // reports clientX/clientY as 0,0, which would otherwise look "outside").
    if (event.target !== dialog) return;
    const bounds = dialog.getBoundingClientRect();
    const clickedOutsideDialog = event.clientX < bounds.left
      || event.clientX > bounds.right
      || event.clientY < bounds.top
      || event.clientY > bounds.bottom;
    if (clickedOutsideDialog) this.closeCreate();
  }

  closeCreateOnCancel(event: Event): void {
    event.preventDefault();
    this.closeCreate();
  }

  selectProject(projectId: string): void {
    this.form.projectId = projectId;
    if (!this.teamForSelectedProject().some(member => member.id === this.form.assigneeId)) {
      this.form.assigneeId = '';
    }
  }

  teamForSelectedProject(): User[] {
    const project = this.data.projects().find(item => item.id === this.form.projectId);
    if (!project) return [];
    return this.data.team().filter(member =>
      member.isActive !== false
      && (member.role === 'student' || member.role === 'project_leader')
      && (member.id === project.leaderId || project.memberIds.includes(member.id))
    );
  }

  canActOnTask(task: Task): boolean {
    const user = this.auth.user();
    if (!user) return false;
    if (this.auth.hasRole('project_leader')) {
      return (
        this.data.projects().find((project) => project.id === task.projectId)
          ?.leaderId === user.id
      );
    }
    return task.assigneeId === user.id;
  }

  /** Adviser or project leader may leave task-level review notes. */
  canReviewTask(task: Task): boolean {
    const user = this.auth.user();
    if (!user) return false;
    const project = this.data.projects().find((item) => item.id === task.projectId);
    return project?.adviserId === user.id || project?.leaderId === user.id;
  }

  reviewOpen(task: Task): boolean {
    return task.dueDate >= this.today;
  }

  commentsFor(taskId: string) {
    return this.data.taskComments().filter((comment) => comment.taskId === taskId);
  }

  commentCount(taskId: string): number {
    return this.data.taskComments().filter((comment) => comment.taskId === taskId).length;
  }

  openAdjust(task: Task): void {
    if (!this.canActOnTask(task)) return;
    this.adjustError.set('');
    this.adjustForm = { priority: task.priority, dueDate: task.dueDate, dueTime: task.dueTime ?? '' };
    this.adjustTask.set(task);
  }

  closeAdjust(): void {
    this.adjustTask.set(null);
    this.adjustError.set('');
  }

  async saveAdjust(): Promise<void> {
    const task = this.adjustTask();
    if (!task) return;
    const { dueDate, priority } = this.adjustForm;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dueDate)) {
      this.adjustError.set('Choose a due date.');
      return;
    }
    if (dueDate < this.tomorrow) {
      this.adjustError.set('The due date cannot be today or earlier.');
      return;
    }
    const maxDue = this.projectDeadline(task.projectId);
    if (maxDue && dueDate > maxDue) {
      this.adjustError.set('The due date cannot be later than the project deadline.');
      return;
    }
    const canSetTime = this.canManageTasks();
    if (canSetTime && this.adjustForm.dueTime && !isValidTime(this.adjustForm.dueTime)) {
      this.adjustError.set('Choose a valid due time.');
      return;
    }
    this.adjustError.set('');
    try {
      await this.data.updateTaskDetails(task.id, {
        priority,
        dueDate,
        ...(canSetTime ? { dueTime: this.adjustForm.dueTime ?? '' } : {})
      });
      this.closeAdjust();
    } catch (error) {
      console.error('Task adjustment failed.', error);
      this.adjustError.set(
        error instanceof Error
          ? error.message
          : 'The task was not updated. Check your access and Firestore rules.'
      );
    }
  }

  /** Assignees may read feedback on their own task; reviewers may read and write it. */
  canViewTask(task: Task): boolean {
    return this.canReviewTask(task) || task.assigneeId === this.auth.user()?.id;
  }

  openReview(task: Task): void {
    if (!this.canViewTask(task)) return;
    this.commentError.set('');
    this.submissionError.set('');
    this.commentDraft = '';
    this.reviewTask.set(task);
  }

  closeReview(): void {
    this.reviewTask.set(null);
    this.commentDraft = '';
    this.commentError.set('');
    this.submissionError.set('');
  }

  openSubmission(task: Task): void {
    if (
      !this.auth.hasRole('student')
      || !this.canActOnTask(task)
      || task.status !== 'in_progress'
      || task.submissionStatus === 'pending'
      || task.submissionStatus === 'approved'
    ) return;
    this.submissionError.set('');
    this.submissionFileToUpload.set(null);
    this.submissionTask.set(task);
  }

  closeSubmission(): void {
    if (this.submittingTask()) return;
    this.submissionTask.set(null);
    this.submissionFileToUpload.set(null);
    this.submissionError.set('');
  }

  selectSubmissionFile(event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0] ?? null;
    if (file && file.size > MAX_SHARED_FILE_BYTES) {
      input.value = '';
      this.submissionFileToUpload.set(null);
      this.submissionError.set('Submissions must be 5 MB or smaller.');
      return;
    }
    this.submissionFileToUpload.set(file);
    this.submissionError.set('');
  }

  fileSize(bytes: number): string {
    return bytes < 1024 ? `${bytes} B` : `${(bytes / 1024).toFixed(0)} KiB`;
  }

  async submitForReview(task: Task): Promise<void> {
    const file = this.submissionFileToUpload();
    if (!file) {
      this.submissionError.set('Choose a file to submit.');
      return;
    }
    this.submittingTask.set(true);
    this.submissionError.set('');
    try {
      await this.data.submitTaskForReview(task.id, file);
      this.submittingTask.set(false);
      this.closeSubmission();
    } catch (error) {
      console.error('Task submission failed.', error);
      this.submissionError.set(
        error instanceof Error ? error.message : 'The task was not submitted. Check your connection and project access.'
      );
    } finally {
      this.submittingTask.set(false);
    }
  }

  submissionFile(task: Task): FileItem | null {
    return task.submissionFileId
      ? this.data.files().find(file => file.id === task.submissionFileId) ?? null
      : null;
  }

  async downloadSubmission(task: Task): Promise<void> {
    const file = this.submissionFile(task);
    if (!file) {
      this.submissionError.set('The submitted file is not available.');
      return;
    }
    this.submissionError.set('');
    try {
      const blob = await this.data.downloadFile(file);
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = file.name;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 0);
    } catch (error) {
      console.error('Unable to download the task submission.', error);
      this.submissionError.set(
        error instanceof Error ? error.message : 'The submission could not be downloaded.'
      );
    }
  }

  async reviewSubmission(
    taskId: string,
    decision: Exclude<TaskSubmissionStatus, 'pending'>
  ): Promise<void> {
    if (this.reviewingSubmission()) return;
    this.reviewingSubmission.set(true);
    this.submissionError.set('');
    try {
      await this.data.reviewTaskSubmission(taskId, decision, this.commentDraft);
      this.closeReview();
    } catch (error) {
      console.error('Task submission review failed.', error);
      this.submissionError.set(
        error instanceof Error ? error.message : 'The adviser decision was not saved.'
      );
    } finally {
      this.reviewingSubmission.set(false);
    }
  }

  async submitComment(taskId: string): Promise<void> {
    if (!this.commentDraft.trim()) {
      this.commentError.set('Write a comment before posting.');
      return;
    }
    this.commentError.set('');
    try {
      await this.data.addTaskComment(taskId, this.commentDraft);
      this.commentDraft = '';
    } catch (error) {
      console.error('Task comment failed.', error);
      this.commentError.set(
        error instanceof Error
          ? error.message
          : 'The comment was not saved. Check your access and Firestore rules.'
      );
    }
  }

  roleLabel(role: UserRole): string {
    if (role === 'project_leader') return 'Project leader';
    if (role === 'adviser') return 'Adviser';
    if (role === 'admin') return 'Administrator';
    return 'Student';
  }

  shortTime(value: string): string {
    return new Date(value).toLocaleString(undefined, {
      month: 'short',
      day: 'numeric',
      hour: 'numeric',
      minute: '2-digit'
    });
  }

  projectTitle(id: string): string {
    return this.data.projects().find((p) => p.id === id)?.title ?? '—';
  }

  statusLabel(s: TaskStatus): string {
    if (s === 'in_progress') return 'In progress';
    if (s === 'todo') return 'To do';
    if (s === 'overdue') return 'Overdue';
    return s.charAt(0).toUpperCase() + s.slice(1);
  }

  priorityLabel(priority: Task['priority']): string {
    return priority.charAt(0).toUpperCase() + priority.slice(1);
  }

  /** Compact, human deadline: `Today · 5:00 PM`, `Nov 30 · 9:00 AM`, or `Nov 30, 2027`. */
  formatDue(iso: string, time?: string): string {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return 'No date';
    const clock = formatTime(time);
    const today = new Date().toISOString().slice(0, 10);
    const label = iso === today
      ? 'Today'
      : new Date(`${iso}T00:00:00`).toLocaleDateString('en-US', {
          month: 'short',
          day: '2-digit',
          ...(new Date(`${iso}T00:00:00`).getFullYear() === new Date().getFullYear() ? {} : { year: 'numeric' })
        });
    return clock ? `${label} · ${clock}` : label;
  }

  isOverdue(task: Task): boolean {
    return task.status !== 'completed' && task.dueDate < new Date().toISOString().slice(0, 10);
  }

  displayStatus(task: Task): TaskStatus {
    return this.isOverdue(task) ? 'overdue' : task.status;
  }

  taskStatusClass(task: Task): string {
    if (task.submissionStatus === 'pending') return 'pending';
    if (task.submissionStatus === 'approved') return 'approved';
    if (task.submissionStatus === 'revision_requested' || task.submissionStatus === 'rejected') {
      return task.submissionStatus;
    }
    return this.displayStatus(task);
  }

  taskDisplayLabel(task: Task): string {
    if (task.submissionStatus === 'pending') return 'Pending review';
    if (task.submissionStatus === 'revision_requested') return 'Needs revision';
    if (task.submissionStatus === 'rejected') return 'Rejected';
    if (task.submissionStatus === 'approved') return 'Approved';
    return this.statusLabel(this.displayStatus(task));
  }

  async complete(id: string): Promise<void> {
    const task = this.tasks().find((item) => item.id === id);
    if (!task || !this.canActOnTask(task)) return;
    await this.changeStatus(id, 'completed');
  }

  async start(id: string): Promise<void> {
    const task = this.tasks().find((item) => item.id === id);
    if (!task || !this.canActOnTask(task)) return;
    await this.changeStatus(id, 'in_progress');
  }

  async create(): Promise<void> {
    if (!this.canManageTasks()) return;
    if (!this.form.title.trim() || !this.form.projectId || !this.form.assigneeId || !this.form.dueDate) {
      this.actionError.set('Complete every task field before creating it.');
      return;
    }
    if (!this.teamForSelectedProject().some(member => member.id === this.form.assigneeId)) {
      this.actionError.set('Choose a project member as the task assignee.');
      return;
    }
    if (this.form.dueDate && this.form.dueDate < this.tomorrow) {
      this.actionError.set('Pick a due date from tomorrow onward.');
      return;
    }
    const maxDue = this.selectedProjectDeadline();
    if (maxDue && this.form.dueDate > maxDue) {
      this.actionError.set('The due date cannot be later than the project deadline.');
      return;
    }

    // Fresh validation pass so stale/badly-escaped inputs never reach Firestore.
    try {
      const parsed = JSON.parse(JSON.stringify(this.form));
      if (typeof parsed.dueDate !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(parsed.dueDate)) {
        this.actionError.set('Choose a valid due date.');
        return;
      }
      if (this.tomorrow && parsed.dueDate < this.tomorrow) {
        this.actionError.set('The due date cannot be today or earlier.');
        return;
      }
      if (maxDue && parsed.dueDate > maxDue) {
        this.actionError.set('The due date cannot be later than the project deadline.');
        return;
      }
    } catch {
      this.actionError.set('The due date was not understood by the form.');
      return;
    }

    this.actionError.set('');
    try {
      await this.data.addTask({
        title: this.form.title.trim(),
        projectId: this.form.projectId,
        assigneeId: this.form.assigneeId,
        status: 'todo',
        priority: this.form.priority,
        dueDate: this.form.dueDate,
        dueTime: this.form.dueTime || undefined,
      });
      this.form = { title: '', projectId: '', assigneeId: '', priority: 'medium', dueDate: '', dueTime: '' };
      this.closeCreate();
    } catch (error) {
      console.error('Task creation failed.', error);
      this.actionError.set('Task was not created. Check project access and Firestore rules.');
    }
  }

  private async changeStatus(id: string, status: TaskStatus): Promise<void> {
    this.actionError.set('');
    try {
      await this.data.updateTaskStatus(id, status);
    } catch (error) {
      console.error('Task status update failed.', error);
      this.actionError.set('Task status was not updated. Check your Firebase connection and permissions.');
    }
  }
}
