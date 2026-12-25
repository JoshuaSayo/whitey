# Whitey on Linux

Use Whitey offline on an x86-64 Linux desktop. Open a board, sketch or annotate a PDF, then save an editable copy for another device. Windows, Android and Linux use the same board format.

## Install or update

1. Set up [Flatpak and Flathub for your distribution](https://flatpak.org/setup/). Your desktop also needs a working file picker and document portal. Connect to the internet for installation. The first install downloads a shared GNOME runtime, which can be larger than Whitey.
2. Open a terminal and run this command. Agree if Flatpak offers to add Flathub, which supplies the runtime.

```sh
flatpak install --user https://joshuasayo.github.io/whitey/whitey.flatpakref
```

3. Open Whitey from your applications menu or run `flatpak run io.github.joshuasayo.whitey`.

New versions now arrive with the rest of your Flatpak apps. Some software apps install them on their own and others ask first. To update by hand, close Whitey and run `flatpak update`. Every update is signed, and Flatpak refuses one signed by anybody else. A new version can take about 10 minutes to appear after its release.

### If you installed Whitey from a file

A copy installed from a downloaded `.flatpak` file gets no updates. Switch it over once from the same user account. Your boards stay. Save your work, close Whitey and run both commands.

```sh
flatpak remote-add --user --if-not-exists whitey https://joshuasayo.github.io/whitey/whitey.flatpakrepo
flatpak install --user --reinstall whitey io.github.joshuasayo.whitey
```

### Install from a file instead

Use this for one particular version, without automatic updates.

1. Open [Whitey’s latest release](https://github.com/JoshuaSayo/whitey/releases/latest) and download the file ending in `_x86_64.flatpak` under **Assets**. Whitey distributes the file directly. Flathub supplies its runtime. These examples use v0.2.0. Use the exact filename you downloaded.
2. Open a terminal in the download folder. Compare the result below with the SHA-256 on that release. Stop if the name or checksum differs.

```sh
sha256sum Whitey_0.2.0_x86_64.flatpak
```

Close Whitey and install the file for your user account. When updating from the beta, use the same account and leave the app installed. Open Whitey from your applications menu or run the second command.

```sh
flatpak install --user --or-update ./Whitey_0.2.0_x86_64.flatpak
flatpak run io.github.joshuasayo.whitey
```

## Keep your boards

- Try the [Night Class sample](https://whitey-app.vercel.app/#sections) or choose **Menu → Open** to load a copy of a board. To move between devices, use **Boards & backups → Device handoff**, transfer the file yourself and compare the code before opening it. Each copy saves separately.
- The Flatpak keeps your boards, pictures, fonts and backups under `~/.var/app/io.github.joshuasayo.whitey/data/io.github.joshuasayo.whitey/boards/`. Use **Boards & backups → Save a copy** for a separate file. Use the system picker to grant access where you want to save it.
- Updates keep your boards. Stay on the same user account. A copy installed from a file updates only when you [switch it over](#if-you-installed-whitey-from-a-file) or install the next file.
- To remove the app, save copies outside the app folder first. Run `flatpak uninstall --user io.github.joshuasayo.whitey`. Keep the app data if you want to recover the workspace later.

## What to expect

Whitey runs on x86-64 Linux with Flatpak and an XDG file picker. We tested the Flatpak on Ubuntu 24.04 under X11, Fedora 45 with GNOME on Wayland, Debian 13 with KWin on Wayland and Arch under X11. These were virtual desktops. Other distributions, ARM devices and physical drawing tablets are unverified.

The board works offline. Fetching a link or picture preview needs a connection. The Linux build requests network, graphics and desktop display access. It uses the desktop portal for opening and saving individual files. It has no general home-folder permission.

- If the file picker never appears, check your desktop's XDG portal setup. For an expired Recent boards entry, use **Open** and select the file again.
- **Find** and **Make it text** read English and Filipino handwriting with a small reader inside the app (from v0.2.4). It works offline with nothing to download. Clear writing reads best. In v0.2.3 and earlier, type a label for your pen marks instead.
- Window placement and pinning depend on the window manager. On Wayland, try the desktop's window menu. Pressure, tilt and pen buttons vary by tablet and driver. Check **Preferences → Pen and buttons** with your own pen.

When [reporting a problem](https://github.com/JoshuaSayo/whitey/issues/new/choose), mention the Whitey version, distribution, desktop, X11 or Wayland and what you tried. Use a sample board if you need to show the issue.
