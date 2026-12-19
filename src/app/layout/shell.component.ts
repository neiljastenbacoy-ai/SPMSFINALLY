import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { AuthService } from '../core/services/auth.service';
import { ThemeService } from '../core/services/theme.service';
import { DataService } from '../core/services/data.service';
import { formatDateTime } from '../core/utils/date-time';

type SidebarItem = {
  path?: string;
  label: string;
  icon: string;
  queryParams?: Record<string, string>;
  action?: 'notifications';
};

type SidebarGroup = { label: string; items: SidebarItem[] };

/** Outline icon set (24x24, stroke based) shared by the rail and topbar. */
const ICON_PATHS: Record<string, string> = {
  overview: 'M2.25 12l8.954-8.955c.44-.439 1.152-.439 1.591 0L21.75 12M4.5 9.75v10.125c0 .621.504 1.125 1.125 1.125H9.75v-4.875c0-.621.504-1.125 1.125-1.125h2.25c.621 0 1.125.504 1.125 1.125V21h4.125c.621 0 1.125-.504 1.125-1.125V9.75',
  projects: 'M2.25 12.75V6.75A2.25 2.25 0 0 1 4.5 4.5h4.19c.597 0 1.17.237 1.591.659l1.06 1.06a1.5 1.5 0 0 0 1.06.44H19.5a2.25 2.25 0 0 1 2.25 2.25v1.25M2.25 12.75v5.625A2.25 2.25 0 0 0 4.5 20.625h15a2.25 2.25 0 0 0 2.25-2.25v-4.125a2.25 2.25 0 0 0-2.25-2.25H4.5a2.25 2.25 0 0 0-2.25 2.25Z',
  tasks: 'M9 12.75 11.25 15 15 9.75M9 3.75h6M9 3.75A2.25 2.25 0 0 0 6.75 6v.75H6A2.25 2.25 0 0 0 3.75 9v10.5A2.25 2.25 0 0 0 6 21.75h12A2.25 2.25 0 0 0 20.25 19.5V9A2.25 2.25 0 0 0 18 6.75h-.75V6A2.25 2.25 0 0 0 15 3.75',
  workload: 'M3 13.125C3 12.504 3.504 12 4.125 12h2.25c.621 0 1.125.504 1.125 1.125v6.75C7.5 20.496 6.996 21 6.375 21h-2.25A1.125 1.125 0 0 1 3 19.875v-6.75ZM9.75 8.625c0-.621.504-1.125 1.125-1.125h2.25c.621 0 1.125.504 1.125 1.125v11.25c0 .621-.504 1.125-1.125 1.125h-2.25a1.125 1.125 0 0 1-1.125-1.125V8.625ZM16.5 4.125c0-.621.504-1.125 1.125-1.125h2.25C20.496 3 21 3.504 21 4.125v15.75c0 .621-.504 1.125-1.125 1.125h-2.25a1.125 1.125 0 0 1-1.125-1.125V4.125Z',
  contributions: 'M21 8.25c0-2.485-2.099-4.5-4.688-4.5-1.935 0-3.597 1.126-4.312 2.733-.715-1.607-2.377-2.733-4.313-2.733C5.1 3.75 3 5.765 3 8.25c0 7.22 9 12 9 12s9-4.78 9-12Z',
  deadlines: 'M6.75 3v2.25M17.25 3v2.25M3 18.75V7.5a2.25 2.25 0 0 1 2.25-2.25h13.5A2.25 2.25 0 0 1 21 7.5v11.25m-18 0A2.25 2.25 0 0 0 5.25 21h13.5A2.25 2.25 0 0 0 21 18.75m-18 0v-7.5A2.25 2.25 0 0 1 5.25 9h13.5A2.25 2.25 0 0 1 21 11.25v7.5',
  files: 'M19.5 14.25v-2.625a3.375 3.375 0 0 0-3.375-3.375h-1.5A1.125 1.125 0 0 1 13.5 7.125v-1.5a3.375 3.375 0 0 0-3.375-3.375H8.25m2.25 0H5.625c-.621 0-1.125.504-1.125 1.125v17.25c0 .621.504 1.125 1.125 1.125h12.75c.621 0 1.125-.504 1.125-1.125V11.25a9 9 0 0 0-9-9Z',
  feedback: 'M20.25 8.511c.884.284 1.5 1.128 1.5 2.097v4.286c0 1.136-.847 2.1-1.98 2.193-.34.027-.68.052-1.02.072v3.091l-3-3c-1.354 0-2.694-.055-4.02-.163a2.115 2.115 0 0 1-.825-.242m9.345-8.334a2.126 2.126 0 0 0-.476-.095 48.64 48.64 0 0 0-8.048 0c-1.131.094-1.976 1.057-1.976 2.192v4.286c0 .837.46 1.58 1.155 1.951m9.345-8.334V6.637c0-1.621-1.152-3.026-2.76-3.235A48.455 48.455 0 0 0 11.25 3c-2.115 0-4.198.137-6.24.402-1.608.209-2.76 1.614-2.76 3.235v6.226c0 1.621 1.152 3.026 2.76 3.235.577.075 1.157.14 1.74.194V21l4.155-4.155',
  monitor: 'M2.036 12.322a1.012 1.012 0 0 1 0-.639C3.423 7.51 7.36 4.5 12 4.5c4.638 0 8.573 3.007 9.963 7.178.07.207.07.431 0 .639C20.577 16.49 16.64 19.5 12 19.5c-4.638 0-8.573-3.007-9.963-7.178ZM15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z',
  reports: 'M10.5 6a7.5 7.5 0 1 0 7.5 7.5h-7.5V6Zm3-3v7.5H21A7.5 7.5 0 0 0 13.5 3Z',
  users: 'M15 19.128a9.38 9.38 0 0 0 2.625.372 9.337 9.337 0 0 0 4.121-.952 4.125 4.125 0 0 0-7.533-2.493M15 19.128v-.003c0-1.113-.285-2.16-.786-3.07M15 19.128v.106A12.318 12.318 0 0 1 8.624 21c-2.331 0-4.512-.645-6.374-1.766l-.001-.109a6.375 6.375 0 0 1 11.964-3.07M12 6.375a3.375 3.375 0 1 1-6.75 0 3.375 3.375 0 0 1 6.75 0Zm8.25 2.25a2.625 2.625 0 1 1-5.25 0 2.625 2.625 0 0 1 5.25 0Z',
  academic: 'M4.26 10.147a60.438 60.438 0 0 0-.491 6.347A48.62 48.62 0 0 1 12 20.904a48.62 48.62 0 0 1 8.232-4.41 60.46 60.46 0 0 0-.491-6.347m-15.482 0a50.636 50.636 0 0 0-2.658-.813A59.906 59.906 0 0 1 12 3.493a59.903 59.903 0 0 1 10.399 5.84c-.896.248-1.783.52-2.658.814m-15.482 0A50.717 50.717 0 0 1 12 13.489a50.702 50.702 0 0 1 7.74-3.342M6.75 15a.75.75 0 1 0 0-1.5.75.75 0 0 0 0 1.5Zm0 0v-3.675A55.378 55.378 0 0 1 12 8.443m-7.007 11.55A5.981 5.981 0 0 0 6.75 15.75v-1.5',
  logs: 'M8.25 6.75h12M8.25 12h12m-12 5.25h12M3.75 6.75h.007v.008H3.75V6.75Zm.375 0a.375.375 0 1 1-.75 0 .375.375 0 0 1 .75 0ZM3.75 12h.007v.008H3.75V12Zm.375 0a.375.375 0 1 1-.75 0 .375.375 0 0 1 .75 0Zm-.375 5.25h.007v.008H3.75v-.008Zm.375 0a.375.375 0 1 1-.75 0 .375.375 0 0 1 .75 0Z',
  settings: 'M9.594 3.94c.09-.542.56-.94 1.11-.94h2.593c.55 0 1.02.398 1.11.94l.213 1.281c.063.374.313.686.645.87.074.04.147.083.22.127.325.196.72.257 1.075.124l1.217-.456a1.125 1.125 0 0 1 1.37.49l1.296 2.247a1.125 1.125 0 0 1-.26 1.431l-1.003.827c-.293.241-.438.613-.43.992a7.723 7.723 0 0 1 0 .255c-.008.378.137.75.43.991l1.004.827c.424.35.534.955.26 1.43l-1.298 2.247a1.125 1.125 0 0 1-1.369.491l-1.217-.456c-.355-.133-.75-.072-1.076.124a6.47 6.47 0 0 1-.22.128c-.331.183-.581.495-.644.869l-.213 1.281c-.09.543-.56.94-1.11.94h-2.594c-.55 0-1.019-.398-1.11-.94l-.213-1.281c-.062-.374-.312-.686-.644-.87a6.52 6.52 0 0 1-.22-.127c-.325-.196-.72-.257-1.076-.124l-1.217.456a1.125 1.125 0 0 1-1.369-.49l-1.297-2.247a1.125 1.125 0 0 1 .26-1.431l1.004-.827c.292-.24.437-.613.43-.991a6.932 6.932 0 0 1 0-.255c.007-.38-.138-.751-.43-.992l-1.004-.827a1.125 1.125 0 0 1-.26-1.43l1.297-2.247a1.125 1.125 0 0 1 1.37-.491l1.216.456c.356.133.751.072 1.076-.124.072-.044.146-.086.22-.128.332-.183.582-.495.644-.869l.214-1.28ZM15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z',
  notifications: 'M14.857 17.082a23.848 23.848 0 0 0 5.454-1.31A8.967 8.967 0 0 1 18 9.75V9A6 6 0 0 0 6 9v.75a8.967 8.967 0 0 1-2.312 6.022c1.733.64 3.56 1.085 5.455 1.31m5.714 0a24.255 24.255 0 0 1-5.714 0m5.714 0a3 3 0 1 1-5.714 0',
  profile: 'M17.982 18.725A7.488 7.488 0 0 0 12 15.75a7.488 7.488 0 0 0-5.982 2.975m11.963 0a9 9 0 1 0-11.963 0m11.963 0A8.966 8.966 0 0 1 12 21a8.966 8.966 0 0 1-5.982-2.275M15 9.75a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z',
  search: 'm21 21-5.197-5.197m0 0A7.5 7.5 0 1 0 5.196 5.196a7.5 7.5 0 0 0 10.607 10.607Z',
  menu: 'M3.75 6.75h16.5M3.75 12h16.5m-16.5 5.25h16.5',
  logout: 'M15.75 9V5.25A2.25 2.25 0 0 0 13.5 3h-6a2.25 2.25 0 0 0-2.25 2.25v13.5A2.25 2.25 0 0 0 7.5 21h6a2.25 2.25 0 0 0 2.25-2.25V15m3 0 3-3m0 0-3-3m3 3H9',
  sun: 'M12 3v2.25m6.364.386-1.591 1.591M21 12h-2.25m-.386 6.364-1.591-1.591M12 18.75V21m-4.773-4.227-1.591 1.591M5.25 12H3m4.227-4.773L5.636 5.636M15.75 12a3.75 3.75 0 1 1-7.5 0 3.75 3.75 0 0 1 7.5 0Z',
  moon: 'M21.752 15.002A9.72 9.72 0 0 1 18 15.75c-5.385 0-9.75-4.365-9.75-9.75 0-1.33.266-2.597.748-3.752A9.753 9.753 0 0 0 3 11.25C3 16.635 7.365 21 12.75 21a9.753 9.753 0 0 0 9.002-5.998Z',
  close: 'M6 18 18 6M6 6l12 12',
  chevron: 'm8.25 4.5 7.5 7.5-7.5 7.5',
  arrow: 'M13.5 4.5 21 12m0 0-7.5 7.5M21 12H3'
};

@Component({
  selector: 'app-shell',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterOutlet, RouterLink, RouterLinkActive],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="shell" (click)="closeNotificationsOnOutside($event)" (keydown.escape)="notificationsOpen.set(false)">
      <button class="mobile-menu" type="button" (click)="mobileMenu.set(!mobileMenu())" [attr.aria-expanded]="mobileMenu()" aria-label="Open menu"><svg class="icon-svg" viewBox="0 0 24 24" aria-hidden="true"><path [attr.d]="iconPath('menu')"></path></svg></button>

      @if (mobileMenu()) {
        <button class="scrim" type="button" aria-label="Close menu" (click)="mobileMenu.set(false)"></button>
      }

      <aside class="sidebar" [class.open]="mobileMenu()">
        <div class="brand">
          <span class="brand-mark">
            <img class="logo-mark" src="/spms-emblem.png" alt="SPMS emblem" />
          </span>
          <div class="brand-text">
            <strong>SPMS</strong>
            <span>Project management</span>
          </div>
        </div>

        <div class="nav-groups">
          @for (group of sidebarGroups(); track group.label) {
            <section class="nav-group">
              <div class="nav-label"><span>{{ group.label }}</span></div>
              <nav>
                @for (item of group.items; track item.label) {
                  @if (item.action === 'notifications') {
                    <button class="nav-link" type="button" [class.active]="notificationsOpen()"
                      [attr.aria-pressed]="notificationsOpen()" (click)="toggleNotifications(); mobileMenu.set(false); $event.stopPropagation()">
                      <span class="icon" [attr.data-icon]="item.icon" aria-hidden="true"><svg class="icon-svg" viewBox="0 0 24 24"><path [attr.d]="iconPath(item.icon)"></path></svg></span><span class="nav-text">{{ item.label }}</span>
                    </button>
                  } @else {
                    <a class="nav-link" [routerLink]="item.path" [queryParams]="item.queryParams"
                      routerLinkActive="active"
                      [routerLinkActiveOptions]="{ paths: 'exact', queryParams: 'subset', matrixParams: 'ignored', fragment: 'ignored' }"
                      (click)="mobileMenu.set(false)">
                      <span class="icon" [attr.data-icon]="item.icon" aria-hidden="true"><svg class="icon-svg" viewBox="0 0 24 24"><path [attr.d]="iconPath(item.icon)"></path></svg></span><span class="nav-text">{{ item.label }}</span>
                    </a>
                  }
                }
              </nav>
            </section>
          }
        </div>

        <div class="sidebar-footer">
          <div class="record">
            <span class="record-label">Academic period</span>
            <strong>{{ data.systemSettings().academicYear || 'Not configured' }}</strong>
            <small>{{ roleLabel() }} workspace</small>
          </div>
          <div class="edge-code" aria-hidden="true">
            <span>SPMS</span><span>{{ today }}</span>
          </div>
        </div>

        <div class="user-chip" routerLink="/profile" routerLinkActive="profile-active">
          @if (user()?.photoUrl) {
            <img class="avatar" [src]="user()?.photoUrl" alt="Profile photo" />
          } @else {
            <div class="avatar">{{ initials() }}</div>
          }
          <div class="user-meta">
            <strong>{{ user()?.name }}</strong>
            <span>{{ roleLabel() }}</span>
          </div>
          <button class="logout-button" type="button" title="Sign out" aria-label="Sign out" (click)="logout(); $event.stopPropagation()"><svg class="icon-svg" viewBox="0 0 24 24" aria-hidden="true"><path [attr.d]="iconPath('logout')"></path></svg></button>
        </div>
      </aside>

      <div class="main">
        <header class="topbar">
          <button class="mobile-back" type="button" (click)="mobileMenu.set(true)" aria-label="Open menu"><svg class="icon-svg" viewBox="0 0 24 24" aria-hidden="true"><path [attr.d]="iconPath('menu')"></path></svg></button>

          <div class="search">
            <span class="search-icon" aria-hidden="true"><svg class="icon-svg" viewBox="0 0 24 24"><path [attr.d]="iconPath('search')"></path></svg></span>
            <input
              type="search"
              [(ngModel)]="searchQuery"
              (ngModelChange)="updateSearchResults()"
              (keydown.enter)="runSearch()"
              (keydown.escape)="searchResults.set([])"
              placeholder="Search projects, tasks, or members"
              aria-label="Search projects, tasks, or members"
            />
            @if (searchResults().length) {
              <div class="search-results">
                @for (result of searchResults(); track result.route + result.title) {
                  <button type="button" (click)="openSearchResult(result.route)">
                    <span class="result-icon" [attr.data-icon]="result.icon" aria-hidden="true"><svg class="icon-svg" viewBox="0 0 24 24"><path [attr.d]="iconPath(result.icon)"></path></svg></span>
                    <span>
                      <strong>{{ result.title }}</strong>
                      <small>{{ result.type }}</small>
                    </span>
                    <span class="result-arrow" aria-hidden="true"><svg class="icon-svg" viewBox="0 0 24 24"><path [attr.d]="iconPath('arrow')"></path></svg></span>
                  </button>
                }
              </div>
            }
          </div>

          <div class="top-actions">
            <span class="clock" aria-hidden="true">{{ today }}</span>
            <div class="notification-anchor">
              <button class="icon-btn" type="button" title="Notifications" aria-label="Notifications"
                aria-haspopup="dialog" aria-controls="notification-panel"
                [attr.aria-expanded]="notificationsOpen()" (click)="toggleNotifications()">
                <svg class="icon-svg" viewBox="0 0 24 24" aria-hidden="true"><path [attr.d]="iconPath('notifications')"></path></svg>
                @if (data.unreadNotificationCount()) {
                  <span class="notice-count">{{ data.unreadNotificationCount() }}</span>
                }
              </button>
              @if (notificationsOpen()) {
                <section class="notifications" id="notification-panel" role="dialog" aria-labelledby="notification-title">
                  <header class="notifications-head">
                    <div class="notifications-title">
                      <strong id="notification-title">Notifications</strong>
                      @if (data.unreadNotificationCount()) {
                        <span class="unread-count">{{ data.unreadNotificationCount() }} unread</span>
                      }
                    </div>
                    <div class="notifications-actions">
                      @if (data.unreadNotificationCount()) {
                        <button type="button" class="mark-read" (click)="markAllRead()">Mark all read</button>
                      }
                      <button type="button" class="close-notifications" aria-label="Close notifications"
                        (click)="notificationsOpen.set(false)"><svg class="icon-svg" viewBox="0 0 24 24" aria-hidden="true"><path [attr.d]="iconPath('close')"></path></svg></button>
                    </div>
                  </header>
                  @if (notificationError()) {
                    <p class="notification-error" role="alert">{{ notificationError() }}</p>
                  }
                  <div class="notification-list">
                    @for (notice of noticeItems(); track notice.id) {
                      <button class="notice" type="button" [class.unread]="!notice.read"
                        [attr.aria-label]="notice.title + ': ' + notice.description" (click)="openNotice(notice)">
                        <span class="notice-dot" [class.unread]="!notice.read" aria-hidden="true"></span>
                        <span class="notice-copy">
                          <b>{{ notice.title }}</b>
                          <span>{{ notice.description }}</span>
                        </span>
                        <span class="notice-arrow" aria-hidden="true"><svg class="icon-svg" viewBox="0 0 24 24"><path [attr.d]="iconPath('chevron')"></path></svg></span>
                      </button>
                    } @empty {
                      <div class="notice-empty">
                        <strong>You’re all caught up</strong>
                        <span>No upcoming deadlines or recent project updates.</span>
                      </div>
                    }
                  </div>
                </section>
              }
            </div>
            <button class="icon-btn" title="Toggle theme" [attr.aria-label]="theme.isDark() ? 'Use light mode' : 'Use dark mode'" (click)="theme.toggle()"><svg class="icon-svg" viewBox="0 0 24 24" aria-hidden="true"><path [attr.d]="iconPath(theme.isDark() ? 'sun' : 'moon')"></path></svg></button>
            @if (user()?.photoUrl) {
              <a routerLink="/profile" class="profile-link" title="Profile settings"><img class="avatar-sm" [src]="user()?.photoUrl" alt="Profile" /></a>
            } @else {
              <a routerLink="/profile" class="avatar-sm profile-link" title="Profile settings">{{ initials() }}</a>
            }
          </div>
        </header>

        <main class="content">
          <router-outlet />
        </main>
      </div>
    </div>
  `,
  styles: [`
    :host { display: block; height: 100vh; }

    .icon-svg {
      display: block;
      width: 18px;
      height: 18px;
      fill: none;
      stroke: currentColor;
      stroke-width: 1.75;
      stroke-linecap: round;
      stroke-linejoin: round;
    }

    .shell {
      display: grid;
      grid-template-columns: 268px 1fr;
      height: 100vh;
      background: transparent;
    }

    /* ---------------------------------------------------------------- rail */
    .sidebar {
      position: relative;
      display: flex;
      flex-direction: column;
      gap: .35rem;
      padding: 1.35rem 1rem 1rem;
      background: var(--surface) !important;
      background-image: linear-gradient(180deg, var(--surface) 0%, var(--surface-soft) 100%) !important;
      color: var(--text);
      border-right: 1px solid var(--border);
      z-index: 4;
    }

    .brand {
      display: flex;
      align-items: center;
      gap: .7rem;
      padding: .2rem .35rem .8rem;
      border-bottom: 1px solid var(--border);
      margin-bottom: .55rem;
    }

    .brand-mark {
      display: grid;
      place-items: center;
      width: 44px;
      height: 44px;
      flex: 0 0 44px;
      background: var(--blue-soft);
      border: 1px solid var(--blue-border);
      border-radius: 14px;
      box-shadow: none;
    }

    .logo-mark {
      width: 32px;
      height: 32px;
      object-fit: contain;
      display: block;
    }

    .brand-text { display: flex; flex-direction: column; gap: .15rem; min-width: 0; }

    .brand-text strong {
      font-family: var(--font-body);
      font-size: .92rem;
      font-weight: 700;
      letter-spacing: normal;
      color: var(--text);
      line-height: 1;
    }

    .brand-text span {
      font-family: var(--font-mono);
      font-size: .56rem;
      letter-spacing: .16em;
      text-transform: uppercase;
      color: var(--muted);
    }

    .nav-label {
      display: flex;
      align-items: center;
      gap: .55rem;
      padding: .75rem .55rem .35rem;
      font-family: var(--font-mono);
      font-size: .58rem;
      font-weight: 600;
      letter-spacing: .14em;
      text-transform: uppercase;
      color: var(--muted);
    }

    .nav-label::after {
      content: '';
      flex: 1;
      height: 1px;
      display: none;
    }

    .nav-groups {
      flex: 1;
      min-height: 0;
      display: flex;
      flex-direction: column;
      gap: .1rem;
      overflow-y: auto;
      scrollbar-width: thin;
    }

    .nav-group {
      flex: 0 0 auto;
      padding-bottom: .5rem;
      border-bottom: 0;
    }

    .nav-group:last-child { padding-bottom: 0; border-bottom: 0; }
    .nav-group .nav-label::after { display: none; }

    nav {
      display: flex;
      flex-direction: column;
      gap: .1rem;
      flex: 0 0 auto;
      overflow: visible;
    }

    nav .nav-link {
      position: relative;
      display: grid;
      grid-template-columns: 30px minmax(0, 1fr);
      align-items: center;
      gap: .6rem;
      width: 100%;
      min-height: 44px;
      padding: .35rem .55rem;
      border: 0;
      border-radius: 12px;
      background: transparent;
      color: var(--ink-soft);
      text-align: left;
      text-decoration: none;
      font: inherit;
      font-size: .83rem;
      font-weight: 600;
      letter-spacing: .005em;
      cursor: pointer;
      transition: background-color .16s ease, color .16s ease, box-shadow .16s ease;
    }

    nav .nav-link .nav-text {
      min-width: 0;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    nav .nav-link .icon {
      display: grid;
      place-items: center;
      width: 30px;
      height: 30px;
      border: 1px solid var(--icon-border, transparent);
      border-radius: 10px;
      background: var(--icon-bg, var(--surface-2));
      color: var(--icon-fg, var(--muted));
      line-height: 1;
      transition: background-color .16s ease, color .16s ease, border-color .16s ease, box-shadow .16s ease, transform .16s ease;
    }

    nav .nav-link .icon .icon-svg { width: 16px; height: 16px; }

    /* Each rail destination gets its own soft color tile. */
    nav .nav-link .icon[data-icon="overview"] { --icon-fg: var(--blue); --icon-bg: var(--blue-soft); --icon-border: var(--blue-border); }
    nav .nav-link .icon[data-icon="projects"] { --icon-fg: var(--purple); --icon-bg: var(--purple-soft); --icon-border: var(--purple-border); }
    nav .nav-link .icon[data-icon="tasks"] { --icon-fg: var(--green); --icon-bg: var(--green-soft); --icon-border: var(--green-border); }
    nav .nav-link .icon[data-icon="workload"] { --icon-fg: var(--amber); --icon-bg: var(--amber-soft); --icon-border: var(--amber-border); }
    nav .nav-link .icon[data-icon="contributions"] { --icon-fg: var(--danger); --icon-bg: var(--danger-soft); --icon-border: var(--red-border, var(--danger-soft)); }
    nav .nav-link .icon[data-icon="deadlines"] { --icon-fg: var(--teal); --icon-bg: var(--teal-soft); --icon-border: var(--teal-border); }
    nav .nav-link .icon[data-icon="files"] { --icon-fg: var(--blue); --icon-bg: var(--blue-soft); --icon-border: var(--blue-border); }
    nav .nav-link .icon[data-icon="feedback"] { --icon-fg: var(--amber); --icon-bg: var(--amber-soft); --icon-border: var(--amber-border); }
    nav .nav-link .icon[data-icon="monitor"] { --icon-fg: var(--teal); --icon-bg: var(--teal-soft); --icon-border: var(--teal-border); }
    nav .nav-link .icon[data-icon="reports"] { --icon-fg: var(--purple); --icon-bg: var(--purple-soft); --icon-border: var(--purple-border); }
    nav .nav-link .icon[data-icon="users"] { --icon-fg: var(--blue); --icon-bg: var(--blue-soft); --icon-border: var(--blue-border); }
    nav .nav-link .icon[data-icon="academic"] { --icon-fg: var(--teal); --icon-bg: var(--teal-soft); --icon-border: var(--teal-border); }
    nav .nav-link .icon[data-icon="logs"] { --icon-fg: var(--amber); --icon-bg: var(--amber-soft); --icon-border: var(--amber-border); }
    nav .nav-link .icon[data-icon="settings"] { --icon-fg: var(--purple); --icon-bg: var(--purple-soft); --icon-border: var(--purple-border); }
    nav .nav-link .icon[data-icon="notifications"] { --icon-fg: var(--danger); --icon-bg: var(--danger-soft); --icon-border: var(--red-border, var(--danger-soft)); }
    nav .nav-link .icon[data-icon="profile"] { --icon-fg: var(--green); --icon-bg: var(--green-soft); --icon-border: var(--green-border); }

    nav .nav-link:hover { background: var(--hover); color: var(--text); }
    nav .nav-link:hover .icon {
      border-color: var(--icon-border, var(--blue-border));
      color: var(--icon-fg, var(--blue));
      transform: translateY(-1px);
    }

    nav .nav-link.active {
      background: var(--blue-soft);
      color: var(--blue);
      box-shadow: inset 3px 0 0 var(--accent);
    }

    nav .nav-link.active .icon {
      background: linear-gradient(135deg, var(--icon-fg, var(--accent)), color-mix(in srgb, var(--icon-fg, var(--accent)) 70%, #0b1220));
      border-color: transparent;
      color: #ffffff;
      box-shadow: 0 6px 14px -6px color-mix(in srgb, var(--icon-fg, var(--accent)) 70%, transparent);
    }

    .sidebar-footer {
      padding: .85rem .1rem 0;
      border-top: 0;
      margin-top: .35rem;
    }

    .record {
      display: grid;
      gap: .2rem;
      padding: .7rem .75rem;
      border: 1px solid var(--border);
      border-radius: 14px;
      background: var(--surface);
      box-shadow: var(--shadow-sm);
    }

    .record-label {
      font-family: var(--font-mono);
      font-size: .52rem;
      letter-spacing: .18em;
      text-transform: uppercase;
      color: var(--muted);
    }

    .record strong {
      font-family: var(--font-display);
      font-size: .92rem;
      font-weight: 500;
      letter-spacing: -.01em;
      color: var(--rail-ink);
      line-height: 1.15;
    }

    .record small {
      font-family: var(--font-mono);
      font-size: .55rem;
      letter-spacing: .06em;
      color: var(--muted);
    }

    .edge-code {
      display: flex;
      justify-content: space-between;
      gap: .5rem;
      margin-top: .6rem;
      font-family: var(--font-mono);
      font-size: .5rem;
      letter-spacing: .18em;
      color: var(--rail-muted);
    }

    .user-chip {
      display: flex;
      align-items: center;
      gap: .6rem;
      margin-top: .8rem;
      padding: .5rem .55rem;
      border: 1px solid transparent;
      border-radius: 14px;
      background: transparent;
      cursor: pointer;
      transition: border-color .16s ease, background .16s ease;
    }

    .user-chip:hover,
    .user-chip.profile-active {
      background: var(--hover);
      border-color: var(--border);
    }

    .avatar,
    .avatar-sm {
      display: grid;
      place-items: center;
      width: 34px;
      height: 34px;
      flex: 0 0 34px;
      border-radius: 50%;
      background: var(--surface);
      color: var(--rail);
      font-family: var(--font-mono);
      font-size: .64rem;
      font-weight: 600;
      letter-spacing: .02em;
      object-fit: cover;
    }

    .avatar-sm { width: 32px; height: 32px; flex: 0 0 32px; }

    .user-chip .avatar,
    .top-actions .avatar-sm {
      background: var(--accent-soft) !important;
      color: var(--accent) !important;
      border-radius: 50% !important;
      font-family: var(--font-mono) !important;
      font-size: .64rem !important;
    }

    .user-chip .avatar {
      background: var(--surface-2) !important;
      color: var(--ink-soft) !important;
    }

    .profile-link { border-radius: 50%; cursor: pointer; }

    .user-meta { display: flex; flex-direction: column; line-height: 1.2; min-width: 0; }

    .user-meta strong {
      font-size: .76rem;
      font-weight: 600;
      color: var(--rail-ink);
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    .user-meta span {
      font-family: var(--font-mono);
      font-size: .52rem;
      letter-spacing: .1em;
      text-transform: uppercase;
      color: var(--muted);
    }

    .logout-button {
      margin-left: auto;
      width: 30px;
      height: 30px;
      flex: 0 0 30px;
      display: grid;
      place-items: center;
      border: 1px solid transparent;
      border-radius: 9px;
      background: transparent;
      color: var(--muted);
      cursor: pointer;
      transition: background-color .16s ease, color .16s ease, border-color .16s ease;
    }

    .logout-button .icon-svg { width: 16px; height: 16px; }

    .logout-button:hover {
      border-color: var(--danger-soft);
      background: var(--danger-soft);
      color: var(--danger);
    }

    /* ---------------------------------------------------------------- main */
    .main {
      display: flex;
      flex-direction: column;
      min-width: 0;
      height: 100vh;
      overflow: hidden;
    }

    .topbar {
      position: relative;
      z-index: 30;
      width: 100%;
      box-sizing: border-box;
      flex: 0 0 64px;
      height: 64px;
      display: flex;
      align-items: center;
      gap: 1rem;
      padding: 0 1.6rem;
      background: var(--surface);
      border-bottom: 1px solid var(--border);
      box-shadow: 0 1px 2px rgba(15, 23, 42, .04);
    }

    .search {
      position: relative;
      flex: 1;
      max-width: 520px;
    }

    .search-icon {
      position: absolute;
      left: .85rem;
      top: 50%;
      transform: translateY(-50%);
      display: grid;
      place-items: center;
      color: var(--muted);
      pointer-events: none;
    }

    .search-icon .icon-svg { width: 17px; height: 17px; }

    .search input {
      width: 100%;
      height: 40px;
      padding: 0 1rem 0 2.3rem;
      border: 1px solid var(--border);
      border-radius: 12px;
      background: var(--field);
      color: var(--text);
      font-size: .82rem;
    }

    .search input:hover { border-color: var(--line-strong); }

    .search input::-webkit-search-cancel-button { display: none; }

    .search input:focus {
      border-color: var(--accent);
      box-shadow: 0 0 0 3px var(--accent-soft);
      outline: none;
    }

    .search-results {
      position: absolute;
      top: 46px;
      left: 0;
      right: 0;
      z-index: 100;
      max-height: 330px;
      overflow-y: auto;
      padding: .3rem;
      background: var(--surface);
      border: 1px solid var(--border);
      border-radius: 14px;
      box-shadow: var(--shadow-lift);
    }

    .search-results button {
      width: 100%;
      min-height: 50px;
      display: grid;
      grid-template-columns: auto 1fr auto;
      align-items: center;
      gap: .7rem;
      padding: .5rem .6rem;
      border: 0;
      border-radius: 8px;
      background: transparent;
      color: var(--text);
      text-align: left;
      cursor: pointer;
    }

    .search-results button:hover { background: var(--hover); }
    .search-results button > span:nth-child(2) { display: flex; flex-direction: column; }
    .search-results strong { font-size: .8rem; font-weight: 600; }

    .search-results small {
      margin-top: .1rem;
      font-family: var(--font-mono);
      font-size: .55rem;
      letter-spacing: .12em;
      text-transform: uppercase;
      color: var(--muted);
    }

    .result-icon {
      width: 30px;
      height: 30px;
      display: grid;
      place-items: center;
      border: 1px solid var(--blue-border, var(--border));
      border-radius: 9px;
      background: var(--blue-soft, var(--surface-2));
      color: var(--accent);
    }

    .result-icon .icon-svg { width: 16px; height: 16px; }

    .result-arrow {
      display: grid;
      place-items: center;
      width: 18px;
      height: 18px;
      color: var(--muted);
    }

    .result-arrow .icon-svg { width: 15px; height: 15px; stroke-width: 2; }

    .top-actions {
      position: relative;
      display: flex;
      align-items: center;
      gap: .5rem;
      margin-left: auto;
    }

    .clock {
      font-family: var(--font-mono);
      font-size: .58rem;
      letter-spacing: .12em;
      text-transform: uppercase;
      color: var(--muted);
      padding-right: .6rem;
      border-right: 1px solid var(--border);
      margin-right: .1rem;
    }

    .icon-btn {
      position: relative;
      width: 36px;
      height: 36px;
      display: grid;
      place-items: center;
      border: 1px solid var(--border);
      border-radius: 11px;
      background: var(--surface);
      color: var(--ink-soft);
      cursor: pointer;
      transition: background-color .16s ease, color .16s ease, border-color .16s ease;
    }

    .icon-btn .icon-svg { width: 18px; height: 18px; }

    .icon-btn:hover {
      border-color: var(--blue-border);
      color: var(--blue);
      background: var(--blue-soft);
    }

    .notice-count {
      position: absolute;
      top: -5px;
      right: -5px;
      min-width: 16px;
      height: 16px;
      padding: 0 3px;
      display: grid;
      place-items: center;
      border-radius: 999px;
      border: 2px solid var(--surface);
      background: var(--red);
      color: #ffffff;
      font-family: var(--font-mono);
      font-size: .55rem;
      font-weight: 700;
    }

    .top-actions .profile-link { display: grid; }

    .notification-anchor {
      position: relative;
      display: flex;
      align-items: center;
    }

    .notifications {
      position: absolute;
      top: calc(100% + .65rem);
      right: 0;
      z-index: 1000;
      display: flex;
      flex-direction: column;
      width: min(360px, calc(100vw - 2rem));
      max-height: min(520px, calc(100vh - 88px));
      overflow: hidden;
      border: 1px solid var(--border);
      border-radius: 18px;
      background: var(--surface);
      box-shadow: var(--shadow-lift);
    }

    .notifications-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: .75rem;
      padding: .85rem 1rem;
      border-bottom: 1px solid var(--border);
      background: var(--surface);
    }

    .notifications-title {
      display: flex;
      align-items: center;
      gap: .55rem;
      min-width: 0;
    }

    .notifications-title strong {
      color: var(--text);
      font-size: .95rem;
      font-weight: 700;
    }

    .unread-count {
      flex: 0 0 auto;
      padding: .18rem .45rem;
      border-radius: 999px;
      background: var(--accent-soft);
      color: var(--accent);
      font-size: .68rem;
      font-weight: 600;
    }

    .notifications-actions {
      display: flex;
      align-items: center;
      gap: .5rem;
    }

    .notifications-head button {
      display: grid;
      place-items: center;
      min-width: 30px;
      min-height: 30px;
      border: 0;
      border-radius: 8px;
      background: transparent;
      color: var(--muted);
      cursor: pointer;
    }

    .notifications-head button:hover { background: var(--hover); color: var(--text); }

    .notifications-head .mark-read {
      padding: 0 .45rem;
      color: var(--accent);
      font: inherit;
      font-size: .75rem;
      font-weight: 600;
      white-space: nowrap;
    }

    .notifications-head .close-notifications {
      display: grid;
      place-items: center;
      width: 28px;
      height: 28px;
      padding: 0;
      border: 1px solid transparent;
      border-radius: 8px;
      background: transparent;
      color: var(--muted);
      cursor: pointer;
      transition: background-color .16s ease, color .16s ease, border-color .16s ease;
    }

    .notifications-head .close-notifications:hover {
      border-color: var(--border);
      background: var(--hover);
      color: var(--text);
    }

    .notifications-head .close-notifications .icon-svg { width: 15px; height: 15px; stroke-width: 2; }

    .notification-list {
      overflow: auto;
      overscroll-behavior: contain;
    }

    .notice {
      display: grid;
      grid-template-columns: 8px minmax(0, 1fr) auto;
      align-items: start;
      gap: .7rem;
      width: 100%;
      padding: .85rem 1rem;
      border: 0;
      border-bottom: 1px solid var(--border);
      border-radius: 0 !important;
      background: var(--surface);
      color: var(--text);
      text-align: left;
      cursor: pointer;
    }

    .notice:last-child { border-bottom: 0; }
    .notice:hover { background: var(--hover); }
    .notice.unread { background: var(--blue-soft); }
    .notice.unread .notice-copy b { color: var(--blue); }

    .notice-dot {
      width: 8px;
      height: 8px;
      margin-top: .35rem;
      border: 1px solid var(--line-strong);
      border-radius: 50%;
      background: transparent;
    }

    .notice-dot.unread { border-color: var(--accent); background: var(--accent); }

    .notice-copy {
      display: grid;
      min-width: 0;
      gap: .2rem;
      text-align: left;
    }

    .notice-copy b {
      color: var(--text);
      font-size: .84rem;
      font-weight: 600;
      line-height: 1.35;
    }

    .notice-copy span {
      color: var(--muted);
      font-size: .76rem;
      line-height: 1.45;
      overflow-wrap: anywhere;
    }

    .notice-arrow {
      display: grid;
      place-items: center;
      width: 18px;
      height: 18px;
      color: var(--muted);
    }

    .notice-arrow .icon-svg { width: 15px; height: 15px; stroke-width: 2; }

    .notice-empty {
      display: grid;
      justify-items: center;
      gap: .35rem;
      padding: 2rem 1.25rem;
      color: var(--text);
      text-align: center;
    }

    .notice-empty span { color: var(--muted); font-size: .78rem; }

    .notification-error {
      margin: .75rem 1rem 0;
      padding: .55rem .7rem;
      border: 1px solid var(--danger);
      border-radius: 8px;
      background: var(--danger-soft);
      color: var(--danger);
      font-size: .75rem;
    }

    .content {
      flex: 1;
      width: 100%;
      max-width: 1600px;
      margin: 0 auto;
      overflow: auto;
      padding: 1.5rem 1.75rem 2.5rem;
    }

    .mobile-menu,
    .mobile-back,
    .scrim { display: none; }

    @media (max-width: 1100px) {
      .clock { display: none; }
    }

    @media (max-width: 900px) {
      .shell { grid-template-columns: 1fr; }

      .sidebar {
        position: fixed;
        inset: 0 auto 0 0;
        width: 280px;
        max-width: 86vw;
        transform: translateX(-100%);
        transition: transform .24s cubic-bezier(.3,.7,.2,1);
        z-index: 60;
        box-shadow: 30px 0 60px -30px rgba(0,0,0,.8);
      }

      .sidebar.open { transform: translateX(0); }

      .scrim {
        display: block;
        position: fixed;
        inset: 0;
        z-index: 50;
        border: 0;
        background: rgba(12,20,15,.55);
      }

      .topbar {
        height: 58px;
        flex-basis: 58px;
        padding: .5rem .75rem;
        gap: .5rem;
      }

      .mobile-back {
        display: grid;
        place-items: center;
        width: 34px;
        height: 34px;
        flex: 0 0 34px;
        border: 1px solid var(--border);
        border-radius: 10px;
        background: var(--field);
        color: var(--text);
      }

      .search { max-width: none; }
      .top-actions .avatar-sm { display: none; }
      .notification-anchor .notifications {
        position: fixed;
        top: 64px;
        right: 12px;
        width: min(360px, calc(100vw - 24px));
        max-height: calc(100vh - 76px);
      }
      .content { padding: 1.05rem 1rem 2rem; }
    }

    /* the rail inherits its palette from theme tokens in both light and dark modes */
  `]
})
export class ShellComponent {
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  readonly data = inject(DataService);
  readonly theme = inject(ThemeService);
  readonly mobileMenu = signal(false);
  readonly notificationsOpen = signal(false);
  readonly notificationError = signal('');
  user = this.auth.user;
  searchQuery = '';
  readonly today = new Date().toLocaleDateString('en-US', { month: 'short', day: '2-digit', year: 'numeric' });
  readonly searchResults = signal<Array<{
    title: string;
    type: string;
    route: string;
    icon: string;
    queryParams?: Record<string, string>;
  }>>([]);
  isStudent = computed(() => this.auth.hasRole('student'));
  isLeader = computed(() => this.auth.hasRole('project_leader'));
  isAdviserOnly = computed(() => this.auth.hasRole('adviser'));
  isAdmin = computed(() => this.auth.hasRole('admin'));

  /** Single source of truth for the rail: labels and access stay in step with the route guards. */
  readonly navItems = computed<SidebarItem[]>(() => {
    const items: SidebarItem[] = [
      { path: '/dashboard', label: 'Overview', icon: 'overview' }
    ];
    const student = this.isStudent();
    const leader = this.isLeader();
    const adviser = this.isAdviserOnly();
    const admin = this.isAdmin();

    if (student || leader || adviser || admin) {
      items.push({
        path: '/projects',
        label: student ? 'My project' : adviser ? 'Assigned projects' : admin ? 'All projects' : 'Projects & members',
        icon: 'projects'
      });
    }
    if (student || leader || adviser || admin) {
      items.push({
        path: '/tasks',
        label: student ? 'My tasks' : adviser ? 'Task reviews' : admin ? 'All tasks' : 'Project tasks',
        icon: 'tasks'
      });
    }
    if (leader) {
      items.push({ path: '/workload', label: 'Workload', icon: 'workload' });
    }
    if (student || leader || adviser) {
      items.push({ path: '/contributions', label: adviser ? 'Participation' : student ? 'My Contributions' : 'Contributions', icon: 'contributions' });
    }
    if (student || leader || adviser || admin) {
      items.push({ path: '/deadlines', label: 'Calendar & Deadlines', icon: 'deadlines' });
    }
    if (student || leader || adviser) {
      items.push({ path: '/files', label: 'Project files', icon: 'files' });
    }
    if (adviser) {
      items.push({ path: '/adviser', label: 'Review & feedback', icon: 'feedback' });
    }
    return items;
  });

  readonly sidebarGroups = computed<SidebarGroup[]>(() => {
    if (this.isAdviserOnly()) {
      return [
        {
          label: 'Workspace',
          items: [
            { path: '/dashboard', label: 'Overview', icon: 'overview' },
            { path: '/projects', label: 'Assigned Projects', icon: 'projects' },
            { path: '/adviser', label: 'Project Monitoring', icon: 'monitor', queryParams: { section: 'monitoring' } },
            { path: '/contributions', label: 'Student Contributions', icon: 'contributions' },
            { path: '/deadlines', label: 'Calendar & Deadlines', icon: 'deadlines' }
          ]
        },
        {
          label: 'Academic Supervision',
          items: [
            { path: '/tasks', label: 'Task Reviews', icon: 'tasks', queryParams: { review: 'pending' } },
            { path: '/adviser', label: 'Feedback & Evaluations', icon: 'feedback', queryParams: { section: 'feedback' } },
            { path: '/files', label: 'Project Files', icon: 'files' }
          ]
        }
      ];
    }

    if (this.isLeader()) {
      return [
        {
          label: 'Workspace',
          items: [
            { path: '/dashboard', label: 'Overview', icon: 'overview' },
            { path: '/projects', label: 'Projects & Members', icon: 'projects' },
            { path: '/tasks', label: 'Project Tasks', icon: 'tasks' },
            { path: '/workload', label: 'Workload Monitoring', icon: 'workload' },
            { path: '/contributions', label: 'Contributions', icon: 'contributions' },
            { path: '/deadlines', label: 'Calendar & Deadlines', icon: 'deadlines' },
            { path: '/files', label: 'Project Files', icon: 'files' }
          ]
        },
        {
          label: 'Project Coordination',
          items: [
            { path: '/projects', label: 'Adviser Feedback', icon: 'feedback', queryParams: { section: 'feedback' } }
          ]
        }
      ];
    }

    if (this.isStudent()) {
      return [
        {
          label: 'Workspace',
          items: [
            { path: '/dashboard', label: 'Overview', icon: 'overview' },
            { path: '/projects', label: 'My Project', icon: 'projects' },
            { path: '/tasks', label: 'My Tasks', icon: 'tasks' },
            { path: '/contributions', label: 'My Contributions', icon: 'contributions' },
            { path: '/deadlines', label: 'Calendar & Deadlines', icon: 'deadlines' },
            { path: '/files', label: 'Project Files', icon: 'files' }
          ]
        },
        {
          label: 'Communication',
          items: [
            { path: '/tasks', label: 'Adviser Feedback', icon: 'feedback', queryParams: { feedback: 'true' } }
          ]
        }
      ];
    }

    if (!this.isAdmin()) return [{ label: 'Workspace', items: this.navItems() }];

    return [
      {
        label: 'Workspace',
        items: [
          { path: '/dashboard', label: 'Overview', icon: 'overview' },
          { path: '/projects', label: 'All Projects', icon: 'projects' },
          { path: '/tasks', label: 'All Tasks', icon: 'tasks' },
          { path: '/deadlines', label: 'Calendar & Deadlines', icon: 'deadlines' },
          { path: '/admin', label: 'Reports & Analytics', icon: 'reports', queryParams: { section: 'reports' } }
        ]
      },
      {
        label: 'Management',
        items: [
          { path: '/admin', label: 'User Management', icon: 'users', queryParams: { section: 'accounts', group: 'all' } },
          { path: '/admin', label: 'Academic Management', icon: 'academic', queryParams: { section: 'programs' } },
          { path: '/admin', label: 'Activity Logs', icon: 'logs', queryParams: { section: 'audit' } }
        ]
      },
      {
        label: 'System',
        items: [
          { path: '/admin', label: 'System Settings', icon: 'settings', queryParams: { section: 'settings' } },
          { label: 'Notifications', icon: 'notifications', action: 'notifications' }
        ]
      },
      {
        label: 'Account',
        items: [
          { path: '/profile', label: 'My Profile', icon: 'profile' }
        ]
      }
    ];
  });

  readonly noticeItems = computed<Array<{
    id: string;
    title: string;
    description: string;
    route: string;
    queryParams?: Record<string, string>;
    date: string;
    notificationId: string;
    read: boolean;
  }>>(() => {
    const today = new Date();
    const cutoff = new Date(today);
    cutoff.setDate(today.getDate() + 7);
    const todayKey = today.toISOString().slice(0, 10);

    const due = this.data.deadlines()
      .filter(item => new Date(`${item.dueDate}T00:00:00`) <= cutoff)
      .map(item => ({
        id: `deadline-${item.id}`,
        title: item.dueDate < todayKey ? 'Overdue item' : 'Upcoming deadline',
        description: `${item.title} · ${formatDateTime(item.dueDate, item.dueTime)}`,
        route: '/deadlines',
        queryParams: item.type === 'task'
          ? { projectId: item.projectId, taskId: item.id }
          : { projectId: item.projectId },
        date: item.dueDate,
        notificationId: '',
        read: true
      }));

    const activity = this.data.activities()
      .slice()
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .slice(0, 3)
      .map(item => ({
        id: `activity-${item.id}`,
        title: 'Project update',
        description: item.message,
        route: this.isAdviserOnly() ? '/adviser' : '/projects',
        queryParams: item.projectId ? { projectId: item.projectId } : undefined,
        date: item.createdAt,
        notificationId: '',
        read: true
      }));

    const account = this.data.notifications().map(item => {
      const isTaskNotice = item.kind === 'task_submission' || item.kind === 'task_reviewed';
      const isProjectNotice = item.kind === 'project_request' || item.kind === 'project_request_reviewed';
      return {
        id: `notification-${item.id}`,
        title: item.title,
        description: item.body,
        route: isTaskNotice ? '/tasks' : isProjectNotice ? '/projects' : '/profile',
        queryParams: isProjectNotice && item.projectId
          ? { projectId: item.projectId }
          : item.projectId && item.taskId
            ? {
                projectId: item.projectId,
                taskId: item.taskId,
                ...(item.kind === 'task_submission' ? { review: 'pending' } : {})
              }
            : undefined,
        date: item.createdAt,
        notificationId: item.id,
        read: item.read
      };
    });

    return [...account, ...due, ...activity]
      .sort((a, b) => b.date.localeCompare(a.date))
      .slice(0, 6);
  });

  initials(): string {
    const n = this.user()?.name ?? '';
    return n.split(' ').map(p => p[0]).slice(0, 2).join('').toUpperCase() || '?';
  }

  iconPath(icon: string): string {
    return ICON_PATHS[icon] ?? ICON_PATHS['overview'];
  }

  roleLabel(): string {
    const r = this.user()?.role;
    if (r === 'project_leader') return 'Project Leader';
    if (r === 'adviser') return 'Adviser';
    if (r === 'admin') return 'Administrator';
    return 'Student';
  }

  logout(): void {
    this.auth.logout();
  }

  runSearch(): void {
    const query = this.searchQuery.trim();
    if (!query) {
      this.searchResults.set([]);
      return;
    }
    if (this.searchResults().length) {
      const result = this.searchResults()[0];
      this.openSearchResult(result.route, result.queryParams);
      return;
    }
    const lower = query.toLowerCase();
    if (lower.includes('task')) {
      this.router.navigate(['/tasks'], { queryParams: { q: query } });
    }
    else if (lower.includes('work') || lower.includes('member') || lower.includes('contribution')) {
      const route = this.isLeader() ? '/workload' : this.isAdmin() ? '/admin' : '/contributions';
      this.router.navigate([route], { queryParams: { q: query } });
    }
    else if (lower.includes('deadline') || lower.includes('due')) {
      this.router.navigate(['/deadlines'], { queryParams: { q: query } });
    } else if (lower.includes('file') || lower.includes('document')) {
      const route = this.isAdmin() ? '/admin' : '/files';
      this.router.navigate([route], { queryParams: { q: query } });
    } else {
      this.router.navigate(['/projects'], { queryParams: { q: query } });
    }
  }

  updateSearchResults(): void {
    this.notificationsOpen.set(false);
    const query = this.searchQuery.trim().toLowerCase();
    if (!query) {
      this.searchResults.set([]);
      return;
    }

    const results: Array<{
      title: string;
      type: string;
      route: string;
      icon: string;
      queryParams?: Record<string, string>;
    }> = [];
    const projectRoute = '/projects';
    const taskRoute = '/tasks';
    this.data.projects().forEach(project => {
      if (project.title.toLowerCase().includes(query) || project.description.toLowerCase().includes(query)) {
        results.push({
          title: project.title,
          type: 'Project',
          route: projectRoute,
          icon: 'projects',
          queryParams: { projectId: project.id }
        });
      }
    });
    this.data.tasks().forEach(task => {
      if (task.title.toLowerCase().includes(query)) {
        results.push({
          title: task.title,
          type: 'Task',
          route: taskRoute,
          icon: 'tasks',
          queryParams: { projectId: task.projectId, taskId: task.id }
        });
      }
    });
    this.data.team().forEach(member => {
      if (member.name.toLowerCase().includes(query)) {
        const route = this.isAdmin() ? '/admin' : this.isLeader() ? '/workload' : '/contributions';
        results.push({
          title: member.name,
          type: 'Team member',
          route,
          icon: 'profile',
          queryParams: { memberId: member.id }
        });
      }
    });
    this.searchResults.set(results.slice(0, 8));
  }

  openSearchResult(route: string, queryParams?: Record<string, string>): void {
    this.searchResults.set([]);
    this.notificationsOpen.set(false);
    this.searchQuery = '';
    void this.router.navigate([route], { queryParams });
  }

  async openNotice(notice: { route: string; notificationId: string; queryParams?: Record<string, string> }): Promise<void> {
    this.notificationError.set('');
    if (notice.notificationId) {
      try {
        await this.data.markNotificationRead(notice.notificationId);
      } catch (error) {
        console.error('Unable to mark the notification as read.', error);
        this.notificationError.set('Could not update this notification. Check your connection and try again.');
        return;
      }
    }
    this.openSearchResult(notice.route, notice.queryParams);
  }

  async markAllRead(): Promise<void> {
    this.notificationError.set('');
    try {
      await this.data.markAllNotificationsRead();
    } catch (error) {
      console.error('Unable to mark notifications as read.', error);
      this.notificationError.set('Could not update notifications. Check your connection and try again.');
    }
  }

  closeNotificationsOnOutside(event: MouseEvent): void {
    const target = event.target;
    if (target instanceof Element && target.closest('.notification-anchor')) return;
    this.notificationsOpen.set(false);
  }

  toggleNotifications(): void {
    this.searchResults.set([]);
    this.notificationError.set('');
    this.notificationsOpen.update(open => !open);
  }
}
