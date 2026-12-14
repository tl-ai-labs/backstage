# notifications

Welcome to the notifications plugin!

## Getting started

To install, please refer the [Getting Started](https://backstage.io/docs/notifications) Backstage Notifications and Signals documentation section.

Please mind installing the `@backstage/plugin-notifications-backend` and `@backstage/plugin-notifications-node` packages before this frontend plugin.

## Real-time notifications

To be able to get real-time notifications to the UI without need for the user to refresh the page, you also need to
add `@backstage/plugin-signals` package to your installation.

## Unread notifications on the home page

The **Unread notifications** card shows the signed-in user's five newest unread
notifications. Select **Mark as read** to remove an item from the list, or
select its title to open the highlighted notification on the notifications
page. Opening the title leaves the notification unread.

With the new frontend system, the notifications plugin registers the card
with the home plugin. Users can add it from the widget catalog. To include it
in the default layout, add an entry to the home page's `defaultConfig` in
`app-config.yaml`. Choose a position that fits your grid.

```yaml
app:
  extensions:
    - page:home:
        config:
          defaultConfig:
            - component: HomePageNotifications
              column: 0
              row: 0
              width: 4
              height: 5
```

With the legacy frontend system, import `HomePageNotifications` from
`@backstage/plugin-notifications` and render `<HomePageNotifications />`
in your home page layout.

The card refreshes when it receives a notification signal. If the signals API
is unavailable, the card checks for updates every 30 seconds while mounted.
