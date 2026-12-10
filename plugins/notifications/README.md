# notifications

Welcome to the notifications plugin!

## Getting started

To install, please refer the [Getting Started](https://backstage.io/docs/notifications) Backstage Notifications and Signals documentation section.

Please mind installing the `@backstage/plugin-notifications-backend` and `@backstage/plugin-notifications-node` packages before this frontend plugin.

## Real-time notifications

To be able to get real-time notifications to the UI without need for the user to refresh the page, you also need to
add `@backstage/plugin-signals` package to your installation.

## Home page unread notifications card

This plugin provides an **Unread notifications** home page card that lists the signed-in user's latest unread notifications with a mark-as-read action and deep links to each notification on the notifications page (`/notifications?id=<id>`). When `@backstage/plugin-signals` is installed, the card updates live via signals; otherwise it falls back to periodic polling.

### Legacy frontend system

Import and place `HomePageUnreadNotifications` on your home page:

```tsx
import { HomePageUnreadNotifications } from '@backstage/plugin-notifications';

// Inside your home page grid:
<HomePageUnreadNotifications limit={5} pollIntervalMs={30000} />;
```

### New frontend system

The unread notifications card is automatically registered as a home page widget (`home-page-widget:notifications/unread-notifications`) when the notifications plugin is installed alongside `@backstage/plugin-home`.
