# ESP32 Project Organizer for M-Base

This standalone edition runs the project list, board choices, firmware and GPIO
notes, reference photos, and password sign-in on your server. There is one local
workspace. Projects and JPEG previews share a SQLite database in the Docker
volume `esp32-project-organizer_organizer-data`. The app starts empty.

## Install on M-Base

This package uses `docker-compose.yml` with the `docker compose` command.
It reuses Docker’s built-in bridge to avoid allocating a new network subnet.
If replacing an older install, keep a copy of your `.env` and leave the Docker
volume in place.

1. Unzip this folder under `~/dockers` on M-Base and enter it:

   ```bash
   cd ~/dockers/esp32-project-organizer
   cp .env.example .env
   nano .env
   ```

2. Set `BIND_IP` to M-Base’s actual LAN IPv4 address and `APP_ORIGIN` to the
   address you will open in your browser. For example, if that IP is
   `192.168.1.50`:

   ```dotenv
   BIND_IP=192.168.1.50
   HOST_PORT=8086
   APP_ORIGIN=http://192.168.1.50:8086
   ```

   Use the same address and port in the browser and Homarr. If you change the
   host port, also change it in `APP_ORIGIN`. A DHCP reservation keeps the
   address stable. The default configuration binds only to M-Base’s loopback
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

4. Open the address you set in `APP_ORIGIN` and sign in. Dockhand can monitor
   the Compose stack once it is up. Add its browser URL to Homarr as an app
   shortcut.

Use the HTTP setup on a trusted home network without router port forwarding.
For HTTPS through a reverse proxy, set `APP_ORIGIN` to the final HTTPS URL
and configure the proxy to preserve the browser’s Host header. The app
then sets a Secure session cookie.

## Move your existing project

Open the existing project in the live AppDeploy organizer and copy its name,
board, firmware version, build status, GPIO assignments, and notes into a new
local project. If it has photos, open each thumbnail, save the image, then
upload it to the saved local project under **Reference photos**. The live and
local copies are independent. After copying, restart the local container with
`docker compose restart app` and verify the project and photos still open.

## Back up and update

From the Compose folder, run this to capture the whole database, including
photos and the local password hash. Keep the backup private.

```bash
docker compose exec -T app node server/backup.mjs > workbench-backup.sqlite
```

To apply source changes, run `docker compose up -d --build` from this same
folder. Keep the volume. `docker compose down -v` removes the projects and
photos along with it.
