// Prevents additional console window on Windows in release, DO NOT REMOVE!!
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    // WKWebView does not process-isolate on COOP/COEP the way Safari does, so
    // `crossOriginIsolated` stays false. This XPC flag is forwarded to the
    // WebContent process and is what actually enables SharedArrayBuffer (LibRaw).
    #[cfg(target_os = "macos")]
    std::env::set_var("__XPC_JSC_useSharedArrayBuffer", "1");

    app_lib::run();
}
