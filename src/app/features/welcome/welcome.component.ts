import { ChangeDetectionStrategy, Component, DestroyRef, ElementRef, HostListener, NgZone, afterNextRender, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { ThemeService } from '../../core/services/theme.service';

type Tone = 'blue' | 'green' | 'amber' | 'purple' | 'teal' | 'pink';
type RoleKey = 'student' | 'leader' | 'adviser' | 'admin';
type IconKey =
  | 'balance'
  | 'verify'
  | 'eye'
  | 'calendar'
  | 'folder'
  | 'shield'
  | 'cap'
  | 'users'
  | 'clipboard'
  | 'sliders'
  | 'plus'
  | 'list'
  | 'chat'
  | 'chart';

interface Feature {
  title: string;
  description: string;
  tone: Tone;
  icon: IconKey;
}

interface Step {
  number: string;
  title: string;
  description: string;
  tone: Tone;
  icon: IconKey;
}

interface RoleMetric {
  label: string;
  value: string;
  tone: Tone;
}

interface RoleInfo {
  key: RoleKey;
  label: string;
  tagline: string;
  description: string;
  icon: IconKey;
  tone: Tone;
  perks: string[];
  metrics: RoleMetric[];
}

interface Faq {
  question: string;
  answer: string;
}

const ROLE_PATHS: Record<RoleKey, string[]> = {
  student: ['M22 10 12 5 2 10l10 5 10-5z', 'M6 12v5c3 2.5 9 2.5 12 0v-5'],
  leader: [
    'M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2',
    'M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8z',
    'M23 21v-2a4 4 0 0 0-3-3.87',
    'M16 3.13a4 4 0 0 1 0 7.75',
  ],
  adviser: [
    'M9 4H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V6a2 2 0 0 0-2-2h-2',
    'M9 2h6v4H9z',
    'm9 14 2 2 4-4',
  ],
  admin: [
    'M4 21v-7', 'M4 10V3', 'M12 21v-9', 'M12 8V3', 'M20 21v-5', 'M20 12V3',
    'M1.5 14h5', 'M9.5 8h5', 'M17.5 16h5',
  ],
};

const ICONS: Record<Exclude<IconKey, RoleKey>, string[]> = {
  balance: ['M5 20v-6', 'M12 20V9', 'M19 20V4', 'M3 20h18'],
  verify: ['M22 11.08V12a10 10 0 1 1-5.93-9.14', 'm22 4-10 10.01-3-3'],
  eye: [
    'M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z',
    'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z',
  ],
  calendar: ['M8 2v4', 'M16 2v4', 'M3 10h18', 'M5 4h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z'],
  folder: ['M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z'],
  shield: ['M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z', 'm9 12 2 2 4-4'],
  cap: ROLE_PATHS.student,
  users: ROLE_PATHS.leader,
  clipboard: ROLE_PATHS.adviser,
  sliders: ROLE_PATHS.admin,
  plus: ['M12 5v14', 'M5 12h14'],
  list: ['M8 6h13', 'M8 12h13', 'M8 18h13', 'M3.5 6h.01', 'M3.5 12h.01', 'M3.5 18h.01'],
  chat: ['M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z'],
  chart: ['M3 3v18h18', 'm7 14 4-4 3 3 5-6'],
};

@Component({
  selector: 'app-welcome',
  standalone: true,
  imports: [RouterLink],
  templateUrl: './welcome.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '[class.reveal-ready]': 'revealReady()' },
})
export class WelcomeComponent {
  readonly theme = inject(ThemeService);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly zone = inject(NgZone);
  private readonly destroyRef = inject(DestroyRef);
  private scrollFrame = 0;

  readonly year = new Date().getFullYear();
  readonly scrolled = signal(false);
  readonly menuOpen = signal(false);
  readonly activeSection = signal('home');
  readonly activeRole = signal<RoleKey>('leader');
  readonly openFaq = signal<number | null>(0);
  readonly revealReady = signal(false);

  readonly steps: Step[] = [
    {
      number: '01',
      title: 'Set up the project',
      description: 'A leader creates the workspace, adds the project details, and invites members and the adviser.',
      tone: 'blue',
      icon: 'plus',
    },
    {
      number: '02',
      title: 'Plan and assign',
      description: 'Break the work into tasks with owners, priorities, and deadlines that everyone can see.',
      tone: 'green',
      icon: 'list',
    },
    {
      number: '03',
      title: 'Collaborate and submit',
      description: 'Members update task status, upload documents, and discuss feedback in one shared place.',
      tone: 'amber',
      icon: 'chat',
    },
    {
      number: '04',
      title: 'Track progress',
      description: 'Workload, contribution, and deadline dashboards update automatically as work gets done.',
      tone: 'purple',
      icon: 'chart',
    },
  ];

  readonly roles: RoleInfo[] = [
    {
      key: 'student',
      label: 'Student',
      tagline: 'Know exactly what to do next.',
      description: 'Students get a clear list of assigned tasks, deadlines, and adviser feedback — and upload deliverables straight to the project.',
      icon: 'cap',
      tone: 'blue',
      perks: [
        'See tasks assigned to you with due dates and priority',
        'Upload deliverables and revisions to the shared project vault',
        'Track your own contribution without chasing group chats',
        'Read adviser feedback linked to each submission',
      ],
      metrics: [
        { label: 'My open tasks', value: '6', tone: 'blue' },
        { label: 'Submitted files', value: '8', tone: 'green' },
        { label: 'On-time rate', value: '94%', tone: 'purple' },
      ],
    },
    {
      key: 'leader',
      label: 'Project Leader',
      tagline: 'Keep the whole team moving together.',
      description: 'Leaders plan the workload, balance assignments fairly, and always know which deliverables are at risk.',
      icon: 'users',
      tone: 'green',
      perks: [
        'Create the project, invite members, and link your adviser',
        'Assign tasks with priorities and deadlines in seconds',
        'Compare member workload before distributing new work',
        'Monitor project progress and review every submission',
      ],
      metrics: [
        { label: 'Team members', value: '5', tone: 'blue' },
        { label: 'Open tasks', value: '12', tone: 'amber' },
        { label: 'Overall progress', value: '68%', tone: 'green' },
      ],
    },
    {
      key: 'adviser',
      label: 'Adviser',
      tagline: 'Guide every project with clear visibility.',
      description: 'Advisers review progress, leave structured feedback, and spot projects that need attention before it is too late.',
      icon: 'clipboard',
      tone: 'purple',
      perks: [
        'Oversee all advised projects from one dashboard',
        'Review submissions and leave feedback with context',
        'Get early warning on overdue and at-risk deadlines',
        'Export contribution and progress reports for records',
      ],
      metrics: [
        { label: 'Advised projects', value: '6', tone: 'purple' },
        { label: 'Pending reviews', value: '4', tone: 'amber' },
        { label: 'On track', value: '5/6', tone: 'green' },
      ],
    },
    {
      key: 'admin',
      label: 'Administrator',
      tagline: 'Run the platform with confidence.',
      description: 'Administrators manage accounts and roles, approve adviser registrations, and keep department-wide records in order.',
      icon: 'sliders',
      tone: 'amber',
      perks: [
        'Manage student, adviser, and leader accounts',
        'Approve adviser registrations and reset access',
        'Monitor projects and activity across the department',
        'Generate platform-wide summary reports',
      ],
      metrics: [
        { label: 'Active accounts', value: '240', tone: 'blue' },
        { label: 'Projects', value: '38', tone: 'green' },
        { label: 'Pending approvals', value: '3', tone: 'amber' },
      ],
    },
  ];

  readonly features: Feature[] = [
    {
      title: 'Fair workload',
      description: 'See open assignments and compare member workload at a glance before distributing new tasks.',
      tone: 'blue',
      icon: 'balance',
    },
    {
      title: 'Transparent contribution',
      description: 'Completed tasks, submissions, and project activity are recorded so every member’s effort is easy to prove.',
      tone: 'green',
      icon: 'verify',
    },
    {
      title: 'Adviser monitoring',
      description: 'Advisers review progress, documents, deadlines, and student concerns from a single dashboard.',
      tone: 'purple',
      icon: 'eye',
    },
    {
      title: 'Deadline radar',
      description: 'Colour-coded urgency flags overdue and at-risk deliverables early — before they become problems.',
      tone: 'amber',
      icon: 'calendar',
    },
    {
      title: 'Document vault',
      description: 'Keep proposals, chapters, and revisions organised per project with access limited to the right people.',
      tone: 'teal',
      icon: 'folder',
    },
    {
      title: 'Role-based access',
      description: 'Students, leaders, advisers, and administrators each get exactly the tools and views they need.',
      tone: 'pink',
      icon: 'shield',
    },
  ];

  readonly faqs: Faq[] = [
    {
      question: 'Who can use SPMS?',
      answer: 'SPMS is built for students, project leaders, advisers, and administrators of the University of Science and Technology of Southern Philippines — Villanueva Campus. Each role signs in to a workspace tailored to its responsibilities.',
    },
    {
      question: 'How are roles assigned?',
      answer: 'New users register as students. Project leaders are assigned by their adviser or administrator, while adviser accounts are reviewed and approved by an administrator before access is granted.',
    },
    {
      question: 'Can I use it on my phone?',
      answer: 'Yes. The interface is fully responsive, so you can check deadlines, update task status, and read feedback from a phone, tablet, or desktop.',
    },
    {
      question: 'Who can see my project files?',
      answer: 'Only members of your project, your adviser, and authorised administrators can view your project details and uploaded documents. Each role sees only what it needs.',
    },
    {
      question: 'Does SPMS cost anything?',
      answer: 'No. SPMS is a free campus tool provided for USTP Villanueva academic projects — there are no subscriptions or hidden fees.',
    },
  ];

  readonly activeRoleInfo = computed<RoleInfo>(() => {
    const key = this.activeRole();
    return this.roles.find((role) => role.key === key) ?? this.roles[0];
  });

  private readonly sectionIds = ['home', 'how', 'roles', 'features', 'faq'] as const;

  constructor() {
    afterNextRender(() => {
      this.setupScrollSpy();
      this.syncScrollState();
      this.setupReveal();
    });
  }

  iconPaths(name: IconKey): string[] {
    return name in ICONS ? ICONS[name as Exclude<IconKey, RoleKey>] : ROLE_PATHS[name as RoleKey];
  }

  @HostListener('document:keydown.escape')
  onEscape(): void {
    this.menuOpen.set(false);
  }

  scrollTo(event: Event, id: string): void {
    event.preventDefault();
    this.menuOpen.set(false);
    const target = document.getElementById(id);
    if (!target) {
      return;
    }
    this.activeSection.set(id);
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    target.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' });
  }

  selectRole(key: RoleKey): void {
    this.activeRole.set(key);
  }

  onRoleKeydown(event: KeyboardEvent, index: number): void {
    const keys = ['ArrowRight', 'ArrowLeft', 'Home', 'End'];
    if (!keys.includes(event.key)) {
      return;
    }
    event.preventDefault();
    const total = this.roles.length;
    let next = index;
    if (event.key === 'ArrowRight') next = (index + 1) % total;
    if (event.key === 'ArrowLeft') next = (index - 1 + total) % total;
    if (event.key === 'Home') next = 0;
    if (event.key === 'End') next = total - 1;
    const role = this.roles[next];
    this.activeRole.set(role.key);
    queueMicrotask(() => document.getElementById('role-tab-' + role.key)?.focus());
  }

  toggleFaq(index: number): void {
    this.openFaq.update((current) => (current === index ? null : index));
  }

  /**
   * Scroll state is read at most once per animation frame outside Angular's
   * zone, and change detection only runs when the header state or the active
   * section actually changes. This keeps landing-page scrolling at 60fps.
   */
  private setupScrollSpy(): void {
    const view = this.host.nativeElement.ownerDocument.defaultView;
    if (!view) return;
    const onScroll = () => {
      if (this.scrollFrame) return;
      this.scrollFrame = view.requestAnimationFrame(() => {
        this.scrollFrame = 0;
        this.syncScrollState();
      });
    };
    this.zone.runOutsideAngular(() => {
      view.addEventListener('scroll', onScroll, { passive: true });
      view.addEventListener('resize', onScroll, { passive: true });
    });
    this.destroyRef.onDestroy(() => {
      view.removeEventListener('scroll', onScroll);
      view.removeEventListener('resize', onScroll);
      if (this.scrollFrame) view.cancelAnimationFrame(this.scrollFrame);
    });
  }

  private syncScrollState(): void {
    const y = window.scrollY;
    const nextScrolled = y > 24;
    const probe = y + 150;
    let current: string = 'home';
    for (const id of this.sectionIds) {
      const el = document.getElementById(id);
      if (el && el.offsetTop <= probe) {
        current = id;
      }
    }
    if (y + window.innerHeight >= document.documentElement.scrollHeight - 4) {
      current = this.sectionIds[this.sectionIds.length - 1];
    }
    if (this.scrolled() === nextScrolled && this.activeSection() === current) {
      return;
    }
    this.zone.run(() => {
      this.scrolled.set(nextScrolled);
      this.activeSection.set(current);
    });
  }

  private setupReveal(): void {
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduce || typeof IntersectionObserver === 'undefined') {
      return;
    }
    const nodes = Array.from(this.host.nativeElement.querySelectorAll<HTMLElement>('[data-reveal]'));
    if (!nodes.length) {
      return;
    }
    this.revealReady.set(true);
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            entry.target.classList.add('is-visible');
            observer.unobserve(entry.target);
          }
        }
      },
      { rootMargin: '0px 0px -8% 0px', threshold: 0.08 },
    );
    nodes.forEach((node) => observer.observe(node));
    this.destroyRef.onDestroy(() => observer.disconnect());
  }
}
