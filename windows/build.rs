fn main() {
    println!("cargo:rerun-if-changed=assets/icon.ico");
    println!("cargo:rerun-if-changed=assets/icon_128.png");
    println!("cargo:rerun-if-changed=assets/wordmark.png");
    #[cfg(windows)]
    {
        let mut res = winres::WindowsResource::new();
        res.set_icon("assets/icon.ico");
        res.set("ProductName", "RedAmp");
        res.set("CompanyName", "Orion Anchor");
        res.set("InternalName", "RedAmp");
        res.set("OriginalFilename", "RedAmp.exe");
        res.set(
            "FileDescription",
            "RedAmp — YouTube Music player with on-device sound shaping",
        );
        res.set("LegalCopyright", "Copyright (c) 2026 Orion Anchor");
        let pkg_version = std::env::var("CARGO_PKG_VERSION").unwrap_or_else(|_| "1.0.0".into());
        res.set("FileVersion", &pkg_version);
        res.set("ProductVersion", &pkg_version);
        if let Err(err) = res.compile() {
            println!("cargo:warning=winres icon embedding skipped: {err}");
        }
    }
}
