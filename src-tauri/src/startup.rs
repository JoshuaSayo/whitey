//! The installer is per-user even when Whitey is run as administrator.
use auto_launch::{AutoLaunch, WindowsEnableMode};
use windows_registry::{Key, CURRENT_USER, LOCAL_MACHINE};

const RUN: &str = r"SOFTWARE\Microsoft\Windows\CurrentVersion\Run";

fn ours(command: &str, exe: &str) -> bool {
    let path = command
        .strip_prefix('"')
        .and_then(|s| s.strip_suffix('"'))
        .unwrap_or(command);
    path.eq_ignore_ascii_case(exe)
}

// auto-launch's disable() also checks the machine key. Never change a value
// pointing to another install, or silently claim we removed an admin entry.
fn registered(root: &Key, name: &str, exe: &str) -> Result<bool, String> {
    match root.open(RUN).and_then(|key| key.get_string(name)) {
        Ok(value) if ours(&value, exe) => Ok(true),
        Ok(_) => Err("A different copy of Whitey owns the startup entry.".into()),
        Err(e) if e.code() == windows::core::HRESULT::from_win32(2) => Ok(false),
        Err(e) => Err(e.to_string()),
    }
}

pub fn set(name: &str, on: bool) -> Result<(), String> {
    let path = std::env::current_exe().map_err(|e| e.to_string())?;
    let exe = path
        .to_str()
        .ok_or("Windows could not read the app path.")?;
    let launch = AutoLaunch::new(name, exe, WindowsEnableMode::CurrentUser, &[] as &[&str]);
    registered(CURRENT_USER, name, exe)?;
    let machine = registered(LOCAL_MACHINE, name, exe)?;
    if on {
        if machine {
            return Err(
                "An older copy already starts for all users. Check Startup apps in Windows.".into(),
            );
        }
        launch.enable().map_err(|e| e.to_string())?;
    } else {
        launch.disable().map_err(|e| e.to_string())?;
        if machine && registered(LOCAL_MACHINE, name, exe)? {
            return Err("Ask an administrator to turn off the older all-users entry.".into());
        }
    }
    if launch.is_enabled().map_err(|e| e.to_string())? != on {
        return Err("Check Whitey in Windows Settings > Apps > Startup.".into());
    }
    Ok(())
}

#[test]
fn only_this_installed_executable_matches() {
    let exe = r"C:\Apps\Whitey QA\whitey.exe";
    assert!(ours(exe, exe));
    assert!(ours(r#""C:\Apps\Whitey QA\Whitey.exe""#, exe));
    assert!(!ours(r#""C:\Other\whitey.exe""#, exe));
    assert!(!ours(r#""C:\Apps\Whitey QA\whitey.exe" other"#, exe));
    assert!(!ours(r#"C:\Apps\Whitey QA\whitey.exe""#, exe));
}
