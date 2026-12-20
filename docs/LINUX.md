# Whitey on Linux

Open a board, draw offline and save an editable copy for another device. The first Linux preview is an x86-64 Flatpak. Try it with a copy of your work. Windows and Android stay on the stable channel.

## Install the preview

1. Set up [Flatpak and Flathub for your distribution](https://flatpak.org/setup/). Your desktop also needs a working file picker and document portal. Connect to the internet for installation. The first install downloads a shared GNOME runtime, which can be larger than Whitey.
2. Open [Whitey releases](https://github.com/JoshuaSayo/whitey/releases). Find **v0.2.0-beta.1** and download `Whitey_0.2.0-beta.1_x86_64.flatpak` from Assets. Whitey distributes the file directly. Flathub supplies its runtime.
3. Open a terminal in the download folder. Compare the result below with the SHA-256 on that release. Stop if the name or checksum differs.

```sh
sha256sum Whitey_0.2.0-beta.1_x86_64.flatpak
```

Install it for your user account, then launch Whitey from your applications menu or the terminal.

```sh
flatpak install --user --or-update ./Whitey_0.2.0-beta.1_x86_64.flatpak
flatpak run io.github.joshuasayo.whitey
```

## Keep your boards

- Try the [Night Class sample](https://whitey-app.vercel.app/#sections) or choose **Menu → Open** to load a copy of a board. To move between devices, use **Boards & backups → Device handoff**, transfer the file yourself and compare the code before opening it. Each copy saves separately.
- The Flatpak keeps your boards, pictures, fonts and backups under `~/.var/app/io.github.joshuasayo.whitey/data/io.github.joshuasayo.whitey/boards/`. Use **Boards & backups → Save a copy** for a separate file. Use the system picker to grant access where you want to save it.
- To update, save your work and close Whitey. Download and verify the next bundle and repeat the install command with the new filename. Stay online while Flatpak checks its runtime source. Keep the same user account. There is no automatic Linux app update.
- To remove the app, save copies outside the app folder first. Run `flatpak uninstall --user io.github.joshuasayo.whitey`. Keep the app data if you want to recover the workspace later.

## What to expect

The board works offline. Fetching a link or picture preview needs a connection. The Linux build requests network, graphics and desktop display access. It uses the desktop portal for opening and saving individual files. It has no general home-folder permission.

- If the file picker never appears, check your desktop's XDG portal setup. For an expired Recent boards entry, use **Open** and select the file again.
- Use typed labels to find pen marks. In **Make it text**, type each line yourself. Automatic handwriting recognition requires a supported Windows or Android device.
- Window placement and pinning depend on the window manager. On Wayland, try the desktop's window menu. Pressure, tilt and pen buttons vary by tablet and driver. Check **Preferences → Pen and buttons** with your own pen.

When [reporting a problem](https://github.com/JoshuaSayo/whitey/issues/new/choose), mention the Whitey version, distribution, desktop, X11 or Wayland and what you tried. Use a sample board if you need to show the issue.
