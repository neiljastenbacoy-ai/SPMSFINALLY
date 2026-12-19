import { effect, Injectable, signal, computed } from '@angular/core';
import {
  arrayUnion,
  collection,
  deleteField,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  type UpdateData,
  type WriteBatch,
  type DocumentData,
  type QueryDocumentSnapshot,
  type Unsubscribe,
} from 'firebase/firestore';
import {
  Activity,
  AdviserRequestStatus,
  AppNotification,
  AuditRecord,
  ContributionSummary,
  DeadlineItem,
  FileItem,
  Project,
  PROGRAMS,
  SystemSettings,
  Task,
  TaskSubmissionStatus,
  TaskComment,
  User,
  adviserRequestState,
} from '../models/models';
import { AuthService, isAllowedEmail } from './auth.service';
import { LocalFileStoreService } from './local-file-store.service';
import { firestore } from '../firebase.config';
import { dueSortKey, formatTime, isValidTime } from '../utils/date-time';

const PROJECT_QUERY_LIMIT = 30;
const FIRESTORE_BATCH_LIMIT = 450;
export const MAX_SHARED_FILE_BYTES = 5 * 1024 * 1024;
const FILE_CONTENT_CHUNK_BYTES = 512 * 1024;
const MAX_FILE_CONTENT_CHUNKS = Math.ceil(
  MAX_SHARED_FILE_BYTES / FILE_CONTENT_CHUNK_BYTES,
);
/** Written justification required before an account can be promoted to administrator. */
export const MIN_ADMIN_PROMOTION_REASON = 10;
export const MAX_TASK_COMMENT_LENGTH = 2000;
const DAY_KEY = /^\d{4}-\d{2}-\d{2}$/;
const DEFAULT_SYSTEM_SETTINGS: SystemSettings = {
  academicYear: '',
  semester: '',
  registrationOpen: true,
  programs: [...PROGRAMS],
};

@Injectable({ providedIn: 'root' })
export class DataService {
  private readonly _projects = signal<Project[]>([]);
  private readonly _projectsError = signal('');
  private readonly _tasks = signal<Task[]>([]);
  private readonly _activities = signal<Activity[]>([]);
  private readonly _deadlines = signal<DeadlineItem[]>([]);
  private readonly _team = signal<User[]>([]);
  private readonly _files = signal<FileItem[]>([]);
  private readonly _localFiles = signal<FileItem[]>([]);
  private readonly _auditLogs = signal<AuditRecord[]>([]);
  private readonly _systemSettings = signal<SystemSettings>(
    DEFAULT_SYSTEM_SETTINGS,
  );
  private readonly _taskComments = signal<TaskComment[]>([]);
  private readonly _notifications = signal<AppNotification[]>([]);

  readonly projects = this._projects.asReadonly();
  readonly projectsError = this._projectsError.asReadonly();
  readonly tasks = this._tasks.asReadonly();
  readonly activities = this._activities.asReadonly();
  readonly deadlines = this._deadlines.asReadonly();
  readonly team = this._team.asReadonly();
  readonly files = this._files.asReadonly();
  readonly localFiles = this._localFiles.asReadonly();
  readonly auditLogs = this._auditLogs.asReadonly();
  readonly systemSettings = this._systemSettings.asReadonly();
  readonly taskComments = this._taskComments.asReadonly();
  readonly notifications = this._notifications.asReadonly();

  readonly unreadNotificationCount = computed(
    () =>
      this._notifications().filter((notification) => !notification.read).length,
  );

  /** Projects the signed-in user actively works in; pending adviser requests are excluded. */
  private readonly scopedProjects = computed(() => {
    const projects = this._projects();
    if (this.auth.user()?.role === 'adviser') {
      return projects.filter(
        (project) => adviserRequestState(project) !== 'pending',
      );
    }
    return projects;
  });

  readonly visibleTeamMembers = computed(() => {
    const user = this.auth.user();
    const team = this._team().filter(
      (member) => member.role !== 'adviser' && member.role !== 'admin',
    );
    if (!user) return [];
    if (user.role === 'admin') return team;
    if (user.role === 'student')
      return team.filter((member) => member.id === user.id);
    const memberIds = new Set(
      this.scopedProjects().flatMap((project) => [
        ...project.memberIds,
        project.leaderId,
      ]),
    );
    return team.filter((member) => memberIds.has(member.id));
  });

  readonly stats = computed(() => {
    const user = this.auth.user();
    const projects = this.scopedProjects();
    const projectIds = new Set(projects.map((project) => project.id));
    const participants = new Set(
      projects.flatMap((project) => [...project.memberIds, project.leaderId]),
    );
    const tasks =
      user?.role === 'student'
        ? this._tasks().filter((task) => task.assigneeId === user.id)
        : this._tasks().filter((task) => projectIds.has(task.projectId));
    return {
      totalProjects: projects.length,
      completedTasks: tasks.filter((task) => task.status === 'completed')
        .length,
      pendingTasks: tasks.filter((task) => task.status !== 'completed').length,
      teamMembers:
        user?.role === 'admin' ? this._team().length : participants.size,
      overdueTasks: tasks.filter(
        (task) =>
          task.status !== 'completed' &&
          task.dueDate < new Date().toISOString().slice(0, 10),
      ).length,
    };
  });

  readonly workload = computed(() => {
    const projectIds = new Set(
      this.scopedProjects().map((project) => project.id),
    );
    const tasks = this._tasks().filter((task) =>
      projectIds.has(task.projectId),
    );
    const activeTasks = tasks.filter((task) => task.status !== 'completed');
    const team = this.visibleTeamMembers();
    const total = activeTasks.length;
    return team.map((member) => {
      const assigned = activeTasks.filter(
        (task) => task.assigneeId === member.id,
      ).length;
      return {
        user: member,
        load: total ? Math.round((assigned / total) * 100) : 0,
        assigned,
      };
    });
  });

  readonly contributions = computed<ContributionSummary[]>(() => {
    const currentUser = this.auth.user();
    const projects = this.scopedProjects();
    const projectIds = new Set(projects.map((project) => project.id));
    const tasks = this._tasks().filter((task) =>
      projectIds.has(task.projectId),
    );
    const files = this._files().filter((file) =>
      projectIds.has(file.projectId),
    );
    const activities = this._activities().filter(
      (activity) => !activity.projectId || projectIds.has(activity.projectId),
    );
    const isAdmin = currentUser?.role === 'admin';
    const participantIds = new Set(
      projects.flatMap((project) => [...project.memberIds, project.leaderId]),
    );
    const participants = this.visibleTeamMembers().filter((member) => {
      if (isAdmin) return true;
      if (currentUser?.role === 'student') return member.id === currentUser.id;
      return participantIds.has(member.id);
    });
    return participants.map((user) => ({
      user,
      assignedTasks: tasks.filter((task) => task.assigneeId === user.id).length,
      completedTasks: tasks.filter(
        (task) => task.assigneeId === user.id && task.status === 'completed',
      ).length,
      filesUploaded: files.filter((file) => file.uploadedBy === user.id)
        .length,
      recordedActivities: activities.filter(
        (activity) => activity.userId === user.id,
      ).length,
    }));
  });

  constructor(
    private readonly auth: AuthService,
    private readonly localFileStore: LocalFileStoreService,
  ) {
    effect((onCleanup) => {
      const currentUser = this.auth.user();
      this.clearData();
      if (!currentUser) return;

      let disposed = false;
      let localFilesRequest = 0;
      const relatedUnsubscribers: Unsubscribe[] = [];
      let relatedProjectIds = '';
      let stopRelatedListeners: Unsubscribe[] = [];
      const directoryUnsubscribe = onSnapshot(
        collection(firestore, 'teamDirectory'),
        (snapshot) => this._team.set(this.mapDocuments<User>(snapshot.docs)),
        (error) =>
          console.error(
            'Unable to load the team directory from Firestore.',
            error,
          ),
      );
      const settingsUnsubscribe = onSnapshot(
        doc(firestore, 'systemSettings', 'general'),
        (snapshot) =>
          this._systemSettings.set({
            ...DEFAULT_SYSTEM_SETTINGS,
            ...(snapshot.exists()
              ? (snapshot.data() as Partial<SystemSettings>)
              : {}),
          }),
        (error) =>
          console.error(
            'Unable to load system settings from Firestore.',
            error,
          ),
      );
      const auditUnsubscribe =
        currentUser.role === 'admin'
          ? onSnapshot(
              query(
                collection(firestore, 'auditLogs'),
                orderBy('createdAt', 'desc'),
                limit(50),
              ),
              (snapshot) =>
                this._auditLogs.set(
                  this.mapDocuments<AuditRecord>(snapshot.docs),
                ),
              (error) =>
                console.error(
                  'Unable to load administrative audit records.',
                  error,
                ),
            )
          : null;
      const notificationsUnsubscribe = onSnapshot(
        query(
          collection(firestore, 'notifications'),
          where('userId', '==', currentUser.id),
          limit(50),
        ),
        (snapshot) =>
          this._notifications.set(
            this.mapDocuments<AppNotification>(snapshot.docs).sort((a, b) =>
              b.createdAt.localeCompare(a.createdAt),
            ),
          ),
        (error) =>
          console.error('Unable to load account notifications.', error),
      );

      const projectsCollection = collection(firestore, 'projects');
      const projectsQuery =
        currentUser.role === 'admin'
          ? query(projectsCollection)
          : currentUser.role === 'adviser'
            ? query(
                projectsCollection,
                where('adviserId', '==', currentUser.id),
              )
            : currentUser.role === 'project_leader'
              ? query(
                  projectsCollection,
                  where('leaderId', '==', currentUser.id),
                )
              : query(
                  projectsCollection,
                  where('memberIds', 'array-contains', currentUser.id),
                );

      const projectUnsubscribe = onSnapshot(
        projectsQuery,
        // Metadata events are needed so the related listeners below are
        // attached only after a project write is acknowledged by the server.
        // Related collections authorise reads by looking up the project
        // document; attaching while the create is still pending would race
        // the rules lookup, fail with permission-denied, and permanently end
        // those listeners.
        { includeMetadataChanges: true },
        (snapshot) => {
          this._projectsError.set('');
          const projects = this.mapDocuments<Project>(snapshot.docs);
          this._projects.set(projects);
          this.rebuildDeadlines();

          if (snapshot.metadata.hasPendingWrites) return;

          // Pending adviser requests only carry the project list entry; tasks,
          // files, comments and activities stay hidden until the adviser accepts.
          const relatedProjects =
            currentUser.role === 'adviser'
              ? projects.filter(
                  (project) => adviserRequestState(project) === 'accepted',
                )
              : projects;
          const ids = relatedProjects.map((project) => project.id);
          const nextKey = ids.join('|');
          if (nextKey === relatedProjectIds) return;
          relatedProjectIds = nextKey;
          stopRelatedListeners.forEach((unsubscribe) => unsubscribe());
          stopRelatedListeners = [];

          this.listenTasks(currentUser, ids, stopRelatedListeners);
          this.listenProjectCollection<Activity>(
            'activities',
            ids,
            stopRelatedListeners,
            (rows) => {
              this._activities.set(rows);
            },
          );
          this.listenProjectCollection<FileItem>(
            'files',
            ids,
            stopRelatedListeners,
            (rows) => {
              this._files.set(rows);
            },
          );
          this.listenProjectCollection<TaskComment>(
            'taskComments',
            ids,
            stopRelatedListeners,
            (rows) => {
              this._taskComments.set(
                rows
                  .slice()
                  .sort((a, b) => a.createdAt.localeCompare(b.createdAt)),
              );
            },
          );
          const requestId = ++localFilesRequest;
          void this.loadLocalFiles(
            currentUser.id,
            ids,
            () => disposed || requestId !== localFilesRequest,
          );
        },
        (error) => {
          console.error('Unable to load projects from Firestore.', error);
          if (!disposed) {
            this._projectsError.set(
              'Projects could not be loaded from Firestore. Check your connection and Firestore access rules, then reload.',
            );
          }
        },
      );

      relatedUnsubscribers.push(
        projectUnsubscribe,
        directoryUnsubscribe,
        settingsUnsubscribe,
        notificationsUnsubscribe,
      );
      if (auditUnsubscribe) relatedUnsubscribers.push(auditUnsubscribe);
      onCleanup(() => {
        disposed = true;
        relatedUnsubscribers.forEach((unsubscribe) => unsubscribe());
        stopRelatedListeners.forEach((unsubscribe) => unsubscribe());
      });
    });
  }

  getProjectsByUser(userId: string): Project[] {
    return this._projects().filter(
      (project) =>
        project.memberIds.includes(userId) ||
        project.leaderId === userId ||
        (project.adviserId === userId &&
          adviserRequestState(project) === 'accepted'),
    );
  }

  getTasksByUser(userId: string): Task[] {
    return this._tasks().filter((task) => task.assigneeId === userId);
  }

  async addProject(project: Omit<Project, 'id' | 'createdAt'>): Promise<void> {
    const actor = this.requireUser();
    if (actor.role !== 'project_leader') {
      throw new Error('Only project leaders can create projects.');
    }
    if (project.leaderId !== actor.id) {
      throw new Error('The signed-in project leader must own the project.');
    }
    const adviserId = (project.adviserId ?? '').trim();
    const adviser = adviserId ? this.requireActiveAdviser(adviserId) : null;
    const now = new Date().toISOString();
    const createdAt = now.slice(0, 10);
    const projectRef = doc(collection(firestore, 'projects'));
    const record: Record<string, unknown> = {
      ...project,
      adviserId,
      createdAt,
    };
    delete record['adviserStatus'];
    if (adviser) record['adviserStatus'] = 'pending';
    const batch = writeBatch(firestore);
    batch.set(projectRef, record);
    batch.set(
      doc(collection(firestore, 'auditLogs')),
      this.auditEntry(
        actor,
        'project.created',
        projectRef.id,
        project.title,
        adviser
          ? `Created project “${project.title}” and requested ${adviser.name} as adviser.`
          : `Created project “${project.title}”.`,
      ),
    );
    if (adviser) {
      batch.set(doc(collection(firestore, 'notifications')), {
        userId: adviser.id,
        kind: 'project_request',
        title: 'New project advising request',
        body: `${actor.name} requested you as adviser for “${project.title}”. Accept or decline the request.`,
        projectId: projectRef.id,
        createdAt: now,
        read: false,
      });
    }
    await batch.commit();
  }

  async updateTaskStatus(
    taskId: string,
    status: Task['status'],
  ): Promise<void> {
    const task = this._tasks().find((item) => item.id === taskId);
    if (!task) throw new Error('Task is no longer available.');
    const user = this.requireUser();
    if (user.role === 'student' && status === 'completed') {
      throw new Error(
        'Submit the task to your assigned adviser for review instead of completing it directly.',
      );
    }
    const project = this._projects().find((item) => item.id === task.projectId);
    if (task.assigneeId !== user.id && project?.leaderId !== user.id) {
      throw new Error(
        'Only the assignee or project leader can change task status.',
      );
    }
    const batch = writeBatch(firestore);
    batch.update(doc(firestore, 'tasks', taskId), {
      status,
      completedAt: status === 'completed' ? new Date().toISOString() : '',
    });
    batch.set(doc(collection(firestore, 'activities')), {
      projectId: task.projectId,
      userId: user.id,
      type: 'status_update',
      message: `Updated task status: ${task.title}`,
      createdAt: new Date().toISOString(),
    });
    batch.set(
      doc(collection(firestore, 'auditLogs')),
      this.auditEntry(
        user,
        'task.status_updated',
        taskId,
        task.title,
        `Changed task “${task.title}” to ${status.replace('_', ' ')}.`,
      ),
    );
    await batch.commit();
  }

  async submitTaskForReview(taskId: string, file: File): Promise<void> {
    const actor = this.requireUser();
    const task = this._tasks().find((item) => item.id === taskId);
    if (!task) throw new Error('Task is no longer available.');
    if (actor.role !== 'student' || task.assigneeId !== actor.id) {
      throw new Error(
        'Only the student assigned to this task can submit it for review.',
      );
    }
    if (task.status !== 'in_progress') {
      throw new Error('Start the task before submitting it for review.');
    }
    if (
      task.submissionStatus === 'pending' ||
      task.submissionStatus === 'approved'
    ) {
      throw new Error(
        'This task already has a pending or approved submission.',
      );
    }
    if (file.size > MAX_SHARED_FILE_BYTES) {
      throw new Error('Submissions must be 5 MB or smaller.');
    }

    const project = this._projects().find((item) => item.id === task.projectId);
    if (!project?.adviserId) {
      throw new Error(
        'Assign an adviser to this project before submitting work for review.',
      );
    }
    if (adviserRequestState(project) !== 'accepted') {
      throw new Error(
        'Your project’s adviser request must be accepted before submitting work for review.',
      );
    }

    const now = new Date().toISOString();
    const fileItem: FileItem = {
      id: crypto.randomUUID(),
      name: file.name,
      projectId: task.projectId,
      uploadedBy: actor.id,
      size: file.size,
      uploadedAt: now,
      type: file.type || 'application/octet-stream',
    };
    const batch = writeBatch(firestore);
    batch.set(doc(firestore, 'files', fileItem.id), fileItem);
    await this.addFileContents(batch, fileItem, file);
    batch.update(doc(firestore, 'tasks', task.id), {
      submissionStatus: 'pending',
      submissionFileId: fileItem.id,
      submittedAt: now,
      reviewedAt: '',
      reviewedBy: '',
      reviewComment: '',
    });
    batch.set(doc(collection(firestore, 'activities')), {
      projectId: task.projectId,
      userId: actor.id,
      type: 'task_submitted',
      message: `${actor.name} submitted ${task.title} for adviser review`,
      createdAt: now,
    });
    batch.set(doc(collection(firestore, 'notifications')), {
      userId: project.adviserId,
      kind: 'task_submission',
      title: 'Task submitted for review',
      body: `${actor.name} submitted “${task.title}” in ${project.title}.`,
      projectId: task.projectId,
      taskId: task.id,
      createdAt: now,
      read: false,
    });
    await batch.commit();
  }

  async reviewTaskSubmission(
    taskId: string,
    decision: Exclude<TaskSubmissionStatus, 'pending'>,
    comment: string,
  ): Promise<void> {
    const actor = this.requireUser();
    const task = this._tasks().find((item) => item.id === taskId);
    if (!task) throw new Error('Task is no longer available.');
    const project = this._projects().find((item) => item.id === task.projectId);
    if (actor.role !== 'adviser' || project?.adviserId !== actor.id) {
      throw new Error(
        'Only this project’s assigned adviser can review the submission.',
      );
    }
    if (adviserRequestState(project) !== 'accepted') {
      throw new Error(
        'Accept the project advising request before reviewing submissions.',
      );
    }
    if (task.submissionStatus !== 'pending') {
      throw new Error('This submission has already been reviewed.');
    }
    const reviewComment = comment.trim();
    if (reviewComment.length > MAX_TASK_COMMENT_LENGTH) {
      throw new Error(
        `Review comments must be ${MAX_TASK_COMMENT_LENGTH} characters or fewer.`,
      );
    }
    if (decision !== 'approved' && !reviewComment) {
      throw new Error(
        'Add a comment when requesting a revision or rejecting a submission.',
      );
    }

    const reviewedAt = new Date().toISOString();
    const nextTaskStatus: Task['status'] =
      decision === 'approved' ? 'completed' : 'in_progress';
    const batch = writeBatch(firestore);
    batch.update(doc(firestore, 'tasks', task.id), {
      status: nextTaskStatus,
      completedAt: decision === 'approved' ? reviewedAt : '',
      submissionStatus: decision,
      reviewedAt,
      reviewedBy: actor.id,
      reviewComment,
    });
    batch.set(doc(collection(firestore, 'activities')), {
      projectId: task.projectId,
      userId: actor.id,
      type: 'task_reviewed',
      message: `${actor.name} ${decision.replace('_', ' ')} ${task.title}`,
      createdAt: reviewedAt,
    });
    batch.set(doc(collection(firestore, 'notifications')), {
      userId: task.assigneeId,
      kind: 'task_reviewed',
      title: `Task ${decision.replace('_', ' ')}`,
      body:
        reviewComment || `Your submission for “${task.title}” was approved.`,
      projectId: task.projectId,
      taskId: task.id,
      createdAt: reviewedAt,
      read: false,
    });
    await batch.commit();
  }

  /**
   * Students own the priority and due date of work assigned to them.
   * Leaders and admins may adjust any task inside a project they control.
   */
  async updateTaskDetails(
    taskId: string,
    changes: Pick<Task, 'priority' | 'dueDate'> & { dueTime?: string },
  ): Promise<void> {
    const actor = this.requireUser();
    const task = this._tasks().find((item) => item.id === taskId);
    if (!task) throw new Error('Task is no longer available.');

    const project = this._projects().find((item) => item.id === task.projectId);
    const canAdjust =
      project?.leaderId === actor.id || task.assigneeId === actor.id;
    if (!canAdjust)
      throw new Error('You can only adjust tasks assigned to you.');

    if (!DAY_KEY.test(changes.dueDate))
      throw new Error('Choose a valid due date.');
    if (
      changes.dueTime !== undefined &&
      changes.dueTime !== '' &&
      !isValidTime(changes.dueTime)
    ) {
      throw new Error('Choose a valid due time.');
    }
    const priority: Task['priority'] = changes.priority;
    if (priority !== 'low' && priority !== 'medium' && priority !== 'high') {
      throw new Error('Choose a valid priority.');
    }

    // Students may only change priority and date under the Firestore rules, so the
    // optional time is written only when the caller supplies one (leaders/admins).
    const update: Partial<Task> = { priority, dueDate: changes.dueDate };
    if (changes.dueTime !== undefined) update.dueTime = changes.dueTime;
    const clock = formatTime(changes.dueTime);
    const dueLabel = `${changes.dueDate}${clock ? ` at ${clock}` : ''}`;

    const batch = writeBatch(firestore);
    batch.update(doc(firestore, 'tasks', taskId), update);
    batch.set(doc(collection(firestore, 'activities')), {
      projectId: task.projectId,
      userId: actor.id,
      type: 'status_update',
      message: `Adjusted “${task.title}”: ${priority} priority, due ${dueLabel}`,
      createdAt: new Date().toISOString(),
    });
    batch.set(
      doc(collection(firestore, 'auditLogs')),
      this.auditEntry(
        actor,
        'task.details_updated',
        taskId,
        task.title,
        `Set “${task.title}” to ${priority} priority with a due date of ${dueLabel}.`,
      ),
    );
    await batch.commit();
  }

  /** Adviser feedback on a single task. Closes once the due date has passed. */
  async addTaskComment(taskId: string, body: string): Promise<void> {
    const actor = this.requireUser();
    const text = body.trim();
    if (!text) throw new Error('Write a comment before submitting.');
    if (text.length > MAX_TASK_COMMENT_LENGTH) {
      throw new Error(
        `Comments must be ${MAX_TASK_COMMENT_LENGTH} characters or fewer.`,
      );
    }

    const task = this._tasks().find((item) => item.id === taskId);
    if (!task) throw new Error('Task is no longer available.');
    const project = this._projects().find((item) => item.id === task.projectId);
    if (!project) throw new Error('You do not have access to this project.');

    const canReview =
      project.leaderId === actor.id ||
      (project.adviserId === actor.id &&
        adviserRequestState(project) === 'accepted');
    if (!canReview)
      throw new Error(
        'Only advisers and project leaders can comment on tasks.',
      );

    if (task.dueDate < new Date().toISOString().slice(0, 10)) {
      throw new Error('Review is closed: this task is past its due date.');
    }

    const comment: TaskComment = {
      id: crypto.randomUUID(),
      taskId,
      projectId: task.projectId,
      authorId: actor.id,
      authorName: actor.name,
      authorRole: actor.role,
      body: text,
      createdAt: new Date().toISOString(),
    };

    const batch = writeBatch(firestore);
    batch.set(doc(firestore, 'taskComments', comment.id), comment);
    batch.set(doc(collection(firestore, 'activities')), {
      projectId: task.projectId,
      userId: actor.id,
      type: 'comment',
      message: `${actor.name} commented on ${task.title}`,
      createdAt: comment.createdAt,
    });
    await batch.commit();
    this._taskComments.update((rows) =>
      [...rows.filter((row) => row.id !== comment.id), comment].sort((a, b) =>
        a.createdAt.localeCompare(b.createdAt),
      ),
    );
  }

  async markNotificationRead(notificationId: string): Promise<void> {
    const notification = this._notifications().find(
      (item) => item.id === notificationId,
    );
    if (!notification || notification.read) return;
    await updateDoc(doc(firestore, 'notifications', notificationId), {
      read: true,
    });
    this._notifications.update((rows) =>
      rows.map((row) =>
        row.id === notificationId ? { ...row, read: true } : row,
      ),
    );
  }

  async markAllNotificationsRead(): Promise<void> {
    const unread = this._notifications().filter(
      (notification) => !notification.read,
    );
    if (!unread.length) return;
    const batch = writeBatch(firestore);
    unread.forEach((notification) =>
      batch.update(doc(firestore, 'notifications', notification.id), {
        read: true,
      }),
    );
    await batch.commit();
    this._notifications.update((rows) =>
      rows.map((row) => ({ ...row, read: true })),
    );
  }

  async addTask(task: Omit<Task, 'id' | 'createdAt'>): Promise<void> {
    const user = this.requireUser();
    const project = this._projects().find((item) => item.id === task.projectId);
    if (user.role !== 'project_leader' || project?.leaderId !== user.id) {
      throw new Error('Only the project leader can assign tasks.');
    }
    if (
      !(project.memberIds ?? []).includes(task.assigneeId) &&
      project.leaderId !== task.assigneeId
    ) {
      throw new Error('Choose a member of this project as the assignee.');
    }
    const createdAt = new Date().toISOString().slice(0, 10);
    const batch = writeBatch(firestore);
    const taskReference = doc(collection(firestore, 'tasks'));
    batch.set(taskReference, { ...task, createdAt });
    batch.set(doc(collection(firestore, 'activities')), {
      projectId: task.projectId,
      userId: user.id,
      type: 'task_assigned',
      message: `Assigned task: ${task.title}`,
      createdAt: new Date().toISOString(),
    });
    batch.set(
      doc(collection(firestore, 'auditLogs')),
      this.auditEntry(
        user,
        'task.created',
        taskReference.id,
        task.title,
        `Assigned “${task.title}” to ${this._team().find((member) => member.id === task.assigneeId)?.name ?? 'a team member'}.`,
      ),
    );
    await batch.commit();
  }

  async updateProject(
    projectId: string,
    changes: Partial<Project>,
  ): Promise<void> {
    const actor = this.requireUser();
    const project = this._projects().find((item) => item.id === projectId);
    if (!project) throw new Error('Project is no longer available.');
    const isProjectLeader =
      actor.role === 'project_leader' && project.leaderId === actor.id;
    const isAssignedAdviser =
      actor.role === 'adviser' &&
      project.adviserId === actor.id &&
      adviserRequestState(project) === 'accepted';
    const allowedProjectLeaderChanges = [
      'title',
      'description',
      'deadline',
      'deadlineTime',
      'adviserId',
      'memberIds',
      'status',
      'progress',
      'color',
    ];
    const leaderChange =
      isProjectLeader &&
      Object.keys(changes).length > 0 &&
      Object.keys(changes).every((key) =>
        allowedProjectLeaderChanges.includes(key),
      );
    const allowedAdviserChanges = ['status', 'progress'];
    const adviserOnlyChange =
      isAssignedAdviser &&
      Object.keys(changes).length > 0 &&
      Object.keys(changes).every((key) => allowedAdviserChanges.includes(key));
    if (!leaderChange && !adviserOnlyChange) {
      if (
        actor.role === 'adviser' &&
        project.adviserId === actor.id &&
        adviserRequestState(project) === 'pending'
      ) {
        throw new Error(
          'Accept the project advising request before updating this project.',
        );
      }
      throw new Error(
        'Only the project leader or assigned adviser can update this project.',
      );
    }

    const update: UpdateData<DocumentData> = { ...changes };
    delete update['adviserStatus'];
    let requestedAdviser: User | null = null;
    if (isProjectLeader && 'adviserId' in changes) {
      const nextAdviserId = (changes.adviserId ?? '').trim();
      if (nextAdviserId === (project.adviserId ?? '')) {
        delete update['adviserId'];
      } else {
        update['adviserId'] = nextAdviserId;
        if (nextAdviserId) {
          requestedAdviser = this.requireActiveAdviser(nextAdviserId);
          update['adviserStatus'] = 'pending';
        } else if (project.adviserStatus !== undefined) {
          update['adviserStatus'] = deleteField();
        }
      }
    }
    if (!Object.keys(update).length) return;

    const batch = writeBatch(firestore);
    batch.update(doc(firestore, 'projects', projectId), update);
    batch.set(
      doc(collection(firestore, 'auditLogs')),
      this.auditEntry(
        actor,
        'project.updated',
        projectId,
        project?.title,
        requestedAdviser
          ? `Requested ${requestedAdviser.name} as adviser for “${project.title}”.`
          : `Updated ${project?.title ?? 'project'}: ${Object.keys(changes).join(', ')}.`,
      ),
    );
    if (requestedAdviser) {
      batch.set(doc(collection(firestore, 'notifications')), {
        userId: requestedAdviser.id,
        kind: 'project_request',
        title: 'New project advising request',
        body: `${actor.name} requested you as adviser for “${project.title}”. Accept or decline the request.`,
        projectId,
        createdAt: new Date().toISOString(),
        read: false,
      });
    }
    await batch.commit();
  }

  /**
   * The invited adviser accepts or declines the project leader's request.
   * Declining clears the adviser assignment so the leader can invite someone else.
   */
  async respondToProjectRequest(
    projectId: string,
    decision: Exclude<AdviserRequestStatus, 'pending'>,
  ): Promise<void> {
    const actor = this.requireUser();
    const project = this._projects().find((item) => item.id === projectId);
    if (!project) throw new Error('Project request is no longer available.');
    if (actor.role !== 'adviser' || project.adviserId !== actor.id) {
      throw new Error('Only the invited adviser can respond to this request.');
    }
    if (adviserRequestState(project) !== 'pending') {
      throw new Error('This adviser request has already been answered.');
    }

    const now = new Date().toISOString();
    const update: UpdateData<DocumentData> = { adviserStatus: decision };
    if (decision === 'declined') update['adviserId'] = '';
    const batch = writeBatch(firestore);
    batch.update(doc(firestore, 'projects', projectId), update);
    batch.set(
      doc(collection(firestore, 'auditLogs')),
      this.auditEntry(
        actor,
        decision === 'accepted'
          ? 'project.adviser_accepted'
          : 'project.adviser_declined',
        projectId,
        project.title,
        decision === 'accepted'
          ? `Accepted the adviser request for “${project.title}”.`
          : `Declined the adviser request for “${project.title}”.`,
      ),
    );
    batch.set(doc(collection(firestore, 'notifications')), {
      userId: project.leaderId,
      kind: 'project_request_reviewed',
      title:
        decision === 'accepted'
          ? 'Adviser accepted your project'
          : 'Adviser declined your project',
      body:
        decision === 'accepted'
          ? `${actor.name} accepted your request to advise “${project.title}”.`
          : `${actor.name} declined your request to advise “${project.title}”. Choose another adviser to continue.`,
      projectId,
      createdAt: now,
      read: false,
    });
    await batch.commit();
  }

  async addProjectFeedback(projectId: string, feedback: string): Promise<void> {
    const actor = this.requireUser();
    const project = this._projects().find((item) => item.id === projectId);
    const message = feedback.trim();
    if (
      !project ||
      actor.role !== 'adviser' ||
      project.adviserId !== actor.id
    ) {
      throw new Error(
        'Only the project’s assigned adviser can add official feedback.',
      );
    }
    if (adviserRequestState(project) !== 'accepted') {
      throw new Error(
        'Accept the project advising request before adding feedback.',
      );
    }
    if (!message || message.length > MAX_TASK_COMMENT_LENGTH) {
      throw new Error(
        `Adviser feedback must contain 1 to ${MAX_TASK_COMMENT_LENGTH} characters.`,
      );
    }
    const batch = writeBatch(firestore);
    batch.update(doc(firestore, 'projects', projectId), {
      feedback: arrayUnion(message),
    });
    batch.set(
      doc(collection(firestore, 'auditLogs')),
      this.auditEntry(
        actor,
        'project.feedback_added',
        projectId,
        project?.title,
        `Added adviser feedback to ${project.title}.`,
      ),
    );
    await batch.commit();
  }

  async deleteProject(projectId: string): Promise<void> {
    const actor = this.requireUser();
    const project = this._projects().find((item) => item.id === projectId);
    if (actor.role !== 'project_leader' || project?.leaderId !== actor.id) {
      throw new Error('Only the project leader can delete this project.');
    }
    const relatedCollections = [
      'tasks',
      'files',
      'fileContents',
      'taskComments',
      'activities',
    ] as const;
    const relatedSnapshots = await Promise.all(
      relatedCollections.map((collectionName) =>
        getDocs(
          query(
            collection(firestore, collectionName),
            where('projectId', '==', projectId),
          ),
        ),
      ),
    );
    const chunkSnapshots = await Promise.all(
      relatedSnapshots[2].docs.map((record) =>
        getDocs(
          query(
            collection(firestore, 'fileContents', record.id, 'chunks'),
            where('projectId', '==', projectId),
          ),
        ),
      ),
    );
    const cleanupRefs = [
      ...relatedSnapshots.flatMap((snapshot, index) =>
        snapshot.docs.map((record) =>
          doc(firestore, relatedCollections[index], record.id),
        ),
      ),
      ...chunkSnapshots.flatMap((snapshot) =>
        snapshot.docs.map((record) => record.ref),
      ),
    ];
    for (
      let offset = 0;
      offset < cleanupRefs.length;
      offset += FIRESTORE_BATCH_LIMIT
    ) {
      const cleanupBatch = writeBatch(firestore);
      cleanupRefs
        .slice(offset, offset + FIRESTORE_BATCH_LIMIT)
        .forEach((reference) => cleanupBatch.delete(reference));
      await cleanupBatch.commit();
    }

    const batch = writeBatch(firestore);
    batch.delete(doc(firestore, 'projects', projectId));
    batch.set(
      doc(collection(firestore, 'auditLogs')),
      this.auditEntry(
        actor,
        'project.deleted',
        projectId,
        project?.title,
        `Deleted project “${project?.title ?? projectId}” and its related records.`,
      ),
    );
    await batch.commit();
    this._files.update((files) =>
      files.filter((file) => file.projectId !== projectId),
    );
    this._taskComments.update((comments) =>
      comments.filter((comment) => comment.projectId !== projectId),
    );
    this._activities.update((activities) =>
      activities.filter((activity) => activity.projectId !== projectId),
    );
    try {
      await this.localFileStore.removeProjectFiles(actor.id, projectId);
    } catch (error) {
      console.error(
        'Project was deleted, but browser-local files could not be removed.',
        error,
      );
      throw new Error(
        'Project deleted, but browser-local files could not be removed from this device.',
      );
    }
    this._localFiles.update((files) =>
      files.filter((file) => file.projectId !== projectId),
    );
  }

  async uploadFile(
    file: File,
    projectId: string,
    uploadedBy: string,
  ): Promise<void> {
    const actor = this.requireUser();
    if (actor.id !== uploadedBy)
      throw new Error('You can only upload files as the signed-in user.');
    if (file.size > MAX_SHARED_FILE_BYTES) {
      throw new Error('Project files must be 5 MB or smaller.');
    }
    if (!this._projects().some((project) => project.id === projectId)) {
      throw new Error('You do not have access to this project.');
    }

    const fileItem: FileItem = {
      id: crypto.randomUUID(),
      name: file.name,
      projectId,
      uploadedBy: actor.id,
      size: file.size,
      uploadedAt: new Date().toISOString().slice(0, 10),
      type: file.type || 'application/octet-stream',
    };
    const batch = writeBatch(firestore);
    batch.set(doc(firestore, 'files', fileItem.id), fileItem);
    await this.addFileContents(batch, fileItem, file);
    const project = this._projects().find((item) => item.id === projectId);
    batch.set(doc(collection(firestore, 'activities')), {
      projectId,
      userId: actor.id,
      userName: actor.name,
      type: 'file_uploaded',
      message: `Uploaded ${file.name}`,
      createdAt: new Date().toISOString(),
    });
    batch.set(
      doc(collection(firestore, 'auditLogs')),
      this.auditEntry(
        actor,
        'file.uploaded',
        fileItem.id,
        file.name,
        `Uploaded ${file.name} to ${project?.title ?? 'project'}.`,
      ),
    );
    await batch.commit();
    this._files.update((files) => [
      fileItem,
      ...files.filter((item) => item.id !== fileItem.id),
    ]);
  }

  async downloadFile(file: FileItem): Promise<Blob> {
    const actor = this.requireUser();
    if (!this._projects().some((project) => project.id === file.projectId)) {
      throw new Error('You do not have access to this project file.');
    }
    const snapshot = await getDoc(doc(firestore, 'fileContents', file.id));
    if (!snapshot.exists())
      throw new Error('File contents are no longer available.');
    const content = snapshot.data();
    const contentType = content['contentType'];
    if (
      content['projectId'] !== file.projectId ||
      typeof contentType !== 'string'
    ) {
      throw new Error('The stored file contents are invalid.');
    }

    let bytes: Uint8Array;
    if (typeof content['dataBase64'] === 'string') {
      bytes = this.decodeFileChunk(content['dataBase64']);
    } else {
      const chunkCount = content['chunkCount'];
      if (
        !Number.isInteger(chunkCount) ||
        chunkCount < 1 ||
        chunkCount > MAX_FILE_CONTENT_CHUNKS ||
        content['size'] !== file.size ||
        chunkCount !==
          Math.max(1, Math.ceil(file.size / FILE_CONTENT_CHUNK_BYTES))
      ) {
        throw new Error('The stored file contents are invalid.');
      }

      const chunkSnapshot = await getDocs(
        query(
          collection(firestore, 'fileContents', file.id, 'chunks'),
          where('projectId', '==', file.projectId),
        ),
      );
      if (chunkSnapshot.size !== chunkCount) {
        throw new Error('The stored file is incomplete.');
      }

      const orderedChunks = chunkSnapshot.docs
        .slice()
        .sort((a, b) => Number(a.id) - Number(b.id));
      const decodedChunks = orderedChunks.map((record, index) => {
        const chunk = record.data();
        if (
          record.id !== String(index) ||
          chunk['index'] !== index ||
          chunk['projectId'] !== file.projectId ||
          chunk['uploadedBy'] !== file.uploadedBy ||
          chunk['contentType'] !== contentType ||
          typeof chunk['dataBase64'] !== 'string'
        ) {
          throw new Error('The stored file contents are invalid.');
        }
        const decoded = this.decodeFileChunk(chunk['dataBase64']);
        const expectedSize = Math.min(
          FILE_CONTENT_CHUNK_BYTES,
          file.size - index * FILE_CONTENT_CHUNK_BYTES,
        );
        if (decoded.byteLength !== expectedSize) {
          throw new Error('The stored file contents are invalid.');
        }
        return decoded;
      });

      bytes = new Uint8Array(file.size);
      let offset = 0;
      for (const chunk of decodedChunks) {
        bytes.set(chunk, offset);
        offset += chunk.byteLength;
      }
    }
    if (bytes.byteLength !== file.size) {
      throw new Error('The stored file size does not match its file record.');
    }
    const buffer = new ArrayBuffer(bytes.byteLength);
    new Uint8Array(buffer).set(bytes);
    const project = this._projects().find((item) => item.id === file.projectId);
    const batch = writeBatch(firestore);
    batch.set(doc(collection(firestore, 'activities')), {
      projectId: file.projectId,
      userId: actor.id,
      type: 'file_downloaded',
      message: `Downloaded ${file.name}`,
      createdAt: new Date().toISOString(),
    });
    batch.set(
      doc(collection(firestore, 'auditLogs')),
      this.auditEntry(
        actor,
        'file.downloaded',
        file.id,
        file.name,
        `Downloaded ${file.name} from ${project?.title ?? 'project'}.`,
      ),
    );
    await batch.commit();
    return new Blob([buffer], { type: contentType });
  }

  async removeFile(fileId: string): Promise<void> {
    const actor = this.requireUser();
    const file = this._files().find((item) => item.id === fileId);
    if (!file) throw new Error('File is no longer available.');
    const project = this._projects().find((item) => item.id === file.projectId);
    const contentChunks = await getDocs(
      query(
        collection(firestore, 'fileContents', fileId, 'chunks'),
        where('projectId', '==', file.projectId),
      ),
    );
    const batch = writeBatch(firestore);
    batch.delete(doc(firestore, 'files', fileId));
    batch.delete(doc(firestore, 'fileContents', fileId));
    contentChunks.docs.forEach((chunk) => batch.delete(chunk.ref));
    batch.set(
      doc(collection(firestore, 'auditLogs')),
      this.auditEntry(
        actor,
        'file.deleted',
        fileId,
        file.name,
        `Removed ${file.name} from ${project?.title ?? 'project'}.`,
      ),
    );
    await batch.commit();
    this._files.update((files) => files.filter((item) => item.id !== fileId));
  }

  async shareLocalFile(fileId: string): Promise<void> {
    const actor = this.requireUser();
    const localFile = await this.localFileStore.get(actor.id, fileId);
    const file = new File([localFile.blob], localFile.name, {
      type: localFile.type,
    });
    await this.uploadFile(file, localFile.projectId, actor.id);
    try {
      await this.localFileStore.remove(actor.id, fileId);
    } catch (error) {
      console.error(
        'The file was shared, but its old local copy could not be removed.',
        error,
      );
      throw new Error(
        'File shared with the project, but the old browser-only copy could not be removed.',
      );
    }
    this._localFiles.update((files) =>
      files.filter((item) => item.id !== fileId),
    );
  }

  async removeLocalFile(fileId: string): Promise<void> {
    const actor = this.requireUser();
    await this.localFileStore.remove(actor.id, fileId);
    this._localFiles.update((files) =>
      files.filter((item) => item.id !== fileId),
    );
  }

  async downloadLocalFile(fileId: string): Promise<Blob> {
    const actor = this.requireUser();
    const localFile = await this.localFileStore.get(actor.id, fileId);
    return localFile.blob;
  }

  async updateManagedUserProfile(
    userId: string,
    changes: Pick<User, 'name' | 'email' | 'role'> &
      Partial<Pick<User, 'studentId' | 'department' | 'program' | 'phone'>>,
  ): Promise<void> {
    const actor = this.requireAdmin();
    const target = this._team().find((member) => member.id === userId);
    if (!target) throw new Error('User is no longer available.');
    if (changes.name.trim().length < 2)
      throw new Error('Enter the account holder’s full name.');
    if (!isAllowedEmail(changes.email)) {
      throw new Error('Enter a valid email address.');
    }
    await this.auth.updateManagedUserProfile(userId, changes);
    await setDoc(
      doc(collection(firestore, 'auditLogs')),
      this.auditEntry(
        actor,
        'user.profile_updated',
        userId,
        changes.name.trim(),
        `Updated account details for ${changes.name.trim()}.`,
      ),
    );
  }

  async updateTeamMemberRole(
    userId: string,
    role: User['role'],
    options: { reason?: string } = {},
  ): Promise<void> {
    const actor = this.requireAdmin();
    const target = this._team().find((member) => member.id === userId);
    if (!target) throw new Error('User is no longer available.');
    if (
      target.approvalStatus === 'pending' ||
      target.approvalStatus === 'rejected'
    ) {
      throw new Error(
        'Restore adviser account access before changing this account’s role.',
      );
    }
    if (target.role === role) return;

    if (role === 'admin') {
      if (actor.id === userId) {
        throw new Error(
          'You cannot grant administrator access to your own account.',
        );
      }
      if (target.isActive === false) {
        throw new Error(
          'Enable the account before granting administrator access.',
        );
      }
      const reason = options.reason?.trim() ?? '';
      if (reason.length < MIN_ADMIN_PROMOTION_REASON) {
        throw new Error(
          `Granting administrator access needs a written justification of at least ${MIN_ADMIN_PROMOTION_REASON} characters.`,
        );
      }
    }

    if (
      target.role === 'admin' &&
      role !== 'admin' &&
      this.activeAdminCount() <= 1
    ) {
      throw new Error(
        'The system must keep at least one active administrator.',
      );
    }

    const reason = options.reason?.trim();
    const batch = writeBatch(firestore);
    batch.update(doc(firestore, 'users', userId), { role });
    batch.update(doc(firestore, 'teamDirectory', userId), { role });
    batch.set(
      doc(collection(firestore, 'auditLogs')),
      this.auditEntry(
        actor,
        'user.role_changed',
        userId,
        target.name,
        `Changed role from ${target.role} to ${role}.${reason ? ` Reason: ${reason}` : ''}`,
      ),
    );
    batch.set(doc(collection(firestore, 'notifications')), {
      userId,
      kind: 'role_changed',
      title: 'Your SPMS role changed',
      body: `An administrator set your role to ${role.replace('_', ' ')}.`,
      createdAt: new Date().toISOString(),
      read: false,
    });
    await batch.commit();
  }

  async setUserActive(userId: string, isActive: boolean): Promise<void> {
    const actor = this.requireAdmin();
    const target = this._team().find((member) => member.id === userId);
    if (!target) throw new Error('User is no longer available.');
    if (target.approvalStatus === 'pending') {
      throw new Error(
        'Review the adviser application before changing account access.',
      );
    }
    if (actor.id === userId && !isActive)
      throw new Error('You cannot disable your own account.');
    if ((target.isActive !== false) === isActive) return;
    if (!isActive && target.role === 'admin' && this.activeAdminCount() <= 1) {
      throw new Error(
        'The system must keep at least one active administrator.',
      );
    }
    const now = new Date().toISOString();
    const batch = writeBatch(firestore);
    const approvalStatus =
      isActive && target.approvalStatus === 'rejected'
        ? 'approved'
        : target.approvalStatus;
    batch.update(doc(firestore, 'users', userId), {
      isActive,
      ...(approvalStatus ? { approvalStatus } : {}),
    });
    batch.update(doc(firestore, 'teamDirectory', userId), {
      isActive,
      ...(approvalStatus ? { approvalStatus } : {}),
    });
    batch.set(
      doc(collection(firestore, 'auditLogs')),
      this.auditEntry(
        actor,
        isActive ? 'user.account_enabled' : 'user.account_disabled',
        userId,
        target.name,
        isActive ? 'Enabled account access.' : 'Disabled account access.',
      ),
    );
    // The recipient keeps this notice even though their access is now closed.
    batch.set(doc(collection(firestore, 'notifications')), {
      userId,
      kind: isActive ? 'account_enabled' : 'account_disabled',
      title: isActive
        ? 'Your SPMS account was re-enabled'
        : 'Your SPMS account was disabled',
      body: isActive
        ? `Access was restored by ${actor.name} on ${now.slice(0, 10)}.`
        : `Access was closed by ${actor.name} on ${now.slice(0, 10)}. Contact the SPMS office if this was unexpected.`,
      createdAt: now,
      read: false,
    });
    await batch.commit();
  }

  async reviewAdviserRegistration(
    userId: string,
    decision: Extract<User['approvalStatus'], 'approved' | 'rejected'>,
  ): Promise<void> {
    const actor = this.requireAdmin();
    const target = this._team().find((member) => member.id === userId);
    if (
      !target ||
      target.role !== 'adviser' ||
      target.approvalStatus !== 'pending'
    ) {
      throw new Error('This adviser application is no longer awaiting review.');
    }

    const approved = decision === 'approved';
    const now = new Date().toISOString();
    const batch = writeBatch(firestore);
    batch.update(doc(firestore, 'users', userId), {
      approvalStatus: decision,
      isActive: approved,
    });
    batch.update(doc(firestore, 'teamDirectory', userId), {
      approvalStatus: decision,
      isActive: approved,
    });
    batch.set(
      doc(collection(firestore, 'auditLogs')),
      this.auditEntry(
        actor,
        approved
          ? 'user.adviser_application_approved'
          : 'user.adviser_application_rejected',
        userId,
        target.name,
        `${approved ? 'Approved' : 'Rejected'} adviser registration for ${target.name}.`,
      ),
    );
    batch.set(doc(collection(firestore, 'notifications')), {
      userId,
      kind: 'adviser_application_reviewed',
      title: approved
        ? 'Your adviser account was approved'
        : 'Your adviser application was not approved',
      body: approved
        ? `Your adviser account was approved by ${actor.name}. You can now sign in.`
        : `Your adviser application was reviewed by ${actor.name}. Contact the SPMS office for more information.`,
      createdAt: now,
      read: false,
    });
    await batch.commit();
  }

  async updateSystemSettings(changes: SystemSettings): Promise<void> {
    const actor = this.requireAdmin();
    const batch = writeBatch(firestore);
    batch.set(
      doc(firestore, 'systemSettings', 'general'),
      {
        ...changes,
        updatedAt: new Date().toISOString(),
        updatedBy: actor.id,
      },
      { merge: true },
    );
    batch.set(
      doc(collection(firestore, 'auditLogs')),
      this.auditEntry(
        actor,
        'system.settings_updated',
        undefined,
        undefined,
        'Updated general system settings.',
      ),
    );
    await batch.commit();
  }

  async updateProgramCatalog(programs: string[]): Promise<void> {
    const actor = this.requireAdmin();
    const cleanPrograms = programs.map((program) => program.trim());
    if (!cleanPrograms.length || cleanPrograms.some((program) => !program)) {
      throw new Error(
        'Keep at least one academic program and provide a name for each.',
      );
    }
    if (cleanPrograms.some((program) => program.length > 100))
      throw new Error('Program names must be 100 characters or fewer.');
    if (
      new Set(cleanPrograms.map((program) => program.toLocaleLowerCase()))
        .size !== cleanPrograms.length
    ) {
      throw new Error('Program names must be unique.');
    }

    const settingsRef = doc(firestore, 'systemSettings', 'general');
    const settingsSnapshot = await getDoc(settingsRef);
    const currentSettings: SystemSettings = {
      ...DEFAULT_SYSTEM_SETTINGS,
      ...(settingsSnapshot.exists()
        ? (settingsSnapshot.data() as Partial<SystemSettings>)
        : {}),
    };
    const removedPrograms = currentSettings.programs.filter(
      (program) => !cleanPrograms.includes(program),
    );
    if (removedPrograms.length) {
      const accounts = await getDocs(collection(firestore, 'users'));
      const assignedProgram = accounts.docs
        .map((account) => account.data()['program'])
        .find(
          (program) =>
            typeof program === 'string' && removedPrograms.includes(program),
        );
      if (assignedProgram) {
        throw new Error(
          `Cannot remove ${assignedProgram}; it is assigned to student accounts.`,
        );
      }
    }

    const updatedSettings = { ...currentSettings, programs: cleanPrograms };
    const batch = writeBatch(firestore);
    batch.set(
      settingsRef,
      {
        ...updatedSettings,
        updatedAt: new Date().toISOString(),
        updatedBy: actor.id,
      },
      { merge: true },
    );
    batch.set(
      doc(collection(firestore, 'auditLogs')),
      this.auditEntry(
        actor,
        'system.programs_updated',
        undefined,
        undefined,
        `Updated the academic program catalog (${cleanPrograms.length} programs).`,
      ),
    );
    await batch.commit();
    this._systemSettings.set(updatedSettings);
  }

  private listenTasks(
    user: User,
    projectIds: string[],
    unsubscribers: Unsubscribe[],
  ): void {
    if (user.role === 'student') {
      this.listenProjectCollection<Task>(
        'tasks',
        projectIds,
        unsubscribers,
        (rows) => {
          this._tasks.set(rows.filter((task) => task.assigneeId === user.id));
          this.rebuildDeadlines();
        },
      );
      return;
    }

    this.listenProjectCollection<Task>(
      'tasks',
      projectIds,
      unsubscribers,
      (rows) => {
        this._tasks.set(rows);
        this.rebuildDeadlines();
      },
    );
  }

  private listenProjectCollection<T extends { id: string }>(
    collectionName: string,
    projectIds: string[],
    unsubscribers: Unsubscribe[],
    onRows: (rows: T[]) => void,
  ): void {
    if (!projectIds.length) {
      onRows([]);
      return;
    }

    const chunks: string[][] = [];
    for (
      let index = 0;
      index < projectIds.length;
      index += PROJECT_QUERY_LIMIT
    ) {
      chunks.push(projectIds.slice(index, index + PROJECT_QUERY_LIMIT));
    }

    const documents = new Map<string, T>();
    chunks.forEach((projectIdChunk) => {
      unsubscribers.push(
        onSnapshot(
          query(
            collection(firestore, collectionName),
            where('projectId', 'in', projectIdChunk),
          ),
          (snapshot) => {
            snapshot.docChanges().forEach((change) => {
              if (change.type === 'removed') documents.delete(change.doc.id);
              else
                documents.set(change.doc.id, this.mapDocument<T>(change.doc));
            });
            onRows([...documents.values()]);
          },
          (error) =>
            console.error(
              `Unable to load ${collectionName} from Firestore.`,
              error,
            ),
        ),
      );
    });
  }

  private mapDocuments<T extends { id: string }>(
    documents: QueryDocumentSnapshot<DocumentData>[],
  ): T[] {
    return documents.map((document) => this.mapDocument<T>(document));
  }

  private mapDocument<T extends { id: string }>(
    document: QueryDocumentSnapshot<DocumentData>,
  ): T {
    return { ...document.data(), id: document.id } as T;
  }

  private rebuildDeadlines(): void {
    const projects = this._projects().filter((project) => {
      if (this.auth.user()?.role !== 'adviser') return true;
      return adviserRequestState(project) !== 'pending';
    });
    const projectIds = new Set(projects.map((project) => project.id));
    const projectDeadlines: DeadlineItem[] = projects
      .filter((project) => project.status !== 'completed' && !!project.deadline)
      .map((project) => ({
        id: `project-${project.id}`,
        projectId: project.id,
        title: `${project.title} deadline`,
        projectTitle: project.title,
        dueDate: project.deadline!,
        dueTime: project.deadlineTime,
        type: 'report',
      }));
    const taskDeadlines: DeadlineItem[] = this._tasks()
      .filter(
        (task) => task.status !== 'completed' && projectIds.has(task.projectId),
      )
      .map((task) => ({
        id: task.id,
        projectId: task.projectId,
        title: task.title,
        projectTitle:
          this._projects().find((project) => project.id === task.projectId)
            ?.title ?? 'Project',
        dueDate: task.dueDate,
        dueTime: task.dueTime,
        type: 'task',
      }));
    this._deadlines.set(
      [...projectDeadlines, ...taskDeadlines].sort((a, b) =>
        dueSortKey(a.dueDate, a.dueTime).localeCompare(
          dueSortKey(b.dueDate, b.dueTime),
        ),
      ),
    );
  }

  private requireActiveAdviser(adviserId: string): User {
    const adviser = this._team().find(
      (member) =>
        member.id === adviserId &&
        member.role === 'adviser' &&
        member.isActive !== false,
    );
    if (!adviser) throw new Error('Choose an active adviser for this project.');
    return adviser;
  }

  private requireUser(): User {
    const user = this.auth.user();
    if (!user) throw new Error('Sign in before changing project data.');
    return user;
  }

  private requireAdmin(): User {
    const user = this.requireUser();
    if (user.role !== 'admin')
      throw new Error('Administrator access is required.');
    return user;
  }

  private activeAdminCount(): number {
    return this._team().filter(
      (member) => member.role === 'admin' && member.isActive !== false,
    ).length;
  }

  private auditEntry(
    actor: User,
    action: string,
    targetId: string | undefined,
    targetName: string | undefined,
    details: string,
  ): Omit<AuditRecord, 'id'> {
    const record: Omit<AuditRecord, 'id'> = {
      action,
      actorId: actor.id,
      actorName: actor.name,
      details,
      createdAt: new Date().toISOString(),
    };
    if (targetId) record.targetId = targetId;
    if (targetName) record.targetName = targetName;
    return record;
  }

  private async loadLocalFiles(
    userId: string,
    projectIds: string[],
    isDisposed: () => boolean,
  ): Promise<void> {
    try {
      const files = await this.localFileStore.list(userId, projectIds);
      if (!isDisposed()) this._localFiles.set(files);
    } catch (error) {
      if (!isDisposed())
        console.error('Unable to load local project files.', error);
    }
  }

  private async addFileContents(
    batch: WriteBatch,
    fileItem: FileItem,
    file: File,
  ): Promise<void> {
    const chunkCount = Math.max(
      1,
      Math.ceil(file.size / FILE_CONTENT_CHUNK_BYTES),
    );
    batch.set(doc(firestore, 'fileContents', fileItem.id), {
      projectId: fileItem.projectId,
      uploadedBy: fileItem.uploadedBy,
      contentType: fileItem.type,
      size: fileItem.size,
      chunkCount,
    });

    for (let index = 0; index < chunkCount; index++) {
      const start = index * FILE_CONTENT_CHUNK_BYTES;
      const dataBase64 = await this.encodeFileChunk(
        file.slice(
          start,
          Math.min(start + FILE_CONTENT_CHUNK_BYTES, file.size),
        ),
      );
      batch.set(
        doc(firestore, 'fileContents', fileItem.id, 'chunks', String(index)),
        {
          projectId: fileItem.projectId,
          uploadedBy: fileItem.uploadedBy,
          contentType: fileItem.type,
          index,
          dataBase64,
        },
      );
    }
  }

  private async encodeFileChunk(file: Blob): Promise<string> {
    const bytes = new Uint8Array(await file.arrayBuffer());
    let binary = '';
    const chunkSize = 0x8000;
    for (let offset = 0; offset < bytes.length; offset += chunkSize) {
      binary += String.fromCharCode(
        ...bytes.subarray(offset, offset + chunkSize),
      );
    }
    return btoa(binary);
  }

  private decodeFileChunk(dataBase64: string): Uint8Array {
    try {
      const binary = atob(dataBase64);
      const bytes = new Uint8Array(binary.length);
      for (let index = 0; index < binary.length; index++) {
        bytes[index] = binary.charCodeAt(index);
      }
      return bytes;
    } catch {
      throw new Error('The stored file contents are invalid.');
    }
  }

  private clearData(): void {
    this._projects.set([]);
    this._projectsError.set('');
    this._tasks.set([]);
    this._activities.set([]);
    this._deadlines.set([]);
    this._team.set([]);
    this._files.set([]);
    this._localFiles.set([]);
    this._auditLogs.set([]);
    this._systemSettings.set(DEFAULT_SYSTEM_SETTINGS);
    this._taskComments.set([]);
    this._notifications.set([]);
  }
}
