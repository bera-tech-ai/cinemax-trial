

## Update and regression bug-fix pass — complete

The update checker now compares semantic versions, uses the installed native application version at runtime, and the private manifest is set to 1.0.1 so an installed 1.0.0 build can detect it. Header Search/More action buttons now navigate correctly, Music favorites persist locally, native DownloadManager notifications respect the app notification setting, and Sports Events/individual event channels fail safely with an empty state instead of HTTP 500 when the encrypted feed is unavailable.

Regression evidence: TypeScript, Expo lint, API build, and whitespace checks pass. Live provider smoke tests returned Live TV, Sports Home, Sports Leagues, Music, Novels, and News data; Sports Events now returns a safe empty list when its upstream feed is unavailable. The private manifest is ready to be pushed with the new 1.0.1 metadata.
