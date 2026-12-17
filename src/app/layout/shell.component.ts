import { Component, computed, inject, signal } from '@angular/core';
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

@Component({
  selector: 'app-shell',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterOutlet, RouterLink, RouterLinkActive],
  template: `
    <div class="shell" (click)="closeNotificationsOnOutside($event)" (keydown.escape)="notificationsOpen.set(false)">
      <button class="mobile-menu" type="button" (click)="mobileMenu.set(!mobileMenu())" [attr.aria-expanded]="mobileMenu()">☰</button>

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
                      <span class="icon">{{ item.icon }}</span><span class="nav-text">{{ item.label }}</span>
                    </button>
                  } @else {
                    <a class="nav-link" [routerLink]="item.path" [queryParams]="item.queryParams"
                      routerLinkActive="active"
                      [routerLinkActiveOptions]="{ paths: 'exact', queryParams: 'subset', matrixParams: 'ignored', fragment: 'ignored' }"
                      (click)="mobileMenu.set(false)">
                      <span class="icon">{{ item.icon }}</span><span class="nav-text">{{ item.label }}</span>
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
          <button class="logout-button" type="button" title="Sign out" aria-label="Sign out" (click)="logout(); $event.stopPropagation()">↪</button>
        </div>
      </aside>

      <div class="main">
        <header class="topbar">
          <button class="mobile-back" type="button" (click)="mobileMenu.set(true)" aria-label="Open menu">☰</button>

          <div class="search">
            <span class="search-icon">⌕</span>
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
                    <span class="result-icon">{{ result.icon }}</span>
                    <span>
                      <strong>{{ result.title }}</strong>
                      <small>{{ result.type }}</small>
                    </span>
                    <span class="result-arrow">→</span>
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
                <svg class="bell" viewBox="0 0 24 24" aria-hidden="true">
                  <path d="M18 9a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9"></path>
                  <path d="M10 21h4"></path>
                </svg>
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
                        (click)="notificationsOpen.set(false)">×</button>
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
                        <span class="notice-arrow" aria-hidden="true">›</span>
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
            <button class="icon-btn" title="Toggle theme" [attr.aria-label]="theme.isDark() ? 'Use light mode' : 'Use dark mode'" (click)="theme.toggle()">{{ theme.isDark() ? '☀' : '☾' }}</button>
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
      grid-template-columns: 26px minmax(0, 1fr);
      align-items: center;
      gap: .6rem;
      width: 100%;
      min-height: 42px;
      padding: .35rem .5rem;
      border: 0;
      border-radius: 11px;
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
      width: 26px;
      height: 26px;
      border-radius: 8px;
      background: var(--surface-2);
      color: var(--muted);
      font-size: .86rem;
      line-height: 1;
      transition: background-color .16s ease, color .16s ease;
    }

    nav .nav-link:hover { background: var(--hover); color: var(--text); }
    nav .nav-link:hover .icon { background: var(--blue-soft); color: var(--blue); }

    nav .nav-link.active {
      background: var(--blue-soft);
      color: var(--blue);
      box-shadow: inset 3px 0 0 var(--accent);
    }

    nav .nav-link.active .icon { background: var(--btn-gradient, var(--accent)); color: #ffffff; }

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
      width: 26px;
      height: 26px;
      flex: 0 0 26px;
      display: grid;
      place-items: center;
      border: 1px solid transparent;
      border-radius: 8px;
      background: transparent;
      color: var(--rail-muted);
      font-size: .9rem;
      cursor: pointer;
    }

    .logout-button:hover {
      border-color: var(--border);
      background: var(--hover);
      color: var(--text);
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
      left: .75rem;
      top: 50%;
      transform: translateY(-50%);
      color: var(--muted);
      font-size: 1rem;
      pointer-events: none;
    }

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
      border: 1px solid var(--border);
      border-radius: 8px;
      background: var(--surface-2);
      color: var(--accent);
      font-size: .8rem;
    }

    .result-arrow { color: var(--muted); font-size: .85rem; }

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
      font-size: .95rem;
      cursor: pointer;
    }

    .icon-btn:hover {
      border-color: var(--blue-border);
      color: var(--blue);
      background: var(--blue-soft);
    }

    .bell {
      width: 18px;
      height: 18px;
      fill: none;
      stroke: currentColor;
      stroke-width: 1.75;
      stroke-linecap: round;
      stroke-linejoin: round;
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

    .notice-arrow { color: var(--muted); font-size: 1rem; line-height: 1.2; }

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
        background: rgba(12,20,15,.5);
        backdrop-filter: blur(2px);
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
      { path: '/dashboard', label: 'Overview', icon: '⌂' }
    ];
    const student = this.isStudent();
    const leader = this.isLeader();
    const adviser = this.isAdviserOnly();
    const admin = this.isAdmin();

    if (student || leader || adviser || admin) {
      items.push({
        path: '/projects',
        label: student ? 'My project' : adviser ? 'Assigned projects' : admin ? 'All projects' : 'Projects & members',
        icon: '▣'
      });
    }
    if (student || leader || adviser || admin) {
      items.push({
        path: '/tasks',
        label: student ? 'My tasks' : adviser ? 'Task reviews' : admin ? 'All tasks' : 'Project tasks',
        icon: '☑'
      });
    }
    if (leader) {
      items.push({ path: '/workload', label: 'Workload', icon: '◉' });
    }
    if (student || leader || adviser) {
      items.push({ path: '/contributions', label: adviser ? 'Participation' : student ? 'My Contributions' : 'Contributions', icon: '♡' });
    }
    if (student || leader || adviser || admin) {
      items.push({ path: '/deadlines', label: 'Calendar & Deadlines', icon: '◷' });
    }
    if (student || leader || adviser) {
      items.push({ path: '/files', label: 'Project files', icon: '▤' });
    }
    if (adviser) {
      items.push({ path: '/adviser', label: 'Review & feedback', icon: '◎' });
    }
    return items;
  });

  readonly sidebarGroups = computed<SidebarGroup[]>(() => {
    if (this.isAdviserOnly()) {
      return [
        {
          label: 'Workspace',
          items: [
            { path: '/dashboard', label: 'Overview', icon: '⌂' },
            { path: '/projects', label: 'Assigned Projects', icon: '▣' },
            { path: '/adviser', label: 'Project Monitoring', icon: '▥', queryParams: { section: 'monitoring' } },
            { path: '/contributions', label: 'Student Contributions', icon: '♡' },
            { path: '/deadlines', label: 'Calendar & Deadlines', icon: '◷' }
          ]
        },
        {
          label: 'Academic Supervision',
          items: [
            { path: '/tasks', label: 'Task Reviews', icon: '☑', queryParams: { review: 'pending' } },
            { path: '/adviser', label: 'Feedback & Evaluations', icon: '◎', queryParams: { section: 'feedback' } },
            { path: '/files', label: 'Project Files', icon: '▤' }
          ]
        }
      ];
    }

    if (this.isLeader()) {
      return [
        {
          label: 'Workspace',
          items: [
            { path: '/dashboard', label: 'Overview', icon: '⌂' },
            { path: '/projects', label: 'Projects & Members', icon: '▣' },
            { path: '/tasks', label: 'Project Tasks', icon: '☑' },
            { path: '/workload', label: 'Workload Monitoring', icon: '◉' },
            { path: '/contributions', label: 'Contributions', icon: '♡' },
            { path: '/deadlines', label: 'Calendar & Deadlines', icon: '◷' },
            { path: '/files', label: 'Project Files', icon: '▤' }
          ]
        },
        {
          label: 'Project Coordination',
          items: [
            { path: '/projects', label: 'Adviser Feedback', icon: '◎', queryParams: { section: 'feedback' } }
          ]
        }
      ];
    }

    if (this.isStudent()) {
      return [
        {
          label: 'Workspace',
          items: [
            { path: '/dashboard', label: 'Overview', icon: '⌂' },
            { path: '/projects', label: 'My Project', icon: '▣' },
            { path: '/tasks', label: 'My Tasks', icon: '☑' },
            { path: '/contributions', label: 'My Contributions', icon: '♡' },
            { path: '/deadlines', label: 'Calendar & Deadlines', icon: '◷' },
            { path: '/files', label: 'Project Files', icon: '▤' }
          ]
        },
        {
          label: 'Communication',
          items: [
            { path: '/tasks', label: 'Adviser Feedback', icon: '◎', queryParams: { feedback: 'true' } }
          ]
        }
      ];
    }

    if (!this.isAdmin()) return [{ label: 'Workspace', items: this.navItems() }];

    return [
      {
        label: 'Workspace',
        items: [
          { path: '/dashboard', label: 'Overview', icon: '⌂' },
          { path: '/projects', label: 'All Projects', icon: '▣' },
          { path: '/tasks', label: 'All Tasks', icon: '☑' },
          { path: '/deadlines', label: 'Calendar & Deadlines', icon: '◷' },
          { path: '/admin', label: 'Reports & Analytics', icon: '▥', queryParams: { section: 'reports' } }
        ]
      },
      {
        label: 'Management',
        items: [
          { path: '/admin', label: 'User Management', icon: '♙', queryParams: { section: 'accounts', group: 'all' } },
          { path: '/admin', label: 'Academic Management', icon: '⌂', queryParams: { section: 'programs' } },
          { path: '/admin', label: 'Activity Logs', icon: '◷', queryParams: { section: 'audit' } }
        ]
      },
      {
        label: 'System',
        items: [
          { path: '/admin', label: 'System Settings', icon: '⚙', queryParams: { section: 'settings' } },
          { label: 'Notifications', icon: '♧', action: 'notifications' }
        ]
      },
      {
        label: 'Account',
        items: [
          { path: '/profile', label: 'My Profile', icon: '●' }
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

    const account = this.data.notifications().map(item => ({
      id: `notification-${item.id}`,
      title: item.title,
      description: item.body,
      route: item.kind === 'task_submission' || item.kind === 'task_reviewed' ? '/tasks' : '/profile',
      queryParams: item.projectId && item.taskId
        ? {
            projectId: item.projectId,
            taskId: item.taskId,
            ...(item.kind === 'task_submission' ? { review: 'pending' } : {})
          }
        : undefined,
      date: item.createdAt,
      notificationId: item.id,
      read: item.read
    }));

    return [...account, ...due, ...activity]
      .sort((a, b) => b.date.localeCompare(a.date))
      .slice(0, 6);
  });

  initials(): string {
    const n = this.user()?.name ?? '';
    return n.split(' ').map(p => p[0]).slice(0, 2).join('').toUpperCase() || '?';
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
          icon: '▣',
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
          icon: '☑',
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
          icon: '●',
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
