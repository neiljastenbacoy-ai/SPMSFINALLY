import { Component, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { DataService } from '../../core/services/data.service';
import { adviserRequestState, ProjectStatus, Task } from '../../core/models/models';
import { AuthService } from '../../core/services/auth.service';
import { formatTime } from '../../core/utils/date-time';

@Component({
  selector: 'app-adviser',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterLink],
  template: `
    <div class="page-head">
      <div>
        <p class="eyebrow">ACADEMIC SUPERVISION</p>
        <h1>{{ section() === 'monitoring' ? 'Project monitoring' : 'Feedback & evaluations' }}</h1>
      </div>
    </div>
    @if (projectFilter() || taskFilter()) {
      <div class="context-filter">
        <span>{{ taskFilter() ? 'Showing the linked task in ' + projectTitle(projectFilter()) : 'Showing ' + projectTitle(projectFilter()) }}</span>
        <button type="button" (click)="clearContext()">Show all assigned projects</button>
      </div>
    }
    @if (feedbackError()) { <div class="error-banner" role="alert">{{ feedbackError() }}</div> }
    <div class="grid">
      @for (p of projects(); track p.id) {
        <article class="card">
          <header class="top">
            <span class="badge" [class]="p.status">{{ statusLabel(p.status) }}</span>
            <h3>{{ p.title }}</h3>
            <p>{{ p.description }}</p>
          </header>

          @if (section() === 'monitoring') {
            <div class="progress">
              <div class="track"><div class="fill" [style.width.%]="p.progress"></div></div>
              <strong>{{ p.progress }}%</strong>
            </div>
            <div class="monitoring-facts">
              <span>{{ tasksFor(p.id).length }} tasks</span>
              <span>{{ completedTasksFor(p.id) }} completed</span>
              <span>{{ overdueTasksFor(p.id) }} overdue</span>
            </div>
            <div class="review-controls">
              <label>Status
                <select [ngModel]="p.status" (ngModelChange)="updateStatus(p.id, $event)">
                  <option value="ongoing">In progress</option>
                  <option value="on_hold">On hold</option>
                  <option value="completed">Completed</option>
                  <option value="overdue">Overdue</option>
                </select>
              </label>
              <label>Progress
                <input type="range" min="0" max="100" [value]="p.progress" (change)="updateProgress(p.id, $event)" />
              </label>
            </div>
            <a class="project-task-link" routerLink="/tasks" [queryParams]="{ projectId: p.id }">View project tasks →</a>
          } @else {
            <div class="feedback-history">
              <strong>Previous feedback &amp; evaluations</strong>
              @for (note of p.feedback ?? []; track $index) {
                <p>{{ note }}</p>
              } @empty {
                <p class="no-feedback">No evaluation has been recorded for this project.</p>
              }
            </div>
            <label class="feedback-field">Feedback or evaluation
              <textarea [(ngModel)]="feedback[p.id]" placeholder="Write actionable project feedback..."></textarea>
            </label>
            <button type="button" class="submit-feedback" [disabled]="!feedback[p.id]?.trim()" (click)="submitFeedback(p.id)">Save feedback</button>
          }
        </article>
      }
      @empty {
        <div class="empty-state">
          <strong>{{ projectFilter() ? 'No assigned project matches this filter.' : 'No accepted projects are assigned to you yet.' }}</strong>
          <span>Accept an adviser request on the Projects page to supervise a project.</span>
        </div>
      }
    </div>
  `,
  styles: [`
    .page-head { display:flex; align-items:flex-start; gap:1rem; margin-bottom:1.25rem; }
    .page-head h1 { margin:0; color:var(--text); font-size:clamp(1.5rem,2.4vw,1.9rem); letter-spacing:-.04em; }
    .eyebrow { margin:0 0 .3rem; color:var(--accent); font-size:.66rem; font-weight:800; letter-spacing:.14em; }
    .context-filter { display:flex; align-items:center; gap:.65rem; margin:-.5rem 0 1rem; padding:.65rem .8rem; border:1px solid var(--border); border-radius:8px; background:var(--surface-2); color:var(--text); font-size:.78rem; }
    .context-filter button { margin-left:auto; border:0; padding:0; background:transparent; color:var(--accent); font:inherit; font-weight:700; cursor:pointer; }
    .error-banner { margin-bottom:1rem; padding:.7rem .85rem; border-radius:8px; background:var(--danger-soft); color:var(--danger); font-size:.78rem; }
    .grid { display:grid; grid-template-columns:repeat(auto-fill,minmax(min(100%,360px),1fr)); gap:1rem; }
    .card { display:flex; min-width:0; flex-direction:column; gap:.8rem; padding:1.1rem; border:1px solid var(--border); border-radius:12px; background:var(--surface); }
    .top { display:grid; gap:.25rem; }
    .badge { width:fit-content; padding:.15rem .5rem; border-radius:999px; background:var(--surface-2); color:var(--moss); font-size:.68rem; font-weight:600; text-transform:capitalize; }
    .top h3 { margin:0; color:var(--text); font-size:1rem; }
    .top p { margin:0; color:var(--muted); font-size:.82rem; line-height:1.45; }
    .progress { display:flex; align-items:center; gap:.6rem; color:var(--ink-soft); font-size:.78rem; }
    .progress strong { min-width:2.6rem; text-align:right; }
    .track { flex:1; height:8px; overflow:hidden; border-radius:999px; background:var(--border); }
    .fill { height:100%; border-radius:999px; background:var(--accent); }
    .monitoring-facts { display:flex; flex-wrap:wrap; gap:.4rem; }
    .monitoring-facts span { padding:.28rem .5rem; border:1px solid var(--border); border-radius:999px; color:var(--muted); font-size:.67rem; }
    .review-controls { display:grid; grid-template-columns:1fr 1fr; gap:.65rem; }
    .review-controls label,.feedback-field { display:flex; min-width:0; flex-direction:column; gap:.35rem; color:var(--muted); font-size:.74rem; font-weight:700; }
    .review-controls select { height:38px; border:1px solid var(--border); border-radius:6px; background:var(--surface); color:var(--ink-soft); }
    .review-controls input { min-width:0; }
    .project-task-link { align-self:flex-start; color:var(--accent); font-size:.74rem; font-weight:700; text-decoration:none; }
    .project-task-link:hover { text-decoration:underline; }
    .feedback-history { display:grid; gap:.45rem; max-height:15rem; overflow:auto; padding:.7rem; border:1px solid var(--border); border-radius:8px; background:var(--surface-2); }
    .feedback-history strong { color:var(--ink-soft); font-size:.75rem; }
    .feedback-history p { margin:0; padding:.5rem .55rem; border-radius:6px; background:var(--surface); color:var(--ink-soft); font-size:.78rem; line-height:1.45; white-space:pre-wrap; }
    .feedback-history .no-feedback { background:transparent; color:var(--muted); }
    .feedback-field textarea { width:100%; min-height:100px; resize:vertical; border:1px solid var(--border); border-radius:8px; padding:.6rem; background:var(--field); color:var(--text); font:inherit; font-size:.8rem; }
    .submit-feedback { align-self:flex-end; padding:.55rem .85rem; border:0; border-radius:7px; background:var(--accent); color:var(--rail-ink); font-weight:700; cursor:pointer; }
    .submit-feedback:hover { background:var(--btn-hover); }
    .submit-feedback:disabled { opacity:.55; cursor:not-allowed; }
    .empty-state { display:grid; grid-column:1/-1; justify-items:center; gap:.35rem; padding:2.5rem 1rem; border:1px dashed var(--border); border-radius:12px; color:var(--muted); text-align:center; font-size:.82rem; }
    .empty-state strong { color:var(--text); }
    @media(max-width:700px) { .page-head { flex-direction:column; } .review-controls { grid-template-columns:1fr; } }
  `]
})
export class AdviserComponent {
  private readonly data = inject(DataService);
  private readonly auth = inject(AuthService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  readonly section = signal<'monitoring' | 'feedback'>('monitoring');
  readonly projectFilter = signal('');
  readonly taskFilter = signal('');
  projects = computed(() => {
    const userId = this.auth.user()?.id;
    const assigned = this.auth.hasRole('admin')
      ? this.data.projects()
      : this.data.projects().filter(project =>
          project.adviserId === userId && adviserRequestState(project) === 'accepted'
        );
    return assigned.filter(project => !this.projectFilter() || project.id === this.projectFilter());
  });
  feedback: Record<string, string | undefined> = {};
  readonly feedbackError = signal('');

  readonly savingTask = signal<string | null>(null);
  readonly taskError = signal('');
  taskFeedback: Record<string, string> = {};

  constructor() {
    this.route.queryParamMap.pipe(takeUntilDestroyed()).subscribe(params => {
      this.section.set(params.get('section') === 'feedback' ? 'feedback' : 'monitoring');
      this.projectFilter.set(params.get('projectId') ?? '');
      this.taskFilter.set(params.get('taskId') ?? '');
    });
  }

  projectTitle(projectId: string): string {
    return this.data.projects().find(project => project.id === projectId)?.title ?? 'selected project';
  }

  clearContext(): void {
    this.projectFilter.set('');
    this.taskFilter.set('');
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { projectId: null, taskId: null },
      queryParamsHandling: 'merge',
      replaceUrl: true
    });
  }

  statusLabel(status: ProjectStatus): string {
    if (status === 'on_hold') return 'On hold';
    if (status === 'ongoing') return 'In progress';
    return status.charAt(0).toUpperCase() + status.slice(1);
  }

  /** Tasks belonging to one project, soonest deadline first. */
  tasksFor(projectId: string): Task[] {
    return this.data.tasks()
      .filter(task => task.projectId === projectId && (!this.taskFilter() || task.id === this.taskFilter()))
      .sort((a, b) => a.dueDate.localeCompare(b.dueDate));
  }

  completedTasksFor(projectId: string): number {
    return this.tasksFor(projectId).filter(task => task.status === 'completed').length;
  }

  overdueTasksFor(projectId: string): number {
    const today = new Date().toISOString().slice(0, 10);
    return this.tasksFor(projectId).filter(task =>
      task.status !== 'completed' && (task.status === 'overdue' || task.dueDate < today)
    ).length;
  }

  formatDate(value: string, time?: string): string {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return 'no date';
    const label = new Date(`${value}T00:00:00`).toLocaleDateString('en-US', { month: 'short', day: '2-digit' });
    const clock = formatTime(time);
    return clock ? `${label} · ${clock}` : label;
  }

  async submitFeedback(projectId: string): Promise<void> {
    const message = this.feedback[projectId]?.trim();
    if (!message) return;
    const project = this.projects().find(item => item.id === projectId);
    if (!project) return;
    this.feedbackError.set('');
    try {
      await this.data.addProjectFeedback(projectId, message);
      this.feedback[projectId] = '';
    } catch (error) {
      console.error('Adviser feedback could not be saved.', error);
      this.feedbackError.set('Feedback was not saved. Check project access and Firestore rules.');
    }
  }

  async updateStatus(projectId: string, status: ProjectStatus): Promise<void> {
    this.feedbackError.set('');
    try {
      await this.data.updateProject(projectId, { status });
    } catch (error) {
      console.error('Adviser could not update project status.', error);
      this.feedbackError.set('Project status update failed.');
    }
  }

  async updateProgress(projectId: string, event: Event): Promise<void> {
    const progress = Number((event.target as HTMLInputElement).value);
    this.feedbackError.set('');
    try {
      await this.data.updateProject(projectId, { progress });
    } catch (error) {
      console.error('Adviser could not update project progress.', error);
      this.feedbackError.set('Project progress update failed.');
    }
  }
}
