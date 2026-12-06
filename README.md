# ESP32 Project Organizer

This standalone edition runs the project list, board choices, firmware and GPIO
notes, reference photos, and password sign-in on your server. There is one local
workspace. Projects and JPEG previews share a SQLite database in the Docker
volume `esp32-project-organizer_organizer-data`. The app starts empty.

## Screenshots

<table>
  <thead>
    <tr><th>Sign in</th><th>Project dashboard</th></tr>
  </thead>
  <tbody>
    <tr>
      <td><a href="docs/screenshots/sign-in.webp"><img src="docs/screenshots/sign-in.webp" width="380" height="175" alt="ESP32 Project Organizer sign-in screen"></a></td>
      <td><a href="docs/screenshots/dashboard.webp"><img src="docs/screenshots/dashboard.webp" width="380" height="175" alt="ESP32 Project Organizer dashboard showing a sample project"></a></td>
    </tr>
  </tbody>
</table>

## Install with Docker Compose

This package uses `docker-compose.yml` with the `docker compose` command.
It reuses Docker’s built-in bridge to avoid allocating a new network subnet.
If replacing an older install, keep a copy of your `.env` and leave the Docker
volume in place.

1. Clone this repo or extract a release ZIP on your Docker host. Open a
   terminal in the resulting project folder and copy the example configuration:

   ```bash
   cp .env.example .env
   nano .env
   ```

2. Set `BIND_IP` to your Docker host’s LAN IPv4 address and `APP_ORIGIN` to the
   address you will open in your browser. For example, if that IP is
   `192.168.1.50`:

   ```dotenv
   BIND_IP=192.168.1.50
   HOST_PORT=8086
   APP_ORIGIN=http://192.168.1.50:8086
   ```

   Use the same address and port in your browser. If you change the
   host port, also change it in `APP_ORIGIN`. A DHCP reservation keeps the
   address stable. The default configuration binds only to the host’s loopback
   interface until you change it.

3. Build, set your password, and start:

   ```bash
   docker compose build
   bash set-password.sh
   docker compose up -d
   docker compose ps
   ```

   The password prompt hides what you type. Use the same script to change
   the password later. A password change signs out existing sessions.

4. Open the address you set in `APP_ORIGIN` and sign in.

Use the HTTP setup on a trusted home network without router port forwarding.
For HTTPS through a reverse proxy, set `APP_ORIGIN` to the final HTTPS URL
and configure the proxy to preserve the browser’s Host header. The app
then sets a Secure session cookie.

## Back up and update

From the Compose folder, run this to capture the whole database, including
photos and the local password hash. Keep the backup private.

```bash
docker compose exec -T app node server/backup.mjs > workbench-backup.sqlite
```

To apply source changes, run `docker compose up -d --build` from this same
folder. Keep the volume. `docker compose down -v` removes the projects and
photos along with it.
